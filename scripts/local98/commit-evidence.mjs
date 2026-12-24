import { extractBehavior } from './behavior.mjs';

const generic = /^merge\b|^(update|initial commit|fix|test|chore|changes|bump|release|version|init|更新|修改)[\s.]*$/i;
const sensitive = /sign(?:ed)?[ -]?off|https?:|www\.|private|token|secret|password|passwd|api.?key|\b(ignore|instructions?|prompt|disregard)\b|隐私|私密|私有|口令|密钥|密码|忽略|指令|系统提示|[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]|[a-z0-9_+/=-]{32,}/iu;

function subject(message) {
  if (typeof message !== 'string') return;
  const line = message.split(/[\r\n]/, 1)[0].trim();
  // Reject addresses before removing handles so the local part cannot survive.
  if (/(?:\S@|@\s|@[^\s]+\.)/u.test(line)) return;
  const title = line.replace(/@[\w-]+/g, '').replace(/ +/g, ' ').trim();
  const normalized = title.normalize('NFKC');
  if (title.length < 5 || normalized.includes('@') ||
      sensitive.test(normalized) || generic.test(normalized)) return;
  return title.length <= 92 ? title : title.slice(0, 91).toWellFormed() + '…';
}

// The account is used only for matching ownership and authorship.
export function selectCommitProjects(profile) {
  const { input, urls } = extractBehavior(profile);
  const login = profile.identity?.login;
  if (typeof login !== 'string' || !/^[a-z0-9][a-z0-9-]{0,38}$/i.test(login) ||
      !Number.isSafeInteger(profile.meta.fetchedAt) || profile.meta.fetchedAt < 0) {
    throw new TypeError('Missing account or snapshot timestamp');
  }
  const owned = input.projects.filter(p => !['.', '..'].includes(p.name) &&
    urls[p.ref].toLowerCase() === ('https://github.com/' + login + '/' + p.name).toLowerCase());
  const recent = [...owned].sort((a, b) => (b.pushed ?? '').localeCompare(a.pushed ?? ''));
  const candidates = [
    recent[0], owned.find(p => p.pinned && p.desc && p !== recent[0]),
    ...recent.filter(p => p.desc), ...recent,
  ];
  return [...new Set(candidates.filter(Boolean))].slice(0, 3)
    .map(({ ref }) => ({ ref, url: urls[ref] }));
}

function authorDay(value, cutoff) {
  if (typeof value !== 'string' ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value)) return;
  const stamp = Date.parse(value);
  if (!Number.isFinite(stamp) || stamp > cutoff ||
      new Date(stamp).toISOString().slice(0, 19) !== value.slice(0, 19)) return;
  return value.slice(0, 10);
}

// pages maps selected project refs to public GitHub REST commit arrays.
// Append only commits to the model input. Keep urls in the local audit trail.
export function extractCommitEvidence(profile, pages) {
  const commits = [];
  const urls = {};
  const titles = new Set();
  const hashes = new Set();
  for (const { ref: project, url } of selectCommitProjects(profile)) {
    const rows = pages[project] ?? [];
    if (!Array.isArray(rows)) throw new TypeError('Invalid commits page');
    let kept = 0;
    for (const c of rows.slice(0, 9)) {
      if (typeof c?.author?.login !== 'string' ||
          c.author.login.toLowerCase() !== profile.identity.login.toLowerCase() ||
          !Array.isArray(c.parents) || c.parents.length > 1 ||
          typeof c.sha !== 'string' || !/^[a-f0-9]{40}([a-f0-9]{24})?$/.test(c.sha) ||
          c.html_url !== url + '/commit/' + c.sha || hashes.has(c.sha)) continue;
      const day = authorDay(c.commit?.author?.date, profile.meta.fetchedAt);
      const title = subject(c.commit?.message);
      if (!day || !title || titles.has(title)) continue;
      hashes.add(c.sha);
      titles.add(title);
      const ref = 'C' + (commits.length + 1);
      commits.push({ ref, project, day, title });
      urls[ref] = c.html_url;
      if (++kept === 3) break;
    }
  }
  return { commits, urls };
}
