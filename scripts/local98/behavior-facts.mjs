const DAY = 86400000;

function stamp(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
      !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day) {
    throw new TypeError('Invalid day');
  }
  return Date.parse(day);
}

function number(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new TypeError('Invalid count');
  return value;
}

function calendarFacts(days) {
  const active = [];
  let total = 0, weekends = 0, weekendActive = 0, weekendTotal = 0;
  let streak = 0, longest = 0, gap = 0, afterGap = 0;
  let rolling = 0, peak = 0, start = 0;
  const first = stamp(days[0]?.date);
  for (const [i, d] of days.entries()) {
    const time = stamp(d.date);
    if (time !== first + i * DAY) throw new TypeError('Calendar must be consecutive');
    const count = number(d.count);
    total = number(total + count);
    if ([0, 6].includes(new Date(time).getUTCDay())) {
      weekends++;
      weekendActive += Number(count > 0);
      weekendTotal += count;
    }
    if (count) {
      const empty = i - active.at(-1) - 1;
      if (empty > gap) {
        gap = empty;
        afterGap = i;
      }
      active.push(i);
      longest = Math.max(longest, ++streak);
    } else streak = 0;
    rolling += count - (days[i - 28]?.count ?? 0);
    if (i >= 27 && rolling > peak) {
      peak = rolling;
      start = i - 27;
    }
  }
  const n = days.length;
  const facts = [`公开日历从${days[0].date}到${days.at(-1).date}，${n}天里有${active.length}天留下记录` +
    (active.length ? `，最长连续${longest}天。` : '。')];
  if (active.length < 2) return facts;
  if (n >= 28) {
    facts.push(`周末${weekends}天中有${weekendActive}天留下记录，共${weekendTotal}次。周一至周五${n - weekends}天中有${active.length - weekendActive}天，共${total - weekendTotal}次。`);
  }
  if (n >= 56) {
    const busy = active.filter(i => i >= start && i < start + 28).length;
    const adjacent = start >= 28 ? start - 28 : start + 28;
    const nearby = days.slice(adjacent, adjacent + 28);
    const compare = nearby.length === 28
      ? `，紧邻的${adjacent < start ? '前' : '后'}四周有${nearby.filter(d => d.count).length}天共${nearby.reduce((sum, d) => sum + d.count, 0)}次` : '';
    facts.push(`连续四周内记录最多的是${days[start].date}到${days[start + 27].date}，${busy}天合计${peak}次${compare}。`);
  }
  if (gap) facts.push(`相邻两次有记录的日期之间，最长空了${gap}天，从${days[afterGap - gap - 1].date}到${days[afterGap].date}。`);
  return facts;
}

// Match only explicit words in verified titles. Never interpolate title text or project keys.
const topics = [
  [/\b(?:tests?|testing|benchmarking|checks?|rehearsal)\b|测试|核验/i, '检查或试验'],
  [/\b(?:cleanup|clean up|remove|deletion|clear)\b|清理|移除/i, '清理或移除'],
  [/\b(?:publish|publishing|release)\b|发布/i, '发布'],
  [/\b(?:lesson[s]?|teaching|handouts?)\b|教学|讲义/i, '教学材料'],
  [/\b(?:docs?|readme|guidelines|wording)\b|说明|文档/i, '说明文字'],
  [/\b(?:fix|fixing|typo|failure)\b|修复|纠错/i, '修正或故障'],
  [/\b(?:edition|version[s]?|v\d+\.\d+\.\d+)\b|版本/i, '版本'],
  [/\b(?:link|links)\b|链接/i, '链接'],
  [/\b(?:restore|recover)\b|恢复/i, '恢复'],
  [/\b(?:evidence|sources?)\b|证据|出处/i, '依据或来源'],
  [/\b(?:in parts|in batches)\b|分批/i, '分批处理'],
  [/\b(?:theme|menu)\b|菜单|排版/i, '菜单或样式'],
];

function sampleFacts(commits) {
  const groups = new Map();
  for (const c of commits) {
    if (!/^P[1-9]\d*$/.test(c.project) || typeof c.title !== 'string' ||
        c.private || c.isPrivate || (c.visibility != null && c.visibility !== 'PUBLIC')) {
      throw new TypeError('Invalid public sample');
    }
    stamp(c.day);
    if (!groups.has(c.project)) groups.set(c.project, []);
    const rows = groups.get(c.project);
    rows.push(c);
    if (groups.size > 3 || rows.length > 3) throw new RangeError('Oversized sample');
  }
  const facts = [];
  for (const rows of groups.values()) {
    rows.sort((a, b) => stamp(a.day) - stamp(b.day));
    const first = rows[0].day, last = rows.at(-1).day;
    const dates = first === last ? `都在${first}` : `最早在${first}，最晚在${last}`;
    const labels = topics.filter(([pattern]) => rows.some(r => pattern.test(r.title))).map(([, label]) => label);
    if (rows.length < 2 && !labels.length) continue;
    facts.push(`抽样的${facts.length ? '另' : ''}一个项目中，${rows.length}条改动${rows.length === 1 ? '在' + first : dates}` +
      (labels.length ? `，标题涉及${labels.slice(0, 4).join('、')}。` : '。'));
  }
  return facts;
}

export function behaviorFacts(profile, commits = []) {
  if (profile?.meta?.publicCalendar !== true || profile.meta.includesPrivate !== false) {
    throw new TypeError('Expected public calendar and public-only snapshot');
  }
  const facts = calendarFacts(profile.calendarWeeks.flatMap(w => w.days));
  const years = profile.yearlyTrend?.slice(-4);
  if (profile.meta.yearsPartial === false && years?.length >= 2) {
    facts.push('公开日历中' + years.map(y => `${number(y.year)}年${number(y.total)}次`).join('、') + '，末年截至采集日。');
  }
  return [...facts, ...sampleFacts(commits)];
}
