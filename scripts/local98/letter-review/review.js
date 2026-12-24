/* global document, window, fetch */
const $ = selector => document.querySelector(selector);
const verdict = document.documentElement.classList.contains("verdict");
const dimensions = verdict ? {
  understood: "我觉得自己被理解了",
  discovery: "有深度，让我有了新发现",
  specificity: "这句话像是专门写给我的",
  moving: "这句话打动了我",
  keep: "我愿意收藏这句话",
} : {
  understood: "这封信写出了我，让我觉得被理解",
  accurate: "信中提到的事符合事实",
  discovery: "它让我看到了自己没注意到的一面",
  moving: "这些文字打动了我",
};
const numbers = ["一", "二", "三", "四"];
const title = i => "第" + numbers[i] + (verdict ? "条" : "封");
const endpoint = "/api/review";
let state, letters, dirty = false, saving = false;

function message(text, error = false) {
  $("#status").textContent = text;
  $("#status").toggleAttribute("data-error", error);
  $("#retry").hidden = !error;
}

async function save() {
  if (state.revealed) return;
  if (verdict) $("#revealWrap").hidden = true;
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
    if (verdict) $("#revealWrap").hidden = !state.completed;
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
  input.disabled = Boolean(state.revealed);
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

async function reveal() {
  document.body.inert = true;
  message("正在读取…");
  try {
    const response = await fetch("/api/reveal", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session: state.session, revision: state.revision }),
    });
    if (!response.ok) throw Error();
    const { revision, entries } = await response.json();
    state.revision = revision;
    state.revealed = true;
    render();
    const panel = $("#evidence");
    panel.replaceChildren();
    entries.forEach(({ arm, label, evidence, note }, i) => {
      add(panel, "h3", title(i) + " · " + arm + "　" + label);
      add(panel, "blockquote", letters[i]);
      const list = add(panel, "ul");
      for (const line of evidence) add(list, "li", line);
      if (note) add(panel, "p", note);
    });
    $("#revealWrap").hidden = true;
    message("已揭晓 · 评分已锁定");
    panel.scrollIntoView();
  } catch {
    message("读取失败，请刷新后再试", true);
    $("#retry").hidden = true;
  } finally {
    document.body.inert = false;
  }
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
    if (verdict) {
      $("#check").textContent = missing ? "还有 " + missing + " 项未评，点下方判词即可补评。" :
        "得分依次为被理解、深度与新发现、个人专属性、打动、收藏意愿。";
      $("#choiceHint").hidden = state.favorite !== undefined;
      $("#revealWrap").hidden = !state.completed || dirty || saving || !!$("#evidence").childElementCount;
      $("#revealHint").textContent = state.revealed ? "评分、留言和选择已锁定。" : "查看后，评分、留言和选择将锁定。";
      $("#reveal").onclick = reveal;
    }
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
  $("main h2").textContent = title(i) + (verdict ? "判词" : "来信");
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
  $("#feedback").readOnly = Boolean(state.revealed);
  $("#feedback").oninput = event => {
    row.feedback = event.target.value;
    edit();
  };
  $("#back").disabled = i === 0;
  $("#next").textContent = last ? "回顾评分 →" : verdict ? "下一条 →" : "下一封 →";
}
$("#next").onclick = () => go(state.current + 1);
$("#back").onclick = () => go(state.current - 1);
$("#read").onclick = () => go(letters.length - 1);

try {
  ({ letters, ...state } = await (await fetch(endpoint)).json());
  if (verdict) {
    const heading = numbers[letters.length - 1] + "则判词";
    $("#deckTitle").textContent = heading;
    document.title = heading + " · 私人阅览";
  }
  render();
  message(state.completed ? "已完成 · 已保存至本机" : "仅在本机自动保存");
  if (state.revealed) message("已揭晓 · 评分已锁定");
} catch {
  message(verdict ? "读取失败" : "取信失败", true);
}
