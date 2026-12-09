import { parseSrtTime } from "../utils/time.js";

/**
 * Parse SRT or simple VTT into [{ start, end, text }]
 */
export function parseSubtitles(raw) {
  if (!raw || !String(raw).trim()) return [];

  const text = String(raw)
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");

  // Strip WEBVTT header if present
  const body = text.replace(/^WEBVTT[^\n]*\n+/, "");

  const blocks = body.split(/\n\n+/).map((b) => b.trim()).filter(Boolean);
  const cues = [];

  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) continue;

    let timeLine = lines[0];
    let textStart = 1;

    // Optional numeric index (SRT)
    if (/^\d+$/.test(lines[0]) && lines.length >= 3) {
      timeLine = lines[1];
      textStart = 2;
    }

    const m = timeLine.match(
      /(\d{1,2}:\d{2}:\d{2}[.,]\d{1,3}|\d{1,2}:\d{2}[.,]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[.,]\d{1,3}|\d{1,2}:\d{2}[.,]\d{1,3})/
    );
    if (!m) continue;

    const start = parseSrtTime(m[1]);
    const end = parseSrtTime(m[2]);
    const cueText = lines.slice(textStart).join("\n").replace(/<[^>]+>/g, "");

    if (end > start && cueText) {
      cues.push({ start, end, text: cueText });
    }
  }

  cues.sort((a, b) => a.start - b.start);
  return cues;
}

/**
 * Active cue(s) at exact time t
 */
export function cuesAt(cues, t) {
  return cues.filter((c) => t >= c.start && t < c.end);
}

/**
 * Draw subtitle overlay onto 2D context at time t
 */
export function drawSubtitles(ctx, cues, t, opts = {}) {
  const active = cuesAt(cues, t);
  if (!active.length) return;

  const {
    fontSize = 36,
    position = "bottom", // top | center | bottom
    fontFamily = '-apple-system, "SF Pro Display", Inter, system-ui, sans-serif',
    color = "#ffffff",
    outline = "rgba(0,0,0,0.85)",
    maxWidthRatio = 0.86,
  } = opts;

  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const maxW = w * maxWidthRatio;

  ctx.save();
  ctx.font = `600 ${fontSize}px ${fontFamily}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.miterLimit = 2;

  const lines = active.flatMap((c) => c.text.split("\n"));
  const lineHeight = fontSize * 1.25;
  const blockH = lines.length * lineHeight;
  const padY = fontSize * 0.35;
  const padX = fontSize * 0.55;

  let yCenter;
  if (position === "top") yCenter = h * 0.12 + blockH / 2;
  else if (position === "center") yCenter = h * 0.5;
  else yCenter = h * 0.88 - blockH / 2;

  // Measure max line width for backdrop
  let maxLineW = 0;
  for (const line of lines) {
    maxLineW = Math.max(maxLineW, ctx.measureText(line).width);
  }
  const boxW = Math.min(maxLineW + padX * 2, maxW + padX * 2);
  const boxH = blockH + padY * 2;
  const boxX = (w - boxW) / 2;
  const boxY = yCenter - boxH / 2;

  // Soft backdrop
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  roundRect(ctx, boxX, boxY, boxW, boxH, 8);
  ctx.fill();

  // Text with outline
  lines.forEach((line, i) => {
    const y = yCenter - blockH / 2 + lineHeight * (i + 0.5);
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(2, fontSize * 0.08);
    ctx.strokeText(line, w / 2, y, maxW);
    ctx.fillStyle = color;
    ctx.fillText(line, w / 2, y, maxW);
  });

  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
