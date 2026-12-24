import { readLetter } from './letter-strategies.mjs';

// Triage only. A date shared by two citations does not prove the prose pairs
// the right actions. Multiple valid pairs can coexist in a single paragraph.
const simultaneous = /同一天|同一日|同日|当天|当日|那天又|那天还|这一天又/u;

export function auditLetter(draft, input) {
  const { text, refs } = readLetter(draft, input);
  const commits = input.commits.filter(c => refs.includes(c.ref));
  const days = new Map();
  for (const c of commits) {
    const day = c.day;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) ||
        new Date(day).toISOString().slice(0, 10) !== day) throw new TypeError('Invalid evidence date');
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(c.ref);
  }

  const flags = [];
  if (simultaneous.test(text)) {
    if (![...days.values()].some(group => group.length > 1)) {
      flags.push('same_day_without_pair');
    } else if (days.size > 1) {
      flags.push('same_day_ambiguous_pair');
    }
  }
  return { flags, dates: [...days].map(([day, refs]) => ({ day, refs })) };
}
