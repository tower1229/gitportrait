import test from 'node:test';
import assert from 'node:assert/strict';
import { auditLetter } from './letter-audit.mjs';

const input = { projects: [{ ref: 'P1' }], signals: [], commits: [
  { ref: 'C1', day: '2025-11-12' },
  { ref: 'C2', day: '2026-07-03' },
  { ref: 'C3', day: '2026-07-03' },
] };
const audit = (refs, text = '同一天，你还做了另一件事。') => auditLetter({ text, refs }, input);

test('same-day claims cannot borrow uncited records or use duplicates as support', () => {
  for (const refs of [['P1'], ['C2', 'C2'], ['C1', 'C2']]) {
    assert.deepEqual(audit(refs).flags, ['same_day_without_pair']);
  }
});

test('mixed dates go to review, preserving both the text and timeline', () => {
  const draft = { text: '你在当天又加了测试。', refs: ['C3', 'C1', 'C2'] };
  const original = JSON.stringify(draft);
  assert.deepEqual(auditLetter(draft, input), {
    flags: ['same_day_ambiguous_pair'],
    dates: [{ day: '2025-11-12', refs: ['C1'] }, { day: '2026-07-03', refs: ['C2', 'C3'] }],
  });
  assert.equal(JSON.stringify(draft), original);
  assert.deepEqual(audit(['C2', 'C3']).flags, []);
  assert.deepEqual(audit(['C1', 'C2'], '你又回来加了测试。').flags, []);
});

test('unknown refs and impossible dates cannot silently pass triage', () => {
  assert.throws(() => audit(['C7']), TypeError);
  assert.throws(() => auditLetter({ text: '当天', refs: ['C1'] },
    { ...input, commits: [{ ref: 'C1', day: '2026-02-30' }] }), TypeError);
});
