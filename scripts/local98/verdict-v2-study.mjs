/* global Buffer */
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { flash } from './flash.mjs';
import {
  VERDICT_V2_ARMS,
  VERDICT_V2_PROTOCOL,
  buildGitHubPortraitFacts,
  checkVerdictV2,
  verdictV2FlashRequest,
  verdictV2Packet,
  verdictV2Prompt,
  verdictV2Strategies,
} from './verdict-v2.mjs';

const repo = resolve(import.meta.dirname, '../..');
const fields = ['understood', 'discovery', 'specificity', 'moving', 'keep'];
const hash = value =>
  createHash('sha256')
    .update(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value))
    .digest('hex');
const byteLength = value => Buffer.byteLength(typeof value === 'string' ? value : JSON.stringify(value), 'utf8');

function ensure(ok, message = 'Invalid verdict-v2 study input or state') {
  if (!ok) throw new Error(message);
}

// Walk every component under .wallpaper-refill to reject symlinks and path escapes.
function local(path, create = false) {
  const parts = relative(repo, resolve(path)).split(sep);
  ensure(parts.shift() === '.wallpaper-refill' && parts.length > 0, 'Path must be inside .wallpaper-refill');
  let dir = repo;
  const leaf = parts.pop();
  for (const part of ['.wallpaper-refill', ...parts]) {
    dir = join(dir, part);
    const stat = lstatSync(dir, { throwIfNoEntry: false });
    if (create && !stat) mkdirSync(dir, { mode: 0o700 });
    else ensure(stat?.isDirectory(), 'Invalid parent directory');
  }
  const target = join(dir, leaf);
  if (create) {
    ensure(!lstatSync(target, { throwIfNoEntry: false }), 'Target already exists');
    mkdirSync(target, { mode: 0o700 });
  } else {
    ensure(lstatSync(target).isFile(), 'Target file not found or not a regular file');
  }
  return target;
}

const readJson = file => JSON.parse(readFileSync(local(file), 'utf8'));
const saveJson = (dir, name, value) =>
  writeFileSync(join(dir, name), JSON.stringify(value, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
const saveText = (dir, name, text) =>
  writeFileSync(join(dir, name), text, { flag: 'wx', mode: 0o600 });

function expectedMeta(id, arm, packet) {
  const prompt = verdictV2Prompt(arm);
  const content = JSON.stringify(packet);
  const body = verdictV2FlashRequest(packet, arm);
  return {
    id,
    arm,
    model: flash.model,
    actual: flash.model,
    promptHash: hash(prompt),
    payloadHash: hash(content),
    requestHash: hash(body),
  };
}

function formatPreviewMarkdown({ account, snapshotSha256, packet, sourceMap, requests, packetBytes }) {
  const sourceByRef = new Map(sourceMap.map(item => [item.ref, item]));
  const lines = [
    `# 纯 GitHub 短判词 v2 离线预览 · ${account}`,
    '',
    `- 协议版本：\`${VERDICT_V2_PROTOCOL}\``,
    `- 快照校验（SHA-256）：\`${snapshotSha256}\``,
    `- 模型与调用方式：\`${flash.model}\`（单次调用，\`reasoning_effort: "none"\`，\`temperature: 0.35\`，\`max_tokens: 384\`）`,
    `- 证据条目数：${packet.evidence.length} 条（输入 JSON ${packetBytes} bytes）`,
    `- 本次状态：**纯离线预览，未发起任何 GitHub 或模型 API 请求**`,
    `- 预估预算：4 次 Flash 单次调用，参考上轮实测千次约 $0.154，合计约 **< $0.002**（未含免费额度抵扣）`,
    '',
    '## 一、合并后的纯 GitHub 证据包（实际发送给模型）',
    '',
    '| 编号 | 类别 | 本地追溯 | 实际发送文本 |',
    '|---|---|---|---|',
  ];
  for (const item of packet.evidence) {
    const src = sourceByRef.get(item.ref);
    const trace = src.sourceRefs.join(', ') + (src.projectName ? `（${src.projectName}，不传给模型）` : '');
    const escapedText = item.text.replaceAll('|', '\\|');
    lines.push(`| ${item.ref} | ${item.kind} | ${trace} | ${escapedText} |`);
  }
  lines.push(
    '',
    '> 核查说明：`projectName` 仅保留在本地 `source-map.json` 供人工核对，不会出现在发送给模型的 `packet.json` 中；无任何外部博客或自述内容。',
    '',
    '## 二、四组请求摘要与预估 Token',
    '',
    '| 组别 | 策略 | 请求总字节 | 估算输入 Token | promptHash | payloadHash | requestHash |',
    '|---|---|---:|---:|---|---|---|',
  );
  for (const req of requests) {
    const approxTokens = Math.ceil(req.requestBytes / 2.2);
    lines.push(
      `| ${req.arm} | ${req.name} | ${req.requestBytes} | ~${approxTokens} | \`${req.promptHash.slice(0, 12)}\` | \`${req.payloadHash.slice(0, 12)}\` | \`${req.requestHash.slice(0, 12)}\` |`,
    );
  }
  lines.push('', '## 三、四组完整 System Prompt 草案', '');
  for (const req of requests) {
    lines.push(
      `### ${req.arm} · ${req.name}`,
      '',
      '```text',
      req.body.messages[0].content,
      '```',
      '',
    );
  }
  return lines.join('\n') + '\n';
}

export function prepareFromCache(account, outDir) {
  ensure(typeof account === 'string' && /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i.test(account), 'Invalid account');
  const sampleDir = join(repo, '.wallpaper-refill/qa/letters8/sample');
  const sources = readJson(join(sampleDir, 'sources.json'));
  const sourceEntry = sources[account];
  ensure(sourceEntry?.source && sourceEntry?.sha256, 'Account not found in cached sources');
  const profilePath = local(resolve(sampleDir, sourceEntry.source));
  const rawBytes = readFileSync(profilePath);
  const actualSha = hash(rawBytes);
  ensure(actualSha === sourceEntry.sha256, 'Cached profile SHA-256 mismatch');
  const profile = JSON.parse(rawBytes.toString('utf8'));
  ensure(profile?.identity?.login?.toLowerCase() === account.toLowerCase(), 'Profile login mismatch');
  const cachedInput = readJson(join(repo, '.wallpaper-refill/qa/letters8/inputs', account + '.json'));
  const commits = cachedInput.commits ?? [];

  const facts = buildGitHubPortraitFacts(profile, commits);
  const { packet, sourceMap } = verdictV2Packet(facts);
  const packetBytes = byteLength(packet);
  const payloadHash = hash(JSON.stringify(packet));
  const requests = VERDICT_V2_ARMS.map(arm => {
    const body = verdictV2FlashRequest(packet, arm);
    const prompt = verdictV2Prompt(arm);
    return {
      arm,
      name: verdictV2Strategies[arm].name,
      label: verdictV2Strategies[arm].label,
      requestBytes: byteLength(body),
      promptHash: hash(prompt),
      payloadHash,
      requestHash: hash(body),
      body,
    };
  });

  const dir = local(outDir, true);
  saveJson(dir, 'packet.json', packet);
  saveJson(dir, 'source-map.json', { account, snapshotSha256: actualSha, entries: sourceMap });
  saveJson(dir, 'requests.json', {
    protocol: VERDICT_V2_PROTOCOL,
    account,
    snapshotSha256: actualSha,
    model: flash.model,
    provider: flash.provider,
    packetBytes,
    requests,
  });
  saveText(dir, 'preview.md', formatPreviewMarkdown({ account, snapshotSha256: actualSha, packet, sourceMap, requests, packetBytes }));
  return { dir, packetBytes, evidenceCount: packet.evidence.length, arms: [...VERDICT_V2_ARMS] };
}

export function packRows(input) {
  ensure(input?.approved === true && typeof input?.id === 'string' && /^[a-z0-9_-]{1,64}$/i.test(input.id));
  const facts = buildGitHubPortraitFacts(input.profile, input.commits ?? []);
  const { packet, sourceMap } = verdictV2Packet(facts);
  const sourceByRef = new Map(sourceMap.map(item => [item.ref, item]));
  const evidenceByRef = new Map(packet.evidence.map(item => [item.ref, item]));
  const arms = Object.keys(input.results ?? {}).sort();
  ensure(isDeepStrictEqual(arms, [...VERDICT_V2_ARMS]), 'Expected exactly T1..T4 results');

  return VERDICT_V2_ARMS.map(arm => {
    const result = input.results[arm];
    const match = expectedMeta(input.id, arm, packet);
    ensure(Object.entries(match).every(([key, value]) => result?.[key] === value), `Receipt mismatch for ${arm}`);
    ensure(result.http === 200 && !result.invalid && !result.streamError && !result.err && !result.error);
    const verdict = checkVerdictV2(result.draft, packet);
    ensure(isDeepStrictEqual(verdict, result.verdict), `Verdict mismatch for ${arm}`);
    const evidence = verdict.refs.map(ref => {
      const item = evidenceByRef.get(ref);
      const src = sourceByRef.get(ref);
      return `${ref} · ${item.kind} (${src.sourceRefs.join(', ')}) · ${item.text}`;
    });
    return {
      text: verdict.text,
      arm,
      label: verdictV2Strategies[arm].label,
      evidence,
      note: '仅列出模型引用的纯 GitHub 材料。依据是否支持解读仍需人工判断。',
    };
  });
}

export function demoInput() {
  const days = Array.from({ length: 60 }, (_, i) => {
    const date = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    const count = i >= 12 && i <= 20 ? 0 : (i % 7 === 0 ? 2 : 1);
    return { date, count };
  });
  const profile = {
    identity: { login: 'demo-user', bio: 'Keep tools small and verifiable', createdAt: '2016-05-01T00:00:00Z' },
    meta: { publicCalendar: true, includesPrivate: false, yearsPartial: false },
    yearlyTrend: [
      { year: 2022, total: 120 },
      { year: 2023, total: 240 },
      { year: 2024, total: 180 },
      { year: 2025, total: 310 },
      { year: 2026, total: 420 },
    ],
    calendarWeeks: [{ days }],
    pinnedRepos: [
      {
        name: 'paper-fold',
        url: 'https://github.com/demo-user/paper-fold',
        language: 'TypeScript',
        description: '整理纸飞机折法的图解手册，支持自动核验每一步折痕',
        createdAt: '2019-03-10T00:00:00Z',
        pushedAt: '2026-02-20T00:00:00Z',
      },
    ],
    recentRepos: [],
    flagshipRepos: [],
  };
  const commits = [
    { ref: 'C1', project: 'P1', day: '2026-02-20', title: 'Update README' },
  ];
  const facts = buildGitHubPortraitFacts(profile, commits);
  const { packet } = verdictV2Packet(facts);
  const sampleTexts = {
    T1: '你想把折法交给自动化去省力，却还是在交付前一遍遍核对每一道折痕。',
    T2: '你擅长把每一步都写清楚，代价是哪怕很小的变动，也要多花一倍力气确认它没有走样。',
    T3: '隔了许多年再回头，你仍然保留着那套最早的小册子，只是如今你开始用更快的节奏重画它。',
    T4: '你写下想要保持小巧，可留出来的说明与核验越来越厚，也许你真正放不下的是失控。',
  };
  const results = {};
  for (const arm of VERDICT_V2_ARMS) {
    const draft = { refs: ['E1', 'E2'], text: sampleTexts[arm] };
    results[arm] = {
      ...expectedMeta('synthetic-v2-01', arm, packet),
      synthetic: true,
      http: 200,
      draft,
      verdict: checkVerdictV2(draft, packet),
    };
  }
  return { approved: true, id: 'synthetic-v2-01', profile, commits, results };
}

export function pack(input, outDir, demo = false) {
  const rows = packRows(input);
  for (let i = rows.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [rows[i], rows[j]] = [rows[j], rows[i]];
  }
  const cards = rows.map(({ text }) => ({ id: randomBytes(12).toString('hex'), text }));
  const entries = rows.map(({ arm, label, evidence, note }, i) => ({
    id: cards[i].id,
    arm,
    label,
    evidence,
    note,
  }));
  const dir = local(outDir, true);
  if (demo) saveJson(dir, 'input.json', input);
  saveJson(dir, 'reveal.json', { protocol: VERDICT_V2_PROTOCOL, entries });
  saveJson(dir, 'manifest.json', {
    protocol: VERDICT_V2_PROTOCOL,
    inputHash: hash(input),
    deckHash: hash(cards),
    revealHash: hash(entries),
  });
  saveJson(dir, 'deck.json', { mode: 'verdict', cards });
  return dir;
}

export function report(input, reviewDir) {
  const { mode, cards } = readJson(join(reviewDir, 'deck.json'));
  const { protocol, entries } = readJson(join(reviewDir, 'reveal.json'));
  const manifest = readJson(join(reviewDir, 'manifest.json'));
  const saved = readJson(join(reviewDir, 'ratings.json'));
  ensure(mode === 'verdict' && protocol === VERDICT_V2_PROTOCOL && manifest.protocol === VERDICT_V2_PROTOCOL);
  ensure(
    manifest.inputHash === hash(input) &&
    manifest.deckHash === hash(cards) &&
    manifest.revealHash === hash(entries),
    'Manifest hash mismatch',
  );
  ensure(
    saved.version === 1 &&
    saved.completed === true &&
    saved.revealed === true &&
    saved.deckHash === manifest.deckHash &&
    saved.ratings.length === cards.length,
    'Review must be completed and revealed before reporting',
  );
  const rows = packRows(input);
  ensure(cards.length === rows.length && entries.length === rows.length);

  const scores = {};
  const feedback = {};
  let favoriteArm = null;
  for (const { arm, text, ...details } of rows) {
    const i = entries.findIndex(entry => entry.arm === arm);
    ensure(i >= 0);
    const { id } = cards[i];
    const row = saved.ratings[i];
    ensure(isDeepStrictEqual(entries[i], { id, arm, ...details }) && cards[i].text === text && row.id === id);
    scores[arm] = fields.map(field => row[field]);
    ensure(scores[arm].every(n => Number.isInteger(n) && n >= 1 && n <= 5));
    feedback[arm] = typeof row.feedback === 'string' ? row.feedback : '';
    if (saved.favorite === id) favoriteArm = arm;
  }

  const averageByDimension = {};
  fields.forEach((field, index) => {
    const sum = VERDICT_V2_ARMS.reduce((acc, arm) => acc + scores[arm][index], 0);
    averageByDimension[field] = Number((sum / VERDICT_V2_ARMS.length).toFixed(2));
  });
  const keepIdx = fields.indexOf('keep');
  const discIdx = fields.indexOf('discovery');
  const maxKeep = Math.max(...VERDICT_V2_ARMS.map(arm => scores[arm][keepIdx]));
  const maxDisc = Math.max(...VERDICT_V2_ARMS.map(arm => scores[arm][discIdx]));
  const topKeepArms = VERDICT_V2_ARMS.filter(arm => scores[arm][keepIdx] === maxKeep);
  const topDiscoveryArms = VERDICT_V2_ARMS.filter(arm => scores[arm][discIdx] === maxDisc);

  const reportPayload = {
    protocol: VERDICT_V2_PROTOCOL,
    ...manifest,
    ratingsHash: hash(saved),
    fields,
    scores,
    favoriteArm,
    feedback,
    summary: { averageByDimension, topKeepArms, topDiscoveryArms },
  };
  saveJson(dirname(local(join(reviewDir, 'ratings.json'))), 'report.json', reportPayload);
  return reportPayload;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [action, arg1, arg2, ...rest] = process.argv.slice(2);
  try {
    ensure(action && arg1 && !rest.length);
    if (action === 'prepare') {
      ensure(arg2);
      const res = prepareFromCache(arg1, arg2);
      process.stdout.write(`prepared ${res.evidenceCount} items (${res.packetBytes} bytes) in ${res.dir}\n`);
    } else if (action === 'demo') {
      pack(demoInput(), arg1, true);
      process.stdout.write(`demo verdict-v2 deck created in ${arg1}\n`);
    } else if (action === 'pack') {
      ensure(arg2);
      pack(readJson(arg1), arg2);
      process.stdout.write(`packed verdict-v2 deck in ${arg2}\n`);
    } else if (action === 'report') {
      ensure(arg2);
      report(readJson(arg1), arg2);
      process.stdout.write(`wrote report.json in ${arg2}\n`);
    } else {
      ensure(false);
    }
  } catch (err) {
    process.stderr.write(`操作失败：${err.message}\n`);
    process.exitCode = 1;
  }
}
