/** Format seconds → HH:MM:SS.ff (or MM:SS.ff) */
export function formatTimecode(seconds, { frames = false, fps = 30 } = {}) {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const frac = seconds - Math.floor(seconds);
  const ff = frames ? Math.floor(frac * fps) : Math.floor(frac * 100);
  const pad = (n, w = 2) => String(n).padStart(w, "0");
  if (h > 0) return `${pad(h)}:${pad(m)}:${pad(s)}.${pad(ff)}`;
  return `${pad(m)}:${pad(s)}.${pad(ff)}`;
}

/** Parse SRT-style time "HH:MM:SS,mmm" or "HH:MM:SS.mmm" → seconds */
export function parseSrtTime(str) {
  const cleaned = String(str).trim().replace(",", ".");
  const parts = cleaned.split(":");
  if (parts.length === 3) {
    const [h, m, s] = parts;
    return (+h) * 3600 + (+m) * 60 + parseFloat(s);
  }
  if (parts.length === 2) {
    const [m, s] = parts;
    return (+m) * 60 + parseFloat(s);
  }
  return parseFloat(cleaned) || 0;
}
