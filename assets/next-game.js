// Which game to offer next: "Up next" on the result card, the first game for a new visitor, an easy one after a loss.
// Pure, so it can be tested in Node. How hard a game is today = its board's level, never below the heading it is filed under:
// Monday's Kakuro is an easy board of a demanding game, so a beginner isn't sent to it.
import { diffDays } from './dates.js';

export const LEVELS = ['easy', 'medium', 'hard', 'expert'];
const LETTER = { e: 'easy', m: 'medium', h: 'hard', x: 'expert' };

/**
 * The level a board is shown with: how hard that day's board is, whatever heading the game is filed under. `floor`
 * (rules.boardFloor) is for a game whose lightest board still isn't an easy one. Labels only: ratings use the puzzle's own
 * `difficulty`, and what to play next uses levelOn().
 */
export const shownLevel = (difficulty, floor = 'easy') => LEVELS[Math.max(LEVELS.indexOf(difficulty), LEVELS.indexOf(floor), 0)];

/** How demanding a game is on `date` (its board, but at least its heading), from the days the build lists in the manifest (levels: { from, days: 'eemmhhx…' }). */
export function levelOn(game, date) {
  const i = game.levels ? diffDays(game.levels.from, date) : -1;
  return shownLevel(LETTER[game.levels?.days[i]], game.level);
}

/** Small stable number for a string: breaks ties by the day, so it's neither A to Z nor different on every redraw. */
function mix(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  return Math.imul(h, 2246822519) >>> 0;
}

/**
 * Picks one of `games` (the manifest) that isn't in `skip`, or null. `plays` = { slug: { wins, played } }.
 *   want 'next'       the easiest today; between games of the same level the ones in `later` (site.config.json home.later:
 *                     familiar games we don't lead with) wait for the others. A `regular` gets a game they know before one
 *                     they never tried, the ones they solved most first; anyone else gets no such order. After a loss
 *                     (`lost`) one you can't lose comes first.
 *   want 'favourite'  the one they solved most (someone coming back)
 */
export function pickGame(games, { date, after = null, lost = false, want = 'next', regular = false, later = [], skip = new Set(), plays = {} }) {
  const key = (g) => {
    const level = [LEVELS.indexOf(levelOn(g, date)), LEVELS.indexOf(g.level || 'medium')]; // the board, then the heading
    const wait = later.includes(g.slug) ? 1 : 0;
    const { wins = 0, played = 0 } = plays[g.slug] || {};
    const liked = [-wins, -played];
    const risky = g.buckets?.includes('X') ? 1 : 0; // it can be lost
    const tie = mix(date + g.slug); // level on everything: the day decides
    if (want === 'favourite') return [...liked, ...level, wait, risky, tie];
    return [...level, wait, lost ? risky : 0, ...(regular ? [played ? 0 : 1, ...liked] : []), risky, tie];
  };
  const less = (x, y) => {
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] < y[i];
    return false;
  };
  let best = null;
  for (const g of games) {
    if (g.slug === after || skip.has(g.slug)) continue;
    const k = key(g);
    if (!best || less(k, best.k)) best = { g, k };
  }
  return best?.g || null;
}
