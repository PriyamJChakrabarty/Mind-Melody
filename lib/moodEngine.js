/**
 * JavaScript port of select_tracks() and related logic from FullHistory mood.py
 *
 * The original Python used separate `if` statements (NOT elif) so a track
 * can satisfy multiple conditions for a given mood — duplicates removed via set().
 * We replicate this by collecting names and deduplicating.
 */

export const MOOD_LABELS = [
  [0.00, 0.15, 'Very Sad',  '😢'],
  [0.15, 0.35, 'Calm',      '😌'],
  [0.35, 0.55, 'Neutral',   '😐'],
  [0.55, 0.75, 'Happy',     '😊'],
  [0.75, 1.01, 'Elated',    '🎉'],
];

export function getMoodLabel(mood) {
  for (const [low, high, label] of MOOD_LABELS) {
    if (mood >= low && mood < high) return label;
  }
  return 'Neutral';
}

export function getMoodEmoji(mood) {
  for (const [low, high, , emoji] of MOOD_LABELS) {
    if (mood >= low && mood < high) return emoji;
  }
  return '😐';
}

/**
 * Port of select_tracks(user_audio_features, mood) from FullHistory mood.py
 *
 * Receives standardized tracks (with valence_cdf, energy_cdf, danceability_cdf).
 * Returns the subset that matches the mood conditions.
 *
 * Note: conditions use separate `if` (not elif), exactly mirroring the original.
 */
export function selectTracks(standardizedTracks, mood) {
  const matchedNames = new Set();

  for (const track of standardizedTracks) {
    const v = track.valence_cdf;
    const e = track.energy_cdf;
    const d = track.danceability_cdf;

    if (mood <= 0.10) {
      if (v >= 0 && v <= (mood + 0.05) && e <= (mood + 0.1) && d <= (mood + 0.2))
        matchedNames.add(track.name);
    }
    if (mood <= 0.25) {
      if (v >= (mood - 0.05) && v <= (mood + 0.05) && e <= (mood + 0.1) && d <= (mood + 0.2))
        matchedNames.add(track.name);
    }
    if (mood <= 0.50) {
      if (v >= (mood - 0.05) && v <= (mood + 0.05) && e <= (mood + 0.1) && d <= mood)
        matchedNames.add(track.name);
    }
    if (mood <= 0.75) {
      if (v >= (mood - 0.05) && v <= (mood + 0.05) && e >= (mood - 0.1) && d >= mood)
        matchedNames.add(track.name);
    }
    if (mood <= 0.90) {
      if (v >= (mood - 0.05) && v <= (mood + 0.05) && e >= (mood - 0.2) && d >= (mood - 0.3))
        matchedNames.add(track.name);
    }
    if (mood <= 1.00) {
      if (v >= (mood - 0.1) && v <= 1 && e >= (mood - 0.3) && d >= (mood - 0.4))
        matchedNames.add(track.name);
    }
  }

  return standardizedTracks.filter(t => matchedNames.has(t.name));
}

/**
 * If selectTracks returns nothing (too strict for 5 seeds), fall back to the
 * closest-matching seed by Euclidean distance from the mood point.
 */
export function closestTracks(standardizedTracks, mood, n = 2) {
  return [...standardizedTracks]
    .map(t => ({
      ...t,
      dist: Math.sqrt(
        (t.valence_cdf - mood) ** 2 +
        (t.energy_cdf  - mood) ** 2 +
        (t.danceability_cdf - mood) ** 2
      ),
    }))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, n);
}

/**
 * Compute target audio feature values that would perfectly match the given mood.
 * Used to describe to Gemini what kind of song features we want.
 */
export function getTargetFeatures(mood) {
  return {
    valence:      mood,
    energy:       mood <= 0.50 ? Math.min(mood + 0.05, 1) : Math.max(mood - 0.05, 0),
    danceability: mood <= 0.35 ? Math.min(mood + 0.15, 1) : mood,
  };
}
