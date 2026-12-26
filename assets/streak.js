// The day streak, worked out from the days a player solved something. One rule for the whole site: home, the flame in the
// top bar, result cards, statistics, badges and shared results. Pure (no DOM, no storage), so every device with the same
// history gives the same answer.
//
//   - A day counts when at least one of that day's puzzles was solved that day, Crossfire and Puzzle Duet included. A lost or
//     drawn puzzle never counts, nor does an archive, custom or friend-by-link board (they are stored apart).
//   - A day whose only solve was walked through keeps the streak alive and adds nothing.
//   - The streak saver: one day without a solve is bridged by itself, at most once in any 7 days, and adds nothing.
//     Two days in a row without a solve end the streak.
import { addDays, diffDays } from './dates.js';

export const SAVER_DAYS = 7;

/** A draw is not a solve: Crossfire passed around on one phone is stored as finished with this mark, whoever won. */
export const isDraw = (r) => r?.meta?.bucket === '🤝';
/** Did this saved result solve its puzzle? Not lost, not a draw, not walked through. */
export const isSolve = (r) => !!r?.done && r.won !== false && !r.walked && !isDraw(r);

/** Every finished result ({ date, won, walked }) as a Map: date -> true (solved) or false (only walked through). */
export function solvedDays(results) {
  const days = new Map();
  for (const r of results) if (r.won) days.set(r.date, days.get(r.date) || !r.walked);
  return days;
}

/**
 * The streak on `today` from solvedDays():
 *   n            days in a row (today counts once it's solved; until then yesterday, or a saver, keeps it)
 *   best         the longest one so far
 *   doneToday    today already keeps the streak
 *   saved        every day a saver covered
 *   coveredYesterday, saverReady, nextSaver (the day the next one is ready, null when it already is)
 *   ended        { n, last } of the latest streak that ended, when there is none now
 */
export function streakOf(days, today) {
  const dates = [...days.keys()].filter((d) => d <= today).sort();
  const saved = [];
  let n = 0;
  let best = 0;
  let ended = null;
  let prev = null;
  /** Can the streak that last lived on `prev` still be alive on day d? Uses a saver when it takes one. */
  const reach = (d) => {
    const missed = diffDays(prev, d) - 1;
    if (missed <= 0) return true;
    const day = addDays(prev, 1);
    if (missed > 1 || !n || (saved.length && diffDays(saved.at(-1), day) < SAVER_DAYS)) return false;
    saved.push(day);
    return true;
  };
  const end = () => {
    if (n) ended = { n, last: prev };
    n = 0;
  };
  for (const d of dates) {
    if (prev && !reach(d)) end();
    if (days.get(d)) n++;
    best = Math.max(best, n);
    prev = d;
  }
  if (prev && prev !== today && !reach(today)) end();
  const next = saved.length ? addDays(saved.at(-1), SAVER_DAYS) : null;
  const saverReady = !next || next <= today;
  return {
    n,
    best,
    doneToday: days.has(today),
    saved,
    coveredYesterday: n > 0 && saved.at(-1) === addDays(today, -1),
    saverReady,
    nextSaver: saverReady ? null : next,
    ended: n ? null : ended,
  };
}
