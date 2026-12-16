// Puzzlix rating: Glicko-2, the system chess.com and Lichess use for puzzle ratings.
//
// Every finished game is a match between the player and the puzzle. Both have a rating (r), a rating deviation
// (rd: how unsure we are) and a volatility (vol). The result is graded: 0 for a failed puzzle, 0.5..1 for a solve,
// depending on how well you solved it (see performance()). Both sides are updated from that one result.
//
// Shared by the score server (which decides ratings) and the site (which only displays them). No DOM here.

export const START = { r: 1000, rd: 350, vol: 0.06 };
export const PROVISIONAL_RD = 110; // above this the rating shows with a "?"
export const MIN_RD = 60; // keeps settled ratings moving a little
export const MAX_RD = 350;
export const RD_GROWTH_PER_DAY = 18; // an idle player's rd grows back to 350 over about a year
export const FLOOR = 100;
export const MAX_CHANGE = 200; // per game, so one odd result can't wreck a new rating
const TAU = 0.5;
const SCALE = 173.7178;

/** Starting rating of a puzzle by its difficulty tier. Players correct it on the puzzle's day. */
export const PUZZLE_START = {
  easy: { r: 650, rd: 150, vol: 0.06 },
  medium: { r: 900, rd: 150, vol: 0.06 },
  hard: { r: 1150, rd: 150, vol: 0.06 },
  expert: { r: 1400, rd: 150, vol: 0.06 },
};

/** Named bands for a rating, shown with the number. */
export const TIERS = [
  { min: 2000, name: 'Diamond', color: '#2f9be0' },
  { min: 1600, name: 'Platinum', color: '#21b39b' },
  { min: 1200, name: 'Gold', color: '#e0a100' },
  { min: 800, name: 'Silver', color: '#8492a3' },
  { min: 0, name: 'Bronze', color: '#c0773a' },
];
export const tierOf = (r) => TIERS.find((t) => r >= t.min);
export const isProvisional = (rd) => rd > PROVISIONAL_RD;
export const fmtRating = (r, rd) => `${Math.round(r).toLocaleString('en-US')}${rd != null && isProvisional(rd) ? '?' : ''}`;
export const fmtChange = (d) => (Math.round(d) >= 0 ? `+${Math.round(d)}` : `−${Math.abs(Math.round(d))}`);

/** rd grows while a player is away, so their first games back move more. */
export function ageRd(rd, days) {
  if (!(days > 0)) return rd;
  return Math.min(MAX_RD, Math.sqrt(rd * rd + RD_GROWTH_PER_DAY * RD_GROWTH_PER_DAY * days));
}

/** Chance-like expected result of `a` against `b` (both {r, rd}), on the same 0..1 scale as the graded result. */
export function expected(a, b) {
  const g = gOf(b.rd / SCALE);
  return 1 / (1 + Math.exp(-g * (a.r - b.r) / SCALE));
}

const gOf = (phi) => 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));

/**
 * One Glicko-2 update of `me` after a single game against `opp` with result `s` (0..1).
 * Returns the new { r, rd, vol }. Pure. Clamped to MAX_CHANGE and FLOOR.
 */
export function update(me, opp, s, { minRd = MIN_RD } = {}) {
  const out = glicko2(me, [{ opp, s }]);
  let r = Math.max(me.r - MAX_CHANGE, Math.min(me.r + MAX_CHANGE, out.r));
  r = Math.max(FLOOR, r);
  const rd = Math.max(minRd, Math.min(MAX_RD, out.rd));
  return { r, rd, vol: Math.min(0.12, Math.max(0.03, out.vol)) };
}

/** Plain Glicko-2 for one rating period (Glickman, "Example of the Glicko-2 system"). games: [{opp:{r,rd}, s}] */
export function glicko2(me, games) {
  const mu = (me.r - 1500) / SCALE;
  const phi = me.rd / SCALE;
  let vInv = 0;
  let sum = 0;
  for (const { opp, s } of games) {
    const g = gOf(opp.rd / SCALE);
    const E = 1 / (1 + Math.exp(-g * (mu - (opp.r - 1500) / SCALE)));
    vInv += g * g * E * (1 - E);
    sum += g * (s - E);
  }
  const v = 1 / vInv;
  const delta = v * sum;

  // New volatility (Illinois algorithm).
  const a = Math.log(me.vol * me.vol);
  const f = (x) => {
    const ex = Math.exp(x);
    return (ex * (delta * delta - phi * phi - v - ex)) / (2 * (phi * phi + v + ex) ** 2) - (x - a) / (TAU * TAU);
  };
  let A = a;
  let B;
  if (delta * delta > phi * phi + v) B = Math.log(delta * delta - phi * phi - v);
  else {
    let k = 1;
    while (f(a - k * TAU) < 0) k++;
    B = a - k * TAU;
  }
  let fA = f(A);
  let fB = f(B);
  for (let i = 0; i < 100 && Math.abs(B - A) > 1e-6; i++) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) (A = B), (fA = fB);
    else fA /= 2;
    (B = C), (fB = fC);
  }
  const vol = Math.exp(A / 2);

  const phiStar = Math.sqrt(phi * phi + vol * vol);
  const phiNew = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const muNew = mu + phiNew * phiNew * sum;
  return { r: muNew * SCALE + 1500, rd: phiNew * SCALE, vol };
}

/**
 * How well a game went, 0..1 (the graded result).
 *   failed            -> 0
 *   solved            -> 0.5 + 0.5 * quality
 * quality blends "how many of today's players you beat" with "how close to the game's par you got"; the field counts
 * more as more people play (fully from 30 players).
 *
 * perf   : your performance number (higher is better; see perfOf)
 * field  : { worse, equal, total } among other players of the same puzzle (losses count as worse)
 * par    : 0..1 from the game's own par (skill and speed)
 */
export function performance({ won, field, par }) {
  if (!won) return 0;
  const n = field?.total || 0;
  const fieldQ = n ? (field.worse + 0.5 * field.equal) / n : 0.5;
  const w = Math.min(1, n / 30);
  const q = w * fieldQ + (1 - w) * clamp01(par);
  return 0.5 + 0.5 * clamp01(q);
}

const clamp01 = (x) => Math.max(0, Math.min(1, Number(x) || 0));

/** Share of the time budget you beat: 1 at or under target, 0 at three times target. */
export function speedShare(seconds, targetSec) {
  const target = Math.max(10, Number(targetSec) || 120);
  const t = Math.max(0, Number(seconds) || 0);
  return t <= target ? 1 : t >= 3 * target ? 0 : 1 - (t - target) / (2 * target);
}

/**
 * One comparable number per result: skill decides (guesses, checks, moves vs par), time only breaks ties.
 * A loss is -1, below every solve.
 */
export function perfOf({ won, skill, seconds, targetSec }) {
  if (!won) return -1;
  return Math.round(clamp01(skill) * 100) + 0.99 * speedShare(seconds, targetSec);
}

/** The par-based quality used before a puzzle has many players. */
export const parQuality = ({ skill, seconds, targetSec }) => 0.75 * clamp01(skill) + 0.25 * speedShare(seconds, targetSec);
