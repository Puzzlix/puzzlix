// Shared by the site and the score server: difficulty tiers, move replay, stats buckets and league points.
// The player rating itself lives in rating.js.

export const DIFFICULTY = {
  easy: { label: 'Easy', icon: '🟢' },
  medium: { label: 'Medium', icon: '🟡' },
  hard: { label: 'Hard', icon: '🟠' },
  expert: { label: 'Expert', icon: '🔴' },
};
export const difficultyOf = (puzzle) => (DIFFICULTY[puzzle?.difficulty] ? puzzle.difficulty : 'medium');

/** A few words on the kind of board (rules.boardNote, else its size), never its content. */
export const boardNote = (rules, p) => (rules.boardNote ? rules.boardNote(p) : p.size ? `${p.size}x${p.size}` : '');

/** Replays a move list through a game's own rules: the server's way of checking a result. */
export function replay(rules, puzzle, moves) {
  let state = rules.init(puzzle);
  if (!Array.isArray(moves) || moves.length > 2000) return null;
  for (const m of moves) {
    if (!m || typeof m !== 'object') return null;
    const r = rules.applyMove(state, m, puzzle);
    if (!r || r.error) continue; // rejected moves are no-ops, as in the page
    state = r.state;
  }
  return state;
}

/** Stats bucket for a finished state, the same way the engine works it out. */
export function bucketFor(rules, state, puzzle, extra) {
  const won = rules.status(state, puzzle) === 'won';
  if (rules.statsBucket) return String(rules.statsBucket(state, puzzle, extra));
  if (!won) return 'X';
  return String(rules.attempts ? rules.attempts(state, puzzle) : 'win');
}

/** The stats buckets a game uses, best first, or null. */
export function bucketList(rules) {
  if (rules.statsBuckets) return rules.statsBuckets.map(String);
  if (rules.maxAttempts) return [...Array(rules.maxAttempts)].map((_, i) => String(i + 1)).concat('X');
  return null;
}

/** League and City vs City points for one result: 10 for the best bucket down to 1, 0 for a loss. */
export function leaguePoints(bucket, buckets, won) {
  if (!won) return 0;
  const i = buckets ? buckets.indexOf(String(bucket)) : -1;
  if (i < 0 || buckets.length < 2) return 5;
  return Math.max(1, Math.round(10 * (1 - i / (buckets.length - 1))));
}
