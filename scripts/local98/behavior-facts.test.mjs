import test from 'node:test';
import assert from 'node:assert/strict';
import { behaviorFacts } from './behavior-facts.mjs';

function profile(counts) {
  const days = counts.map((count, index) => ({
    date: new Date(Date.UTC(2024, 1, 1 + index)).toISOString().slice(0, 10),
    count,
  }));
  return {
    meta: { publicCalendar: true, includesPrivate: false, yearsPartial: false },
    calendarWeeks: [{ days: days.slice(0, 7) }, { days: days.slice(7) }],
    identity: { login: 'secretName' },
    yearlyTrend: [],
  };
}

test('requires an explicit public-only snapshot and rejects bad dates and counts', () => {
  for (const meta of [{}, { includesPrivate: false }, { publicCalendar: true },
    { publicCalendar: true, includesPrivate: true }, { publicCalendar: false, includesPrivate: false }]) {
    assert.throws(() => behaviorFacts({ ...profile([1]), meta }), TypeError);
  }
  for (const count of [-1, NaN, 1.2, '2', null]) {
    assert.throws(() => behaviorFacts(profile([count])), TypeError);
  }
  for (const date of ['2024-02-01', '2024-02-03', '2024-02-30', '2024-02-02T00:00:00Z']) {
    const p = profile([1, 1]);
    p.calendarWeeks[0].days[1].date = date;
    assert.throws(() => behaviorFacts(p), TypeError);
  }
});

test('reports only interior gaps and leaves thin evidence thin', () => {
  assert.equal(behaviorFacts(profile([0, 0])).length, 1);
  assert.equal(behaviorFacts(profile([0, 1, 0])).length, 1);
  const facts = behaviorFacts(profile([0, 0, 0, 1, 1, 0, 2, 0, 0]));
  assert.match(facts[0], /9天里有3天.*最长连续2天/);
  assert.match(facts[1], /空了1天.*2024-02-05到2024-02-07/);
});

test('uses UTC, sums a full rolling four weeks across leap day, and compares adjacent weeks', () => {
  const facts = behaviorFacts(profile([...Array(28).fill(1), ...Array(28).fill(3)]));
  assert.match(facts[1], /周末16天中有16天.*共32次.*周一至周五40天中有40天，共80次/);
  assert.match(facts[2], /2024-02-29到2024-03-27，28天合计84次.*前四周有28天共28次/);
  const tied = behaviorFacts(profile(Array(56).fill(1)));
  assert.match(tied[2], /2024-02-01到2024-02-28.*后四周有28天共28次/);
});

test('does not infer a complete history or join unrelated projects', () => {
  const p = profile([1, 2]);
  p.yearlyTrend = [{ year: 2023, total: 9 }, { year: 2024, total: 3 }];
  const commits = [
    { day: '2024-02-02', project: 'P1', title: 'update README secretName https://example.org' },
    { day: '2020-01-01', project: 'P1', title: 'remove secretName' },
    { day: '2019-01-01', project: 'P2', title: 'tests for secretName' },
  ];
  const before = globalThis.structuredClone({ p, commits });
  const facts = behaviorFacts(p, commits);
  assert.deepEqual({ p, commits }, before);
  assert.deepEqual(behaviorFacts(p, commits), facts);
  assert.doesNotMatch(facts.join(''), /[a-z]/i);
  assert.match(facts[1], /2023年9次、2024年3次，末年截至采集日/);
  assert.match(facts[2], /2020-01-01.*2024-02-02.*清理或移除、说明文字/);
  assert.match(facts[3], /2019-01-01.*检查或试验/);
  p.meta.yearsPartial = true;
  assert.equal(behaviorFacts(p).length, 1);
  for (const flag of [{ private: true }, { isPrivate: true }, { visibility: 'PRIVATE' }]) {
    assert.throws(() => behaviorFacts(p, [{ ...commits[0], ...flag }]), TypeError);
  }
  assert.throws(() => behaviorFacts(p, Array(4).fill(commits[0])), RangeError);
  assert.throws(() => behaviorFacts(p, [1, 2, 3, 4].map(n => ({ ...commits[0], project: 'P' + n }))), RangeError);
});
