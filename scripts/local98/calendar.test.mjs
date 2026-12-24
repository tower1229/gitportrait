/* global AbortSignal, Response */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchCalendar } from './calendar.mjs';

function calendar({ from, days, range, numbers = {} }) {
  const total = Object.values(numbers).reduce((sum, contribution) => sum + contribution, 0);
  const title = '<h2 id="js-contribution-activity-description">' +
    total.toLocaleString('en-US') + ' contributions in ' + range + '</h2>';
  const cells = Array.from({ length: days }, (_, i) => {
    const day = new Date(from);
    day.setUTCDate(day.getUTCDate() + i);
    const date = day.toISOString().slice(0, 10);
    const id = 'contribution-day-component-' + day.getUTCDay() + '-' + i;
    const contribution = numbers[i] ?? 0;
    const text = contribution === 0 ? 'No contributions' :
      contribution === 1 ? '1 contribution' : contribution.toLocaleString('en-US') + ' contributions';
    return '<td data-date="' + date + '" id="' + id + '" role="gridcell"></td>' +
      '<tool-tip data-type="label" for="' + id + '">' + text + ' on ' + date + '.</tool-tip>';
  });
  // The endpoint sends rows by weekday and a calendar does not read them that way.
  return title + cells.toReversed().join('\n');
}

const rolling = calendar({ from: '2025-12-21', days: 369, range: 'the last year',
  numbers: { 0: 1, 6: 1000, 7: 3 } });
const older = calendar({ from: '2024-01-01', days: 366, range: '2024' });
const html = (body, status = 200) => new Response(body, {
  status, headers: { 'content-type': 'text/html; charset=utf-8' },
});

test('fetches a rolling calendar anonymously and orders weeks from Sunday', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => html(rolling));
  const result = await fetchCalendar('repo-owner');
  const [url, init] = request.mock.calls[0].arguments;
  assert.equal(String(url), 'https://github.com/users/repo-owner/contributions');
  assert.equal(init.credentials, 'omit');
  assert.equal(init.headers['Accept-Language'], 'en-US');
  assert.equal(init.redirect, 'error');
  assert.ok(init.signal instanceof AbortSignal);
  assert.equal(result.totalContributions, 1004);
  assert.equal(result.weeks.length, 53);
  assert.deepEqual(result.weeks[0].contributionDays[0],
    { date: '2025-12-21', weekday: 0, contributionCount: 1 });
  assert.deepEqual(result.weeks[0].contributionDays[6],
    { date: '2025-12-27', weekday: 6, contributionCount: 1000 });
  assert.deepEqual(result.weeks[1].contributionDays[0],
    { date: '2025-12-28', weekday: 0, contributionCount: 3 });
  assert.deepEqual(result.weeks[1].contributionDays[1],
    { date: '2025-12-29', weekday: 1, contributionCount: 0 });
});

test('fetches an explicit whole year and distinguishes an observed zero', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => html(older));
  assert.deepEqual(await fetchCalendar('repo-owner', 2024), { totalContributions: 0 });
  assert.equal(String(request.mock.calls[0].arguments[0]),
    'https://github.com/users/repo-owner/contributions?from=2024-01-01&to=2024-12-31');
});

test('rejects invalid inputs before a network request', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => html(older));
  for (const login of ['', '-edge', 'edge-', 'me/other', 'a'.repeat(40), undefined]) {
    await assert.rejects(fetchCalendar(login), TypeError);
  }
  for (const year of ['2024', 2024.5, null, 999, new Date().getUTCFullYear() + 1]) {
    await assert.rejects(fetchCalendar('repo-owner', year), TypeError);
  }
  assert.equal(request.mock.callCount(), 0);
});

test('rejects failed requests and invalid or inconsistent HTML', async t => {
  const failures = [
    [html('upstream failure', 503), /HTTP 503/],
    [new Response('{"calendar":[]}', { headers: { 'content-type': 'application/json' } }), /expected HTML/],
    [html('<h2>Something else</h2>'), /missing total/],
    [html(rolling.replace('1,004 contributions', '0 contributions')), /do not match the total/],
    [html(rolling.replace('1 contribution on', 'unavailable on')), /malformed day tooltip/],
    [html(rolling.replace('data-date="2025-12-21"', 'data-date="2025-02-30"')), /malformed contribution day/],
    [html(older.replace('2024-12-31', '2024-12-30')), /not consecutive/, 2024],
  ];
  let response;
  const request = t.mock.method(globalThis, 'fetch', async () => response);
  for (const [fixture, expected, year] of failures) {
    response = fixture;
    await assert.rejects(fetchCalendar('repo-owner', year), expected);
  }
  assert.equal(request.mock.callCount(), failures.length);
});
