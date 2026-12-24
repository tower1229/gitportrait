import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { reviewServer } from './letter-review/serve.mjs';
import { demoInput, pack, pairRows, report } from './verdict-pairs.mjs';

const root = resolve(import.meta.dirname, '../../.wallpaper-refill');
const load = file => JSON.parse(readFileSync(file, 'utf8'));
function temp(t) {
  mkdirSync(root, { recursive: true });
  assert.ok(lstatSync(root).isDirectory());
  const dir = mkdtempSync(join(root, 'test-pairs-'));
  t.after(() => rmSync(dir, { recursive: true }));
  return dir;
}

test('each row uses only the cited material from the matching packet', () => {
  const input = demoInput();
  for (const r of Object.values(input.results)) r.verdict.refs = r.draft.refs = ['E2'];
  const rows = pairRows(input);
  assert.deepEqual(rows.map(row => row.arm), ['A', 'B', 'C', 'D']);
  assert.deepEqual(rows[0].evidence, rows[1].evidence);
  assert.deepEqual(rows[2].evidence, rows[3].evidence);
  assert.match(rows[0].evidence[0], /^E2 .*H1.*公开日历/u);
  assert.match(rows[2].evidence[0], /^E2 .*C1.*说明文件/u);
  assert.equal(rows[2].evidence.length, 1);
});

test('reject swapped conditions, unmatched receipts, missing approval and invalid references', () => {
  for (const field of ['id', 'key', 'model', 'actual', 'payloadHash', 'promptHash', 'requestHash', 'http']) {
    const input = demoInput();
    input.results.D[field] = 'wrong';
    assert.throws(() => pairRows(input));
  }
  for (const modify of [
    x => x.approved = false, x => x.results.A = x.results.C, x => x.results.C = x.results.D,
    x => x.results.B.verdict.text = '另一条判词', x => x.results.C.draft.refs = ['E999'],
    x => x.results.A.draft.text = x.results.A.verdict.text = 'Flash', x => x.works[0] = '另一件作品',
    x => delete x.results.B, x => x.heliumMaxTokens = 1440,
  ]) {
    const input = demoInput();
    modify(input);
    assert.throws(() => pairRows(input));
  }
});

test('private directories only, rejecting intermediate symlinks and existing ratings', t => {
  const dir = temp(t);
  const input = demoInput();
  symlinkSync(root, join(dir, 'alias'));
  assert.throws(() => pack(input, join(dir, 'alias', 'forbidden')));
  assert.throws(() => pack(input, join(root, '../public/forbidden')));
  writeFileSync(join(dir, 'ratings.json'), 'saved');
  assert.throws(() => pack(input, dir));
  assert.equal(readFileSync(join(dir, 'ratings.json'), 'utf8'), 'saved');
});

for (const n of [3, 4]) test(n + ' cards, compatible with review service and locked scoring', t => {
  const dir = join(temp(t), 'review');
  const input = demoInput(n);
  pack(input, dir);
  const deck = load(join(dir, 'deck.json'));
  const { entries } = load(join(dir, 'reveal.json'));
  assert.deepEqual(entries.map(x => x.arm).sort(), n === 3 ? ['B', 'C', 'D'] : ['A', 'B', 'C', 'D']);
  assert.equal(deck.mode, 'verdict');
  assert.equal(new Set(deck.cards.map(x => x.id)).size, n);
  for (const card of deck.cards) assert.deepEqual(Object.keys(card), ['id', 'text']);
  const saved = {
    version: 1, revision: 2, current: n, completed: true, revealed: false, favorite: null,
    deckHash: load(join(dir, 'manifest.json')).deckHash,
    ratings: deck.cards.map(({ id }, i) => ({ id, feedback: '', understood: i + 1, discovery: 2, specificity: 3, moving: 4, keep: 5 })),
  };
  const store = () => writeFileSync(join(dir, 'ratings.json'), JSON.stringify(saved));
  store();
  assert.throws(() => report(input, dir));
  saved.revealed = true;
  saved.ratings[0].keep = 0;
  store();
  assert.throws(() => report(input, dir));
  saved.ratings[0].keep = 5;
  store();
  reviewServer(dir).close();
  report(input, dir);
  const { scores, differences } = load(join(dir, 'report.json'));
  entries.forEach(({ arm }, i) => assert.deepEqual(scores[arm], [i + 1, 2, 3, 4, 5]));
  assert.deepEqual(Object.keys(differences), n === 3 ? ['D-B', 'D-C'] : ['C-A', 'D-B', 'B-A', 'D-C']);
  assert.equal(differences['D-C'][0], scores.D[0] - scores.C[0]);
  assert.throws(() => report(input, dir));
});
