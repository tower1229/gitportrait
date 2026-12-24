/* global document, window, fetch */
const $ = selector => document.querySelector(selector);
const dimensions = {
  understood: "这封信写出了我，让我觉得被理解",
  accurate: "信中提到的事符合事实",
  discovery: "它让我看到了自己没注意到的一面",
  moving: "这些文字打动了我",
};
const numbers = ["一", "二", "三", "四"];
const title = i => "第" + numbers[i] + "封";
const endpoint = "/api/review";
let state, letters, dirty = false, saving = false;

function message(text, error = false) {
  $("#status").textContent = text;
  $("#status").toggleAttribute("data-error", error);
  $("#retry").hidden = !error;
}

async function save() {
  dirty = true;
  if (saving) return;
  saving = true;
  message("正在保存…");
  try {
    while (dirty) {
      dirty = false;
      const response = await fetch(endpoint, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(state), keepalive: true,
      });
      if (response.status === 409) {
        dirty = true;
        message("版本有变，未保存。请复制留言后刷新。", true);
        $("#retry").hidden = true;
        return;
      }
      if (!response.ok) throw Error();
      state.revision = (await response.json()).revision;
    }
    message(state.completed ? "已完成 · 已保存至本机" : "已保存至本机");
    if (state.completed) $("#finish").textContent = "已完成";
  } catch {
    dirty = true;
    message("保存失败，请重试", true);
  } finally {
    saving = false;
  }
}

window.addEventListener("beforeunload", event => {
  if (dirty || saving) event.preventDefault();
});
$("#retry").onclick = () => state ? save() : window.location.reload();

function add(parent, tag, content = "") {
  const node = document.createElement(tag);
  node.textContent = content;
  parent.append(node);
  return node;
}

function radio(parent, name, text, checked, action) {
  const input = add(add(parent, "label", text), "input");
  input.type = "radio";
  input.name = name;
  input.checked = checked;
  input.onchange = action;
}

function edit() {
  state.completed = false;
  save();
}

function go(i) {
  state.current = i;
  render();
  window.scrollTo(0, 0);
  $(i === letters.length ? "section h2" : "main h2").focus({ preventScroll: true });
  save();
}

function review() {
  $("#summary").replaceChildren();
  $("#choice").replaceChildren();
  let missing = 0;
  letters.forEach((text, i) => {
    const button = add($("#summary"), "button");
    add(button, "span", title(i) + "　" + text.trim().replace(/\s+/g, " "));
    const scores = Object.keys(dimensions).map(key => state.ratings[i][key]);
    const count = scores.filter(score => score === null).length;
    missing += count;
    add(button, "small", (count ? "还有 " + count + " 项未评" : scores.join(" · ")) + "　回看 ↗");
    button.onclick = () => go(i);
  });
  const update = () => {
    $("#finish").disabled = missing > 0 || state.favorite === undefined || state.completed;
    $("#finish").textContent = state.completed ? (saving || dirty ? "等待保存" : "已完成") : "完成盲评";
    $("#check").textContent = missing ? "还有 " + missing + " 项未评，点下方来信即可补评。" :
      "各封得分依次为被理解感、事实、新发现和文字感染力。点来信可修改。";
  };
  [...letters.keys(), null].forEach(i => {
    radio($("#choice"), "favorite", i === null ? "都没有" : title(i), state.favorite === i, () => {
      state.favorite = i;
      edit();
      update();
    });
  });
  $("#finish").onclick = () => {
    state.completed = true;
    save();
    update();
  };
  update();
}

function render() {
  const i = state.current;
  const last = i === letters.length - 1;
  $("section").hidden = i !== letters.length;
  $("main").hidden = !$("section").hidden;
  $("nav").replaceChildren();
  for (let n = 0; n <= letters.length; n++) {
    const button = add($("nav"), "button", n === letters.length ? "回顾" : title(n));
    button.setAttribute("aria-current", String(n === i));
    button.onclick = () => go(n);
  }
  if (i === letters.length) return review();
  $("main h2").textContent = title(i) + "来信";
  $("#letter").textContent = letters[i];
  const row = state.ratings[i];
  $("#scores").replaceChildren();
  for (const [key, prompt] of Object.entries(dimensions)) {
    const field = add($("#scores"), "fieldset");
    add(field, "legend", prompt);
    const group = add(field, "div");
    group.className = "group";
    for (let score = 1; score <= 5; score++) {
      radio(group, key, score, row[key] === score, () => {
        row[key] = score;
        edit();
      });
    }
  }
  $("#feedback").value = row.feedback;
  $("#feedback").oninput = event => {
    row.feedback = event.target.value;
    edit();
  };
  $("#back").disabled = i === 0;
  $("#next").textContent = last ? "回顾评分 →" : "下一封 →";
}
$("#next").onclick = () => go(state.current + 1);
$("#back").onclick = () => go(state.current - 1);
$("#read").onclick = () => go(letters.length - 1);

try {
  ({ letters, ...state } = await (await fetch(endpoint)).json());
  render();
  message(state.completed ? "已完成 · 已保存至本机" : "仅在本机自动保存");
} catch {
  message("取信失败", true);
}
