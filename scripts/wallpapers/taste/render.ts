// Browser-only. No profile requests, avatar, captions, labels or external assets.
import { renderPoster } from "../../../src/client/lib/poster";
import { composition } from "../../../src/client/lib/poster/compose";
import { assessTitle, type ReframedPhoto } from "../refill/title-reframe";
// @ts-expect-error The local focus build exports this exact fixture without its network loop.
import { sample } from "../refill/render";

type Job = { id: string; move: boolean; method: string };

function draw(picture: HTMLImageElement, { move, method }: Job) {
  const { risk, conflict, mode, candidates } = assessTitle(picture, move, 0.5);
  const { plan } = composition(picture, move);
  let trialPhoto: ReframedPhoto | undefined;
  let selectedRisk = risk;
  if (method !== "original") {
    for (const candidate of candidates) {
      if (candidate.method !== method) continue;
      trialPhoto = candidate.photo;
      selectedRisk = candidate.risk;
      break;
    }
    if (!trialPhoto) throw Error("历史重排方案无法复现");
  }

  const canvas = Object.assign(document.createElement("canvas"), { trialPhoto });
  const thumb = document.createElement("canvas");
  thumb.width = 223;
  thumb.height = 286;
  const selectedMode = trialPhoto?.mode ?? mode;
  function render(width: number) {
    const result = renderPoster(canvas, { ...sample, picture, move }, width);
    if (result.mode !== selectedMode) throw Error("历史布局无法复现");
    return result.after;
  }
  try {
    const after = render(540);
    const ctx = thumb.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(canvas, 0, 0, thumb.width, thumb.height);
    const fullAfter = render(1800);
    const outputAfter = render(800);
    return {
      original: { mode, move, plan, risk, conflict },
      selected: { mode: selectedMode, method, risk: selectedRisk, after, fullAfter },
      outputAfter,
      thumbnail: thumb.toDataURL("image/jpeg", 0.92).split(",")[1],
      image: canvas.toDataURL("image/jpeg", 0.94).split(",")[1],
    };
  } finally {
    canvas.width = 0;
    thumb.width = 0;
  }
}

const status = document.querySelector("output")!;
async function run() {
  await document.fonts.ready;
  const queue = await fetch("queue");
  if (!queue.ok) throw Error("无法获取本地队列");
  const jobs: Job[] = await queue.json();
  for (const [i, job] of jobs.entries()) {
    status.textContent = "正在生成海报 " + (61 - jobs.length + i) + " / 60";
    const picture = new Image();
    picture.src = "photo/" + job.id;
    await picture.decode();
    const response = await fetch("report/" + job.id, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(draw(picture, job)),
    });
    if (!response.ok) throw Error("核验失败 " + job.id);
  }
  status.textContent = "60 张海报已核验并保存";
}
run().catch(error => { status.textContent = "未完成 · " + error.message; });
