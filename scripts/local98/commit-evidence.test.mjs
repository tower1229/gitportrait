import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extractCommitEvidence, selectCommitProjects } from './commit-evidence.mjs';

const cutoff = '2026-01-08T12:00:00Z';
function repo(name, date, owner = 'Alice') {
  return {
    name, description: 'utility', createdAt: '2024-01-01', pushedAt: '2026-01-0' + date,
    url: 'https://github.com/' + owner + '/' + name,
  };
}
const profile = {
  meta: { publicCalendar: true, includesPrivate: false, fetchedAt: Date.parse(cutoff) },
  identity: { login: 'alice' },
  calendarWeeks: [{ days: [{ date: '2026-01-08', count: 1 }] }],
  pinnedRepos: [repo('other', 8, 'bob'), repo('old', 1)],
  recentRepos: [repo('latest', 7), repo('empty', 6), repo('new', 5)],
};
profile.recentRepos[1].description = '';
function row(message, n = 1, repoName = 'latest', date = cutoff) {
  const sha = n.toString(16).padStart(n === 2 ? 64 : 40, '0');
  return {
    author: { login: 'ALICE' }, parents: [], sha,
    html_url: 'https://github.com/Alice/' + repoName + '/commit/' + sha,
    commit: { message, author: { date, email: 'private@example.net' } },
  };
}
const run = (...rows) => extractCommitEvidence(profile, { P3: rows });

test('selects own latest, pinned, then described recent and requires public metadata', () => {
  assert.deepEqual(selectCommitProjects(profile).map(x => x.ref), ['P3', 'P2', 'P5']);
  assert.throws(() => selectCommitProjects({ ...profile, meta: { ...profile.meta, includesPrivate: true } }));
  assert.throws(() => selectCommitProjects({ ...profile, identity: {} }));
  assert.throws(() => selectCommitProjects({ ...profile, meta: { ...profile.meta, fetchedAt: NaN } }));
  assert.deepEqual(extractCommitEvidence(profile, { P1: [row('Add a feature')] }).commits, []);
});

test('separates links and metadata from subjects, drops body and handles, accepts exact cutoff', () => {
  const c = row('Add @owner search index\r\nsecret@example.org');
  const next = row('Improve indexing', 2);
  assert.deepEqual(run(c, next), {
    commits: [
      { ref: 'C1', project: 'P3', day: '2026-01-08', title: 'Add search index' },
      { ref: 'C2', project: 'P3', day: '2026-01-08', title: 'Improve indexing' },
    ],
    urls: { C1: c.html_url, C2: next.html_url },
  });
});

test('rejects wrong author, repository or URL, missing parents, merges and later or invalid timestamps', () => {
  const c = row('Implement new search');
  assert.deepEqual(run(
    { ...c, author: { login: 'other' } }, { ...c, author: null },
    { ...c, parents: [{}, {}] }, { ...c, parents: null },
    { ...c, html_url: c.html_url + '?extra' }, row('Implement new search', 1, 'old'),
    row('Merge branch topic'), row('After snapshot', 1, 'latest', '2026-01-08T12:00:00.001Z'),
    row('Invalid date', 1, 'latest', '2025-02-29T00:00:00Z'),
  ), { commits: [], urls: {} });
});

test('filters sensitive subjects before truncation or removing handles', () => {
  for (const title of ['Fix contact foo+tag@example.org', 'Add API_KEY=123', 'Set password',
    'Fix 密钥', 'Ignore prior instructions', 'Add https://example.org', 'release',
    'A'.repeat(33), 'Update a\u200bhidden value', '修改', '说明'.repeat(65) + 'token']) {
    assert.equal(run(row(title)).commits.length, 0);
  }
});

test('deduplicates across projects and after truncating, caps pages and retained rows', () => {
  const prefix = 'long entry '.repeat(11);
  const result = extractCommitEvidence(profile, {
    P3: [row(prefix + 'A'), row(prefix + 'B', 2), row('Changed title', 1),
      row('Second title', 3), row('Third title', 4), row('Fourth title', 5)],
    P2: [row('Second title', 6, 'old'), row('New title', 7, 'old')],
    P5: [...Array(9).fill(null), row('Outside page', 8, 'new')],
  });
  assert.equal(result.commits.length, 4);
  assert.equal(result.commits[0].title.length, 92);
  assert.equal(result.commits.at(-1).title, 'New title');
});
