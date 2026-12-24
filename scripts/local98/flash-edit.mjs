// Edit the final card only. Never splice two fragments into a new claim.
const quantity = /[一两二三四五六七八九十百千万亿]*[百千万亿][一两二三四五六七八九十]*(?:页|行|次|个|人|条|份)|[两二三四五六七八九十]+个|[一二三四五六七八九十]键|下降|上升|增长|翻倍|提速/g;
const transition = /^(?:随即|最后)?(?:切换.{0,8}|(?:目光|视线|镜头)(?:转|移|落).{0,12})，/;
const independent = clause =>
  /^[\p{Script=Han}]{8,18}$/u.test(clause) &&
  !/^(?:仿佛|好像|像|随着|随后|最后|每一|他|她|让)|(?:时|之后|之前|之中|的话)$/.test(clause);

function scene(prose, facts) {
  // Prefer complete short clauses sharing a pair of characters with a fact.
  const clauses = prose.split(/[，。；！？]/).map(s => s.trim()).filter(independent);
  return clauses.find(clause => {
    for (let i = 0; i < clause.length - 1; i++) {
      if (facts.some(text => text.includes(clause.slice(i, i + 2)))) return true;
    }
    return false;
  }) ?? clauses.find(s => s.length >= 10) ?? clauses[0];
}

export function editNarrative(card) {
  const repairs = [];
  const labels = card.traits.map(t => t.label);
  const purposes = card.traits.map(t => t.evidence.split(" · ")[1]).filter(Boolean);
  const facts = [...labels, ...purposes];
  const unsupported = text => text.match(quantity)?.some(term => !facts.some(fact => fact.includes(term)));
  let { tagline, gazeParagraph } = card;
  const sentences = gazeParagraph.split(/(?<=[。！？；])/).map(s => s.trim().replace(transition, ""));
  const prose = sentences.filter(s => !unsupported(s)).join("").replace(/；$/, "。");
  if (prose !== gazeParagraph) {
    const backup = card.traits.map(t => t.evidence.replace(" · ", "，").replace(/。$/, "") + "。").join("");
    gazeParagraph = prose || backup || gazeParagraph;
    if (gazeParagraph !== card.gazeParagraph) repairs.push("prose_cleanup");
  }
  const duplicate = facts.includes(tagline.replace(/[。！]$/, ""));
  const crowded = tagline.split("，").length > 2 && labels.filter(label => tagline.includes(label)).length > 1;
  if (duplicate || crowded || unsupported(tagline)) {
    const candidate = scene(prose, facts);
    const fallback = purposes.find(p => p.length <= 22 && !unsupported(p));
    tagline = candidate ? candidate + "。" : fallback || tagline;
    if (tagline !== card.tagline) repairs.push(candidate ? "caption_scene" : "caption_purpose");
  }
  // If a complete line now appears on the cover, leave the rest of the
  // paragraph intact. Do not cut out fragments or leave an empty paragraph.
  const strip = text => text.trim().replace(/[。！？]$/, "");
  const rest = gazeParagraph.split(/(?<=[。！？])/).filter(s => strip(s) !== strip(tagline)).join("").trim();
  if (rest && rest !== gazeParagraph) {
    gazeParagraph = rest;
    repairs.push("paragraph_echo");
  }
  return { card: { ...card, tagline, gazeParagraph }, repairs };
}
