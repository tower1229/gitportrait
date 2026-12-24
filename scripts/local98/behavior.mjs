import { Buffer } from 'node:buffer';

const day = 86_400_000;

function date(value) {
  const ymd = value?.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd) || !Number.isFinite(Date.parse(ymd)) ||
      new Date(ymd).toISOString().slice(0, 10) !== ymd) {
    throw new TypeError('Invalid profile date');
  }
  return ymd;
}

function count(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new TypeError('Invalid calendar count');
  return value;
}

function calendarSignals({ calendarWeeks, yearlyTrend, meta }) {
  const days = calendarWeeks.flatMap(w => w.days);
  let active = 0;
  let previous;
  const months = new Map();
  let weekend = 0;
  let total = 0;
  let run = 0;
  let best = 0;
  let gap = 0;
  let gapAt = 0;
  if (!days.length) throw new TypeError('Missing daily calendar');
  for (const [i, d] of days.entries()) {
    const stamp = Date.parse(date(d.date));
    if (d.date.length !== 10 || (i && stamp !== Date.parse(days[i - 1].date) + day)) {
      throw new TypeError('Nonconsecutive calendar dates');
    }
    const month = d.date.slice(0, 7);
    months.set(month, (months.get(month) ?? 0) + Number(count(d.count) > 0));
    total = count(total + d.count);
    if (!d.count) {
      run = 0;
      continue;
    }
    if ([0, 6].includes(new Date(stamp).getUTCDay())) weekend++;
    if (active && i - previous - 1 > gap) {
      gap = i - previous - 1;
      gapAt = i;
    }
    previous = i;
    active++;
    if (++run > best) best = run;
  }
  const facts = [
    `公开日历 ${days[0].date} 至 ${days.at(-1).date}，${days.length} 天中 ${active} 天有贡献记录，合计 ${total} 次。计数不区分类型、项目及可见性。`,
  ];
  if (active) {
    facts.push(`按日历日期，周一至周五有记录 ${active - weekend} 天，周末 ${weekend} 天。最长连续有记录 ${best} 天。`);
    facts.push('逐月有记录天数（首尾月按窗口） ' +
      [...months].map(([m, n]) => m + '/' + n).join(' '));
  }
  if (gap >= 7) {
    facts.push(`窗口内相邻两个有记录日最大间隔见 ${days[gapAt - gap - 1].date} 和 ${days[gapAt].date}，中间 ${gap} 天无记录。`);
  }
  if (meta.yearsPartial === false && yearlyTrend?.length) {
    const entries = yearlyTrend.map(t => count(t.year) + '/' + count(t.total));
    facts.push('公开日历各年贡献数（末年截至采集时） ' + entries.join(' '));
  }
  return facts;
}

function description(text) {
  const clean = (text ?? '').replace(/(?:https?:\/\/|www\.)\S+|@[\w-]+|\S+@\S+/giu, '')
    .replace(/\s+/gu, ' ').trim();
  return [...clean].length > 110 ? [...clean].slice(0, 109).join('') + '…' : clean;
}

// URLs stay in the audit trail. Pinned projects can belong to someone else.
export function extractBehavior(profile) {
  if (profile?.meta?.publicCalendar !== true || profile.meta.includesPrivate !== false) {
    throw new TypeError('Expected a public calendar and public-only profile');
  }
  const facts = calendarSignals(profile);
  const projects = [];
  const urls = {};
  const seen = new Set();
  for (const group of ['pinnedRepos', 'recentRepos', 'flagshipRepos']) {
    for (const r of profile[group] ?? []) {
      if (r.isPrivate || r.private || ('visibility' in r && r.visibility !== 'PUBLIC')) {
        throw new TypeError('Non-public repository');
      }
      const topics = r.topics ?? [];
      if (!/^https:\/\/github\.com\/[\w-]+\/[\w.-]+$/i.test(r.url) ||
          r.url.split('/').at(-1) !== r.name ||
          (r.language != null && typeof r.language !== 'string') ||
          !Array.isArray(topics) || !topics.every(t => typeof t === 'string')) {
        throw new TypeError('Invalid repository');
      }
      const key = r.url.toLowerCase();
      if (seen.has(key) || projects.length === 12) continue;
      seen.add(key);
      const ref = 'P' + (projects.length + 1);
      urls[ref] = r.url;
      projects.push({
        ref, name: r.name, lang: r.language ?? null, desc: description(r.description),
        pinned: group === 'pinnedRepos', created: date(r.createdAt),
        pushed: r.pushedAt ? date(r.pushedAt) : null,
        topics: topics.slice(0, 4),
      });
    }
  }
  if (projects.length) {
    facts.push('pinned 仅表示置顶。created 和 pushed 是仓库创建及最近推送日期，不能据此认定作者、参与时长或连续维护。');
  }
  const signals = facts.map((text, i) => ({ ref: 'S' + (i + 1), text }));
  const input = { projects, signals };
  while (Buffer.byteLength(JSON.stringify(input)) > 4500) {
    if (!projects.length) throw new RangeError('Oversized calendar');
    delete urls[projects.pop().ref];
  }
  return { input, urls };
}
