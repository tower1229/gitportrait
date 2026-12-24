/* global document, fetch, location, AbortSignal */
"use strict";

const byId = id => document.getElementById(id);
const stages = {
  s: { name: "单张评分", unit: "张", grades: { A: "精品", B: "可用", C: "差图" } },
  c: { name: "左右对比", unit: "组", grades: { L: "左边更好", T: "差不多", R: "右边更好" } },
};
const choices = document.querySelectorAll(".choices button");
const downloads = document.querySelectorAll("a[download]");
const controls = document.querySelectorAll("#work button, #browse, #review");
const overview = byId("overview");
const large = byId("large");
const statusText = document.querySelector("#save-state span");
const trail = [];
let state;
let locked = true;

const stageIds = stage => state.ids.filter(id => id.startsWith(stage));
const count = (stage, grade) => stageIds(stage).filter(id => state.ratings[id] === grade).length;
const complete = () => state.ids.every(id => state.ratings[id]);
const imagePaths = id => id.startsWith("s")
  ? [`/images/${id}.jpg`]
  : [`/images/${id}-L.jpg`, `/images/${id}-R.jpg`];

function lock(value, status) {
  locked = value;
  statusText.textContent = status;
  for (const button of controls) button.disabled = value;
  if (!value) byId("back").disabled = !trail.length && state.cursor === state.ids[0];
  for (const link of downloads) {
    link.setAttribute("aria-disabled", String(value));
    if (value) link.removeAttribute("href");
    else link.href = "/export.json";
  }
  byId("alert").hidden = true;
  byId("retry").onclick = null;
}

function failure(message, retry, conflict = false) {
  lock(true, conflict ? "进度冲突" : "需要重试");
  byId("message").textContent = message;
  byId("retry").textContent = conflict ? "重新载入" : "重试";
  byId("retry").onclick = retry;
  byId("alert").hidden = false;
}

function showFinish() {
  byId("work").hidden = true;
  byId("finish").hidden = false;
  const summary = byId("summary");
  summary.replaceChildren();
  for (const [stage, { name, grades }] of Object.entries(stages)) {
    const section = document.createElement("section");
    const heading = document.createElement("h2");
    heading.textContent = name;
    section.append(heading);
    for (const [grade, label] of Object.entries(grades)) {
      const item = document.createElement("span");
      const number = document.createElement("strong");
      number.textContent = count(stage, grade);
      item.append(number, label);
      section.append(item);
    }
    summary.append(section);
  }
  lock(false, "已保存");
}

async function showPoster() {
  lock(true, "正在载入");
  const { cursor, ratings } = state;
  const stage = cursor[0];
  const pair = stage === "c";
  const { name, unit } = stages[stage];
  const total = stageIds(stage).length;
  const done = total - count(stage);
  byId("stage").textContent = `${pair ? "第二" : "第一"}阶段 · ${name}`;
  byId("number").textContent = cursor.slice(1);
  byId("total").textContent = total;
  byId("progress").max = total;
  byId("progress").value = done;
  byId("progress-text").textContent = `已评 ${done} ${unit}`;
  byId("question").textContent = pair ? "哪张海报更好？" : "这张海报给你的感觉如何？";
  document.querySelector("#back span").textContent = `上一${unit}`;
  document.querySelector("#skip span").textContent = ratings[cursor] ? `下一${unit}` : "稍后再评";
  byId("results").hidden = !complete();
  byId("finish").hidden = true;
  byId("work").hidden = false;
  byId("work").classList.toggle("compare", pair);
  byId("poster").hidden = pair;
  byId("pair").hidden = !pair;
  byId("single-choices").hidden = pair;
  byId("pair-choices").hidden = !pair;
  for (const button of choices) {
    button.setAttribute("aria-pressed", String(ratings[cursor] === button.dataset.grade));
  }

  // Reveal the two views together, even if one of them loads much faster.
  const frame = byId(pair ? "pair" : "poster");
  frame.setAttribute("aria-busy", "true");
  const images = frame.querySelectorAll("img");
  try {
    await Promise.all(imagePaths(cursor).map((path, i) => {
      images[i].src = path;
      return images[i].decode();
    }));
  } catch {
    failure("海报加载失败，请检查本机服务后重试。", showPoster);
    return;
  }
  frame.setAttribute("aria-busy", "false");
  lock(false, state.revision ? "已保存" : "本机自动保存");
}

// Navigation and ratings use the same revision check. Only a successful
// response can change the displayed cursor or the committed grades.
async function sync(input, review = false, back = false) {
  lock(true, input ? "正在保存" : "正在载入");
  try {
    const response = await fetch("/state", {
      signal: AbortSignal.timeout(10000),
      method: input ? "POST" : "GET",
      headers: input ? { "Content-Type": "application/json" } : {},
      body: input ? JSON.stringify(input) : undefined,
    });
    if (response.status === 409) {
      failure("进度或样本已变化，未覆盖已有评分。请重新载入最新进度。", () => location.reload(), true);
      return;
    }
    if (!response.ok) throw new Error("Failed to sync");
    const saved = await response.json();
    if (back) trail.pop();
    else if (state && saved.cursor !== state.cursor) trail.push(state.cursor);
    state = saved;
  } catch {
    failure(input ? "未能确认保存，请检查本机服务后重试。" : "无法读取进度，请检查本机服务后重试。",
      () => sync(input, review, back));
    return;
  }
  if (!review && complete()) showFinish();
  else await showPoster();
}

function navigate(cursor, back = false) {
  if (locked) return;
  const { dataset, revision, ratings } = state;
  sync({ dataset, revision, ratings, cursor }, true, back);
}

// Wrap within a stage to revisit skipped posters before unlocking comparisons.
function nextUnrated(ratings) {
  const ids = stageIds(state.cursor[0]);
  const start = ids.indexOf(state.cursor) + 1;
  return [...ids.slice(start), ...ids.slice(0, start)].find(id => !ratings[id])
    ?? state.ids.find(id => !ratings[id]);
}

function step(offset) {
  if (locked) return;
  const { ids, cursor, ratings } = state;
  if (offset < 0) {
    if (!byId("back").disabled) navigate(trail.at(-1) ?? ids[ids.indexOf(cursor) - 1], true);
    return;
  }
  if (!ratings[cursor]) {
    const next = nextUnrated(ratings);
    if (next !== cursor) return navigate(next);
  }
  const available = cursor.startsWith("c") || count("s") ? stageIds(cursor[0]) : ids;
  navigate(available[(available.indexOf(cursor) + 1) % available.length]);
}

function rate(grade) {
  if (locked) return;
  const { dataset, revision, cursor } = state;
  const ratings = { ...state.ratings, [cursor]: grade };
  sync({ dataset, revision, ratings, cursor: nextUnrated(ratings) ?? cursor });
}

function showTiles(stage, filter) {
  const tiles = byId("tiles");
  tiles.classList.toggle("compare", stage === "c");
  tiles.replaceChildren();
  for (const id of stageIds(stage)) {
    const grade = state.ratings[id];
    if (filter !== "all" && filter !== (grade ?? "unrated")) continue;
    const tile = document.createElement("button");
    tile.setAttribute("aria-current", String(id === state.cursor));
    for (const src of imagePaths(id)) {
      const image = document.createElement("img");
      image.alt = "";
      image.loading = "lazy";
      image.src = src;
      tile.append(image);
    }
    const number = document.createElement("span");
    number.textContent = id.slice(1);
    tile.append(number);
    if (grade) {
      const badge = document.createElement("b");
      badge.dataset.grade = grade;
      badge.textContent = stages[stage].grades[grade];
      tile.append(badge);
    }
    tile.onclick = () => {
      overview.close();
      navigate(id);
    };
    tiles.append(tile);
  }
  tiles.scrollTop = 0;
}

function showStage(stage) {
  for (const button of byId("stages").children) {
    button.setAttribute("aria-pressed", String(button.dataset.stage === stage));
  }
  const filters = byId("filters");
  filters.replaceChildren();
  const labels = { all: "全部", unrated: "未评", ...stages[stage].grades };
  for (const [filter, label] of Object.entries(labels)) {
    const button = document.createElement("button");
    const total = filter === "all" ? stageIds(stage).length : count(stage, filter === "unrated" ? undefined : filter);
    button.textContent = `${label} ${total}`;
    button.disabled = !total;
    button.setAttribute("aria-pressed", String(filter === "all"));
    button.onclick = () => {
      for (const other of filters.children) other.setAttribute("aria-pressed", String(other === button));
      showTiles(stage, filter);
    };
    filters.append(button);
  }
  showTiles(stage, "all");
}

function browse() {
  byId("stages").hidden = count("s") > 0;
  showStage(state.cursor[0]);
  overview.showModal();
}

function zoom(side) {
  const source = side ? document.querySelector(`#pair [data-side="${side}"] img`) : byId("photo");
  byId("sides").hidden = !side;
  for (const button of byId("sides").children) {
    button.setAttribute("aria-pressed", String(button.dataset.side === side));
  }
  const image = source.cloneNode();
  image.removeAttribute("id");
  image.alt = source.alt || "高清海报";
  image.onerror = () => {
    if (!large.open || !large.contains(image)) return;
    large.close();
    failure("放大图加载失败，请检查本机服务后重试。", () => {
      lock(false, state.revision ? "已保存" : "本机自动保存");
      zoom(side);
    });
  };
  large.querySelector("img")?.remove();
  large.prepend(image);
  if (!large.open) large.showModal();
}

for (const button of choices) button.onclick = () => rate(button.dataset.grade);
for (const button of byId("stages").children) button.onclick = () => showStage(button.dataset.stage);
for (const button of document.querySelectorAll("[data-side]")) button.onclick = () => zoom(button.dataset.side);
byId("poster").onclick = () => zoom();
byId("back").onclick = () => step(-1);
byId("skip").onclick = () => step(1);
byId("browse").onclick = browse;
byId("review").onclick = browse;
byId("results").onclick = showFinish;
for (const dialog of [overview, large]) {
  dialog.querySelector(".close").onclick = () => dialog.close();
  dialog.onclick = event => {
    if (event.target === dialog || (dialog === large && event.target.tagName === "IMG")) dialog.close();
  };
}

document.addEventListener("keydown", event => {
  if (overview.open || event.isComposing || event.altKey ||
      event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.repeat && ["Enter", " "].includes(event.key)) event.preventDefault();
  if (locked || byId("work").hidden || event.repeat) return;
  const offset = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (large.open) {
    if (offset && !byId("sides").hidden) zoom(offset === -1 ? "L" : "R");
    else return;
  } else if (offset) step(offset);
  else if (["1", "2", "3"].includes(event.key)) {
    document.querySelector(`.choices:not([hidden]) [aria-keyshortcuts="${event.key}"]`).click();
  } else return;
  event.preventDefault();
});

sync();
