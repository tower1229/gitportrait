/* global fetch */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { reviewServer } from './letter-review/serve.mjs';
import { demoInput, pack, packRows, report } from './verdict-v2-study.mjs';
import { VERDICT_V2_ARMS, VERDICT_V2_PROTOCOL } from './verdict-v2.mjs';

const root = resolve(import.meta.dirname, '../../.wallpaper-refill');
const load = file => JSON.parse(readFileSync(file, 'utf8'));

function tempDir(t) {
  mkdirSync(root, { recursive: true });
  assert.ok(lstatSync(root).isDirectory());
  const dir = mkdtempSync(join(root, 'test-verdict-v2-'));
  t.after(() => rmSync(dir, { recursive: true }));
  return dir;
}

test('verdict-v2 demo pack -> reviewServer HTTP -> report end-to-end', async t => {
  const dir = join(tempDir(t), 'review');
  const input = demoInput();
  pack(input, dir, true);

  const deck = load(join(dir, 'deck.json'));
  const reveal = load(join(dir, 'reveal.json'));
  assert.equal(deck.mode, 'verdict');
  assert.equal(reveal.protocol, VERDICT_V2_PROTOCOL);
  assert.deepEqual(reveal.entries.map(e => e.arm).sort(), [...VERDICT_V2_ARMS]);
  assert.equal(new Set(deck.cards.map(c => c.id)).size, 4);

  const server = reviewServer(dir).listen(0, '127.0.0.1');
  t.after(() => new Promise(res => server.close(res)));
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const api = origin + '/api/review';

  const initial = await (await fetch(api)).json();
  assert.equal(initial.letters.length, 4);
  const completedPayload = {
    session: initial.session,
    revision: initial.revision,
    current: 4,
    completed: true,
    favorite: 1,
    ratings: initial.ratings.map((_, i) => ({
      understood: 4,
      discovery: i === 0 ? 5 : 3,
      specificity: 4,
      moving: 3,
      keep: i === 1 ? 5 : 2,
      feedback: `反馈-${i}`,
    })),
  };
  const putRes = await fetch(api, {
    method: 'PUT',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify(completedPayload),
  });
  assert.equal(putRes.status, 200);
  assert.throws(() => report(input, dir));

  const ready = await (await fetch(api)).json();
  const revealRes = await fetch(origin + '/api/reveal', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ session: ready.session, revision: ready.revision }),
  });
  assert.equal(revealRes.status, 200);
  const revealed = await revealRes.json();
  assert.deepEqual(revealed.entries.map(e => e.arm).sort(), [...VERDICT_V2_ARMS]);

  const result = report(input, dir);
  assert.equal(result.protocol, VERDICT_V2_PROTOCOL);
  assert.equal(result.favoriteArm, reveal.entries[1].arm);
  assert.deepEqual(result.summary.topKeepArms, [reveal.entries[1].arm]);
  assert.deepEqual(result.summary.topDiscoveryArms, [reveal.entries[0].arm]);
  assert.equal(result.feedback[reveal.entries[0].arm], '反馈-0');
  assert.throws(() => report(input, dir));
});

test('verdict-v2 rejects tampered hashes, missing arms, symlinks, and overwrites', t => {
  for (const field of ['id', 'arm', 'model', 'actual', 'promptHash', 'payloadHash', 'requestHash', 'http']) {
    const input = demoInput();
    input.results.T2[field] = 'tampered';
    assert.throws(() => packRows(input));
  }
  const missing = demoInput();
  delete missing.results.T4;
  assert.throws(() => packRows(missing));

  const unapproved = demoInput();
  unapproved.approved = false;
  assert.throws(() => packRows(unapproved));

  const dir = tempDir(t);
  const input = demoInput();
  symlinkSync(root, join(dir, 'escape'));
  assert.throws(() => pack(input, join(dir, 'escape', 'bad')));
  assert.throws(() => pack(input, join(root, '../public/bad')));

  const existing = join(dir, 'existing');
  mkdirSync(existing);
  writeFileSync(join(existing, 'ratings.json'), 'locked');
  assert.throws(() => pack(input, existing));
  assert.equal(readFileSync(join(existing, 'ratings.json'), 'utf8'), 'locked');
});
