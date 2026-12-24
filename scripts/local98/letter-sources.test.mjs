import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makePacket, checkReply } from './letter-sources.mjs';

const base = [{ kind: '公开简介', excerpt: '水流向低处', login: 'hidden' }];
const writing = { kind: '本人文章', excerpt: '一段话', url: 'https://example.org' };
const personal = { kind: '本人自述', excerpt: '我喜欢新的东西' };

test('same base across arms, no identities, source URLs or private fields in the packet', () => {
  const { evidence } = makePacket(base, []);
  assert.deepEqual(evidence, [{ ref: 'E1', kind: '公开简介', excerpt: '水流向低处' }]);
  for (const addition of [writing, personal]) {
    const mixed = makePacket(base, [addition]);
    assert.deepEqual(mixed.evidence.slice(0, 1), evidence);
    assert.deepEqual(Object.keys(mixed.evidence[1]), ['ref', 'kind', 'excerpt']);
  }
});

test('prevent mixing personal and public writing arms and reject unsafe or oversized excerpts', () => {
  assert.throws(() => makePacket(base, [writing, personal]));
  assert.throws(() => makePacket([personal], []));
  assert.throws(() => makePacket([], [writing]));
  assert.throws(() => makePacket(base, base));
  for (const excerpt of ['a@b.io', 'https://localhost', 'x\u202ey', ' ', '字'.repeat(1201)]) {
    assert.throws(() => makePacket(base, [{ ...personal, excerpt }]));
  }
  assert.throws(() => makePacket(base, Array(5).fill({ ...writing, excerpt: '字'.repeat(1000) })), RangeError);
});

test('validate citations against current arm, preserve paragraphs and hide provenance', () => {
  const packet = makePacket(base, [writing]);
  const text = '你喜欢水吗？\n\n我也喜欢。';
  const draft = { text, refs: ['E2', 'E2'], metadata: 'hidden' };
  assert.deepEqual(checkReply(draft, packet), { text, refs: ['E2'] });
  assert.throws(() => checkReply(draft, makePacket(base, [])));
  for (const patch of [{ text: '' }, { refs: [] }, { text: '证据E1。' }, { refs: ['E1','E3'] }]) {
    assert.throws(() => checkReply({ ...draft, ...patch }, packet));
  }
});
