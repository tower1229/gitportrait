import { type Context, POSTER_GRID, width, ink, gradient, serif } from "./canvas";
import type { Exposure } from "./analyze";
import { paintColophon } from "./colophon";
import type { PosterInput } from "./index";
import { type paintWords, weeklyHeights } from "./layout";

function withAlpha(color: string, alpha: number) {
  return color.includes("hsl(") && color.endsWith(")") && !color.includes("/")
    ? color.slice(0, -1) + " / " + alpha + ")"
    : color;
}

function pillarPath(
  c: Context,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  c.beginPath();
  if (typeof c.roundRect === "function" && r > 0) {
    c.roundRect(x, y, w, h, [r, r, 0, 0]);
  } else {
    c.rect(x, y, w, h);
  }
}

function wave(c: Context, y: number, a: Exposure, weeks: number[]) {
  const barW = 6.6;
  const glow = "hsl(" + a.hue + " 92% 72% / .46)";
  const scale = c.canvas.width / width;
  c.save();
  c.translate(320, y);

  // Glass plinth baseline beam + subtle specular top hairline
  const beam = c.createLinearGradient(-275, 0, 275, 0);
  ["#ffffff00", a.accent, a.accent, a.accent, "#ffffff00"].forEach((col, i) =>
    beam.addColorStop(i / 4, col),
  );
  c.globalAlpha = 0.72;
  c.fillStyle = beam;
  c.fillRect(-275, -0.45, 550, 0.9);
  const plinthEdge = c.createLinearGradient(-275, 0, 275, 0);
  [
    "rgba(255,252,246,0)",
    "rgba(255,252,246,0.62)",
    "rgba(255,252,246,0.78)",
    "rgba(255,252,246,0.62)",
    "rgba(255,252,246,0)",
  ].forEach((col, i) => plinthEdge.addColorStop(i / 4, col));
  c.globalAlpha = 0.44;
  c.fillStyle = plinthEdge;
  c.fillRect(-275, -0.55, 550, 0.45);
  c.globalAlpha = 1;

  for (const reflection of [true, false]) {
    c.save();
    if (reflection) {
      c.scale(1, -1.2);
      c.globalAlpha = 0.31;
    }
    weeks.forEach((value, i) => {
      if (!value) return;
      const cx = (i - 25.5) * 10.1;
      const left = cx - barW / 2;
      const h = Math.max(3.2, value * 1.23);
      const r = Math.min(1.1, h * 0.25);

      if (reflection) {
        c.save();
        c.shadowColor = "hsl(" + a.hue + " 92% 72% / .34)";
        c.shadowBlur = 6 * scale;
        c.fillStyle = gradient(
          c,
          [
            [0, withAlpha(a.accent, 0.7)],
            [0.64, withAlpha(a.accent, 0.2)],
            [1, "rgba(255, 255, 255, 0)"],
          ],
          0,
          -h,
        );
        pillarPath(c, left, -h, barW, h, r);
        c.fill();
        c.shadowBlur = 0;
        c.strokeStyle = gradient(
          c,
          [
            [0, "rgba(255, 250, 242, 0.42)"],
            [0.7, "rgba(255, 250, 242, 0.1)"],
            [1, "rgba(255, 255, 255, 0)"],
          ],
          0,
          -h,
        );
        c.lineWidth = 0.6;
        const inset = 0.3;
        pillarPath(
          c,
          left + inset,
          -h + inset,
          barW - inset * 2,
          Math.max(1, h - inset),
          Math.max(0, r - inset),
        );
        c.stroke();
        c.restore();
        return;
      }

      // 1. Balanced translucent glass body with luminous ambient glow
      c.save();
      c.shadowColor = glow;
      c.shadowBlur = 5 * scale;
      c.fillStyle = gradient(
        c,
        [
          [0, withAlpha(a.accent, 0.38)],
          [0.44, withAlpha(a.accent, 0.66)],
          [0.84, withAlpha(a.accent, 0.84)],
          [1, "rgba(255, 252, 246, 0.94)"],
        ],
        0,
        -h,
      );
      pillarPath(c, left, -h, barW, h, r);
      c.fill();
      c.restore();

      // 2. Clipped subtle inner glow core, prism refraction, diagonal sheen, and flat-top mirror edge
      c.save();
      pillarPath(c, left, -h, barW, h, r);
      c.clip();

      // Restrained center light core (keeps glass color & translucency crisp)
      c.save();
      c.globalCompositeOperation = "screen";
      const coreH = c.createLinearGradient(left, 0, left + barW, 0);
      coreH.addColorStop(0, "rgba(255, 252, 244, 0)");
      coreH.addColorStop(0.32, "rgba(255, 252, 244, 0.14)");
      coreH.addColorStop(0.5, "rgba(255, 253, 248, 0.24)");
      coreH.addColorStop(0.68, "rgba(255, 252, 244, 0.14)");
      coreH.addColorStop(1, "rgba(255, 252, 244, 0)");
      c.fillStyle = coreH;
      c.fillRect(left, -h, barW, h);
      c.restore();

      const prism = c.createLinearGradient(left, 0, left + barW, 0);
      prism.addColorStop(0, "rgba(255, 253, 248, 0.52)");
      prism.addColorStop(0.24, "rgba(255, 253, 248, 0.16)");
      prism.addColorStop(0.56, "rgba(255, 255, 255, 0)");
      prism.addColorStop(0.84, "rgba(18, 24, 38, 0.06)");
      prism.addColorStop(1, "rgba(12, 16, 28, 0.17)");
      c.fillStyle = prism;
      c.fillRect(left, -h, barW, h);

      const sheen = c.createLinearGradient(left, -h, left + barW, -h * 0.2);
      sheen.addColorStop(0, "rgba(255, 253, 248, 0.34)");
      sheen.addColorStop(0.4, "rgba(255, 253, 248, 0.08)");
      sheen.addColorStop(0.55, "rgba(255, 255, 255, 0)");
      c.fillStyle = sheen;
      c.fillRect(left, -h, barW, h);

      c.fillStyle = "rgba(255, 251, 244, 0.86)";
      c.fillRect(left + r * 0.4, -h, barW - r * 0.8, Math.min(1.05, h * 0.22));
      c.restore();

      // 3. Crisp inner glass contour stroke
      c.save();
      const inset = 0.375;
      c.lineWidth = 0.75;
      c.strokeStyle = gradient(
        c,
        [
          [0, "rgba(255, 250, 242, 0.24)"],
          [0.52, withAlpha(a.accent, 0.8)],
          [1, "rgba(255, 251, 244, 0.92)"],
        ],
        0,
        -h,
      );
      pillarPath(
        c,
        left + inset,
        -h + inset,
        barW - inset * 2,
        Math.max(1, h - inset),
        Math.max(0, r - inset),
      );
      c.stroke();
      c.restore();
    });
    c.restore();
  }
  c.restore();
}

function projectorLamp(ctx: Context) {
  const s = 13.5 / 25;
  ctx.save();
  ctx.translate(320, 31);
  ctx.scale(s, s);
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;

  // Outer 4-segment projector lamp bezel
  ctx.lineWidth = 4.2;
  ctx.lineCap = "butt";
  for (let i = 0; i < 4; i++) {
    const a0 = i * (Math.PI / 2) + 0.24;
    const a1 = (i + 1) * (Math.PI / 2) - 0.24;
    ctx.beginPath();
    ctx.arc(0, 0, 21.5, a0, a1);
    ctx.stroke();
  }

  // Inner concentric Fresnel ring
  ctx.lineWidth = 1.9;
  ctx.globalAlpha = 0.78;
  for (let i = 0; i < 4; i++) {
    const a0 = i * (Math.PI / 2) + 0.34;
    const a1 = (i + 1) * (Math.PI / 2) - 0.34;
    ctx.beginPath();
    ctx.arc(0, 0, 14, a0, a1);
    ctx.stroke();
  }

  // Penetrating anamorphic cinema starlight & lamp core
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.moveTo(0, -21);
  ctx.quadraticCurveTo(0, 0, 24.5, 0);
  ctx.quadraticCurveTo(0, 0, 0, 21);
  ctx.quadraticCurveTo(0, 0, -24.5, 0);
  ctx.quadraticCurveTo(0, 0, 0, -21);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, 0, 4.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function details(
  ctx: Context,
  input: PosterInput,
  exposure: Exposure,
  { initial, avatarX, divider, dividerEnd, y }: ReturnType<typeof paintWords>,
) {
  const low = exposure.mode === 3;
  const radius = POSTER_GRID.avatarRadius;
  projectorLamp(ctx);
  ctx.save();
  ctx.beginPath();
  ctx.arc(avatarX, y, radius, 0, Math.PI * 2);
  ctx.clip();
  const { avatar } = input;
  if (avatar && avatar.naturalWidth && avatar.naturalHeight) {
    const size = Math.min(avatar.naturalWidth, avatar.naturalHeight);
    ctx.drawImage(
      avatar,
      (avatar.naturalWidth - size) / 2,
      (avatar.naturalHeight - size) / 2,
      size,
      size,
      avatarX - radius,
      y - radius,
      radius * 2,
      radius * 2,
    );
  } else {
    ctx.fillStyle = exposure.surface;
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.font = "bold 34px " + serif;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(initial, avatarX, y, 56);
  }
  ctx.restore();
  ctx.strokeStyle = "#fff4df80";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = "#fff4df80";
  ctx.fillRect(divider, y, dividerEnd - divider, 1);
  const metricDiv = low
    ? POSTER_GRID.metricDivider.low
    : POSTER_GRID.metricDivider.normal;
  for (let i = 0; i < 3; i++) {
    ctx.fillRect(183.5 + i * 137, metricDiv.y, 0.9, metricDiv.h);
  }
  wave(
    ctx,
    low ? POSTER_GRID.waveBaselineY.low : POSTER_GRID.waveBaselineY.normal,
    exposure,
    weeklyHeights(input.profile.calendarWeeks),
  );
  paintColophon(ctx, input, exposure);
}
