import { NextResponse } from 'next/server';
import { readFileSync } from 'fs';
import { join } from 'path';

const BUCKET_A = new Set([
  'Happy', 'Romantic', 'Heartbroken', 'Party', 'Confident', 'Lonely',
  'Angry', 'Social', 'Motivated', 'Travel', 'Healing', 'Nostalgic',
  'Workout', 'Creative', 'Spiritual',
]);

const BUCKET_B = new Set(['Focused', 'Calm', 'Sleep', 'Anxious', 'Nature']);
const n = 5;

// music.json uses "Anxiety Relief" instead of "Anxious"
const MUSIC_KEY_MAP = {
  Focused: 'Focused',
  Calm:    'Calm',
  Anxious: 'Anxiety Relief',
};

// Returns [V_target, E_target, D_target] clamped to [0, 1]
function getCentroid(category, m) {
  const c = v => Math.min(1, Math.max(0, v));
  switch (category) {
    case 'Workout':    return [0.5,              c(0.7+0.3*m),  c(0.6+0.4*m)];
    case 'Party':      return [c(0.6+0.4*m),     c(0.7+0.3*m),  c(0.7+0.3*m)];
    case 'Confident':  return [c(0.6+0.3*m),     c(0.6+0.3*m),  c(0.6+0.3*m)];
    case 'Motivated':  return [c(0.6+0.4*m),     c(0.6+0.4*m),  0.5          ];
    case 'Creative':   return [c(0.5+0.2*m),     c(0.4-0.2*m),  0.5          ];
    case 'Healing':    return [c(0.6+0.2*m),     c(0.3-0.2*m),  c(0.3-0.2*m)];
    case 'Spiritual':  return [0.5,              c(0.2-0.2*m),  0.2          ];
    case 'Romantic':   return [c(0.7+0.3*m),     c(0.3+0.3*m),  c(0.4+0.3*m)];
    case 'Heartbroken':return [c(0.3-0.3*m),     c(0.2+0.3*m),  0.3          ];
    case 'Lonely':     return [c(0.3-0.2*m),     c(0.3-0.2*m),  0.2          ];
    case 'Angry':      return [c(0.3-0.3*m),     c(0.7+0.3*m),  0.5          ];
    case 'Nostalgic':  return [0.4,              c(0.4-0.2*m),  0.4          ];
    case 'Happy':      return [c(0.7+0.3*m),     c(0.5+0.4*m),  c(0.5+0.3*m)];
    case 'Social':     return [c(0.6+0.2*m),     c(0.5+0.3*m),  c(0.6+0.2*m)];
    case 'Travel':     return [c(0.5+0.3*m),     c(0.5+0.2*m),  0.5          ];
    default:           return [0.5, 0.5, 0.5];
  }
}

// Cached data (avoids re-reading on every request in dev)
let _songs = null;
let _music = null;

function songsData() {
  if (!_songs) _songs = JSON.parse(readFileSync(join(process.cwd(), 'store', 'songs.json'), 'utf-8'));
  return _songs;
}
function musicData() {
  if (!_music) _music = JSON.parse(readFileSync(join(process.cwd(), 'store', 'music.json'), 'utf-8'));
  return _music;
}

export async function POST(request) {
  try {
    const { category, moodValue } = await request.json();

    if (!category) {
      return NextResponse.json({ bucket: null, category: null, songs: [] });
    }

    const m = Math.min(1, Math.max(0, Number(moodValue) || 0.5));

    // ── Bucket B: return curated tracks from music.json ───────────────────────
    if (BUCKET_B.has(category)) {
      const key   = MUSIC_KEY_MAP[category];
      const songs = key ? (musicData()[key] ?? []) : [];
      return NextResponse.json({ bucket: 'B', category, moodValue: m, songs });
    }

    // ── Bucket A: centroid-distance selection from songs.json ─────────────────
    if (BUCKET_A.has(category)) {
      const [vt, et, dt] = getCentroid(category, m);

      const allSongs = songsData().flatMap(artist =>
        artist.songs.map(song => ({ ...song, artist: artist.artist }))
      );

      const scored = allSongs
        .map(song => {
          const dv = song.valence      - vt;
          const de = song.energy       - et;
          const dd = song.danceability - dt;
          return { ...song, dist: Math.sqrt(dv*dv + de*de + dd*dd) };
        })
        .sort((a, b) => a.dist - b.dist);

      return NextResponse.json({ bucket: 'A', category, moodValue: m, songs: scored.slice(0, 5) });
    }

    return NextResponse.json({ bucket: null, category, songs: [] });
  } catch (err) {
    console.error('[/api/generate-playlist]', err.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
