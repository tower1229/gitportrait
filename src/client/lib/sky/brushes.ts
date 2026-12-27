type Context = CanvasRenderingContext2D;
export function veil(
  c: Context,
  x: number,
  y: number,
  w: number,
  h: number,
  rgb: string,
  opacity: number,
  angle = 0,
) {
  if (opacity < 0.002) return;
  c.save();
  c.translate(x, y);
  if (angle) c.rotate(angle);
  c.scale(w, h);
  const light = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  light.addColorStop(0, "rgba(" + rgb + "," + opacity + ")");
  light.addColorStop(0.45, "rgba(" + rgb + "," + opacity * 0.39 + ")");
  light.addColorStop(1, "rgba(" + rgb + ",0)");
  c.fillStyle = light;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}
export function glint(
  c: Context,
  x: number,
  y: number,
  size: number,
  alpha: number,
  warm: boolean,
  arms = false,
) {
  if (alpha <= 0.014) return;
  const tone = warm ? "255,211,149" : "180,216,251";
  veil(c, x, y, size * 6, size * 6, tone, alpha * 0.43);
  c.save();
  c.globalAlpha = Math.min(1, alpha);
  c.fillStyle = warm ? "#ffecc6" : "#d4ebff";
  if (arms) {
    const r = size * 4.7,
      q = size * 0.78;
    c.globalAlpha *= 0.86;
    c.beginPath();
    c.moveTo(x, y - r * 1.34);
    c.bezierCurveTo(x + q * 0.45, y - q, x + q, y - q * 0.4, x + r, y);
    c.bezierCurveTo(x + q, y + q * 0.4, x + q * 0.45, y + q, x, y + r * 1.34);
    c.bezierCurveTo(x - q * 0.45, y + q, x - q, y + q * 0.4, x - r, y);
    c.bezierCurveTo(x - q, y - q * 0.4, x - q * 0.45, y - q, x, y - r * 1.34);
    c.fill();
    c.globalAlpha = Math.min(1, alpha);
  }
  c.beginPath();
  c.arc(x, y, size, 0, Math.PI * 2);
  c.fill();
  c.restore();
}
