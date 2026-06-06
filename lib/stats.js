/**
 * JavaScript port of scipy.stats functions used in the original FullHistory/Moodify
 * Python app (mood.py — standardize_audio_features).
 */

// scipy.stats.zscore equivalent
export function zscore(values) {
  const n = values.length;
  if (n === 0) return [];
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / n;
  const std = Math.sqrt(variance);
  if (std === 0) return values.map(() => 0);
  return values.map(v => (v - mean) / std);
}

// Abramowitz & Stegun approximation of the error function (same result as scipy's erf)
function erf(x) {
  const sign = x < 0 ? -1 : 1;
  x = Math.abs(x);
  const t  = 1 / (1 + 0.3275911 * x);
  const y  = 1 - (((((1.061405429 * t - 1.453152027) * t)
                   + 1.421413741) * t - 0.284496736) * t
                   + 0.254829592) * t * Math.exp(-x * x);
  return sign * y;
}

// scipy.stats.norm.cdf equivalent
export function normCdf(z) {
  return 0.5 * (1 + erf(z / Math.SQRT2));
}

/**
 * Port of standardize_audio_features() from FullHistory mood.py
 *
 * Input: array of { name, valence, energy, danceability }
 * Output: same array with additional { valence_cdf, energy_cdf, danceability_cdf }
 *
 * Python original:
 *   valence_zscores = stats.zscore(valence_array)
 *   valence_cdf     = stats.norm.cdf(valence_zscores)
 *   (repeated for energy and danceability)
 */
export function standardizeAudioFeatures(tracks) {
  const valences  = tracks.map(t => t.valence);
  const energies  = tracks.map(t => t.energy);
  const dances    = tracks.map(t => t.danceability);

  const vZ = zscore(valences);
  const eZ = zscore(energies);
  const dZ = zscore(dances);

  return tracks.map((t, i) => ({
    ...t,
    valence_cdf:      normCdf(vZ[i]),
    energy_cdf:       normCdf(eZ[i]),
    danceability_cdf: normCdf(dZ[i]),
  }));
}
