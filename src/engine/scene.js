/**
 * Demo scene: time-driven animation (no rAF dependency).
 * All motion is a pure function of t (seconds).
 */
export function createDemoScene() {
  return {
    /**
     * Draw one frame at exact time t into ctx (canvas already sized).
     * @param {CanvasRenderingContext2D} ctx
     * @param {number} t  absolute time in seconds
     * @param {number} duration total duration
     */
    draw(ctx, t, duration) {
      const w = ctx.canvas.width;
      const h = ctx.canvas.height;

      // Background gradient (subtle shift with time)
      const g = ctx.createLinearGradient(0, 0, w, h);
      const hue = (210 + t * 8) % 360;
      g.addColorStop(0, `hsl(${hue}, 55%, 12%)`);
      g.addColorStop(1, `hsl(${(hue + 40) % 360}, 45%, 8%)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      // Soft grid
      ctx.strokeStyle = "rgba(255,255,255,0.04)";
      ctx.lineWidth = 1;
      const step = Math.max(40, Math.floor(w / 24));
      for (let x = 0; x <= w; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y <= h; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // Orbiting orbs — positions from sin/cos of t (deterministic)
      const cx = w / 2;
      const cy = h / 2;
      const baseR = Math.min(w, h) * 0.22;

      for (let i = 0; i < 3; i++) {
        const phase = t * (0.7 + i * 0.25) + i * 2.1;
        const orbit = baseR * (0.9 + i * 0.35);
        const x = cx + Math.cos(phase) * orbit;
        const y = cy + Math.sin(phase * 0.85) * orbit * 0.65;
        const r = Math.min(w, h) * (0.04 + i * 0.018);

        const orb = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
        const oh = (hue + i * 50) % 360;
        orb.addColorStop(0, `hsla(${oh}, 80%, 70%, 0.95)`);
        orb.addColorStop(1, `hsla(${oh}, 70%, 40%, 0.15)`);
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = orb;
        ctx.fill();
      }

      // Center pulse ring
      const pulse = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 0.5);
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * (0.55 + pulse * 0.08), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,255,255,${0.15 + pulse * 0.2})`;
      ctx.lineWidth = Math.max(2, w * 0.002);
      ctx.stroke();

      // Title
      const titleSize = Math.max(28, Math.min(w, h) * 0.055);
      ctx.font = `600 ${titleSize}px -apple-system, "SF Pro Display", Inter, system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.fillText("HTRender", cx, cy - titleSize * 0.15);

      ctx.font = `400 ${titleSize * 0.38}px -apple-system, Inter, system-ui, sans-serif`;
      ctx.fillStyle = "rgba(255,255,255,0.45)";
      ctx.fillText("offline · frame-by-frame", cx, cy + titleSize * 0.55);

      // Progress bar at bottom of frame (visual only)
      const barW = w * 0.5;
      const barH = Math.max(3, h * 0.004);
      const barX = (w - barW) / 2;
      const barY = h * 0.92;
      const p = duration > 0 ? Math.min(1, t / duration) : 0;
      ctx.fillStyle = "rgba(255,255,255,0.12)";
      roundRect(ctx, barX, barY, barW, barH, barH / 2);
      ctx.fill();
      ctx.fillStyle = "rgba(10,132,255,0.9)";
      roundRect(ctx, barX, barY, barW * p, barH, barH / 2);
      ctx.fill();
    },
  };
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
