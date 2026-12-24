import { createHash, randomBytes, randomInt } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { behaviorFacts } from './behavior-facts.mjs';
import { choiceFacts } from './choice-facts.mjs';
import { flash } from './flash.mjs';
import { checkVerdict, verdictPacket, verdictPrompt } from './verdict.mjs';

const repo = resolve(import.meta.dirname, '../..');
const fields = ['understood', 'discovery', 'specificity', 'moving', 'keep'];
const hash = value => createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex');

function ensure(ok) {
  if (!ok) throw Error('Invalid pairing or review');
}

// Walk every existing component, including the ignored root. Only create new output directories.
function local(path, create = false) {
  const parts = relative(repo, resolve(path)).split(sep);
  ensure(parts.shift() === '.wallpaper-refill' && parts.length);
  let dir = repo;
  const leaf = parts.pop();
  for (const part of ['.wallpaper-refill', ...parts]) {
    dir = join(dir, part);
    const stat = lstatSync(dir, { throwIfNoEntry: false });
    if (create && !stat) mkdirSync(dir, { mode: 0o700 });
    else ensure(stat?.isDirectory());
  }
  const file = join(dir, leaf);
  if (create) mkdirSync(file, { mode: 0o700 });
  else ensure(lstatSync(file).isFile());
  return file;
}

const read = file => JSON.parse(readFileSync(local(file), 'utf8'));
const save = (dir, name, value) => writeFileSync(join(dir, name), JSON.stringify(value, null, 2) + '\n',
  { flag: 'wx', mode: 0o600 });

// Reconstruct the archived request bodies only to compare digests. No provider access.
function expected(id, arm, packet, limit) {
  const content = JSON.stringify(packet);
  const isFlash = arm === 'A' || arm === 'C';
  const model = isFlash ? flash.model : 'gemini-helium';
  const body = isFlash ? {
    model, messages: [{ role: 'system', content: verdictPrompt }, { role: 'user', content }],
    stream: true, stream_options: { include_usage: true }, providerOptions: { gateway: { only: [flash.provider] } },
    response_format: { type: 'json_object' }, reasoning_effort: 'none', temperature: 0.35, max_tokens: 384,
  } : {
    systemInstruction: { parts: [{ text: verdictPrompt }] },
    contents: [{ role: 'user', parts: [{ text: content }] }],
    generationConfig: { responseMimeType: 'application/json', maxOutputTokens: limit, thinkingConfig: { thinkingLevel: 'LOW' } },
  };
  return { id, key: isFlash ? 'flash_C' : 'helium_' + arm, model, actual: model,
    promptHash: hash(verdictPrompt), payloadHash: hash(content), requestHash: hash(body) };
}

function materials({ approved, id, works, profile, commits, heliumMaxTokens }) {
  ensure(approved === true && typeof id === 'string' && /^[a-z0-9_-]{1,64}$/i.test(id));
  ensure([1024, 1440].includes(heliumMaxTokens));
  const habits = behaviorFacts(profile, commits);
  const choices = choiceFacts({ commits }, habits);
  const base = verdictPacket({ works, habits }, 'C');
  const plus = verdictPacket({ works, habits: choices.map(item => item.text) }, 'C');
  ensure(hash(base) !== hash(plus));
  return { base, plus, choices };
}

export function pairRows(input) {
  const { base, plus, choices } = materials(input);
  const { results, id, works, heliumMaxTokens } = input;
  const arms = Object.keys(results).sort();
  ensure(['BCD', 'ABCD'].includes(arms.join('')) && arms.every(arm => arm.length === 1));
  return arms.map(arm => {
    const enhanced = arm === 'C' || arm === 'D';
    const packet = enhanced ? plus : base;
    const result = results[arm];
    const match = expected(id, arm, packet, heliumMaxTokens);
    ensure(Object.entries(match).every(([key, value]) => result[key] === value));
    ensure(result.http === 200 && !result.invalid && !result.streamError && !result.err && !result.error);
    const verdict = checkVerdict(result.draft, packet);
    ensure(isDeepStrictEqual(verdict, result.verdict));
    ensure(!/Gemini|Helium|DeepSeek|Flash|GitHub|www\.|[<>\p{Cc}\p{Cf}]/iu.test(verdict.text));
    const evidence = verdict.refs.map(ref => {
      const index = packet.evidence.findIndex(item => item.ref === ref);
      const item = packet.evidence[index];
      const source = index < works.length ? ['W' + (index + 1)] :
        enhanced ? choices[index - works.length].refs : ['H' + (index - works.length + 1)];
      return ref + ' · ' + item.kind + ' (' + source.join(', ') + ') · ' + item.text;
    });
    const label = (match.model === flash.model ? 'DeepSeek Flash' : 'Gemini Helium') +
      (enhanced ? ' · 增强行为材料' : ' · 原行为材料');
    return { text: verdict.text, arm, label, evidence, note: '仅列出模型引用的材料。依据是否支持解读仍需人工判断。' };
  });
}

export function demoInput(count = 4) {
  ensure(count === 3 || count === 4);
  const input = {
    approved: true, id: 'synthetic-01', heliumMaxTokens: 1024, works: ['整理纸飞机折法的图解手册'],
    profile: { meta: { publicCalendar: true, includesPrivate: false },
      calendarWeeks: [{ days: [{ date: '2025-01-01', count: 1 }, { date: '2025-01-02', count: 1 }] }] },
    commits: [{ ref: 'C1', project: 'P1', day: '2025-01-02', title: 'Update README' }],
    results: {},
  };
  const { base, plus } = materials(input);
  const lines = {
    A: '你把纸飞机的折法一页页画下来，让第一次拿到纸的人也有机会把它送到风里。',
    B: '你沿着纸上的折痕慢慢往下画，把一架飞机从纸面走到空中的路留给了别人。',
    C: '你画完纸飞机的折法，又回头去改那几行说明，像是替第一次动手的人试折了一遍。',
    D: '纸飞机已经能飞了，你还肯回头再写一遍折法，把手上熟悉的事讲给陌生的手听。',
  };
  for (const arm of 'ABCD'.slice(4 - count)) {
    const packet = 'AB'.includes(arm) ? base : plus;
    const draft = { refs: ['E1', 'E2'], text: lines[arm] };
    input.results[arm] = { ...expected(input.id, arm, packet, input.heliumMaxTokens),
      synthetic: true, http: 200, draft, verdict: checkVerdict(draft, packet) };
  }
  return input;
}

export function pack(input, path, demo = false) {
  const rows = pairRows(input);
  for (let i = rows.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [rows[i], rows[j]] = [rows[j], rows[i]];
  }
  const cards = rows.map(({ text }) => ({ id: randomBytes(12).toString('hex'), text }));
  const entries = rows.map(({ arm, label, evidence, note }, i) => ({ id: cards[i].id, arm, label, evidence, note }));
  const dir = local(path, true);
  if (demo) save(dir, 'input.json', input);
  save(dir, 'reveal.json', { entries });
  save(dir, 'manifest.json', { inputHash: hash(input), deckHash: hash(cards), revealHash: hash(entries) });
  save(dir, 'deck.json', { mode: 'verdict', cards });
}

export function report(input, path) {
  const { mode, cards } = read(join(path, 'deck.json'));
  const { entries } = read(join(path, 'reveal.json'));
  const manifest = read(join(path, 'manifest.json'));
  const saved = read(join(path, 'ratings.json'));
  ensure(mode === 'verdict' && manifest.inputHash === hash(input) &&
    manifest.deckHash === hash(cards) && manifest.revealHash === hash(entries));
  ensure(saved.version === 1 && saved.completed === true && saved.revealed === true &&
    saved.deckHash === manifest.deckHash && saved.ratings.length === cards.length);
  const rows = pairRows(input);
  ensure(cards.length === rows.length && entries.length === rows.length);
  const scores = {};
  for (const { arm, text, ...details } of rows) {
    const i = entries.findIndex(entry => entry.arm === arm);
    const { id } = cards[i];
    const row = saved.ratings[i];
    ensure(isDeepStrictEqual(entries[i], { id, arm, ...details }) && cards[i].text === text && row.id === id);
    scores[arm] = fields.map(field => row[field]);
    ensure(scores[arm].every(n => Number.isInteger(n) && n >= 1 && n <= 5));
  }
  const differences = {};
  for (const [a, b] of ['CA', 'DB', 'BA', 'DC']) {
    if (scores[b]) differences[a + '-' + b] = scores[a].map((n, i) => n - scores[b][i]);
  }
  save(dirname(local(join(path, 'ratings.json'))), 'report.json',
    { ...manifest, ratingsHash: hash(saved), fields, scores, differences });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [action, path, arg, ...rest] = process.argv.slice(2);
  try {
    ensure(path && !rest.length);
    if (action === 'demo') pack(demoInput(Number(arg ?? 4)), path, true);
    else if (action === 'pack') pack(read(path), arg);
    else if (action === 'report') report(read(path), arg);
    else ensure(false);
  } catch {
    process.stderr.write('操作失败。检查私有路径、输入与回执、评分揭晓状态及目标是否已存在。\n');
    process.exitCode = 1;
  }
}
