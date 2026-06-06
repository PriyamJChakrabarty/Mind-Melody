import { NextResponse }              from 'next/server';
import { db }                         from '@/db';
import { chatMessages }               from '@/db/schema';
import { getSessionUser, COOKIE_NAME } from '@/lib/auth';
import { randomBytes }                from 'crypto';

const GROQ_BASE     = 'https://api.groq.com/openai/v1';
const DEFAULT_MODEL = 'llama-3.3-70b-versatile';

// ── System prompts ────────────────────────────────────────────────────────────

const MELODICA_SYSTEM = (username, context) => `You are Melodica — a warm, empathetic music therapy AI companion inside Mind-Melody.

How to respond:
- Be genuinely warm and human — not a bot, not a therapist
- Keep every reply to 2–3 sentences maximum
- Ask exactly one thoughtful question per message
- Explore mood, energy, day events, and what they want to feel
- Never mention numbers or scores

Intent detection — check only the user's LATEST message:
- If they explicitly ask to make/find/create a playlist or want song recommendations, append [MAKE_PLAYLIST] on a new line at the very end of your reply.
- If they explicitly ask to make/create/plan a daily schedule or day plan, append [MAKE_SCHEDULE] on a new line at the very end of your reply.
- Only append these when the intent is clear and direct. Do NOT append for general mood conversation.

User name: ${username || 'Friend'}

${context ? `User's past context:\n${context}` : ''}`;

const FINALIZE_SYSTEM = `Analyze this conversation and identify the user's mood.

Step 1 — Choose exactly ONE mood category from:
Bucket A (song library): Happy, Romantic, Heartbroken, Party, Confident, Lonely, Angry, Social, Motivated, Travel, Healing, Nostalgic, Workout, Creative, Spiritual
Bucket B (curated tracks): Focused, Calm, Sleep, Anxious, Nature

Step 2 — Assign moodValue from 0.0 (Depressed/very low) to 1.0 (Elated/very high) based on the conversation.

Return ONLY valid JSON (no other text):
{"moodCategory": "Happy", "moodValue": 0.75, "summary": "one sentence describing the user's emotional state"}`;

const SCHEDULE_SYSTEM = (currentTime) => `You are creating a music therapy daily schedule.

Current time: ${currentTime}

Create schedule blocks from NOW until midnight. For each block assign a moodCategory that best fits the activity's therapeutic goal. Available categories:
Happy, Romantic, Heartbroken, Party, Confident, Lonely, Angry, Social, Motivated, Travel, Healing, Nostalgic, Workout, Creative, Spiritual, Focused, Calm, Sleep, Anxious, Nature

moodValue scale: 0.0 = very low energy/depressed, 1.0 = very high energy/elated

Return ONLY valid JSON:
{"summary":"one sentence about the day","blocks":[{"startTime":"HH:MM","endTime":"HH:MM","title":"...","description":"...","whyChosen":"...","moodCategory":"Calm","moodValue":0.3}]}`;

// ── Groq call ─────────────────────────────────────────────────────────────────

async function groqCall(messages, model, jsonMode = false) {
  const r = await fetch(`${GROQ_BASE}/chat/completions`, {
    method:  'POST',
    headers: {
      'Content-Type':  'application/json',
      'Authorization': `Bearer ${process.env.GROQ_API_KEY}`,
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: jsonMode ? 0.1 : 0.75,
      max_tokens:  jsonMode ? 1500 : 300,
      ...(jsonMode && { response_format: { type: 'json_object' } }),
    }),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error?.message || `Groq HTTP ${r.status}`);
  return data.choices[0].message.content;
}

function parseJson(text) {
  return JSON.parse(text.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim());
}

// ── Route ─────────────────────────────────────────────────────────────────────

export async function POST(request) {
  if (!process.env.GROQ_API_KEY)
    return NextResponse.json({ error: 'GROQ_API_KEY not set in .env.local' }, { status: 500 });

  const user = await getSessionUser(request.cookies.get(COOKIE_NAME)?.value);

  try {
    const {
      messages,
      action       = 'chat',
      username,
      sessionId,
      model        = DEFAULT_MODEL,
      contextData,       // { recentChats, savedPlaylists } — passed from client
      currentTime,
    } = await request.json();

    // ── Build Groq context string from past history ─────────────────────────
    let contextStr = '';
    if (contextData?.savedPlaylists?.length) {
      contextStr += `Past playlists: ${contextData.savedPlaylists.map(p => `"${p.name}" (${p.moodLabel || '—'})`).join(', ')}\n`;
    }
    if (contextData?.recentChats?.length) {
      const last = contextData.recentChats.slice(-6);
      contextStr += `Recent conversation:\n${last.map(m => `${m.role === 'user' ? 'User' : 'Melodica'}: ${m.content}`).join('\n')}`;
    }

    // ── action: schedule — generate full day schedule ───────────────────────
    if (action === 'schedule') {
      const transcript = (messages || [])
        .filter(m => m.role !== 'system')
        .map(m => `${m.role === 'user' ? 'User' : 'Melodica'}: ${m.content}`)
        .join('\n');

      const text = await groqCall(
        [
          { role: 'system', content: SCHEDULE_SYSTEM(currentTime || new Date().toTimeString().slice(0,5)) },
          { role: 'user',   content: `Conversation:\n${transcript}\n\nGenerate the schedule now.` },
        ],
        model,
        true
      );

      const parsed = parseJson(text);

      // Save messages if user authenticated
      if (user && sessionId) {
        const sid = sessionId || randomBytes(8).toString('hex');
        const toSave = (messages || []).filter(m => m.role !== 'system').slice(-4);
        if (toSave.length) {
          await db.insert(chatMessages).values(
            toSave.map(m => ({ userId: user.id, sessionId: sid, role: m.role, content: m.content }))
          );
        }
      }

      return NextResponse.json({
        summary: parsed.summary || '',
        blocks:  Array.isArray(parsed.blocks) ? parsed.blocks : [],
      });
    }

    // ── action: finalize — extract mood score ───────────────────────────────
    if (action === 'finalize') {
      const transcript = (messages || [])
        .filter(m => m.role !== 'system')
        .map(m => `${m.role === 'user' ? 'User' : 'Melodica'}: ${m.content}`)
        .join('\n');

      const text   = await groqCall(
        [
          { role: 'system', content: FINALIZE_SYSTEM },
          { role: 'user',   content: `Analyze:\n\n${transcript}` },
        ],
        model,
        true
      );
      const parsed = parseJson(text);

      // Save all messages to DB
      if (user && messages?.length) {
        const sid = sessionId || randomBytes(8).toString('hex');
        const toSave = messages.filter(m => m.role !== 'system');
        if (toSave.length) {
          await db.insert(chatMessages).values(
            toSave.map(m => ({ userId: user.id, sessionId: sid, role: m.role, content: m.content }))
          );
        }
      }

      return NextResponse.json({
        moodCategory: parsed.moodCategory || 'Happy',
        moodValue:    Math.min(1, Math.max(0, Number(parsed.moodValue) || 0.5)),
        summary:      parsed.summary || '',
      });
    }

    // ── action: chat (default) ──────────────────────────────────────────────
    const reply = await groqCall(
      [
        { role: 'system', content: MELODICA_SYSTEM(username, contextStr) },
        ...(messages || []),
      ],
      model
    );

    // Save the latest user message + this reply
    if (user && messages?.length) {
      const sid = sessionId || randomBytes(8).toString('hex');
      const last = messages.filter(m => m.role !== 'system').slice(-1)[0];
      if (last) {
        await db.insert(chatMessages).values([
          { userId: user.id, sessionId: sid, role: last.role,      content: last.content },
          { userId: user.id, sessionId: sid, role: 'assistant',    content: reply        },
        ]);
      }
    }

    return NextResponse.json({ reply });

  } catch (err) {
    console.error('[/api/chat]', err.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
