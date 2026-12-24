import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ROLE_CARD_ARMS,
  ROLE_CARD_V2_PROTOCOL,
  ROLE_CARD_V21_PROTOCOL,
  ROLE_CARD_V21_PROMPT_VERSION,
  buildRoleCardEvidence,
  checkRoleCard,
  checkRoleCardV2,
  checkRoleCardV21,
  composeRoleCardNarrative,
  editRoleCardNarrative,
  prepareRoleCardEvidenceFromSoulPayload,
  roleCardFlashRequest,
  roleCardPrompt,
  roleCardV2FlashRequest,
  roleCardV2Prompt,
  roleCardV21FlashRequest,
  roleCardV21Prompt,
} from './role-card.mjs';

function makeProfile(overrides = {}) {
  const days = Array.from({ length: 65 }, (_, i) => {
    const date = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    const count = i > 15 && i < 26 ? 0 : (i % 7 === 0 || i % 7 === 6 ? 3 : 2);
    return { date, count };
  });
  return {
    identity: {
      login: 'alice-dev',
      bio: 'Keep things bright and clear',
      createdAt: '2014-05-01T00:00:00Z',
      ...(overrides.identity ?? {}),
    },
    meta: {
      publicCalendar: true,
      includesPrivate: false,
      yearsPartial: false,
      ...(overrides.meta ?? {}),
    },
    yearlyTrend: overrides.yearlyTrend ?? [
      { year: 2019, total: 100 },
      { year: 2020, total: 200 },
      { year: 2021, total: 300 },
      { year: 2022, total: 400 },
      { year: 2023, total: 500 },
      { year: 2024, total: 600 },
      { year: 2025, total: 700 },
      { year: 2026, total: 800 },
    ],
    calendarWeeks: overrides.calendarWeeks ?? [{ days }],
    pinnedRepos: overrides.pinnedRepos ?? [
      {
        name: 'atlas-notes',
        url: 'https://github.com/alice-dev/atlas-notes',
        language: 'TypeScript',
        description: ':gem: An open, evidence-backed handbook of classical and quantum cryptography concepts built to stay legible across decades and teams.',
        createdAt: '2018-04-01T00:00:00Z',
        pushedAt: '2026-03-01T00:00:00Z',
      },
      {
        name: 'alice-dev-site',
        url: 'https://github.com/alice-dev/alice-dev-site',
        language: 'Markdown',
        description: 'Personal homepage for alice-dev with notes',
        createdAt: '2019-01-01T00:00:00Z',
        pushedAt: '2026-01-01T00:00:00Z',
      },
    ],
    recentRepos: overrides.recentRepos ?? [],
    flagshipRepos: overrides.flagshipRepos ?? [],
  };
}

test('buildRoleCardEvidence retains full descriptions, skips login repos, drops blank gaps, preserves 10y trend and bio', () => {
  const { packet, sourceMap } = buildRoleCardEvidence(makeProfile());
  const allText = packet.evidence.map(e => e.text).join('\n');
  assert.match(allText, /\[atlas-notes\]（置顶，2018年创建，最近更新于2026年，TypeScript）An open, evidence-backed handbook.*legible across decades and teams\./);
  assert.doesNotMatch(allText, /alice-dev/);
  assert.doesNotMatch(allText, /相邻两次有记录/);
  assert.match(allText, /周末/);
  assert.match(allText, /公开日历各年记录：2019年100次.*2026年800次/);
  assert.match(allText, /公开账号注册于2014年/);
  assert.match(allText, /Keep things bright and clear/);
  assert.equal(sourceMap.length, packet.evidence.length);
  assert.deepEqual(sourceMap.at(-1).sourceRefs, ['B1']);

  assert.throws(() => buildRoleCardEvidence(makeProfile({ meta: { includesPrivate: true } })));
  assert.throws(() => buildRoleCardEvidence(makeProfile({ meta: { publicCalendar: false } })));
});

test('roleCardPrompt returns distinct A/B/C prompts and builds Flash requests', () => {
  const prompts = ROLE_CARD_ARMS.map(arm => roleCardPrompt(arm));
  assert.equal(new Set(prompts).size, 3);
  assert.throws(() => roleCardPrompt('D'));
  assert.throws(() => roleCardPrompt('toString'));

  const { packet } = buildRoleCardEvidence(makeProfile());
  const req = roleCardFlashRequest(packet, 'A');
  assert.equal(req.reasoning_effort, 'none');
  assert.equal(req.temperature, 0.45);
  assert.equal(req.max_tokens, 1024);
  assert.equal(req.messages[0].content, prompts[0]);
});

test('checkRoleCard validates full role card contract strictly', () => {
  const { packet } = buildRoleCardEvidence(makeProfile());
  const valid = {
    movieWork: '《火星救援》',
    movieRole: '马克·沃特尼',
    roleReason: '你把跨年的积累和眼前的难题拆解得清清楚楚，总有办法让事情运转起来。',
    archetypeTitle: '火星园丁',
    tagline: '再棘手的荒原，在你手里也能种出清晰的路。',
    gazeParagraph: '你把复杂的东西理出秩序，也总愿意替后来的人多留一份顺手的手册。很多年过去，你的节奏反而越发轻快利落，往前走吧，下一个好作品已经在路上。',
    traits: [
      { label: '把复杂理清', evidence: 'atlas-notes 把难懂的概念整理成清晰的公开手册。' },
      { label: '老树发新枝', evidence: '跨越多年度的公开记录在近期迎来新的高峰。' },
    ],
    palette: 'amber',
    refs: ['E1', 'E1', 'E2'],
  };
  assert.deepEqual(checkRoleCard(valid, packet).refs, ['E1', 'E2']);

  for (const patch of [
    { tagline: '十年磨一剑，2026年继续发光。' },
    { palette: 'purple' },
    { traits: [valid.traits[0]] },
    { traits: [...valid.traits, valid.traits[0], valid.traits[1]] },
    { refs: ['E99'] },
    { gazeParagraph: 'DeepSeek 觉得你很棒' },
    { roleReason: '见 E1 说明' },
  ]) {
    assert.throws(() => checkRoleCard({ ...valid, ...patch }, packet));
  }
});

test('roleCardV2 enforces crisp non-repetitive tagline and builds Flash request', () => {
  assert.equal(ROLE_CARD_V2_PROTOCOL, 'role-card-v2');
  const { packet } = buildRoleCardEvidence(makeProfile());
  const req = roleCardV2FlashRequest(packet);
  assert.equal(req.messages[0].content, roleCardV2Prompt);
  assert.equal(req.reasoning_effort, 'none');
  assert.equal(req.temperature, 0.45);
  assert.equal(req.max_tokens, 1024);

  const valid = {
    movieWork: '《白日梦想家》',
    movieRole: '沃尔特·米蒂',
    roleReason: '你总在看似日常的秩序里找到更远的方向，稳稳把想法做成现实。',
    archetypeTitle: '秩序远行者',
    tagline: '你让复杂安静下来，再把路铺向更远处。',
    gazeParagraph: '你的手艺有种让人安心的明朗，越是繁杂的角落，经过你梳理便越有章法。难得的是你从未停留在熟悉的地盘，总能带着一身轻快踏入新的季节。继续往前走吧，下一片更宽阔的风景正等你亲手打开。',
    traits: [
      { label: '把复杂理清', evidence: 'atlas-notes 将难懂的概念整理成清晰的公开手册。' },
      { label: '跨周期焕新', evidence: '多年公开记录在近期迎来新的创作高峰。' },
    ],
    palette: 'cobalt',
    refs: ['E1', 'E2'],
  };
  assert.deepEqual(checkRoleCardV2(valid, packet).refs, ['E1', 'E2']);

  for (const patch of [
    { tagline: '你把十年走成明亮的路，每一步都算数。' },
    { tagline: '你就是那个“把路铺平”的人。' },
    { tagline: '一'.repeat(33) },
    { gazeParagraph: valid.gazeParagraph + valid.tagline },
  ]) {
    assert.throws(() => checkRoleCardV2({ ...valid, ...patch }, packet));
  }
});

test('roleCardV21 rejects clichés and normalized tagline repetition', () => {
  assert.equal(ROLE_CARD_V21_PROTOCOL, 'role-card-v2.1');
  const { packet } = buildRoleCardEvidence(makeProfile());
  const req = roleCardV21FlashRequest(packet);
  assert.equal(req.messages[0].content, roleCardV21Prompt);
  assert.equal(req.reasoning_effort, 'none');
  assert.equal(req.temperature, 0.45);
  assert.equal(req.max_tokens, 1024);

  const valid = {
    movieWork: '《星际穿越》',
    movieRole: '约瑟夫·库珀',
    roleReason: '你习惯亲手校准仪表，把未知变量算进可控轨道，再果断推进。',
    archetypeTitle: '轨道校准师',
    tagline: '你把复杂拆进刻度里，每次出发都有底气。',
    gazeParagraph: '面对层层叠叠的难题，你从不靠运气碰答案，而是先量清边界，把关键部件打磨到可靠。当新周期掀起风浪，你手里的判断反而愈发锐利。继续往前推杆，更大的坐标系正在展开。',
    traits: [
      { label: '清晰手册', evidence: 'atlas-notes 将难懂的概念整理成清晰的公开手册。' },
      { label: '跨周期焕新', evidence: '多年公开记录在近期迎来新的创作高峰。' },
    ],
    palette: 'cobalt',
    refs: ['E1', 'E2'],
  };
  assert.deepEqual(checkRoleCardV21(valid, packet).refs, ['E1', 'E2']);

  for (const patch of [
    { tagline: '你给后来者留下一盏明灯。' },
    { gazeParagraph: valid.gazeParagraph + '让同行的人走得更稳。' },
    { roleReason: '你不声张地做好每件事。' },
    { gazeParagraph: valid.gazeParagraph + '你是个细心的匠人。' },
    { gazeParagraph: '你把复杂拆进刻度里，每次出发都有底气。下一段路依旧清晰。' },
    { roleReason: '因为你把复杂拆进刻度里，每次出发都有底气，所以值得信任。' },
  ]) {
    assert.throws(() => checkRoleCardV21({ ...valid, ...patch }, packet));
  }
});

test('local98 rolecard adapter prepares scrubbed payload, composes fallback, and normalizes punctuation', () => {
  assert.equal(ROLE_CARD_V21_PROMPT_VERSION, 'public-calendar-role-card-v2.1');
  const raw = {
    identity: { login: 'alice-dev', bio: 'Stay lucid and build', accountYears: 10.4, company: 'SecretCorp' },
    rhythm: { activeDays: 240, lastYearTotal: 1500, longestStreak: 28, weekendRatioPct: 22.4 },
    yearlyTrend: [
      { year: 2024, total: 800 },
      { year: 2025, total: 1100 },
      { year: 2026, total: 1500 },
    ],
    pinned: [
      { name: 'atlas-kit', desc: 'An open toolkit for organizing structured references cleanly', lang: 'TypeScript', spanYears: 3.2, stars: 999 },
      { name: 'alice-dev-site', desc: 'Personal homepage for alice-dev', lang: 'HTML', spanYears: 2 },
    ],
    flagshipRepos: [
      { name: 'atlas-kit', desc: 'Duplicate should be skipped', lang: 'TypeScript', readmeSnippet: 'top secret' },
      { name: 'trace-bar', desc: 'Turns opaque reasoning delays into a clear warm indicator', lang: 'TypeScript', spanYears: 1.5, forks: 42 },
    ],
    recentRepos: [],
  };
  const packet = prepareRoleCardEvidenceFromSoulPayload(raw);
  const serialized = JSON.stringify(packet);
  assert.match(serialized, /\[atlas-kit\]/);
  assert.match(serialized, /\[trace-bar\]/);
  assert.match(serialized, /近一年公开日历有240天留下记录/);
  assert.match(serialized, /周末记录占比约22%/);
  assert.match(serialized, /2024年800次/);
  assert.match(serialized, /公开账号已使用约10年/);
  assert.match(serialized, /Stay lucid and build/);
  assert.doesNotMatch(serialized, /alice-dev|SecretCorp|999|top secret|42/);

  const emptyPacket = prepareRoleCardEvidenceFromSoulPayload({ identity: { login: 'empty' }, pinned: [], recentRepos: [], flagshipRepos: [] });
  const fallback = composeRoleCardNarrative(null, emptyPacket);
  assert.deepEqual(fallback.repairs, ['insufficient_evidence']);
  assert.equal(fallback.card.movieWork, '—');

  const edited = editRoleCardNarrative({ tagline: '你把复杂理清，每一步都利落', gazeParagraph: 'x' });
  assert.equal(edited.card.tagline, '你把复杂理清，每一步都利落。');
  assert.deepEqual(edited.repairs, ['tagline_period']);
});
