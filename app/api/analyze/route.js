import { NextResponse } from 'next/server';

const GEMINI_URL   = 'https://generativelanguage.googleapis.com/v1beta/models';
const GEMINI_MODEL = 'gemini-2.5-flash';

export async function POST(request) {
  try {
    const { songs } = await request.json();
    if (!Array.isArray(songs) || songs.length === 0)
      return NextResponse.json({ error: 'songs array required' }, { status: 400 });

    // Single Gemini call for all songs at once
    const songList = songs.map((name, i) => `${i + 1}. "${name}"`).join('\n');

    const prompt = `Analyze these ${songs.length} songs and return their audio features.

Songs:
${songList}

Return ONLY a JSON array — one object per song, in the same order:
[
  {"name": "exact song name", "valence": X, "energy": X, "danceability": X},
  ...
]

Definitions (all values 0.0 to 1.0):
- valence: musical positiveness (0 = very sad, 1 = very cheerful)
- energy: intensity and perceived loudness
- danceability: tempo, rhythm regularity, beat strength

No markdown fences, no explanation — just the raw JSON array.`;

    const r = await fetch(
      `${GEMINI_URL}/${GEMINI_MODEL}:generateContent?key=${process.env.GEMINI_API_KEY}`,
      {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.2 },
        }),
      }
    );

    const data = await r.json();

    if (data.error) throw new Error(`Gemini API error: ${data.error.message}`);

    let text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    const finishReason = data.candidates?.[0]?.finishReason;

    if (!text) {
      throw new Error(
        `Gemini returned no text. ` +
        `finishReason=${finishReason ?? 'unknown'}. ` +
        `Response: ${JSON.stringify(data).slice(0, 300)}`
      );
    }

    // Strip markdown fences
    text = text.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();

    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed)) throw new Error('Gemini did not return an array');

    // Normalise — guarantee all fields exist and map back to original song names
    const analyzed = songs.map((originalName, i) => {
      const item = parsed[i] || {};
      return {
        name:         originalName,
        valence:      Number(item.valence)      || 0.5,
        energy:       Number(item.energy)       || 0.5,
        danceability: Number(item.danceability) || 0.5,
      };
    });

    return NextResponse.json({ analyzed });
  } catch (err) {
    console.error('[/api/analyze]', err.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
