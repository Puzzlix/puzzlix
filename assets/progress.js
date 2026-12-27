// Account progress sync: how two copies of a player's progress (two devices, or a device and the account) merge.
// Shared by the site (site.js syncProgress) and the score server (POST /sync). Pure: no DOM, no storage.
//
// Progress is a set of items, one per key, so a sync only sends what changed:
//   r:<slug>:<store>:<date>  one day's result in one game (store = live | archive | preview)
//   s:<slug>:<store>         that game's stats + seen (streaks, guess distribution, first/last visit)
//   site:<store>             Daily Trio days and badges
//   mystery:<store>          Daily Mystery weeks solved
//   leagues:<store>          leagues joined (id, name, seen = the last week whose winner card was shown)
// Merges never lose a finished game: the first finish of a day wins, like the score server's "first result counts".
import { addDays } from './dates.js';

export const STORES = ['live', 'archive', 'preview'];
export const ITEM = /^(r:[a-z0-9-]{1,40}:(live|archive|preview):\d{4}-\d{2}-\d{2}|s:[a-z0-9-]{1,40}:(live|archive|preview)|(site|mystery|leagues):(live|archive|preview))$/;
export const MAX_ITEM = 64 * 1024; // one result's JSON; real ones are a few KB

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);

/** One day's result: done beats in progress, then the one reset last (just for fun), the earlier finish, or more moves. */
export function mergeResult(a, b) {
  a = obj(a);
  b = obj(b);
  if (!a || !b) return a || b;
  let keep = a;
  let other = b;
  if (!!b.done !== !!a.done) [keep, other] = b.done ? [b, a] : [a, b];
  else if ((b.meta?.resets || 0) !== (a.meta?.resets || 0)) [keep, other] = (b.meta?.resets || 0) > (a.meta?.resets || 0) ? [b, a] : [a, b];
  else if (a.done) {
    const ta = a.meta?.finishedAt ?? Infinity;
    const tb = b.meta?.finishedAt ?? Infinity;
    if (tb < ta) [keep, other] = [b, a];
  } else if ((b.meta?.moves?.length || 0) > (a.meta?.moves?.length || 0)) [keep, other] = [b, a];
  const out = { ...keep };
  if (other.sent && !out.sent) out.sent = other.sent;
  if (other.rating && !out.rating) out.rating = other.rating;
  if (other.unrated && !out.rating) out.unrated = other.unrated;
  // Still in progress and walked through on one device: it stays a walked-through puzzle on the other.
  if (!out.done && other.meta?.walk && !out.meta?.walk) out.meta = { ...out.meta, walk: other.meta.walk };
  return out;
}

/** Stats rebuilt from a game's results, the way the engine counts them as you play (engine.js finish()). */
export function statsFromResults(results) {
  const s = { played: 0, wins: 0, streak: 0, maxStreak: 0, lastWin: null, dist: {} };
  const days = Object.keys(results || {})
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && results[d]?.done)
    .sort();
  for (const d of days) {
    const r = results[d];
    if (r.walked) {
      // walked through (engine.js finishWalked): not a win or a play, it only keeps a streak alive
      if (s.lastWin === addDays(d, -1)) s.lastWin = d;
      continue;
    }
    const won = r.won !== false;
    s.played++;
    if (won) {
      s.wins++;
      s.streak = s.lastWin === addDays(d, -1) ? s.streak + 1 : 1;
      s.lastWin = d;
      s.maxStreak = Math.max(s.maxStreak, s.streak);
    } else s.streak = 0;
    const bucket = r.meta?.bucket;
    if (bucket != null) s.dist[bucket] = (s.dist[bucket] || 0) + 1;
  }
  return s;
}

/**
 * Two stats objects, plus optionally `fresh` = statsFromResults of the merged results. Counts take the larger (the
 * results may predate a field); the current streak comes from whichever saw the latest win (fresh first on a tie, since
 * it knows about losses after that win).
 */
export function mergeStats(a, b, fresh) {
  const xs = [fresh, obj(a), obj(b)].filter(Boolean);
  if (!xs.length) return undefined;
  const max = (k) => Math.max(0, ...xs.map((x) => Number(x[k]) || 0));
  const dist = {};
  for (const x of xs) for (const [k, n] of Object.entries(obj(x.dist) || {})) dist[k] = Math.max(dist[k] || 0, Number(n) || 0);
  let best = null;
  for (const x of xs) {
    if (!best) best = x;
    else if ((x.lastWin || '') > (best.lastWin || '')) best = x;
    else if ((x.lastWin || '') === (best.lastWin || '') && best !== fresh && (Number(x.played) || 0) > (Number(best.played) || 0)) best = x;
  }
  return { ...obj(a), ...obj(b), played: max('played'), wins: max('wins'), maxStreak: max('maxStreak'), streak: Number(best.streak) || 0, lastWin: best.lastWin || null, dist };
}

function mergeSeen(a, b) {
  a = obj(a) || {};
  b = obj(b) || {};
  const pick = (k, f) => [a[k], b[k]].filter((v) => v != null).reduce((x, y) => (x == null ? y : f(x, y)), null);
  const out = { ...a, ...b };
  const first = pick('first', (x, y) => (x < y ? x : y));
  const last = pick('last', (x, y) => (x > y ? x : y));
  if (first) out.first = first;
  if (last) out.last = last;
  out.days = Math.max(Number(a.days) || 0, Number(b.days) || 0);
  if (a.helped || b.helped) out.helped = true;
  return out;
}

/** s:<slug>:<store> item: { stats, seen }. */
function mergeGame(a, b) {
  a = obj(a) || {};
  b = obj(b) || {};
  return { stats: mergeStats(a.stats, b.stats), seen: mergeSeen(a.seen, b.seen) };
}

function mergeSite(a, b) {
  a = obj(a) || {};
  b = obj(b) || {};
  const trio = [...new Set([...(Array.isArray(a.trio) ? a.trio : []), ...(Array.isArray(b.trio) ? b.trio : [])])].filter((d) => typeof d === 'string').sort();
  const badges = { ...obj(b.badges) };
  for (const [k, d] of Object.entries(obj(a.badges) || {})) if (!badges[k] || d < badges[k]) badges[k] = d;
  return { ...a, ...b, trio, badges };
}

function mergeMystery(a, b) {
  a = obj(a) || {};
  b = obj(b) || {};
  const solved = { ...obj(b.solved) };
  for (const [w, s] of Object.entries(obj(a.solved) || {})) if (!solved[w] || (s?.date && s.date < (solved[w].date || '9'))) solved[w] = s;
  return { ...a, ...b, solved };
}

function mergeLeagues(a, b) {
  const list = [...(Array.isArray(b) ? b : []), ...(Array.isArray(a) ? a : [])].filter((x) => obj(x) && typeof x.id === 'string');
  const byId = new Map();
  for (const x of list) {
    const was = byId.get(x.id);
    if (!was) byId.set(x.id, x);
    else if (typeof x.seen === 'string' && x.seen > (was.seen || '')) byId.set(x.id, { ...was, seen: x.seen }); // a winner card shown on either device
  }
  return [...byId.values()].slice(0, 50);
}

/** Merge two values of the item `key`. Either side may be undefined. `a` is the copy already here. */
export function mergeItem(key, a, b) {
  if (a === undefined || a === null) return b;
  if (b === undefined || b === null) return a;
  if (key.startsWith('r:')) return mergeResult(a, b);
  if (key.startsWith('s:')) return mergeGame(a, b);
  if (key.startsWith('site:')) return mergeSite(a, b);
  if (key.startsWith('mystery:')) return mergeMystery(a, b);
  if (key.startsWith('leagues:')) return mergeLeagues(a, b);
  return b;
}

/** Order-insensitive JSON, so two equal values hash the same. */
export function stable(v) {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object')
    return `{${Object.keys(v)
      .sort()
      .filter((k) => v[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${stable(v[k])}`)
      .join(',')}}`;
  return JSON.stringify(v ?? null);
}

/** Short hash (FNV-1a, 32 bit) of a value, to tell what changed since the last sync. */
export function hashOf(v) {
  const s = stable(v);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}
