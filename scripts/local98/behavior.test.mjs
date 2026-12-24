import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { test } from 'node:test';
import { extractBehavior } from './behavior.mjs';

function profile(counts = [0]) {
  const days = counts.map((count, index) => ({
    date: new Date(Date.UTC(2024, 1, 28 + index)).toISOString().slice(0, 10), count,
  }));
  return {
    meta: { publicCalendar: true, includesPrivate: false, yearsPartial: false },
    calendarWeeks: [{ days: days.slice(0, 4) }, { days: days.slice(4) }],
    yearlyTrend: [{ year: 2023, total: 0 }, { year: 2024, total: 41 }],
  };
}

function repo(name = 'project', owner = 'account') {
  return {
    name, url: 'https://github.com/' + owner + '/' + name,
    createdAt: '2012-01-01T00:00:00Z', pushedAt: '2024-02-29T09:55:00Z',
    language: 'Rust', topics: ['cli', 'terminal'],
    description: 'Terminal utility by @account https://example.org/account',
  };
}

test('requires explicit public-only profile and rejects even a duplicate private project', () => {
  for (const meta of [null, {}, { publicCalendar: true }, { includesPrivate: false },
    { publicCalendar: false, includesPrivate: false },
    { publicCalendar: true, includesPrivate: true },
    { publicCalendar: 'true', includesPrivate: false },
    { publicCalendar: true, includesPrivate: 'false' }]) {
    assert.throws(() => extractBehavior({ ...profile(), meta }), /public calendar/);
  }
  for (const flags of [{ private: true }, { isPrivate: true }, { visibility: 'INTERNAL' }]) {
    assert.throws(() => extractBehavior({
      ...profile(), pinnedRepos: [repo()], recentRepos: [{ ...repo(), ...flags }],
    }), /Non-public/);
  }
});

test('keeps model data separate from audit URLs, identity, README and calculated judgments', () => {
  const p = profile();
  p.identity = { login: 'account', name: 'sensitive' };
  p.rhythm = { activeDays: 37, rhythmTypeZh: 'sensitive' };
  p.pinnedRepos = [{ ...repo(), readmeSnippet: 'sensitive' }];
  p.recentRepos = [repo('project', 'ACCOUNT'), repo('project', 'other')];
  const { input, urls } = extractBehavior(p);
  assert.deepEqual(urls, { P1: repo().url, P2: repo('project', 'other').url });
  assert.deepEqual(input.projects[0], {
    ref: 'P1', name: 'project', lang: 'Rust', desc: 'Terminal utility by',
    pinned: true, created: '2012-01-01', pushed: '2024-02-29', topics: ['cli', 'terminal'],
  });
  assert.equal(input.projects[1].pinned, false);
  assert.doesNotMatch(JSON.stringify(input), /sensitive|account|https|37 天/);
  assert.match(input.signals.at(-1).text, /不能据此认定作者/);
});

test('counts recorded days once across leap day, weeks and months and distinguishes totals', () => {
  const { input: { signals } } = extractBehavior(profile([0, 2, 5, 10, 1, 0, 0]));
  assert.match(signals[0].text, /2024-02-28 至 2024-03-05，7 天中 4 天有贡献记录，合计 18 次/);
  assert.match(signals[1].text, /周一至周五有记录 2 天，周末 2 天。最长连续有记录 4 天/);
  assert.match(signals[2].text, /2024-02\/1 2024-03\/3/);
  assert.match(signals[3].text, /2023\/0 2024\/41/);
});

test('only reports gaps bounded by two recorded days and never extrapolates missing years', () => {
  const p = profile([1, ...Array(7).fill(0), 1, ...Array(15).fill(0)]);
  p.meta.yearsPartial = true;
  const { input: { signals } } = extractBehavior(p);
  assert.match(signals.at(-1).text, /2024-02-28 和 2024-03-07，中间 7 天无记录/);
  assert.doesNotMatch(JSON.stringify(signals), /2023|各年/);
  const blank = extractBehavior(profile(Array(30).fill(0))).input.signals;
  assert.match(blank[0].text, /30 天中 0 天有贡献记录/);
  assert.doesNotMatch(JSON.stringify(blank), /最大间隔|最长连续/);
});

test('rejects missing, inconsistent or malformed source fields', () => {
  assert.throws(() => extractBehavior(profile([])), /Missing daily/);
  for (const count of [-1, null, '0', 0.5]) {
    assert.throws(() => extractBehavior(profile([count])), /count/);
  }
  for (const date of ['2024-02-28', '2024-02-30', '2024-03-01', '2024-02-29extra']) {
    const p = profile([1, 1]);
    p.calendarWeeks[0].days[1].date = date;
    assert.throws(() => extractBehavior(p), /date/);
  }
  for (const bad of [{ url: 'https://other.example/a/project' }, { name: 'wrong' },
    { language: { login: 'account' } }, { topics: [{ readme: 'text' }] }]) {
    assert.throws(() => extractBehavior({ ...profile(), recentRepos: [{ ...repo(), ...bad }] }),
      /Invalid repository/);
  }
});

test('limits UTF-8 bytes deterministically and retains only cited audit URLs', () => {
  const p = profile([1]);
  p.recentRepos = Array.from({ length: 20 }, (_, i) => ({
    ...repo('repo' + i), description: '🚀'.repeat(150),
  }));
  const { input, urls } = extractBehavior(p);
  assert.ok(input.projects.length > 0 && input.projects.length < 12);
  assert.ok(Buffer.byteLength(JSON.stringify(input)) <= 4500);
  assert.equal(input.projects[0].desc, '🚀'.repeat(109) + '…');
  assert.deepEqual(Object.keys(urls), input.projects.map(p => p.ref));
  assert.deepEqual(extractBehavior(p), { input, urls });
});
