/* global document, fetch, location, AbortSignal */
"use strict";

const byId = id => document.getElementById(id);
const grades = { A: "精品", B: "可用", C: "差图" };
const choices = document.querySelectorAll(".choices button");
const downloads = document.querySelectorAll("a[download]");
const controls = [...choices, ...["poster", "browse", "back", "skip", "review"].map(byId)];
const photo = byId("photo");
const overview = byId("overview");
const large = byId("large");
const statusText = document.querySelector("#save-state span");
const imagePath = id => `/images/${id}.jpg`;
let state;
let locked = true;
const trail = [];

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

function count(grade) {
  return state.ids.filter(id => state.ratings[id] === grade).length;
}

function showFinish() {
  byId("work").hidden = true;
  byId("finish").hidden = false;
  const summary = byId("summary");
  summary.replaceChildren();
  for (const [grade, label] of Object.entries(grades)) {
    const item = document.createElement("span");
    const number = document.createElement("strong");
    number.textContent = count(grade);
    item.append(number, label);
    summary.append(item);
  }
  lock(false, "已保存");
}

async function showPoster() {
  lock(true, "正在载入");
  const { cursor, ratings } = state;
  document.querySelector("#skip span").textContent = ratings[cursor] ? "下一张" : "稍后再评";
  byId("finish").hidden = true;
  byId("work").hidden = false;
  byId("number").textContent = cursor.slice(1);
  for (const button of choices) {
    button.setAttribute("aria-pressed", String(ratings[cursor] === button.dataset.grade));
  }

  byId("poster").setAttribute("aria-busy", "true");
  photo.style.visibility = "hidden";
  photo.alt = `海报 ${cursor.slice(1)}`;
  photo.src = imagePath(cursor);
  try {
    await photo.decode();
  } catch {
    failure("海报加载失败，请检查本机服务后重试。", showPoster);
    return;
  }
  photo.style.visibility = "visible";
  byId("poster").setAttribute("aria-busy", "false");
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
  const completed = Object.keys(state.ratings).length;
  byId("total").textContent = state.ids.length;
  byId("progress").max = state.ids.length;
  byId("progress").value = completed;
  byId("progress-text").textContent = `已评 ${completed} 张`;
  if (!review && completed === state.ids.length) showFinish();
  else await showPoster();
}

function navigate(cursor, back = false) {
  if (locked) return;
  const { dataset, revision, ratings } = state;
  sync({ dataset, revision, ratings, cursor }, true, back);
}

function step(offset) {
  if (locked) return;
  const { ids, cursor } = state;
  if (offset < 0) {
    if (!byId("back").disabled) navigate(trail.at(-1) ?? ids[ids.indexOf(cursor) - 1], true);
  } else {
    navigate(ids[(ids.indexOf(cursor) + 1) % ids.length]);
  }
}

function rate(grade) {
  if (locked) return;
  const { dataset, revision, ids, cursor } = state;
  const ratings = { ...state.ratings, [cursor]: grade };
  const start = ids.indexOf(cursor) + 1;
  const next = [...ids.slice(start), ...ids.slice(0, start)].find(id => !ratings[id]);
  sync({ dataset, revision, ratings, cursor: next ?? cursor });
}

function showTiles(filter) {
  const tiles = byId("tiles");
  tiles.replaceChildren();
  for (const id of state.ids) {
    const grade = state.ratings[id];
    if (filter !== "all" && filter !== (grade ?? "unrated")) continue;
    const tile = document.createElement("button");
    tile.setAttribute("aria-current", String(id === state.cursor));
    const image = document.createElement("img");
    image.alt = "";
    image.loading = "lazy";
    image.src = imagePath(id);
    const number = document.createElement("span");
    number.textContent = id.slice(1);
    tile.append(image, number);
    if (grade) {
      const badge = document.createElement("b");
      badge.dataset.grade = grade;
      badge.textContent = grades[grade];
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

function browse() {
  const filters = byId("filters");
  filters.replaceChildren();
  const labels = { all: "全部", unrated: "未评", ...grades };
  for (const [filter, label] of Object.entries(labels)) {
    const button = document.createElement("button");
    const total = filter === "all" ? state.ids.length : count(filter === "unrated" ? undefined : filter);
    button.textContent = `${label} ${total}`;
    button.setAttribute("aria-pressed", String(filter === "all"));
    button.onclick = () => {
      for (const other of filters.children) other.setAttribute("aria-pressed", String(other === button));
      showTiles(filter);
    };
    filters.append(button);
  }
  showTiles("all");
  overview.showModal();
}

for (const button of choices) button.onclick = () => rate(button.dataset.grade);
byId("back").onclick = () => step(-1);
byId("skip").onclick = () => step(1);
byId("browse").onclick = browse;
byId("review").onclick = browse;
function zoom() {
  const enlarged = large.querySelector("img");
  enlarged.onerror = () => {
    if (!large.open) return;
    large.close();
    failure("放大图加载失败，请检查本机服务后重试。", () => {
      lock(false, state.revision ? "已保存" : "本机自动保存");
      zoom();
    });
  };
  enlarged.src = photo.src;
  large.showModal();
}
byId("poster").onclick = zoom;
for (const dialog of [overview, large]) {
  dialog.querySelector(".close").onclick = () => dialog.close();
  dialog.onclick = event => {
    if (event.target === dialog || dialog === large) dialog.close();
  };
}

document.addEventListener("keydown", event => {
  if (overview.open || large.open || event.isComposing || event.altKey ||
      event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.repeat && ["Enter", " "].includes(event.key)) event.preventDefault();
  if (locked || byId("work").hidden || event.repeat) return;
  const grade = { 1: "A", 2: "B", 3: "C" }[event.key];
  if (grade) rate(grade);
  else if (event.key === "ArrowLeft") step(-1);
  else if (event.key === "ArrowRight") step(1);
  else return;
  event.preventDefault();
});

sync();
