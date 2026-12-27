import { type Context, gradient, serif } from "../poster/canvas";
import { encodeQr } from "../poster/qr";
import { format, pad } from "./calendar";
import type { AnnualStory } from "./story";

const scale = 3;
const paper = "#fff8eb";
const muted = "#bfced8";
const sans = '"PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
const mono = 'Consolas, "SFMono-Regular", monospace';
const title = "Georgia, " + serif;

function write(ctx: Context, text: string, x: number, y: number, font: string, color = paper,
  align: CanvasTextAlign = "left", width = 342) {
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.font = font;
  ctx.fillText(text, x, y, width);
}

function photograph(ctx: Context, story: AnnualStory, image: HTMLImageElement | null) {
  ctx.fillStyle = story.background;
  ctx.fillRect(0, 0, 390, 844);
  if (!image) return;
  const single = story.feature.kind === "single";
  const factor = Math.max(390 / image.naturalWidth, 372 / image.naturalHeight) * (single ? 1.37 : 1);
  const w = image.naturalWidth * factor, h = image.naturalHeight * factor;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, 390, 372);
  ctx.clip();
  if (single || story.feature.kind === "empty") ctx.filter = "saturate(.3) sepia(.3)";
  ctx.drawImage(image, (390 - w) * (single ? .76 : story.photo.x / 100), (372 - h) / 2, w, h);
  ctx.restore();
  ctx.fillStyle = gradient(ctx, [[0, "#090c18a8"], [.51, "#090c1828"], [1, story.background]], 0, 372);
  ctx.fillRect(0, 0, 390, 372);
}

function identity(ctx: Context, story: AnnualStory, mark: HTMLImageElement | null) {
  const { snapshot, calendar, accent, headline, deck } = story;
  const sample = story.feature.kind === "streak" && snapshot.nightSample;
  const shift = sample ? 22 : 0;
  if (mark) ctx.drawImage(mark, 22, 21, 27, 27);
  write(ctx, "GitPortrait", mark ? 57 : 24, 40, "bold 16px Georgia");
  write(ctx, snapshot.year + "\u3000/\u3000年度留影", 366, 39, `12px ${mono}`, paper, "right");
  ctx.save();
  ctx.shadowColor = "#060a17cc";
  ctx.shadowBlur = 12 * scale;
  write(ctx, "@" + snapshot.login, 24, 105, "italic 21px Georgia");
  write(ctx, story.title, 23, 166, `600 49px ${title}`);
  ctx.restore();
  ctx.font = `600 17px ${title}`;
  const caption = Math.min(225, ctx.measureText(deck).width);
  const limit = 332 - caption;
  write(ctx, headline, 24, 356 - shift, "italic 58px Georgia", accent, "left", limit);
  const offset = Math.min(limit, ctx.measureText(headline).width);
  write(ctx, deck, 34 + offset, 353 - shift, `600 17px ${title}`, paper, "left", caption);
  write(ctx, story.highlight, 24, 390 - shift, `13px ${sans}`, "#d7e1df");
  if (sample) {
    const note = `抽样 ${sample.sampled} 次公开提交，${sample.commits} 次写在 ${sample.nights} 个夜晚。`;
    write(ctx, note, 24, 391, `13px ${sans}`, "#d7e1df");
  }
  ctx.fillStyle = "#f6f5f02f";
  ctx.fillRect(24, 413, 342, 1);
  if (story.reviewOnly) {
    write(ctx, "参与评审的公开 PR", 24, 449, `14px ${sans}`);
    write(ctx, snapshot.reviewMonths ? "按 PR 创建月份" : "按 PR 创建年份", 366, 449, `13px ${sans}`, muted, "right");
    return;
  }
  write(ctx, "贡献日历", 24, 449, `14px ${sans}`);
  if (calendar.active) {
    write(ctx, `${format(calendar.total)} 次贡献\u3000·\u3000${calendar.active} 天`, 366, 449, `13px ${sans}`, muted, "right", 250);
  }
}

function lightChart(ctx: Context, { tags, calendar, accent, cool }: AnnualStory) {
  const step = 342 / calendar.bars.length;
  ctx.save();
  ctx.translate(24, 0);
  calendar.bars.forEach((bar, i) => {
    const h = bar * 87;
    const ink = tags.some(t => t.day.column === i) ? accent : cool;
    ctx.fillStyle = h ? gradient(ctx, [[0, ink], [1, ink + "60"]], 655 - h, 655) : "#ffffff33";
    ctx.fillRect(i * step + .75, 655 - h, step - 1.5, h || 1);
  });
  for (const tag of tags) {
    const x = tag.x * 342, a = tag.anchor * 342;
    const y = 655 - calendar.bars[tag.day.column] * 87;
    write(ctx, tag.day.date, a, 504, "italic 21px Georgia", accent, "center");
    write(ctx, tag.label, a, 525, `12px ${sans}`, paper, "center", 108);
    ctx.strokeStyle = accent + "bf";
    ctx.beginPath();
    ctx.moveTo(a, 535);
    ctx.bezierCurveTo(a, 551, x, 544, x, 563);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
  }
  for (let i = 0; i < 12; i++) {
    write(ctx, pad(i + 1), (i + .5) * 342 / 12, 679, `12px ${mono}`, muted, "center");
  }
  ctx.restore();
}

function reviewChart(ctx: Context, { snapshot, accent, cool, calendar }: AnnualStory) {
  const counts = snapshot.reviewMonths;
  if (!counts) {
    write(ctx, `${snapshot.year} 年，别人发起的公开 PR 里`, 195, 550, `15px ${sans}`, muted, "center");
    write(ctx, `有 ${format(snapshot.reviewed)} 个，留下了我的评审。`, 195, 595, `600 20px ${title}`, accent, "center");
    return;
  }
  const peak = Math.max(...counts);
  const step = 342 / 12;
  counts.forEach((count, index) => {
    const x = 24 + (index + .5) * step;
    if (count) {
      const h = 146 * Math.sqrt(count / peak);
      const ink = count === peak ? accent : cool;
      ctx.fillStyle = gradient(ctx, [[0, ink], [1, ink + "30"]], 646 - h, 646);
      ctx.fillRect(x - 6, 646 - h, 12, h);
      write(ctx, format(count), x, 635 - h, `12px ${mono}`, ink, "center", step - 2);
    }
    write(ctx, pad(index + 1), x, 671, `12px ${mono}`, index > calendar.cutoff.month ? "#65707d" : muted, "center");
  });
}

function closeUp(ctx: Context, { calendar, accent, cool, chapter }: AnnualStory) {
  const { events, month, peak } = calendar;
  if (!events.length) {
    write(ctx, "这一年还没有公开贡献记录。", 195, 585, `16px ${title}`, muted, "center");
    return;
  }
  if (events.length === 1) {
    write(ctx, chapter, 24, 505, `600 16px ${title}`);
    write(ctx, peak.date, 366, 505, "italic 20px Georgia", accent, "right");
    month.forEach(({ day, count }, i) => {
      const x = 24 + i % 10 * 34.6, y = 519 + Math.floor(i / 10) * 38;
      ctx.fillStyle = count ? accent : cool + "15";
      ctx.fillRect(x, y, 30.5, 34);
      write(ctx, pad(day), x + 15, y + 22, `14px ${mono}`, count ? "#081420" : muted, "center");
    });
    return;
  }
  const samples = events.length <= 6 ? events : [...events.slice(0, 5), events[events.length - 1]];
  samples.forEach((day, i) => {
    const x = 24 + (i + .5) * 342 / samples.length, h = Math.sqrt(day.count / peak.count) * 76 + 6;
    write(ctx, format(day.count) + " 次", x, 599 - h, `14px ${sans}`, accent, "center", 54);
    ctx.fillStyle = gradient(ctx, [[0, accent], [1, cool + "20"]], 615 - h, 615);
    ctx.fillRect(x - 9, 615 - h, 18, h);
    write(ctx, day.date, x, 641, "italic 17px Georgia", paper, "center");
    write(ctx, day.week, x, 665, `12px ${sans}`, muted, "center");
  });
}

// Use whole device pixels and at least four blank modules on every edge, even with a long origin.
export function printQr(ctx: Context, url: string) {
  const { size, modules } = encodeQr(url);
  const edge = 96 * scale;
  const unit = Math.floor(edge / (size + 8));
  const start = Math.floor((edge - unit * size) / 2);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 270 * scale, 725 * scale);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, edge, edge);
  ctx.fillStyle = "#081323";
  modules.forEach((dark, i) => {
    if (dark) ctx.fillRect(start + i % size * unit, start + Math.floor(i / size) * unit, unit, unit);
  });
  ctx.restore();
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const image = new Image();
    const timer = setTimeout(() => resolve(null), 5000);
    image.onload = () => { clearTimeout(timer); resolve(image); };
    image.onerror = () => { clearTimeout(timer); resolve(null); };
    image.src = url;
  });
}

export async function annualPoster(story: AnnualStory, url: string, signal: AbortSignal): Promise<Blob> {
  const [image, mark] = await Promise.all([loadImage(story.photo.url), loadImage("/favicon/favicon.svg")]);
  // A reader may dismiss the preview while the artwork is decoding. Skip the large canvas in that case.
  signal.throwIfAborted();
  const canvas = document.createElement("canvas");
  canvas.width = 390 * scale;
  canvas.height = 844 * scale;
  try {
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Canvas unavailable");
    ctx.scale(scale, scale);
    photograph(ctx, story, image);
    identity(ctx, story, mark);
    if (story.reviewOnly) reviewChart(ctx, story);
    else if (story.showTime) lightChart(ctx, story);
    else closeUp(ctx, story);
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = "#ffecd842";
    ctx.beginPath();
    ctx.moveTo(24, 705);
    ctx.lineTo(366, 705);
    ctx.stroke();
    write(ctx, "扫码，放映这一年", 24, 754, `600 18px ${title}`);
    write(ctx, `有效至 ${story.snapshot.year + 1}.11.30（北京时间）`, 24, 784, `13px ${sans}`, story.accent, "left", 232);
    write(ctx, "GitHub 公开记录\u3000·\u3000截至 " + story.calendar.cutoff.cn, 24, 811, `12px ${sans}`, muted);
    printQr(ctx, url);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Poster export failed")), "image/png");
    });
  } finally {
    canvas.width = canvas.height = 0;
  }
}
