// Browser-only entry. No profile fetch, avatar request or third-party assets.
import { renderPoster, type PosterInput } from "../../../src/client/lib/poster";
import { composition } from "../../../src/client/lib/poster/compose";

const metrics: PosterInput["metrics"] = [
  "totalStars", "accountYears", "followers", "totalForks",
];
const sample = {
  metrics,
  avatar: null,
  soul: {
    tagline: "所有旅程都从这里借道，而它从不启程。",
    archetypeTitle: "分叉之城的坐标",
    palette: "noir",
  },
  profile: {
    identity: { name: "The Octocat", login: "octocat" },
    stats: { influenceArchetypeZh: "分叉之城的坐标" },
    prideMetrics: metrics.map((key, i) => ({
      key,
      labelZh: ["累计星标", "GitHub 码龄", "关注者", "累计派生"][i],
      displayValue: ["2.2万", "15.9年", "2.6万", "17.2万"][i],
    })),
    calendarWeeks: Array.from({ length: 53 }, (_, i) => ({
      total: Math.floor(50 * (1 + Math.sin(i * 0.5))),
    })),
  },
} as Omit<PosterInput, "picture" | "move">;

export type Render = {
  move: boolean;
  plan: ReturnType<typeof composition>["plan"];
  mode: number;
  after: [number, number] | null;
  fullAfter: [number, number] | null;
  drawMs: number;
};

function draw(picture: HTMLImageElement) {
  const start = performance.now();
  const base = composition(picture, false);
  const next = composition(picture, true);
  // chooseFrame already requires a material gain. Avoid a busier title zone
  // or switching to a heavier layout for the sake of moving the subject.
  const move = !!next.plan && next.mode <= base.mode && next.blur <= base.blur + 0.15;
  const { plan, mode } = move ? next : base;
  const canvas = document.createElement("canvas");
  const thumb = document.createElement("canvas");
  thumb.width = 223;
  thumb.height = 286;
  function render(width: number) {
    try {
      return renderPoster(canvas, { ...sample, picture, move }, width).after;
    } catch (error) {
      // Keep the failed slot in the sheet. Never substitute another photo.
      if (error instanceof Error && error.message === "海报文字对比度不足") return null;
      throw error;
    }
  }
  const after = render(540);
  const ctx = thumb.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(canvas, 0, 0, thumb.width, thumb.height);
  const fullAfter = render(1800);
  canvas.width = 0;
  const row: Render = { move, plan, mode, after, fullAfter, drawMs: performance.now() - start };
  return { ...row, jpeg: thumb.toDataURL("image/jpeg", 0.92).split(",")[1] };
}

const status = document.querySelector("output")!;
async function run() {
  await document.fonts.ready;
  const todo: number[] = await (await fetch("queue")).json();
  for (const [i, index] of todo.entries()) {
    status.textContent = "正在生成匿名样图 " + (33 - todo.length + i) + " / 32";
    const image = new Image();
    image.src = "photo/" + index;
    await image.decode();
    const response = await fetch("report/" + index, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(draw(image)),
    });
    if (!response.ok) throw Error("记录失败 " + response.status);
  }
  status.textContent = "32 张样图已保存，请在本地查看 blind.jpg";
}
run().catch(error => { status.textContent = "未完成 · " + error.message; });
