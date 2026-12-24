import assert from "node:assert/strict";
import { test } from "node:test";
import { editNarrative } from "./edit-narrative.mjs";

const base = {
  tagline: "页边的风，替文字翻页。",
  gazeParagraph: "书签夹在翻过的那一页。纸张折角露出书签的一头。",
  traits: [
    { label: "书签", evidence: "bookmark · 整理书签" },
    { label: "折角", evidence: "corner · 标记页面折角" },
  ],
  palette: "amber",
};

test("leaves a distinct short line and all non-narrative fields intact", () => {
  assert.deepEqual(editNarrative(base), { card: base, repairs: [] });
});

for (const tagline of ["书签", "整理书签。", "书签落下，折角浮起，翻动页面"]) {
  test("extracts a whole sentence for a duplicate or crowded line - " + tagline, () => {
    const original = Object.freeze({ ...base, tagline });
    const { card, repairs } = editNarrative(original);
    assert.deepEqual(card, { ...base, tagline: "书签夹在翻过的那一页。" });
    assert.deepEqual(repairs, ["caption_scene"]);
    assert.deepEqual(editNarrative(card), { card, repairs: [] });
  });
}

test("prefers wording connected to the evidence over an unrelated visual fragment", () => {
  const gazeParagraph = "天空悬着一弯月亮。薄薄的书签留在书脊旁。";
  const { card } = editNarrative({ ...base, tagline: "书签", gazeParagraph });
  assert.equal(card.tagline, "薄薄的书签留在书脊旁。");
});

test("excludes speculative quantities and transitions from the body and the selected line", () => {
  const gazeParagraph = "百页文稿瞬间成册。镜头移向窗边，书签夹在翻过的那一页。";
  const { card, repairs } = editNarrative({ ...base, tagline: "书签", gazeParagraph });
  assert.equal(card.gazeParagraph, "书签夹在翻过的那一页。");
  assert.equal(card.tagline, card.gazeParagraph);
  assert.deepEqual(repairs, ["prose_cleanup", "caption_scene"]);
});

test("retains a factual purpose in the absence of usable prose", () => {
  const gazeParagraph = "屏幕上计数器一路上升。";
  const { card, repairs } = editNarrative({ ...base, tagline: "整理书签", gazeParagraph });
  assert.equal(card.tagline, "整理书签");
  assert.equal(card.gazeParagraph, "bookmark，整理书签。corner，标记页面折角。");
  assert.deepEqual(repairs, ["prose_cleanup"]);
});

test("never combines conditional fragments from separate projects", () => {
  const gazeParagraph = "翻开书页时，像风吹过。";
  const { card, repairs } = editNarrative({ ...base, tagline: "书签", gazeParagraph });
  assert.equal(card.tagline, "整理书签");
  assert.deepEqual(repairs, ["caption_purpose"]);
});
