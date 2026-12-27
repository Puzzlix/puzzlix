// Public league boards: the rules and the words, shared by the score server, the site and the preview's stand-in server.
// A league is ranked by its week average (league.js averageOf), the same number its own page shows.
import { addDays } from './dates.js';
import { weekStart, isMonday } from './league.js';
import { COUNTRIES } from './countries.js';

export const NEED = 3; // members active on the last finished day
export const TOP = 10;

/** Which week the boards show for someone whose date is `date`: Monday to yesterday; on Monday, all of last week. */
export function boardWeek(date) {
  const last = isMonday(date);
  const from = addDays(weekStart(date), last ? -7 : 0);
  return { from, to: addDays(date, -1), last };
}
/** What a league brings to the boards that day, from its average. `by` is what it's ranked on: the full number, without the last
 * digits where adding in another order can make two equal averages differ. */
export function entryOf(average, date) {
  const score = isMonday(date) ? average.last : average.week;
  return { score, by: score === null ? null : Math.round(score * 1e9) / 1e9, active: average.active };
}
export const listed = (e) => e.by !== null && e.active >= NEED;

/** Places for the first rows of a board, best first: equal ones share a place (1, 1, 3). */
export function placed(rows) {
  let rank = 0;
  return rows.map((r, i) => ({ ...r, rank: i && rows[i - 1].by === r.by ? rank : (rank = i + 1) }));
}

/** "India", or the city's full label ("Pune, India"). */
export const areaName = ({ cc, city }) => city || COUNTRIES[cc] || '';

/** Why a public league isn't on the boards yet, or '' when it is. */
export const missing = (active) => (active >= NEED ? '' : `Needs ${NEED} active members, had ${active || 0} yesterday`);
