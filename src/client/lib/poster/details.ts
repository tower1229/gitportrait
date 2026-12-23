import { type Context, width, ink, gradient, serif } from "./canvas";
import type { Exposure } from "./analyze";
import type { PosterInput } from "./index";
import { type paintWords, weeklyHeights } from "./layout";

function wave(c: Context, y: number, a: Exposure, weeks: number[]) {
  const glow = "hsl(" + a.hue + " 90% 68% / .38)";
  c.save();
  c.translate(320, y);
  const beam = c.createLinearGradient(-275, 0, 275, 0);
  ["#ffffff00", a.accent, a.accent, a.accent, "#ffffff00"].forEach((col, i) =>
    beam.addColorStop(i / 4, col),
  );
  c.globalAlpha = 0.68;
  c.fillStyle = beam;
  c.fillRect(-275, -0.45, 550, 0.9);
  c.globalAlpha = 1;
  for (const reflection of [true, false]) {
    c.save();
    if (reflection) {
      c.scale(1, -1.32);
      c.globalAlpha = 0.33;
    }
    c.shadowColor = glow;
    c.shadowBlur = ((reflection ? 7 : 3) * c.canvas.width) / width;
    weeks.forEach((value, i) => {
      if (!value) return;
      const x = (i - 25.5) * 10.1,
        h = value * 1.23;
      const tip = reflection
        ? gradient(
            c,
            [
              [0, a.accent],
              [1, "#ffffff00"],
            ],
            0,
            -h,
          )
        : gradient(
            c,
            [
              [0, glow],
              [0.28, a.accent],
              [0.86, a.accent],
              [1, ink],
            ],
            0,
            -h,
          );
      c.fillStyle = tip;
      c.beginPath();
      c.moveTo(x - 3.3, 0);
      c.quadraticCurveTo(x - 3.2, -h * 0.92, x - 0.6, -h);
      c.quadraticCurveTo(x + 3.2, -h * 0.95, x + 3.2, 0);
      c.closePath();
      c.fill();
      if (!reflection) {
        c.fillStyle = "#ffffee88";
        c.fillRect(x - 0.7, -h * 0.88, 1.25, h * 0.86);
      }
    });
    c.restore();
  }
  c.restore();
}

function aperture(ctx: Context) {
  ctx.save();
  ctx.translate(320, 31);
  ctx.lineWidth = 2;
  ctx.strokeStyle = ink;
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  for (let blade = 0; blade < 6; blade++) {
    ctx.moveTo(-2.77, -4.8);
    ctx.lineTo(11, -4.8);
    ctx.rotate(Math.PI / 3);
  }
  ctx.stroke();
  ctx.restore();
}

export function details(
  ctx: Context,
  input: PosterInput,
  exposure: Exposure,
  { initial, avatarX, divider, dividerEnd, y }: ReturnType<typeof paintWords>,
) {
  const low = exposure.mode === 3;
  aperture(ctx);
  ctx.save();
  ctx.beginPath();
  ctx.arc(avatarX, y, 35, 0, Math.PI * 2);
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
      avatarX - 35,
      y - 35,
      70,
      70,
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
  for (let i = 0; i < 3; i++) {
    ctx.fillRect(183.5 + i * 137, low ? 712 : 702, 0.9, 53);
  }
  wave(
    ctx,
    low ? 657 : 636,
    exposure,
    weeklyHeights(input.profile.calendarWeeks),
  );
}
