import assert from 'node:assert/strict';
import test from 'node:test';
import { letterPrompt, readLetter } from './letter-strategies.mjs';

const evidence = { projects: [{ ref: 'P2' }], signals: [{ ref: 'S1' }], commits: [{ ref: 'C3' }] };

test('letter experiment has exactly three distinct, fixed tasks', () => {
  const prompts = ['work', 'pattern', 'letter'].map(letterPrompt);
  assert.equal(new Set(prompts).size, 3);
  for (const key of ['__proto__', 'toString', '', 'unknown']) assert.throws(() => letterPrompt(key));
});

test('preserve paragraphs, strip untrusted metadata, deduplicate valid citations', () => {
  const text = '你在这里停了一下。\n\n我也想再看一眼。';
  const value = readLetter({ text: ' ' + text, refs: ['C3', 'C3', 'P2', 'S1'], other: 'hidden' }, evidence);
  assert.deepEqual(value, { text, refs: ['C3', 'P2', 'S1'] });
});

test('reject empty, oversized or untraceable output without guessing missing citations', () => {
  for (const refs of [[], null, 'C3', ['P1'], ['C3', 'S4'], [3], [{}]]) {
    assert.throws(() => readLetter({ text: '你', refs }, evidence), TypeError);
  }
  for (const text of [null, '  ', '字'.repeat(801), {}, 1]) {
    assert.throws(() => readLetter({ text, refs: ['C3'] }, evidence), TypeError);
  }
});
