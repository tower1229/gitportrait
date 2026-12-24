/* global AbortSignal, URL, fetch */
const loginPattern = /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i;
const cellPattern = /^contribution-day-component-\d+-\d+$/;
const numberPattern = '(?:\\d{1,3}(?:,\\d{3})+|\\d+)';
const headingPattern = new RegExp(
  '^(' + numberPattern + ') contributions? in (the last year|\\d{4})$',
);
const countPattern = new RegExp('^(' + numberPattern + ') contributions? on ');
const millisPerDay = 86_400_000;

function formatError(message) {
  return new Error('Invalid GitHub contributions calendar: ' + message);
}

function attribute(markup, name) {
  const match = new RegExp('(?:^|\\s)' + name + '=(?:"([^"]*)"|\'([^\']*)\')', 'i').exec(markup);
  return match?.[1] ?? match?.[2];
}

function visibleText(markup) {
  return markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function count(value) {
  const number = Number(value.replaceAll(',', ''));
  if (!Number.isSafeInteger(number)) throw formatError('contribution count is out of range');
  return number;
}

function parseCalendar(html, year) {
  const heading = Array.from(html.matchAll(/<h2\b([^>]*)>([\s\S]*?)<\/h2>/gi))
    .find(([, attributes]) => attribute(attributes, 'id') === 'js-contribution-activity-description');
  const summary = heading && headingPattern.exec(visibleText(heading[2]));
  if (!summary || summary[2] !== (year === undefined ? 'the last year' : String(year))) {
    throw formatError('missing total or unexpected year');
  }
  const totalContributions = count(summary[1]);

  const tooltips = new Map();
  for (const [, attributes, body] of html.matchAll(/<tool-tip\b([^>]*)>([\s\S]*?)<\/tool-tip>/gi)) {
    const id = attribute(attributes, 'for');
    if (!cellPattern.test(id ?? '')) continue;
    const text = visibleText(body);
    const match = countPattern.exec(text);
    if (tooltips.has(id) || (!match && !text.startsWith('No contributions on '))) {
      throw formatError('duplicate or malformed day tooltip');
    }
    tooltips.set(id, match ? count(match[1]) : 0);
  }

  const days = [];
  for (const [, attributes] of html.matchAll(/<td\b([^>]*)>/gi)) {
    const id = attribute(attributes, 'id');
    if (!cellPattern.test(id ?? '')) continue;
    const date = attribute(attributes, 'data-date');
    const timestamp = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(date) : NaN;
    if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date ||
        !tooltips.has(id) || (year !== undefined && !date.startsWith(year + '-'))) {
      throw formatError('missing or malformed contribution day');
    }
    days.push({ date, timestamp, contributionCount: tooltips.get(id) });
    tooltips.delete(id);
  }
  if (!days.length || tooltips.size) throw formatError('unpaired contribution days');

  days.sort((a, b) => a.timestamp - b.timestamp);
  if (days.some(({ timestamp }, index) => index && timestamp - days[index - 1].timestamp !== millisPerDay)) {
    throw formatError('contribution days are not consecutive');
  }
  if (year === undefined && (days.length < 365 || days.length > 373)) {
    throw formatError('incomplete rolling date range');
  }
  if (year !== undefined && year < new Date().getUTCFullYear() &&
      (days[0].date !== year + '-01-01' || days.at(-1).date !== year + '-12-31')) {
    throw formatError('incomplete calendar year');
  }
  if (days.reduce((sum, day) => sum + day.contributionCount, 0) !== totalContributions) {
    throw formatError('daily contribution counts do not match the total');
  }

  if (year !== undefined) return { totalContributions };
  const weeks = [];
  for (const { date, timestamp, contributionCount } of days) {
    const weekday = new Date(timestamp).getUTCDay();
    if (weekday === 0 || !weeks.length) weeks.push({ contributionDays: [] });
    weeks.at(-1).contributionDays.push({ date, weekday, contributionCount });
  }
  return { totalContributions, weeks };
}

export async function fetchCalendar(login, year) {
  if (typeof login !== 'string' || !loginPattern.test(login)) throw new TypeError('Invalid GitHub login');
  if (year !== undefined && (!Number.isInteger(year) || year < 1000 || year > new Date().getUTCFullYear())) {
    throw new TypeError('Invalid contribution calendar year');
  }

  const url = new URL('/users/' + login + '/contributions', 'https://github.com');
  if (year !== undefined) {
    url.searchParams.set('from', year + '-01-01');
    url.searchParams.set('to', year + '-12-31');
  }
  const response = await fetch(url, {
    credentials: 'omit',
    headers: { Accept: 'text/html', 'Accept-Language': 'en-US' },
    redirect: 'error',
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error('GitHub contributions calendar returned HTTP ' + response.status);
  if (!/^text\/html\b/i.test(response.headers.get('content-type') ?? '')) {
    throw formatError('expected HTML');
  }
  return parseCalendar(await response.text(), year);
}
