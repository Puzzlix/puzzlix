// Date helpers shared by the browser engine and the Node scripts.
// All puzzle dates are plain "YYYY-MM-DD" strings in the player's LOCAL calendar.

export function localDateStr(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const toUTC = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};

export function isDateStr(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return new Date(toUTC(s)).toISOString().slice(0, 10) === s;
}

export function addDays(s, n) {
  return new Date(toUTC(s) + n * 86400000).toISOString().slice(0, 10);
}

/** Whole days from a to b (b - a). */
export function diffDays(a, b) {
  return Math.round((toUTC(b) - toUTC(a)) / 86400000);
}

// A date begins first in the earliest time zone (UTC+14), 14 hours before it does in UTC. From then on its puzzles are public;
// before that nobody on earth can be playing them, so nothing we publish or answer may contain them.
const LEAD = 14 * 36e5;
/** When a date's puzzles come out, in ms. */
export const outAt = (date) => toUTC(date) - LEAD;
export const isOut = (date, now = Date.now()) => isDateStr(date) && now >= outAt(date);
/** The newest date whose puzzles are out. */
export const lastOut = (now = Date.now()) => new Date(now + LEAD).toISOString().slice(0, 10);
