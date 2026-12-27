// Puzzlix engine: everything a daily puzzle needs except the puzzle itself.
// A game plugs in through rules.js (logic + rendering) and puzzles.js (a dated list).
// See CLAUDE.md for the rules contract.
import rules from './rules.js';
import puzzles, { next as builtNext } from './puzzles.js';
import { localDateStr, addDays, diffDays, isDateStr } from '../assets/dates.js';
import * as site from '../assets/site.js';
import { difficultyOf, DIFFICULTY, boardNote } from '../assets/scoring.js';
import { tierOf, fmtRating, fmtChange } from '../assets/rating.js';
import { playedLine } from '../assets/league.js';
import * as pulse from '../assets/pulse.js';
import * as pixel from '../assets/pixel.js';
import { shownLevel } from '../assets/next-game.js';
import { isDraw } from '../assets/streak.js';
import { isLater, loadDay } from '../assets/days.js';
import { icsReminder, googleReminder, goodTime } from '../assets/remind.js';

const CFG = window.PF_CONFIG || {};
const $ = (id) => document.getElementById(id);

// ---------- which day are we playing? ----------
const today = localDateStr();
const params = new URLSearchParams(location.search);
// Embedded on another site (?embed=1): compact page, links open Puzzlix in a new tab, no ads.
const embed = params.has('embed');
// A practice board (?practice, ?practice=new for the next one): easy, for someone's first game (rules.practice, switched on in
// site.config.json home.practice). It belongs to no day and counts for nothing: no score, streak, goal, badge or mystery letter.
const practice = params.has('practice') && !params.get('p') && !embed && !!rules.practice?.length && !!site.practiceState(rules.id);
const practiceNo = practice ? practiceBoard() : 0;
function practiceBoard() {
  const st = site.readStore(rules.id, 'practice');
  let at = Number.isInteger(st.at) && rules.practice[st.at] ? st.at : 0;
  if (params.get('practice') !== 'new') return at;
  if (st.results?.[`board${at}`]?.done) {
    at = (at + 1) % rules.practice.length;
    delete st.results[`board${at}`];
    site.writeJSON(site.storeKey(rules.id, 'practice'), { ...st, at });
  }
  history.replaceState(null, '', `${location.pathname}?practice`); // a reload stays on this board
  return at;
}
let date = today;
const asked = practice ? null : params.get('date');
if (asked && isDateStr(asked) && (CFG.allowFuture || asked <= today)) date = asked;
// A player-made puzzle (?p=...) from the maker page: games opt in with rules.maker. Games played between two
// people by link (rules.linkGames, e.g. Crossfire) use the same kind of link, one saved game per link.
const custom = (() => {
  if (!(rules.maker || rules.linkGames) || !params.get('p')) return null;
  const c = site.decodeCustom(params.get('p'));
  if (!c) return { broken: true };
  const p = { ...c.p, date: today };
  const err = rules.validatePuzzle?.(p);
  return err ? { broken: true } : { author: c.a, puzzle: p, key: 'c' + site.hash(params.get('p')) };
})();
// live = today in production; archive = a past day in production (no streaks); preview = dev/playtest;
// custom = a puzzle a friend made (never touches stats); practice = a board to learn on (never touches anything).
const mode = practice ? 'practice' : custom ? 'custom' : CFG.dev ? 'preview' : date === today ? 'live' : 'archive';
const isPreview = mode !== 'live';
const sorted = [...puzzles].sort((a, b) => (a.date < b.date ? -1 : 1));
const firstDate = sorted.length ? sorted[0].date : today;
// Days that began after the last build come from the score server (days.js). The page waits for it: nothing works without a puzzle.
let notLoaded = null; // why the puzzle couldn't be fetched
let next = builtNext && { date: addDays(CFG.daysTo, 1), ...builtNext }; // tomorrow's level and kind of board, when tomorrow isn't in the built files
const fetched = !custom && !practice && isLater(date) ? await fetchDay() : null;
async function fetchDay() {
  const slow = setTimeout(() => ($('pf-game').innerHTML = '<p class="pf-loading" role="status">Loading the puzzle…</p>'), 300);
  try {
    const day = await loadDay(date);
    next = { date: addDays(date, 1), ...day.next[rules.id] };
    return day.puzzles[rules.id] || null;
  } catch (e) {
    notLoaded = e;
    return null;
  } finally {
    clearTimeout(slow);
  }
}
const puzzle = practice ? { ...rules.practice[practiceNo], date } : custom ? custom.puzzle || null : fetched || puzzles.find((p) => p.date === date) || null;
// Where this play is saved: the date, or a key made from a custom puzzle's link.
const rkey = practice ? `board${practiceNo}` : custom?.key || date;
/** Stats, streaks, scores and the Trio only count real daily plays. */
const counts = mode === 'live' || mode === 'preview';
const number = diffDays(firstDate, date) + 1;
// A friend's challenge link (?vs=...): their result on this same puzzle. Ignored if it's our own link.
const vs = (() => {
  const c = params.get('vs') && !practice ? site.decodeChallenge(params.get('vs')) : null;
  return c && c.p !== site.playerId(CFG.dev ? 'preview' : 'live').slice(0, 6) ? c : null;
})();

// ---------- storage (preview/playtest never touches real stats) ----------
const KEY = site.storeKey(rules.id, mode);
function loadStore() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}
const store = Object.assign(
  { results: {}, stats: { played: 0, wins: 0, streak: 0, maxStreak: 0, lastWin: null, dist: {} }, seen: {} },
  loadStore()
);
function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    /* storage full or blocked: game still works for this visit */
  }
}
// Say once per visit when the browser blocks storage (private modes, strict settings): progress and streaks
// can't be kept after the tab closes, which players otherwise only find out by losing them.
const storageBlocked = (() => {
  try {
    const k = 'pf:probe';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return false;
  } catch {
    return true;
  }
})();

// ---------- analytics hook ----------
// Every event is listed in METRICS.md. `k` is its main breakdown, `v` its main number. Goes to our own usage stats
// (pulse.js), GA4 (gtag) if configured, window.dataLayer always, and window.pfAnalytics(event, props) if a page wants
// its own handler.
// Practice has events of its own, so it never adds to games started, finished or solved.
const PRACTICE_EVENT = { start: 'practice_start', finish: 'practice_finish', left_unfinished: 'practice_left', resume: 'practice_resume' };
function track(event, props = {}) {
  if (practice) event = PRACTICE_EVENT[event] || event;
  if (OWN.has(event)) pulse.track(event, custom ? { ...props, mode } : { ...props, d: date, mode, tier: difficultyOf(puzzle) });
  else if (!['visit', 'return_next_day'].includes(event)) pulse.track(event, props);
  pixel.fromGame(event, props.k, { game: rules.id, day: date, link: !walked() && mode !== 'custom' });
  const payload = { game: rules.id, date, puzzle: number, preview: isPreview, mode, embed, ...props };
  try {
    (window.dataLayer = window.dataLayer || []).push({ event: `pf_${event}`, ...payload });
    if (!CFG.dev && typeof window.gtag === 'function') window.gtag('event', `pf_${event}`, payload);
    if (typeof window.pfAnalytics === 'function') window.pfAnalytics(event, payload);
  } catch {
    /* analytics must never break the game */
  }
}
// events that say which puzzle they are about
const OWN = new Set(['start', 'finish', 'left_unfinished', 'feedback', 'walkthrough', 'hint']);
/** What the finish and give-up events say about how it went. */
const playFacts = () => ({
  moves: meta.moves.length,
  undo: meta.moves.filter((m) => m?.type === 'undo').length,
  bad: meta.bad || 0,
  hints: state?.hints || 0,
  ...(Number.isFinite(state?.mistakes) ? { mistakes: state.mistakes } : {}),
});
const playSec = () => Math.round(meta.elapsedMs / 1000);
const openedAt = performance.now();
let movedHere = false; // a move was made since this page opened

function trackVisit() {
  const seen = store.seen;
  const first = seen.first || today;
  const last = seen.last || null;
  const props = { days_since_first: diffDays(first, today), days_since_last: last ? diffDays(last, today) : null, new_player: !seen.first };
  track('visit', props);
  if (last && last === addDays(today, -1)) track('return_next_day', props);
  if (last !== today && !pulse.limited) pulse.track('game_visit', { k: !last ? 'first time' : last === addDays(today, -1) ? 'next day' : 'later', v: (seen.days || 0) + 1 });
  if (last !== today) seen.days = (seen.days || 0) + 1;
  store.seen = { ...seen, first, last: today, days: seen.days || 1 };
  persist();
}

// ---------- game state ----------
// An archive visit to a day the player already played live shows that result.
const liveRec = mode === 'archive' ? site.readStore(rules.id, 'live').results?.[date] : null;
const saved = store.results[rkey] || liveRec;
let state = saved?.state ?? (puzzle ? rules.init(puzzle) : null);
let started = !!saved;
// Per-day extras the engine tracks for every game: active play time (paused while the tab is hidden).
const meta = saved?.meta || { elapsedMs: 0 };
if (!meta.moves) meta.moves = []; // every accepted move, so the score server can replay and check the result
if (!meta.times && !meta.moves.length) meta.times = []; // ms of play when each move was made (Ghost Race)

function fmtTime(ms) {
  const t = Math.round(ms / 1000);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const p = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(t % 60)}` : `${m}:${p(t % 60)}`;
}
/** Passed as the 3rd argument to every scoring hook (shareRows, shareSummary, statsBucket, win/loseMessage). */
function extra() {
  return { elapsedMs: meta.elapsedMs, time: fmtTime(meta.elapsedMs), date, number, preview: isPreview };
}
/** Which bar of the stats chart today's result lands in. */
function bucketOf(won) {
  if (rules.statsBucket) return String(rules.statsBucket(state, puzzle, extra()));
  if (!won) return 'X';
  return String(rules.attempts ? rules.attempts(state, puzzle) : 'win');
}
function bucketList() {
  if (rules.statsBuckets) return rules.statsBuckets.map(String);
  if (rules.maxAttempts) return [...Array(rules.maxAttempts)].map((_, i) => String(i + 1)).concat('X');
  return null;
}

function status() {
  return puzzle ? rules.status(state, puzzle) : 'none';
}

// ---------- hints and target times ----------
// rules.hint(state, puzzle) -> { cells?, edges?, text } | null: the next logical step from the player's board. Asking for one
// dispatches {type:'hint'} so the game counts it (it costs like a mistake) and the score server sees it when it replays.
// the hint on screen until the next move: passed to rules.render as `hint`; kept in meta so a reload doesn't lose a paid hint
let hintShown = (saved?.state?.hints && meta.hint) || null;
let hintAsk = false; // first tap asks to confirm, second shows the hint
const TARGET_KEY = 'pf:targets';
const targetsOn = () => {
  try {
    return localStorage.getItem(TARGET_KEY) === '1';
  } catch {
    return false;
  }
};
const targetSec = () => (rules.showTimer && rules.scoreInfo && puzzle ? Math.round(rules.scoreInfo(state, puzzle)?.targetSec || 0) : 0);
function hintHTML() {
  if (!rules.hint || !puzzle || walked() || status() !== 'playing' || mode === 'custom' && rules.linkGames) return '';
  const used = state?.hints || 0;
  const btn = hintAsk
    ? `<button class="pf-btn ghost pf-hint-btn" data-pf-hint="go">💡 Show hint (counts like a mistake)</button><button class="pf-btn ghost pf-hint-btn" data-pf-hint="no">Not now</button>`
    : `<button class="pf-btn ghost pf-hint-btn" data-pf-hint="ask">💡 Hint${used ? ` (${used} used)` : ''}</button>`;
  return `<div class="pf-hint-row">${btn}</div>${hintShown ? `<p class="pf-hint-text" role="status">💡 ${site.esc(hintShown.text)}</p>` : ''}`;
}
{
  const css = document.createElement('style');
  css.textContent = `.pf-hint{display:grid;justify-items:center;gap:8px;margin:14px auto 0;max-width:420px}
    .pf-hint-row{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}.pf-hint-btn{min-height:44px}
    .pf-hint-text{margin:0;padding:10px 14px;border-radius:10px;background:var(--card-2);box-shadow:inset 0 0 0 1px var(--line);font-size:.92rem;line-height:1.4;text-align:left}
    .pf-walk{display:grid;justify-items:center;margin:10px auto 0;width:100%;max-width:420px;position:sticky;bottom:8px;z-index:5}
    .pf-walk-card{width:100%;box-sizing:border-box;padding:12px 14px;border-radius:10px;background:var(--card);box-shadow:inset 0 0 0 1px var(--line-2,var(--line)),0 6px 20px -8px rgba(0,0,0,.35);text-align:left}
    .pf-walk-card p{margin:0 0 10px;font-size:.94rem;line-height:1.45}.pf-walk-card>b{display:block;font-size:.8rem;color:var(--muted);margin-bottom:2px}
    .pf-walk-card .pf-hint-row{justify-content:flex-start}.pf-walk-card .pf-btn{min-height:44px}
    .pf-walk-note{margin:0;font-size:.85rem;color:var(--muted);text-align:center;line-height:1.4}
    .pf-walk-cell{outline:3px solid #1d4ed8!important;outline-offset:-1px;z-index:3}
    [data-theme=dark] .pf-walk-cell{outline-color:#8ab4ff!important}
    .pf-target{cursor:pointer;font:inherit;font-weight:600;font-size:.8rem;color:var(--muted);opacity:.75}.pf-target.on{opacity:1}.pf-target.on{color:var(--fg)}
    .pf-target.on.over{color:var(--bad)}
    .pf-storage-note{max-width:420px;margin:0 auto 12px;padding:8px 12px;border-radius:10px;font-size:.85rem;line-height:1.4;color:var(--muted);box-shadow:inset 0 0 0 1px var(--line);text-align:center}`;
  document.head.append(css);
}
// ---------- walkthrough ----------
// A stuck player can have the puzzle solved step by step: each step shows where, why, and then makes the move. Steps come
// from rules.walk(state, puzzle) -> { cells?, edges?, text, moves } | null, worked out from the board as it stands, or from
// rules.hint when its steps carry their moves. Free ones are limited per game (site.walksLeft). A walked puzzle (meta.walk) is kept
// out of ratings, leagues, the city battle and stats; it keeps a streak alive without adding to it.
const walkFn = rules.walk || rules.hint;
const canWalk = !!walkFn && !!puzzle && mode !== 'custom' && !practice && !rules.together;
const walked = () => !!meta.walk;
let walkAsk = false;
let walkAskAt = 0;
let walkTimer = null; // playing the steps by itself
let walkAt = { state: null, step: null };
function walkStep() {
  if (!canWalk || !walked() || status() !== 'playing') return null;
  if (walkAt.state !== state) walkAt = { state, step: walkFn.call(rules, state, puzzle) };
  return walkAt.step;
}
function walkHTML() {
  if (!canWalk || status() !== 'playing') return '';
  if (!walked()) {
    const { left, per, used } = site.walksLeft(rules.id, mode);
    const when = per === 'week' ? 'this week' : 'today';
    if (!left) return used ? `<p class="pf-walk-note">You've used ${per === 'week' ? "this week's" : "today's"} free ${site.esc(rules.title)} walkthrough. The next one comes ${per === 'week' ? 'on Monday' : 'tomorrow'}.</p>` : '';
    if (!walkAsk) return `<button class="pf-btn ghost pf-hint-btn" data-pf-walk="ask">Walk me through it · ${left} free ${when}</button>`;
    return `<div class="pf-walk-card" role="group" aria-label="Walkthrough"><p>Solve this puzzle step by step, with the reason for every move? It uses ${left > 1 ? 'one of your free' : 'your free'} ${site.esc(rules.title)} walkthrough${left > 1 ? 's' : ''} for ${per === 'week' ? 'this week' : 'today'}.${
      counts ? " This puzzle then won't count for your rating, leagues or stats. A streak stays alive but doesn't grow." : ''}</p>
      <div class="pf-hint-row"><button class="pf-btn" data-pf-walk="go">Start the walkthrough</button><button class="pf-btn ghost" data-pf-walk="no">Not now</button></div></div>`;
  }
  const st = walkStep();
  if (!st) return `<div class="pf-walk-card"><p>No step from here. Undo your last move and the walkthrough picks up again.</p></div>`;
  return `<div class="pf-walk-card on" role="group" aria-label="Walkthrough"><b>Step ${(meta.walk.steps || 0) + 1}</b><p>${site.esc(st.text)}</p>
    <div class="pf-hint-row"><button class="pf-btn" data-pf-walk="step">Do this step</button><button class="pf-btn ghost" data-pf-walk="auto">${walkTimer ? 'Pause' : 'Play the rest'}</button></div></div>`;
}
function renderWalk() {
  if (!canWalk) return;
  let box = $('pf-walk');
  if (!box) {
    box = document.createElement('div');
    box.id = 'pf-walk';
    box.className = 'pf-walk';
    ($('pf-hint') || $('pf-game')).after(box);
    box.addEventListener('click', (e) => {
      const act = e.target.closest('[data-pf-walk]')?.dataset.pfWalk;
      if (!act) return;
      if (act === 'ask') (walkAsk = true), (walkAskAt = Date.now()), renderWalk(), box.querySelector('[data-pf-walk="go"]')?.focus({ preventScroll: true });
      else if (act === 'no') (walkAsk = false), renderWalk(), box.querySelector('[data-pf-walk="ask"]')?.focus({ preventScroll: true });
      else if (act === 'go') startWalk();
      else if (act === 'step') pauseWalk(), doWalkStep();
      else if (act === 'auto') walkTimer ? (pauseWalk(), render()) : playWalk();
    });
  }
  const act = box.contains(document.activeElement) ? document.activeElement.dataset.pfWalk : null;
  box.innerHTML = walkHTML();
  box.hidden = !box.innerHTML;
  if (act) box.querySelector(`[data-pf-walk="${act}"]`)?.focus({ preventScroll: true });
  // outline the step's squares in games that don't draw the hint themselves
  const st = walkStep();
  if (st && !rules.hint) for (const i of st.cells || []) $('pf-game').querySelector(`[data-i="${i}"]`)?.classList.add('pf-walk-cell');
}
/** Reads the step out and, when it sits off screen, brings its square into view. */
function showWalkStep() {
  const st = walkStep();
  if (!st) return;
  announce(`Step ${(meta.walk.steps || 0) + 1}. ${st.text}`);
  const at = st.cells?.length ? $('pf-game').querySelector(`[data-i="${st.cells[0]}"]`) : null;
  const r = at?.getBoundingClientRect();
  if (r && (r.top < 0 || r.bottom > innerHeight - $('pf-walk').offsetHeight)) at.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
function startWalk() {
  // the button appears where the first one was: a double click must not spend the free walkthrough
  if (Date.now() - walkAskAt < 350 || walked()) return;
  // asked again here: another tab may have used it since this page was drawn
  if (!site.walksLeft(rules.id, mode).left) return (walkAsk = false), renderWalk();
  meta.walk = { on: today, steps: 0 };
  hintShown = null;
  delete meta.hint;
  if (!started) (started = true), track('start', { k: 'walkthrough', v: (performance.now() - openedAt) / 1000 });
  store.results[rkey] = { state, done: false, meta };
  persist();
  track('walkthrough', { v: playSec(), moves: meta.moves.length });
  render();
  $('pf-walk').querySelector('[data-pf-walk="step"]')?.focus({ preventScroll: true });
  showWalkStep();
}
function doWalkStep() {
  const st = walkStep();
  if (!st) return pauseWalk();
  let s = state;
  const moves = [];
  for (const m of st.moves) {
    const r = rules.applyMove(s, m, puzzle);
    if (r.error) {
      console.error('walkthrough move refused', m, r.error);
      return pauseWalk(), toast('The walkthrough is stuck here');
    }
    (s = r.state), moves.push(m);
    if (rules.status(s, puzzle) !== 'playing') break;
  }
  state = s;
  meta.walk.steps = (meta.walk.steps || 0) + 1;
  site.haptic(8);
  afterMoves(moves);
  if (status() === 'playing') showWalkStep();
}
function pauseWalk() {
  clearTimeout(walkTimer);
  walkTimer = null;
}
/** Plays the steps by itself, leaving time to read each one. */
function playWalk() {
  const st = walkStep();
  if (!st) return pauseWalk();
  walkTimer = setTimeout(() => {
    if (document.hidden || !$('pf-modal').hidden) return playWalk();
    doWalkStep();
    if (walkTimer && status() === 'playing') playWalk();
    else pauseWalk();
  }, Math.min(7000, 1600 + st.text.length * 28));
  renderWalk();
}

// ---------- start over (just for fun only) ----------
// Sets the board, mistakes, moves, hints and clock back to zero, as often as the player likes. The puzzle stays "just for
// fun" (or a practised puzzle could be switched to rated), and a puzzle that was reset no longer goes to leagues or cities.
// A puzzle already finished keeps the result that counted (meta.first): playing it again never touches streak or stats.
let resetAsk = false;
let resetAskAt = 0;
const canReset = () => started && !!meta.fun && !walked() && !!puzzle;
function resetPuzzle() {
  const rec = store.results[rkey] || {};
  const first = meta.first || (rec.done ? { won: rec.won, summary: rec.summary, sent: rec.sent, bucket: meta.bucket, finishedAt: meta.finishedAt } : undefined);
  const resets = (meta.resets || 0) + 1;
  for (const k of Object.keys(meta)) delete meta[k];
  Object.assign(meta, { elapsedMs: 0, moves: [], times: [], fun: true, resets }, first ? { first, bucket: first.bucket, finishedAt: first.finishedAt } : {});
  state = rules.init(puzzle);
  hintShown = null;
  hintAsk = walkAsk = resetAsk = false;
  news = [];
  record();
  persist();
  track('reset', { k: first ? 'after finishing' : 'while playing', v: resets });
  render();
  toast('Fresh start');
  $('pf-game').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
/** Puts today's play into the store. */
function record() {
  const { first } = meta;
  store.results[rkey] = { state, done: status() !== 'playing' || !!first, meta, ...(first ? { won: first.won, summary: first.summary, sent: first.sent } : {}) };
}
function renderReset() {
  let box = $('pf-reset');
  const show = canReset() && status() === 'playing' && meta.moves.length > 0;
  if (!box) {
    if (!show) return;
    box = Object.assign(document.createElement('div'), { id: 'pf-reset', className: 'pf-reset' });
    $('pf-game').after(box);
    box.addEventListener('click', (e) => {
      const act = e.target.closest('[data-pf-reset]')?.dataset.pfReset;
      if (act === 'ask') (resetAsk = true), (resetAskAt = Date.now()), renderReset(), box.querySelector('[data-pf-reset=no]').focus({ preventScroll: true });
      else if (act === 'no') (resetAsk = false), renderReset();
      else if (act === 'go' && Date.now() - resetAskAt > 350) resetPuzzle();
    });
  }
  if (!show) resetAsk = false;
  box.hidden = !show;
  box.innerHTML = !show ? '' : resetAsk
    ? `<p>Clear the board and set everything back to zero?</p><button class="pf-btn" data-pf-reset="go">Start over</button><button class="pf-btn ghost" data-pf-reset="no">Keep playing</button>`
    : `<button class="pf-btn ghost" data-pf-reset="ask">${site.ICON.reset} Reset puzzle</button>`;
}

let hintAskAt = 0;
function renderHint() {
  let box = $('pf-hint');
  if (!rules.hint) return;
  if (!box) {
    box = document.createElement('div');
    box.id = 'pf-hint';
    box.className = 'pf-hint';
    $('pf-game').after(box);

    box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pf-hint]');
      if (!b) return;
      const act = b.dataset.pfHint;
      if (act === 'no') return (hintAsk = false), renderHint();
      if (act === 'ask' && !(state?.hints > 0) && !hintAsk) return (hintAsk = true), (hintAskAt = Date.now()), renderHint(), box.querySelector('[data-pf-hint="go"]')?.focus({ preventScroll: true });
      // the confirm appears where Hint was: a double click must not answer it (lab: hints were charged unasked)
      if (act === 'go' && Date.now() - hintAskAt < 350) return;
      hintAsk = false;
      // the hint already on screen, with no move since: show it again rather than charge for it twice
      if (hintShown) return renderHint(), announce(hintShown.text);
      const h = rules.hint(state, puzzle);
      if (!h) {
        toast('No hint from here: check your marks');
        track('hint_none');
        return renderHint();
      }
      const res = dispatch({ type: 'hint', cells: (h.cells || []).slice(0, 1) });
      if (res?.error) return;
      hintShown = h;
      meta.hint = h;
      persist();
      track('hint', { v: state.hints || 0 });
      render();
      announce(h.text);
      // the hint confirm sits under the board, so on a phone the page has scrolled down: bring the hinted square back
      const at = h.cells?.length ? $('pf-game').querySelector(`[data-i="${h.cells[0]}"]`) : null;
      at?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
  }
  box.innerHTML = hintHTML();
  box.hidden = !box.innerHTML;
}

let refused = 0;
function dispatch(move) {
  if (!puzzle || status() !== 'playing') return { error: 'finished' };
  let res;
  try {
    res = rules.applyMove(state, move, puzzle) || {};
  } catch (e) {
    console.error(e);
    return { error: 'bad move' };
  }
  if (res.error) {
    if (res.message !== false) {
      // a move the game had to explain: the first few of each visit say what players expect to work
      meta.bad = (meta.bad || 0) + 1;
      if (++refused <= 5) track('refused', { k: res.error });
      toast(res.message || res.error);
      site.bump($('pf-game'), 'pf-shake');
      site.haptic([25, 40, 25]);
    }
    return res;
  }
  if (res.message) toast(res.message);
  site.haptic(8);
  state = res.state;
  if (move.type !== 'hint') (hintShown = null), delete meta.hint;
  if (move.type !== 'settle') pauseWalk();
  afterMoves([move]);
  return res;
}

/** After accepted moves: log them, stop the clock and finish when the game is over, save, redraw. */
function afterMoves(moves) {
  if (!started) lastTick = Date.now(); // the clock starts now, not at the last tick
  // never earlier than the move before (hiding the tab between two moves can take back part of a second)
  const at = Math.max(Math.round(playMs()), meta.times?.at(-1) || 0);
  for (const m of moves) {
    meta.moves.push(m);
    if (meta.times) meta.times.push(at);
  }
  if (!started) {
    if (forFun()) meta.fun = true; // the choice is made with the first move: no switching once it's going badly (or well)
    started = true;
    track('start', { k: practice ? (Object.keys(store.results).length ? 'another' : 'first') : meta.fun ? 'fun' : rated() ? 'rated' : 'unrated', v: (performance.now() - openedAt) / 1000 });
    if (rated()) (meta.start = 'wait'), sendStart();
    joinInvite();
  }
  movedHere = true;
  const st = status();
  if (st !== 'playing') {
    // stop the clock on the final move, so the result card, the share text and the ghost all show one time
    meta.elapsedMs = at;
    lastTick = Date.now();
  }
  record();
  if (st !== 'playing') finish(st === 'won');
  persist();
  render();
  if (st !== 'playing') celebrate(st === 'won'), site.refreshStreak();
}

function finish(won) {
  const s = store.stats;
  if (walked()) return finishWalked(won);
  if (meta.first) return track('replayed', { k: won ? 'won' : 'lost', v: playSec() }); // played again after a reset: the first result stands
  const attempts = rules.attempts ? rules.attempts(state, puzzle) : null;
  const bucket = bucketOf(won);
  meta.bucket = bucket;
  meta.finishedAt = Date.now();
  Object.assign(store.results[rkey], { won, summary: rules.shareSummary ? rules.shareSummary(state, puzzle, extra()) : '' });
  if (!counts) {
    // Past and custom puzzles are for fun: they never touch streaks or the stats chart.
    track('finish', { k: won ? 'won' : 'lost', v: playSec(), res: bucket, ...playFacts() });
    persist();
    syncNow();
    return;
  }
  // the first solve after the day streak ended (read before this one is saved)
  const gone = won && !isDraw({ meta }) && date === today ? site.streakInfo(mode).ended : null;
  if (!pulse.limited && gone?.n > 1) track('streak_lost', { k: 'missed a day', v: gone.n });
  // these streak fields are this game's own run of wins, kept for the account sync; pages show the day streak (site.streakInfo)
  s.played++;
  if (won) {
    s.wins++;
    s.streak = s.lastWin === addDays(date, -1) ? s.streak + 1 : 1;
    s.lastWin = date;
    s.maxStreak = Math.max(s.maxStreak, s.streak);
  } else {
    s.streak = 0;
  }
  s.dist[bucket] = (s.dist[bucket] || 0) + 1;
  persist();
  track('finish', { k: won ? 'won' : 'lost', v: playSec(), res: bucket, ...(pulse.limited ? {} : { streak: site.siteStreak(mode) }), ...playFacts() });
  sendScore();
  syncNow();
  siteProgress();
}

/** A walked-through puzzle is done, but it isn't the player's result: no stats, no score, and a streak only stays alive. */
function finishWalked(won) {
  meta.finishedAt = Date.now();
  Object.assign(store.results[rkey], { won, walked: true, summary: '' });
  track('finish', { k: 'walkthrough', v: playSec(), steps: meta.walk.steps, moves: meta.moves.length });
  if (counts && store.stats.lastWin === addDays(date, -1)) store.stats.lastWin = date;
  persist();
  syncNow();
  if (counts) siteProgress();
}

/** Daily Trio (every game finished on the same day) and badges. */
function siteProgress() {
  const site_ = site.readSite(mode);
  if (date === today && site.GAMES.length > 1 && site.doneOn(date, mode).length === site.GAMES.length && !site_.trio.includes(date) && site.GAMES.some((g) => g.slug === rules.id)) {
    site_.trio.push(date);
    site.writeSite(site_, mode);
    trioJustDone = true;
    track('full_set', { v: site_.trio.length });
  }
  const solved = date === today && site.GAMES.length > site.GOAL ? site.solvedOn(date, mode) : [];
  goalJustDone = solved.length === site.GOAL && solved.some((g) => g.slug === rules.id);
  newBadges = site.claimBadges(mode);
  for (const b of newBadges) track('badge', { k: b.id });
  // The result card shows first; stats open only from a button (header 📊 or the card's Stats button).
}

const WALKED = 'Solved with the walkthrough';
let trioJustDone = false;
let goalJustDone = false;
let newBadges = [];
function celebrate(won) {
  const g = $('pf-game');
  if (vs && !walked()) track('challenge_result', { k: ['lost', 'tie', 'won'][verdictOf(won).win + 1] });
  if (walked()) {
    site.haptic(20);
  } else if (won) {
    site.bump(g, 'pf-celebrate');
    site.haptic([20, 60, 20, 60, 40]);
    setTimeout(() => site.confetti(trioJustDone ? { count: 120, spread: 1.1 } : { count: 50, spread: 0.8 }), 250);
  } else {
    site.bump(g, 'pf-shake');
    site.haptic([60, 50, 60]);
  }
  // Badges and the Full Set show inside the result panel (a toast over the board hid the counters).
  news = [];
  if (goalJustDone) news.push('Daily goal done');
  if (trioJustDone) news.push(`${site.TRIO_NAME} complete`);
  joinInvite(); // an invite whose first try to join failed
  renderResult();
  const msg = walked() && won ? WALKED : won ? rules.winMessage?.(state, puzzle, extra()) || 'Solved!' : rules.loseMessage?.(state, puzzle, extra()) || 'Better luck tomorrow';
  const sum = walked() ? '' : rules.shareSummary ? rules.shareSummary(state, puzzle, extra()) : '';
  announce([msg, sum, practice ? PRACTICE_NOTE : '', streakNote().text, ...news, ...newBadges.map((b) => `New badge: ${b.name}`)].filter(Boolean).map((t) => t.replace(/[.!?]+$/, '')).join('. ') + '.');
  // On a phone or a short window the result sits under the board: bring it into view.
  setTimeout(() => {
    const box = $('pf-result');
    if (!box || box.hidden) return;
    const r = box.getBoundingClientRect();
    if (r.top > innerHeight - 120 || r.bottom > innerHeight) box.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }, 700);
}
let news = [];

/** Results and the streak on this page are about today's daily puzzle (dev playtests of today included). */
const isToday = () => counts && date === today;
/** Finished, but not solved for the streak: lost, or a draw (Crossfire passed around on one phone). */
const notSolved = () => status() === 'lost' || (status() === 'won' && isDraw({ meta }));
/** The day streak to show off with a result: the same number as the home page, once today is in it. */
function dayStreak() {
  const s = isToday() ? site.streakInfo(mode) : null;
  return s?.doneToday ? s.n : 0;
}
/** After a loss: does today still need a solve? { text, atStake } (empty text = nothing to say). */
function streakNote() {
  if (!notSolved() || !isToday() || meta.first?.won) return { text: '', atStake: false };
  const s = site.streakInfo(mode);
  const days = `${s.n}-day streak`;
  if (s.doneToday && s.n) return { text: `This one doesn't count for your streak, but you already solved one today. Your ${days} is safe.`, atStake: false };
  const next = site.suggestGame({ after: rules.id, lost: true }, mode);
  return { text: `This one doesn't count for your streak.${next ? ` Solve any other puzzle today to ${s.n ? `keep your ${days}` : 'start one'}.` : ''}`, atStake: true };
}

// ---------- share ----------
function shareText() {
  const rows = rules.shareRows(state, puzzle, extra());
  if (mode === 'custom' && rules.linkShare) return rules.linkShare(state, puzzle, { url: location.href, nick: site.getNick() });
  if (mode === 'custom') {
    const by = custom.author ? ` by ${custom.author}` : '';
    const sum = rules.shareSummary ? rules.shareSummary(state, puzzle, extra()) : '';
    return `${rules.title} 🛠️ custom puzzle${by} ${sum}\n\n${rows.join('\n')}\n\nTry it 👉 ${location.origin}${location.pathname}?p=${params.get('p')}\nMake your own 👉 ${siteRoot()}/make/`;
  }
  const summary = rules.shareSummary ? rules.shareSummary(state, puzzle, extra()) : '';
  const url = CFG.siteUrl ? `${CFG.siteUrl.replace(/\/$/, '')}/${rules.id}/` : location.origin + location.pathname;
  if (walked()) return `${rules.title} #${number}\n\nI needed the walkthrough for this one. Can you solve it without? 👉 ${url}?date=${date}`;
  const streak = mode === 'live' && dayStreak() > 1 ? ` 🔥${dayStreak()}` : '';
  const trio = date === today && site.GAMES.length > 1 && site.doneOn(date, mode).length === site.GAMES.length ? `\n${site.TRIO_NAME} done 🏆` : '';
  // The link is a challenge: the friend gets this exact puzzle and a side-by-side result at the end.
  const won = status() === 'won';
  const vs = site.encodeChallenge({ n: site.getNick(), s: summary, b: bucketOf(won), r: rows.join('|'), p: site.playerId(mode).slice(0, 6), t: Math.round(meta.elapsedMs / 1000) });
  const gh = ghostCode();
  const hook = mode === 'archive' ? `From the archive 📚 Beat me 👉` : won ? `Beat my time 👉` : `Can you crack it? 👉`;
  return `${rules.title} #${number} ${summary}${streak}\n\n${rows.join('\n')}\n${trio}\n${hook} ${url}?date=${date}&vs=${vs}${gh ? `&gh=${gh}` : ''}`;
}

/**
 * Ghost Race: your timed solve rides along in the challenge link. A live result the score server already has is
 * fetched from there by player id (short link); otherwise (no server, archive, playtest, not sent yet) it's packed in.
 */
function ghostCode() {
  if (!meta.times || meta.times.length !== meta.moves.length || status() !== 'won' || mode === 'custom') return '';
  if (site.online() && mode === 'live' && store.results[rkey]?.sent) return '';
  const code = site.encodeGhost(meta);
  // keep shared links short: a long solve rides without its ghost (the friend still gets the side-by-side result)
  return code.length <= 600 ? code : '';
}

const siteRoot = () => (CFG.siteUrl ? CFG.siteUrl.replace(/\/$/, '') : location.origin);

/** The result as a picture: looks far better than emoji text in WhatsApp. */
function cardImage() {
  const won = status() === 'won';
  return site.resultCard({
    title: rules.title,
    icon: rules.icon,
    accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
    number: mode === 'custom' ? null : number,
    date,
    summary: rules.shareSummary ? rules.shareSummary(state, puzzle, extra()) : '',
    message: won ? rules.winMessage?.(state, puzzle, extra()) || 'Solved!' : 'So close!',
    // a game can draw something richer on the image card than in the text (e.g. a finished picture), shown only once solved
    rows: (won && rules.cardRows?.(state, puzzle, extra())) || rules.shareRows(state, puzzle, extra()),
    streak: mode === 'live' ? dayStreak() : 0,
    url: `${siteRoot().replace(/^https?:\/\//, '')}/${rules.id}`,
  });
}

async function shareImage() {
  track('share', { k: 'image button' });
  const blob = await cardImage();
  const file = new File([blob], `puzzlix-${rules.id}-${number}.png`, { type: 'image/png' });
  const text = shareText();
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text });
      return track('share_done', { k: 'picture' });
    } catch (e) {
      if (e?.name === 'AbortError') return track('share_cancel');
    }
  }
  // Desktop: show the card to save, and copy the text with its link.
  const url = URL.createObjectURL(blob);
  openModal(`<h2>🖼️ Your result card</h2><img class="pf-card-img" src="${url}" alt="${rules.title} result card">
    <p style="text-align:center;margin:14px 0 0"><a class="pf-btn" href="${url}" download="${file.name}">⬇️ Save image</a></p>
    <p class="pf-note">Then paste it in your chat. The link is copied too.</p>`);
  try {
    await navigator.clipboard.writeText(text);
    track('share_done', { k: 'copied' });
  } catch {}
}

async function share() {
  const text = shareText();
  track('share', { k: 'share button' });
  const mobile = matchMedia('(pointer: coarse)').matches;
  // Phones: share the picture card with the text and link (WhatsApp shows both).
  if (mobile && navigator.share) {
    if (!walked()) try {
      const blob = await cardImage();
      const file = new File([blob], `puzzlix-${rules.id}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text });
        return track('share_done', { k: 'picture' });
      }
    } catch (e) {
      if (e?.name === 'AbortError') return track('share_cancel');
    }
    try {
      await navigator.share({ text });
      return track('share_done', { k: 'text' });
    } catch (e) {
      if (e?.name === 'AbortError') return track('share_cancel');
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied! Paste it anywhere');
    track('share_done', { k: 'copied' });
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    toast('Copied!');
  }
}

// ---------- UI ----------
let toastTimer;
function toast(msg, ms = 1600) {
  const t = $('pf-toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

/** Tells screen readers something that has no visible toast (e.g. "The computer took 7"). Hidden, polite. */
function announce(msg) {
  let el = $('pf-sr');
  if (!el) {
    el = document.createElement('div');
    el.id = 'pf-sr';
    el.setAttribute('aria-live', 'polite');
    el.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
    document.body.append(el);
  }
  // clear first so the same words twice in a row are read again
  el.textContent = '';
  setTimeout(() => (el.textContent = msg), 60);
}

let modalReturn = null;
function openModal(html) {
  $('pf-modal-body').innerHTML = html;
  if ($('pf-modal').hidden) modalReturn = document.activeElement;
  $('pf-modal').hidden = false;
  site.setupDemos($('pf-modal-body'));
  // focus the dialog's main button (Let's play) if it has one, else its close button
  ($('pf-modal').querySelector('[data-pf-close].pf-btn') || $('pf-modal-close')).focus({ preventScroll: true });
}
function closeModal() {
  if ($('pf-modal').hidden) return;
  $('pf-modal').hidden = true;
  if (helpAt) track('help_read', { v: (performance.now() - helpAt) / 1000 }), (helpAt = 0);
  const back = modalReturn && document.contains(modalReturn) && modalReturn !== document.body ? modalReturn : document.querySelector('#pf-game [data-i]');
  back?.focus?.({ preventScroll: true });
  modalReturn = null;
}
$('pf-modal').addEventListener('keydown', (e) => {
  if (e.key !== 'Tab') return;
  const f = [...$('pf-modal').querySelectorAll('button, summary, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((x) => !x.disabled && x.offsetParent !== null);
  if (!f.length) return;
  const i = f.indexOf(document.activeElement);
  if (e.shiftKey && i <= 0) (e.preventDefault(), f[f.length - 1].focus());
  else if (!e.shiftKey && i === f.length - 1) (e.preventDefault(), f[0].focus());
});

let helpAt = 0;
function showHelp(first) {
  track('help_open', { k: first === true ? 'first visit' : started ? 'while playing' : 'before playing' });
  helpAt = performance.now();
  openModal(`<h2>${rules.icon || ''} How to play</h2>${rules.howToPlay}<p class="pf-next">A new puzzle every day at local midnight.${site.GOAL > 1 ? ` Daily goal: solve any <b>${site.GOAL}</b> games.` : ''}</p>
    ${!saved && status() === 'playing' ? `<p style="text-align:center;margin:16px 0 0"><button class="pf-btn" data-pf-close>Let's play!</button></p>` : ''}`);
}

function showStats(fromFinish = false) {
  track('stats_open', { k: fromFinish ? 'result' : 'header' });
  // Archive plays never change stats, so the archive page shows the player's real (live) numbers.
  const s = mode === 'archive' || practice ? Object.assign({ played: 0, wins: 0, maxStreak: 0, dist: {} }, site.readStore(rules.id, practice ? site.siteMode() : 'live').stats) : store.stats;
  const day = site.streakInfo(mode === 'archive' ? 'live' : mode === 'custom' || practice ? site.siteMode() : mode); // the same streak as the home page
  const winPct = s.played ? Math.round((100 * s.wins) / s.played) : 0;
  const keys = bucketList() || [];
  const max = Math.max(1, ...keys.map((k) => s.dist[k] || 0));
  const done = !practice && (status() === 'won' || status() === 'lost');
  const mine = done && mode !== 'archive' && !walked() ? meta.bucket ?? bucketOf(status() === 'won') : null;
  const dist = keys.length
    ? `<h3>${rules.statsTitle || 'Guess distribution'}</h3><div class="pf-dist">${keys
        .map((k, i) => {
          const n = s.dist[k] || 0;
          return `<span>${k}</span><div class="bar ${k === mine ? 'today' : ''}" style="width:${Math.max(8, (100 * n) / max)}%;animation-delay:${i * 50}ms">${n}</div>`;
        })
        .join('')}</div>`
    : '';
  const trio = site.GAMES.length > 1 && isToday() ? `<h3>Today</h3>${site.goalHTML(date, mode, rules.id)}` : '';
  openModal(`<h2>📊 Statistics${CFG.dev ? ' <span class="pf-preview-tag">playtest</span>' : ''}</h2>
    <div class="pf-stats-row">
      <div><b>${s.played}</b><span>Played</span></div>
      <div><b>${winPct}</b><span>Win %</span></div>
      <div><b>${day.n}</b><span>Day streak</span></div>
      <div><b>${day.best}</b><span>Best streak</span></div>
    </div>
    ${practice ? `<p class="pf-note">${PRACTICE_NOTE}</p>` : ''}${mode === 'archive' ? `<p class="pf-note">Archive puzzles are just for fun: they don't change your stats or streak.</p>` : ''}
    ${dist}${trio}
    ${done ? `<p style="text-align:center;margin:20px 0 4px"><button class="pf-btn" data-pf-share>📤 Share</button></p>
      <p class="pf-next" style="text-align:center">Next puzzle in <b data-pf-countdown>${site.nextCountdown()}</b></p>` : ''}
    <p class="pf-next" style="text-align:center"><a class="pf-link" href="../profile/">Your profile: badges, island and more</a></p>`);
}

// ---------- rating ----------
const difficulty = difficultyOf(puzzle);
const rateable = () => counts && date === today && site.online() && !rules.together && !!rules.scoreInfo;
/** Playing just for fun: same puzzle, streak, stats and badges, no rating. Chosen before the first move (site.playStyle). */
const forFun = () => (started ? !!meta.fun : rateable() && site.playStyle() === 'fun');
const rated = () => rateable() && !walked() && !forFun();
/** The top bar's switch: how this puzzle is being played. Hidden where nothing is ever rated (past days, friends' puzzles, walkthroughs). */
let modeShown = '';
function renderMode() {
  const html = rateable() && !walked() && puzzle ? site.playSwitchHTML(forFun() ? 'fun' : 'rated', started) : '';
  if (html !== modeShown) $('pf-mode').innerHTML = modeShown = html;
}
function pickPlay(v) {
  if (started) return toast('Set for this puzzle. Change it on the next', 2200);
  if (v === site.playStyle()) return;
  site.setPlayStyle(v);
  render();
  toast(site.PLAY_NOTE[v], 2200);
}
/** Where a rated game shows its rating, a game played for fun gets its own card. Shared results never say which it was. */
function funHTML() {
  const won = status() === 'won';
  const WON = ['Solved for the joy of it', 'A good puzzle, well spent', 'That one was all yours'];
  const LOST = ['Good puzzles bite back', 'Worth every minute', 'A fine one to wrestle with'];
  const line = (won ? WON : LOST)[number % 3];
  return `<div class="pf-fun"><svg viewBox="0 0 76 44" fill="none" stroke-linecap="round" stroke-width="2.5" aria-hidden="true"><clipPath id="pf-fun-sky"><rect x="0" y="-10" width="76" height="48"/></clipPath>
    <g class="rays"><path d="M38 4v7M16.5 13.5l5 5M59.5 13.5l-5 5M7 33h7M69 33h-7"/></g><g clip-path="url(#pf-fun-sky)"><circle class="sun" cx="38" cy="38" r="16"/></g><path d="M4 38.5h68" stroke="currentColor"/></svg>
    <b>${line}</b><small>Played just for fun${won && counts ? '. Your streak and stats still count.' : ''}</small></div>`;
}
/** Your Puzzlix rating after this game. The score server works it out; until it answers we show a placeholder. */
let ratingGaveUp = false; // the score server didn't answer in time (or is unreachable)
const RATING_WAIT_MS = 3000;
function ratingHTML(rt) {
  if (!rated()) return '';
  if (store.results[rkey]?.removed && !rt) return `<p class="pf-rating-note">This result doesn't count for your rating.</p>`;
  if (store.results[rkey]?.unrated && !rt) return `<p class="pf-rating-note">This one wasn't rated because we couldn't confirm the time.</p>`;
  if (rt === false) return '';
  if (!rt && ratingGaveUp) return `<div class="pf-rating wait off"><span>Puzzlix rating</span><small>Rating unavailable right now</small></div>`;
  if (!rt) return `<div class="pf-rating wait"><span>Puzzlix rating</span><b>…</b></div>`;
  const t = tierOf(rt.r);
  const cls = rt.delta > 0 ? 'up' : rt.delta < 0 ? 'down' : '';
  const from = rt.r - (rt.delta || 0);
  // the number counts from your old rating to the new one (animateRating), so the change is the first thing you see
  const g = rt.game && rt.game.delta ? `<small>${site.esc(rules.title)} rating ${fmtRating(rt.game.r - rt.game.delta)} → ${fmtRating(rt.game.r, rt.game.provisional ? 999 : 0)}</small>` : '';
  return `<a class="pf-rating" href="../profile/" style="--tier:${t.color}"><span>${t.name} · Puzzlix rating</span>
    <span class="pf-rating-move">${rt.delta ? `<s>${fmtRating(from)}</s><em aria-hidden="true">→</em>` : ''}<b data-from="${from}" data-to="${rt.r}" data-q="${rt.provisional ? '?' : ''}">${fmtRating(rt.r, rt.provisional ? 999 : 0)}</b></span>
    <i class="${cls}">${rt.delta ? `${fmtChange(rt.delta)} today` : '±0 today'}</i>${g}</a>${site.verifiedHTML(rt.verified, { cls: 'pf-rating-ver' })}`;
}
/** Today's puzzle is the only one that moves the rating: say so where a rating would be, so its absence isn't a mystery. */
function unratedHTML() {
  if (walked()) return counts ? `<p class="pf-rating-note">Walked-through puzzles don't count for your rating, leagues or stats.</p>` : '';
  if (meta.fun) return funHTML();
  if (!site.online() || rules.together || !rules.scoreInfo || rated()) return '';
  return `<p class="pf-rating-note">Only today's puzzle moves your Puzzlix rating${mode === 'archive' || mode === 'preview' ? ': this day is for practice' : ''}.</p>`;
}
let ratingShown = false; // count up once per page, not on every redraw
function animateRating() {
  const b = document.querySelector('#pf-rating .pf-rating b[data-from]');
  if (!b || ratingShown) return;
  ratingShown = true;
  const from = Number(b.dataset.from);
  const to = Number(b.dataset.to);
  if (from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const t0 = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - t0) / 1100);
    const v = from + (to - from) * (1 - (1 - k) ** 3);
    b.textContent = k < 1 ? fmtRating(v) : fmtRating(to) + b.dataset.q;
    if (k < 1) requestAnimationFrame(step);
    else b.closest('.pf-rating')?.classList.add('moved');
  };
  b.textContent = fmtRating(from);
  requestAnimationFrame(step);
}

// ---------- score server ----------
let dist = null; // today's results from every player, when the score server is on
function showRating() {
  const pe = $('pf-rating');
  if (pe) (pe.innerHTML = ratingHTML(store.results[rkey]?.rating)), animateRating();
}
/** Stop showing "…" if the server hasn't given a rating within RATING_WAIT_MS (or failed). */
function ratingTimeout(rec) {
  const give = () => {
    if (rec.rating) return;
    ratingGaveUp = true;
    showRating();
  };
  setTimeout(give, RATING_WAIT_MS);
  return give;
}
// ---------- account progress sync (signed in only, see site.syncProgress) ----------
function syncNow() {
  if (mode === 'custom' || practice) return Promise.resolve();
  return site.syncProgress().then((changed) => {
    if (!changed.has(`r:${rules.id}:${mode}`) && !changed.has(`s:${rules.id}:${mode}`)) return;
    const fresh = loadStore();
    // This day was finished on another device: show that result instead of the board here.
    if (!store.results[rkey]?.done && fresh.results?.[rkey]?.done) return location.reload();
    const cur = store.results[rkey];
    store.results = { ...(fresh.results || {}) };
    if (cur) store.results[rkey] = cur;
    if (fresh.stats) store.stats = fresh.stats;
    if (fresh.seen) store.seen = { ...fresh.seen, ...store.seen, days: Math.max(fresh.seen.days || 0, store.seen.days || 0) };
    persist();
    render();
  });
}

/**
 * Tells the score server that a rated game's clock started: it keeps its own time, and only the first call counts, so a
 * result can be checked against it. Quiet: play never waits for this, and a failed call is tried again.
 */
let startSent = null; // the call on its way
function sendStart(tries = 0) {
  if (meta.start !== 'wait') return;
  let failed = 0; // the server's answer, when it had one
  startSent = site
    .api('/start', { player: site.playerId(mode), game: rules.id, date })
    .then(() => 'ok', (e) => ((failed = e.status), e.status >= 400 && e.status < 500 ? 'no' : 'wait'))
    .then((got) => {
      if (meta.start !== 'wait') return;
      meta.start = got;
      persist();
      // no connection: keep trying. The server itself is in trouble (its database, a daily limit): once more, or every player
      // would use up requests that new puzzles need
      if (got === 'wait' && tries < (failed >= 500 ? 1 : 8) && status() === 'playing') setTimeout(() => status() === 'playing' && sendStart(tries + 1), Math.min(30, 2 ** (tries + 1)) * 1000);
    });
}

function sendScore() {
  const rec = store.results[rkey];
  if (!site.online() || walked() || meta.resets || !rec?.done || !counts || date !== today) return;
  const giveUp = ratingTimeout(rec);
  const won = rec.won ?? status() === 'won';
  const bucket = meta.bucket ?? bucketOf(won);
  const result = () => ({
    player: site.playerId(mode),
    nick: site.getNick(),
    game: rules.id,
    date,
    moves: meta.moves,
    times: meta.times?.length === meta.moves.length ? meta.times : undefined,
    seconds: Math.round(meta.elapsedMs / 1000),
    city: site.getCity(),
    fun: meta.fun || undefined,
  });
  if (!rec.sent) site.holdResult(result(), mode); // until the server has it: a later page sends it when this one can't
  const req = rec.sent
    ? site.api(`/dist?game=${rules.id}&date=${date}`)
    : Promise.race([startSent, new Promise((ok) => setTimeout(ok, 5000))]).then(() => site.api('/score', result()));
  req
    .then((d) => {
      dist = d;
      if (d.unrated) rec.unrated = d.unrated;
      if (d.removed) rec.removed = true;
      if (d.rating) (rec.rating = d.rating), site.saveRating(d.rating);
      else if (rec.sent && rec.rating === undefined && !rec.unrated && !rec.removed && rated()) loadRating(rec);
      if (!rec.sent) (rec.sent = true), persist(), site.dropResult(rules.id, date, mode);
      const pe = $('pf-rating');
      if (pe) (pe.innerHTML = ratingHTML(rec.rating)), animateRating();
      const el = $('pf-beat');
      if (el) el.innerHTML = site.beatLine(dist, bucket, bucketList(), won);
      loadLeagueLine();
    })
    .catch((e) => {
      // offline or server down: it stays on hold, and the next page sends it (site.sendHeld)
      if (site.refused(e)) site.dropResult(rules.id, date, mode);
      giveUp();
    });
}

// ---------- "You beat 5 of your 7 league friends today" ----------
let leagueBoard = null; // today's board of your first league, once the server has your result
function loadLeagueLine() {
  const lg = site.myLeagues(mode)[0];
  if (!lg || !counts || date !== today || leagueBoard) return;
  site
    .api(`/leagues/${encodeURIComponent(lg.id)}?date=${date}&player=${site.playerId(mode)}&game=${rules.id}`)
    .then((b) => {
      if (!b.member) return;
      leagueBoard = b;
      const el = $('pf-league-line');
      if (el) el.innerHTML = leagueLinesHTML();
    })
    .catch(() => {});
}
/** How you did against your friends, and what the game did to the league's average. */
function leagueLinesHTML() {
  if (!leagueBoard) return '';
  const b = leagueBoard;
  const line = playedLine(b.average, { league: site.esc(b.name), points: b.members.find((m) => m.you)?.today[rules.id]?.points, best: b.best });
  return leagueLineHTML() + (line ? `<div class="pf-league-avg"><a class="pf-link" href="../leagues/?id=${b.id}">${line}</a></div>` : '');
}
function leagueLineHTML() {
  const won = status() === 'won';
  const me = leagueBoard.members.find((m) => m.you);
  const mine = me?.today[rules.id]?.points ?? site.pointsFor(meta.bucket ?? bucketOf(won), bucketList(), won);
  const mySec = Math.round(meta.elapsedMs / 1000);
  const others = leagueBoard.members.filter((m) => !m.you && m.today[rules.id]);
  const name = site.esc(leagueBoard.name);
  const link = (t) => `<a class="pf-link" href="../leagues/?id=${leagueBoard.id}">${t}</a>`;
  if (!others.length) return link(`👥 First in ${name} to finish today. Your friends have a target!`);
  const n = others.length;
  if (!won) return link(`👥 ${others.filter((m) => m.today[rules.id].points > 0).length} of ${n} in ${name} solved it today`);
  // same rule as a challenge: the better result wins; the same result, the faster time (whole seconds); else level
  const cmp = (m) => {
    const r = m.today[rules.id];
    if (r.points !== mine) return Math.sign(mine - r.points);
    return Number.isFinite(r.seconds) ? Math.sign(r.seconds - mySec) : 0;
  };
  if (n === 1) {
    const f = others[0];
    const r = f.today[rules.id];
    const nick = `<b>${site.esc(f.nick)}</b>`;
    const c = cmp(f);
    if (r.points !== mine) {
      const vs = `${site.esc(site.shortResult({ bucket: String(meta.bucket ?? bucketOf(won)), summary: store.results[rkey]?.summary || '' }))} vs ${site.esc(site.shortResult(r))}`;
      return link(c > 0 ? `👥 You beat ${nick} today (${vs})` : `👥 ${nick} beat you today (${vs})`);
    }
    if (!Number.isFinite(r.seconds)) return link(`👥 Level with ${nick} today`);
    const gap = fmtTime(Math.abs(r.seconds - mySec) * 1000);
    return link(c > 0 ? `👥 You were ${gap} faster than ${nick} today` : c < 0 ? `👥 ${nick} was ${gap} faster today` : `👥 Dead heat with ${nick} today`);
  }
  const beat = others.filter((m) => cmp(m) > 0).length;
  const tied = others.filter((m) => cmp(m) === 0).length;
  if (beat === n) return link(`👥 You beat all <b>${n}</b> league friends in ${name} today`);
  if (!beat && !tied) return link(`👥 All ${n} league friends in ${name} were ahead of you today`);
  if (!beat) return link(`👥 Level with ${tied} of your ${n} league friends in ${name} today`);
  return link(`👥 You beat <b>${beat}</b> of ${n} league friends in ${name} today${tied ? `, level with ${tied}` : ''}`);
}

/** A result sent earlier (or from another tab) without its rating: ask the server what it was. */
function loadRating(rec) {
  site
    .api(`/rating?player=${site.playerId(mode)}&game=${rules.id}&date=${date}`)
    .then((d) => {
      if (d.unrated) rec.unrated = d.unrated;
      if (d.removed) rec.removed = true;
      rec.rating = d.today ? { ...d.today, provisional: !!d.ratings?.all?.provisional, verified: !!d.ratings?.all?.verified } : false;
      if (d.ratings?.all) site.saveRating(d.ratings.all);
      persist();
      const pe = $('pf-rating');
      if (pe) (pe.innerHTML = ratingHTML(rec.rating)), animateRating();
    })
    .catch(() => {
      ratingGaveUp = true;
      showRating();
    });
}

/** The friend's name: "Ben", or "Your friend" at the start of a sentence and "your friend" inside one. */
const friend = (start) => site.esc(vs?.n || (start ? 'Your friend' : 'your friend'));
/** Their finishing time in whole seconds, as their own result card showed it. */
const ghostSec = () => (vs?.t ?? Math.round(ghost.ms / 1000));

/**
 * One verdict for a challenge: the better result wins (the game's own result: guesses, stars with mistakes, moves);
 * with the same result, the faster time wins (whole seconds, as both result cards show them; equal = dead heat).
 */
function verdictOf(won) {
  const keys = bucketList() || [];
  const mine = keys.indexOf(String(meta.bucket ?? bucketOf(won)));
  const theirs = keys.indexOf(vs.b);
  if (mine >= 0 && theirs >= 0 && mine !== theirs) return { win: mine < theirs ? 1 : -1, by: 'result' };
  if (ghost && won && !ghost.won) return { win: 1, by: 'result' };
  if (ghost && won) {
    const gap = ghostSec() - Math.round(meta.elapsedMs / 1000);
    return { win: Math.sign(gap), by: 'time', gap: Math.abs(gap) };
  }
  return { win: 0, by: 'result' };
}

function vsHTML(done) {
  if (!vs) return '';
  if (!done && ghost) return raceHTML();
  if (!done) return `<div class="pf-vs">⚔️ <b>${friend(true)}</b> got <b>${site.esc(vs.s)}</b> on this puzzle. Can you beat it?</div>`;
  if (walked()) return `<div class="pf-vs">⚔️ <b>${friend(true)}</b> got <b>${site.esc(vs.s)}</b> on this puzzle. You used the walkthrough, so there's no winner this time.</div>`;
  const won = status() === 'won';
  const v = verdictOf(won);
  const ghosted = ghost ? `${friend(false)}'s ghost` : friend(false);
  const Ghosted = ghost ? `${friend(true)}'s ghost` : friend(true);
  const verdict = v.by === 'time'
    ? (v.win > 0 ? `🏆 You beat ${ghosted} by ${fmtTime(v.gap * 1000)}!` : v.win < 0 ? `😅 ${Ghosted} was ${fmtTime(v.gap * 1000)} quicker` : `🤝 Dead heat with ${ghosted}!`)
    : ghost && won && !ghost.won ? `🏆 You solved it, ${ghosted} didn't!`
    : v.win > 0 ? `🏆 You beat ${friend(false)}!` : v.win < 0 ? `😅 ${friend(true)} wins this round` : `🤝 It's a tie!`;
  const col = (name, sum, rows) => `<div class="pf-vs-col"><b>${name}</b><small>${site.esc(sum)}</small><div class="pf-vs-grid">${rows.map(site.esc).join('\n')}</div></div>`;
  const myRows = rules.shareRows(state, puzzle, extra());
  const mySum = rules.shareSummary ? rules.shareSummary(state, puzzle, extra()) : '';
  // the clocks, and the rule when the result (not the clock) decided it
  const mine = Math.round(meta.elapsedMs / 1000);
  const race = ghost && won && ghost.won
    ? `<div class="pf-race-line">👻 You ${fmtTime(mine * 1000)} · ${friend(true)} ${fmtTime(ghostSec() * 1000)}${
      v.by === 'result' && v.win !== 0 && Math.sign(ghostSec() - mine) === -v.win ? `<br><small>A better result beats a faster time.</small>` : v.by === 'result' && v.win === 0 ? '' : v.by === 'time' ? '<br><small>Same result, so the clock decides.</small>' : ''}</div>`
    : '';
  return `<div class="pf-vs-result"><div class="pf-vs-verdict">${verdict}</div>${race}<div class="pf-vs-cols">${col('You', mySum, myRows)}${col(friend(true), vs.s, vs.r)}</div></div>`;
}

// ---------- Ghost Race ----------
// A friend's timed solve replays beside yours: a progress bar, their moves ticking in as faint marks, and (if you
// switch it on) a faint flash on the square they touched. Their clock and yours both start at the first move.
let ghost = null; // { moves, times, ms, won, states }
const ghostTapsKey = 'pf:ghost-taps';
const ghostTaps = () => {
  try {
    return localStorage.getItem(ghostTapsKey) === '1';
  } catch {
    return false;
  }
};
function setGhost(g) {
  if (!g || !puzzle || !Array.isArray(g.moves) || !Array.isArray(g.times) || g.moves.length !== g.times.length || !g.moves.length) return;
  // replay their moves through the real rules, keeping only the accepted ones (as the page did for them)
  let s = rules.init(puzzle);
  const moves = [];
  const times = [];
  const states = [];
  for (let k = 0; k < g.moves.length; k++) {
    let r;
    try {
      r = rules.applyMove(s, g.moves[k], puzzle);
    } catch {
      r = null;
    }
    if (!r || r.error) continue;
    s = r.state;
    moves.push(g.moves[k]);
    times.push(Number(g.times[k]) || 0);
    states.push(rules.progress ? rules.progress(s, puzzle) : null);
  }
  if (!moves.length) return;
  ghost = { moves, times, states, ms: times[times.length - 1], won: rules.status(s, puzzle) === 'won', shown: 0 };
  track('ghost_race', { v: moves.length });
  render();
}
function loadGhost() {
  if (!vs || !puzzle || mode === 'custom') return;
  const gh = params.get('gh');
  if (gh) return setGhost(site.decodeGhost(gh));
  if (site.online() && vs.p)
    site.api(`/replay?game=${rules.id}&date=${date}&p=${encodeURIComponent(vs.p)}`).then(setGhost).catch(() => {
      /* no replay stored: the plain challenge still works */
    });
}
/** Play time right now, including the part of a second since the engine's last tick. */
function playMs() {
  return meta.elapsedMs + (started && meta.moves.length && !document.hidden ? Math.max(0, Math.min(Date.now() - lastTick, 5000)) : 0);
}
function raceHTML() {
  // compact, two rows (fits above the game on a short phone): name, bar, clock; the note rides inside their bar
  return `<div class="pf-race" id="pf-race" role="group" aria-label="Racing ${friend(false)}'s ghost" style="--n:${ghost.moves.length}">
    <b class="pf-race-who">👻 ${friend(true)}</b><div class="pf-race-bar ghost"><i></i><div class="pf-race-ticks"></div><span class="pf-race-note" data-g="note">${started ? '' : 'starts with your first move'}</span></div><small data-g="t">0:00</small>
    <label class="pf-race-taps" title="Flash the squares they touched"><input type="checkbox" id="pf-ghost-taps" ${ghostTaps() ? 'checked' : ''} aria-label="Show their taps"> 👆</label>
    <b class="pf-race-who">You</b><div class="pf-race-bar you"><i></i></div><small data-g="y">0:00</small><span></span></div>`;
}
/** Moves the ghost along. Called a few times a second while a race is on. */
function tickGhost() {
  const box = $('pf-race');
  if (!ghost || !box) return;
  const t = started ? playMs() : 0;
  let k = 0;
  while (k < ghost.moves.length && ghost.times[k] <= t) k++;
  const pct = (x) => `${Math.round(Math.max(0, Math.min(1, x)) * 100)}%`;
  const theirs = k === 0 ? 0 : ghost.states[k - 1] ?? k / ghost.moves.length;
  const mine = rules.progress ? rules.progress(state, puzzle) : Math.min(1, meta.moves.length / ghost.moves.length);
  box.querySelector('.ghost i').style.width = pct(k >= ghost.moves.length && ghost.won ? 1 : theirs);
  box.querySelector('.you i').style.width = pct(status() === 'won' ? 1 : mine);
  box.querySelector('[data-g=t]').textContent = k >= ghost.moves.length && ghost.won ? fmtTime(ghostSec() * 1000) : fmtTime(Math.min(t, ghost.ms));
  box.querySelector('[data-g=y]').textContent = fmtTime(t);
  const ticks = box.querySelector('.pf-race-ticks');
  // faint marks: one per ghost move made so far, placed along the bar by when it happened
  while (ghost.shown < k) {
    const m = ghost.moves[ghost.shown];
    const tick = document.createElement('b');
    tick.style.left = pct(ghost.times[ghost.shown] / Math.max(1, ghost.ms));
    ticks.append(tick);
    if (ghostTaps() && Number.isInteger(m?.i)) site.bump($('pf-game').querySelector(`[data-i="${m.i}"]`), 'pf-ghost-tap');
    ghost.shown++;
  }
  const note = box.querySelector('[data-g=note]');
  note.innerHTML = !started ? 'starts with your first move' : k >= ghost.moves.length ? (ghost.won ? '🏁 finished' : 'stopped here') : '';
}
/** Up next: the easiest game still to play today (next-game.js). */
function nextGame() {
  if (!isToday()) return null;
  return site.suggestGame({ after: rules.id, lost: status() === 'lost' || walked() }, mode);
}

// ---------- a reason to come back ----------
const boardOf = (p) => shownLevel(difficultyOf(p), rules.boardFloor);
/** What tomorrow's board of this game is like: its level and kind (rules.boardNote, else the grid size), never its content. */
function tomorrowHTML() {
  if (!isToday()) return '';
  const day = addDays(date, 1);
  const p = puzzles.find((x) => x.date === day);
  const about = p ? { difficulty: p.difficulty, note: boardNote(rules, p) } : next?.date === day && next;
  if (!about) return '';
  const level = about.difficulty ? DIFFICULTY[boardOf(about)].label.toLowerCase() : '';
  const kind = about.note;
  const what = [level && `${/^[aeiou]/.test(level) ? 'an' : 'a'} ${level} board`, kind].filter(Boolean).join(', ') || 'a new board';
  return `<div class="pf-next">Tomorrow's ${site.esc(rules.title)}: <b>${site.esc(what)}</b>. Ready in <b data-pf-countdown>${site.nextCountdown()}</b></div>`;
}
/** A daily reminder in the player's own calendar (remind.js). Offered quietly, and never again once used or dismissed. */
const REMIND_KEY = site.storeKey('remind', mode);
let remind = { open: false, done: false, time: `${String(new Date().getHours()).padStart(2, '0')}:00` };
const remindEvent = () => ({ date: addDays(today, 1), time: remind.time, url: `${siteRoot()}/` });
function remindHTML() {
  if (!isToday() || embed) return '';
  if (remind.done) return `<p class="pf-remind-done">Save the event in your calendar and you're set. To stop it, delete it there.</p>`;
  if (site.readJSON(REMIND_KEY).off) return '';
  if (!remind.open) return `<div class="pf-remind"><button type="button" class="pf-remind-open" data-pf-remind="open">Remind me every day</button><button type="button" class="pf-remind-x" data-pf-remind="no" aria-label="Don't offer reminders again">&times;</button></div>`;
  return `<div class="pf-remind-card" role="group" aria-label="Daily reminder"><label>A daily reminder in your calendar, at <input type="time" id="pf-remind-time" value="${remind.time}" required></label>
    <div class="pf-remind-row"><a class="pf-btn ghost" id="pf-remind-g" data-pf-remind="google" href="${site.esc(googleReminder(remindEvent()))}" target="_blank" rel="noopener">Google Calendar</a><button type="button" class="pf-btn ghost" data-pf-remind="ics">Other calendars</button></div>
    <button type="button" class="pf-remind-no" data-pf-remind="no">No thanks</button></div>`;
}
function onRemind(act) {
  if (act === 'open') {
    remind.open = true;
    renderResult();
    return $('pf-remind-time')?.focus({ preventScroll: true });
  }
  if (act === 'ics') {
    const uid = `daily-${site.hash(site.playerId(mode))}`; // the same event again replaces the old one instead of adding a second
    const url = URL.createObjectURL(new Blob([icsReminder({ ...remindEvent(), uid })], { type: 'text/calendar' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'puzzlix-reminder.ics' });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  site.writeJSON(REMIND_KEY, { off: today });
  remind.done = act !== 'no';
  track('reminder', { k: act === 'no' ? 'dismissed' : act });
  // after the click has done its own work (the Google link opens in a new tab)
  setTimeout(renderResult);
}

// ---------- play with friends ----------
/**
 * The button on the result card after a win: one tap makes a private league (or uses the one they have) and sends an invite
 * that opens this same game. `view`: '' the button, 'busy', 'ready' (a new league: send again, change your name), 'error'.
 */
const friends = { view: '', error: '', note: '' };
const canInvite = () => status() === 'won' && !walked() && !embed && isToday() && site.online() && !rules.together && !meta.resets && !isDraw({ meta });
const inviteText = (lg) => `Play ${rules.title} with me on Puzzlix 🧩\nSame puzzle for all of us, our results on one board. No signup.\n👉 ${CFG.dev ? location.origin : siteRoot()}/${rules.id}/?league=${lg.id}`;
function nameHTML() {
  return `<p class="pf-name">On the board you're <b>${site.esc(site.getNick())}</b>. <button type="button" class="pf-quiet" data-pf-friends="name">Change name</button></p>`;
}
const nameForm = (value, button) => `<form class="pf-name-form" data-pf-name><label>Your name on the board<input maxlength="20" autocomplete="nickname" value="${site.esc(value)}" required></label><button class="pf-btn ghost">${button}</button></form>`;
function friendsHTML() {
  if (!canInvite()) return '';
  const lg = site.myLeagues(mode)[0];
  if (friends.view === 'busy') return `<div class="pf-friends"><button type="button" class="pf-btn ghost" disabled>Starting your league…</button></div>`;
  if (friends.view === 'ready' || friends.view === 'name')
    return `<div class="pf-friends on"><p><b>${site.esc(lg?.name || 'Your league')}</b> is ready. ${friends.note}</p>
      <button type="button" class="pf-btn ghost" data-pf-friends="send">${site.ICON.friends} ${friends.sent ? 'Send it again' : 'Send the invite'}</button>
      ${friends.view === 'name' ? nameForm(site.getNick(), 'Save') : nameHTML()}</div>`;
  return `<div class="pf-friends"><button type="button" class="pf-btn ghost" data-pf-friends="go">${site.ICON.friends} Play this with friends</button>
    ${friends.error ? `<p class="pf-friends-err" role="alert">${site.esc(friends.error)}</p>` : lg ? `<p>Invites them to ${site.esc(lg.name)}. <a class="pf-link" href="../leagues/">Start another league</a></p>` : ''}</div>`;
}
function showFriends(view, more = {}) {
  Object.assign(friends, { error: '', view }, more);
  renderResult();
  // the card was redrawn: keep the keyboard where it was
  ($('pf-result').querySelector(view === 'name' ? '.pf-friends input' : '.pf-friends button') || $('pf-result')).focus?.({ preventScroll: true });
}
async function invite(lg, fresh) {
  const how = await site.sendInvite(inviteText(lg));
  const copied = how === 'copied';
  if (copied) toast('Invite copied! Paste it in your group');
  if (!fresh && how !== 'blocked') return;
  const sent = copied || how === 'text';
  showFriends('ready', { sent: sent || friends.sent, note: copied ? 'The invite is copied: paste it in your group chat.' : how === 'text' ? 'Results show up as your friends finish.' : 'Now send your friends the invite.' });
}
async function playWithFriends() {
  const lg = site.myLeagues(mode)[0];
  site.track('play_friends', { k: lg ? 'has a league' : 'new league' });
  if (lg) return invite(lg, false); // no waiting, so the browser still lets us open the share sheet
  showFriends('busy');
  try {
    const made = await site.quickLeague(mode);
    leagueBoard = null;
    loadLeagueLine();
    await invite(made, true);
  } catch (e) {
    showFriends('', { error: `${e.message}.` });
  }
}

// ---------- opened from a friend's invite (?league=<id>) ----------
// They land on the game itself. Joining takes one tap, or none: the first move joins them too, as the card says.
const inviteId = !embed && isToday() && site.online() && /^[a-z0-9]{6,12}$/.test(params.get('league') || '') ? params.get('league') : null;
const joining = { view: inviteId && !site.myLeagues(mode).some((l) => l.id === inviteId) ? 'asked' : '', lg: null, nick: '', error: '' };
function renderInvite() {
  const el = $('pf-invite');
  if (!el) return;
  const { view, lg, error } = joining;
  const name = lg ? site.esc(lg.name) : '';
  const others = lg ? lg.members.filter((m) => !m.you).map((m) => site.esc(m.nick)) : [];
  const who = others.length ? ` with ${others.slice(0, 3).join(', ')}${others.length > 3 ? ` and ${others.length - 3} more` : ''}` : '';
  const nick = joining.nick || site.nickOrNew(mode);
  const over = status() !== 'playing';
  el.innerHTML = !view ? ''
    : view === 'gone' ? `<div class="pf-invite"><p>${site.esc(error)}</p></div>`
    : view === 'in' ? `<div class="pf-invite"><p>You're in <a class="pf-link" href="../leagues/?id=${inviteId}">${name}</a>${who}.${over ? '' : ' Your result goes on the board when you finish.'}</p>${nameHTML()}</div>`
    : view === 'name' ? `<div class="pf-invite">${nameForm(site.getNick(), 'Save')}</div>`
    : `<div class="pf-invite"><p><b>${lg ? `You're invited to ${name}` : "You're invited to a friend's league"}</b>${who}. ${over ? 'Join and your result goes on its board.' : 'Start playing and you\'re in: your result goes on its board.'}</p>
      ${nameForm(nick, view === 'busy' ? 'Joining…' : 'Join')}
      <button type="button" class="pf-quiet" data-pf-friends="no">Not now</button>${error ? `<p class="pf-friends-err" role="alert">${site.esc(error)}</p>` : ''}</div>`;
}
async function joinInvite() {
  if (joining.view !== 'asked') return;
  const nick = ($('pf-invite')?.querySelector('input')?.value || '').trim().replace(/\s+/g, ' ') || site.nickOrNew(mode);
  Object.assign(joining, { view: 'busy', nick, error: '' });
  renderInvite();
  try {
    const lg = await site.joinLeague(inviteId, nick, mode);
    Object.assign(joining, { view: 'in', lg });
    site.track('league_join', { k: 'game page', v: lg.members.length });
    leagueBoard = null;
    renderInvite();
    if (status() !== 'playing') loadLeagueLine(), renderResult();
  } catch (e) {
    // refused for good (no such league, full), or a bad connection: then the form stays, and finishing tries once more
    if (e.status >= 400 && e.status < 500) Object.assign(joining, { view: 'gone', error: `You couldn't join: ${e.message}. Today's puzzle is still yours to play.` });
    else Object.assign(joining, { view: 'asked', error: `${e.message}.` });
    renderInvite();
  }
}
async function loadInvite() {
  if (joining.view !== 'asked') return;
  renderInvite();
  try {
    const lg = await site.api(`/leagues/${encodeURIComponent(inviteId)}?date=${today}&player=${site.playerId(mode)}`);
    joining.lg = lg;
    if (lg.member) site.rememberLeague(lg, mode), (joining.view = '');
    else site.track('league_invited', { v: lg.members.length });
  } catch (e) {
    if (e.status === 404) Object.assign(joining, { view: 'gone', error: "That league link doesn't work any more. Today's puzzle is still yours to play." });
  }
  // don't redraw over a name being typed
  if (!$('pf-invite')?.contains(document.activeElement)) renderInvite();
}
async function rename(form, view) {
  const nick = form.querySelector('input').value.trim().replace(/\s+/g, ' ');
  const lg = view === 'card' ? site.myLeagues(mode)[0] : joining.lg;
  if (!nick || !lg) return;
  try {
    await site.joinLeague(lg.id, nick, mode);
    toast('Name changed');
  } catch (e) {
    return toast(e.message);
  }
  if (view === 'card') showFriends('ready');
  else (joining.view = 'in'), renderInvite();
}
function onFriends(e) {
  const act = e.target.closest('[data-pf-friends]')?.dataset.pfFriends;
  if (!act) return;
  const top = !!e.target.closest('#pf-invite');
  if (act === 'go') playWithFriends();
  else if (act === 'send') invite(site.myLeagues(mode)[0], true);
  else if (act === 'name') top ? ((joining.view = 'name'), renderInvite(), $('pf-invite').querySelector('input').focus()) : showFriends('name');
  else if (act === 'no') (joining.view = ''), renderInvite(), site.track('league_declined');
}
function onName(e) {
  const form = e.target.closest('[data-pf-name]');
  if (!form) return;
  e.preventDefault();
  if (!form.closest('#pf-invite')) return rename(form, 'card');
  joining.view === 'name' ? rename(form, 'top') : joinInvite();
}

// ---------- practice: what comes after it ----------
const PRACTICE_NOTE = "Practice doesn't count for your streak, stats or rating. Today's puzzles do.";
/** Won or lost, the next step is today's real board, named with how hard it is. The day is read now: practice can run past midnight. */
function practiceHTML() {
  const won = status() === 'won';
  const day = localDateStr();
  const me = site.GAMES.find((g) => g.slug === rules.id);
  const rec = site.readStore(rules.id, site.siteMode()).results?.[day];
  const other = site.suggestGame({ after: rules.id, lost: !won, date: day }, site.siteMode());
  const main = rec?.done ? '' : `<a class="pf-btn" href="./">Today's ${rules.title}: ${site.boardToday(me, day).label.toLowerCase()} board&nbsp;→</a>`;
  return `<h2>${won ? rules.winMessage?.(state, puzzle, extra()) || 'Solved!' : rules.loseMessage?.(state, puzzle, extra()) || 'Not this time'}</h2>
    <div class="pf-sum">${rules.shareSummary ? rules.shareSummary(state, puzzle, extra()) : ''}</div>
    <div class="pf-grid-preview" id="pf-grid">${rules.shareRows(state, puzzle, extra()).join('\n')}</div>
    <p class="pf-rating-note">${PRACTICE_NOTE}</p>
    <div class="pf-practice-next">${main}${won ? '' : '<a class="pf-btn ghost" href="?practice=new">Another practice board</a>'}
      ${other ? `<a class="pf-btn${main ? ' ghost' : ''}" href="../${other.slug}/">${main ? 'Or try' : 'Up next:'} ${other.icon} ${other.title} →</a>` : ''}</div>`;
}
function showCard(html) {
  const box = $('pf-result');
  if (box.hidden || box.dataset.key !== html) box.innerHTML = html;
  box.dataset.key = html;
  box.hidden = false;
}

function renderResult() {
  const box = $('pf-result');
  const st = status();
  if (st !== 'won' && st !== 'lost') {
    box.hidden = true;
    return;
  }
  if (practice) return showCard(practiceHTML());
  const own = !walked(); // the player's own solve: scores, shares and comparisons only make sense for those
  const rows = own ? rules.shareRows(state, puzzle, extra()).join('\n') : '';
  const msg = st === 'won' && !own ? WALKED : st === 'won' ? rules.winMessage?.(state, puzzle, extra()) || 'Solved!' : rules.loseMessage?.(state, puzzle, extra()) || 'Better luck tomorrow';
  // each ' · ' part in its own <bdi>, so a right-to-left page (or a translated one) keeps stars, numbers and words together
  const summary = own && rules.shareSummary ? `<div class="pf-sum">${String(rules.shareSummary(state, puzzle, extra())).split(' · ').map((x) => `<bdi>${x}</bdi>`).join(' · ')}</div>` : '';
  const day = isToday() ? site.streakInfo(mode) : null;
  const note = streakNote();
  const streak = !note.text && day?.doneToday && day.n ? `<span class="pf-chip hot">${day.n}-day streak</span>${day.coveredYesterday ? '<small class="pf-saved">Your streak saver covered yesterday</small>' : ''}` : '';
  const next = nextGame();
  const trio = isToday() && site.GAMES.length > 1 ? site.goalHTML(date, mode, rules.id) : '';
  const upNext = mode === 'custom' && rules.linkGames
    ? `<div class="pf-up-next"><a class="pf-btn ghost" href="./">${rules.icon} Play today's board</a></div>`
    : mode === 'custom'
    ? `<div class="pf-up-next"><a class="pf-btn ghost" href="../make/?game=${rules.id}">🛠️ Make one for them</a></div>`
    : next
    ? `<div class="pf-up-next"><a class="pf-btn" href="../${next.slug}/">${note.atStake ? 'Play' : 'Up next:'} ${next.icon} ${next.title} →</a></div>`
    : mode === 'archive'
      ? `<div class="pf-up-next"><a class="pf-btn ghost" href="../archive/?game=${rules.id}">📚 More from the archive</a></div>`
      : '';
  const won = st === 'won';
  const nextFirst = !!next && isToday(); // the filled button is the next game, Share the outlined one
  const compared = own && site.online() && counts && !meta.resets; // leagues and cities take a first, unreset play
  const beat = own && site.online() && counts && !meta.fun ? `<div class="pf-beat" id="pf-beat">${dist ? site.beatLine(dist, meta.bucket ?? bucketOf(won), bucketList(), won) : ''}</div>` : '';
  const leagues = own && site.online() && !meta.resets ? site.myLeagues(mode) : [];
  const league = leagues.length && (leagueBoard || canInvite()) // the friends button names the league already
    ? ''
    : leagues.length
    ? `<div class="pf-next"><a class="pf-link" href="../leagues/?id=${leagues[0].id}">👥 See ${site.esc(leagues[0].name)}'s board →</a></div>`
    : compared && !canInvite()
      ? `<div class="pf-next"><a class="pf-link" href="../leagues/">👥 Start a league with friends →</a></div>`
      : '';
  const city = site.shows('cityVsCity') && compared && (site.getCity() || site.crowd(mode).cities) // no link to an empty city table
    ? `<div class="pf-next"><a class="pf-link" href="../cities/">${site.getCity() ? `🏙️ +${site.pointsFor(meta.bucket ?? bucketOf(won), bucketList(), won)} for ${site.esc(site.cityName())}. See the city battle →` : '🏙️ Play for your city →'}</a></div>`
    : '';
  const pts = rated() ? `<div id="pf-rating">${ratingHTML(store.results[rkey]?.rating)}</div>` : unratedHTML();
  // Signed out with a streak worth keeping: one quiet line, never a popup.
  const save = mode === 'live' && !embed && site.signInOffered() && !site.getSession(mode) && day?.n >= 2
    ? `<div class="pf-next"><a class="pf-link" href="../profile/">Keep your ${day.n}-day streak safe on every device. Sign in →</a></div>`
    : '';
  // One tap, only when usage stats are on: how hard today's puzzle felt, next to how it went.
  const FELT = { easy: 'Too easy', right: 'Just right', hard: 'Too hard' };
  const felt = own && !embed && !meta.first && pulse.active()
    ? `<div class="pf-felt" role="group" aria-label="How did this puzzle feel?">${meta.felt ? `<span>Thanks, noted: ${FELT[meta.felt].toLowerCase()}</span>` : `<span>How did it feel?</span>${Object.entries(FELT).map(([k, t]) => `<button type="button" data-pf-felt="${k}">${t}</button>`).join('')}`}</div>`
    : '';
  const tgt = targetSec();
  const beatTarget = own && won && tgt && targetsOn() ? `<div class="pf-next">🎯 ${meta.elapsedMs <= tgt * 1000 ? `Under the ${fmtTime(tgt * 1000)} target${state?.hints ? `, with ${state.hints} hint${state.hints > 1 ? 's' : ''}` : ''}` : `Target was ${fmtTime(tgt * 1000)}: ${fmtTime(meta.elapsedMs - tgt * 1000)} over`}</div>` : '';
  const invites = friendsHTML();
  // a new badge is one quiet line: they are kept on the profile page
  const badge = newBadges.length && !embed ? `<div class="pf-next"><a class="pf-link" href="../profile/#badges">New badge${newBadges.length > 1 ? 's' : ''}: ${newBadges.map((b) => b.name).join(', ')}</a></div>` : '';
  const html = `${vsHTML(true)}<h2>${msg}</h2>
    ${summary}${beatTarget}${news.length ? `<div class="pf-news">${news.map((n) => `<span>${site.esc(n)}</span>`).join('')}</div>` : ''}${note.text ? `<div class="pf-stake${note.atStake ? ' on' : ''}"><p>${note.text}</p>${note.atStake ? upNext : ''}</div>` : ''}${pts}${streak ? `<div style="margin-top:6px">${streak}</div>` : ''}${beat}${compared ? `<div class="pf-league-line" id="pf-league-line">${leagueLinesHTML()}</div>` : ''}${own ? `<div class="pf-grid-preview" id="pf-grid">${rows}</div>` : ''}
    ${nextFirst && !note.atStake ? upNext : ''}${invites}<div class="pf-result-row${invites ? ' quiet' : ''}"${own && !nextFirst ? '' : ' style="margin-top:14px"'}><button class="pf-btn${nextFirst ? ' ghost' : ''}" data-pf-share>${vs && own ? 'Challenge back' : `${site.ICON.share} Share result`}</button>${own ? `<button class="pf-btn ghost" data-pf-image aria-label="Share as image">${site.ICON.image}</button>` : ''}<button class="pf-btn ghost" data-pf-showstats aria-label="Your stats">${site.ICON.stats}</button></div>
    ${felt}
    ${canReset() ? `<div class="pf-reset"><button class="pf-btn ghost" data-pf-again>${site.ICON.reset} Reset and play again</button></div>` : ''}${trio}${nextFirst ? '' : upNext}${league}${city}${badge}${save}
    ${tomorrowHTML() || `<div class="pf-next">${mode === 'archive' ? 'Today\'s puzzle' : 'Next puzzle'} in <b data-pf-countdown>${site.nextCountdown()}</b></div>`}${remindHTML()}`;
  showCard(html);
}

function render() {
  const sub = $('pf-subhead');
  const tag = mode === 'custom' ? '' : CFG.dev ? '<span class="pf-preview-tag">playtest</span>' : mode === 'archive' ? '<span class="pf-archive-tag">Archive</span>' : '';
  const when = practice ? '<span class="pf-archive-tag">Practice board</span>'
    : mode === 'custom' && rules.linkGames ? `<span class="pf-archive-tag">🔗 game with a friend</span>`
    : mode === 'custom' ? `<span class="pf-archive-tag">🛠️ made by ${site.esc(custom.author || 'a friend')}</span>` : `<span class="pf-chip">#${number}</span><span>${site.prettyDate(date)}</span>`;
  // how hard this day's board is; the home page's headings say how demanding the game is as a whole
  const shown = shownLevel(difficulty, rules.boardFloor);
  const diff = puzzle?.difficulty ? `<span class="pf-chip diff-${shown}">${DIFFICULTY[shown].label} board</span>` : '';
  const tgt = targetSec();
  const target = tgt
    ? targetsOn()
      ? `<button type="button" class="pf-chip pf-target on ${meta.elapsedMs > tgt * 1000 ? 'over' : ''}" id="pf-target" aria-pressed="true" title="Target time: tap to hide">🎯 ${fmtTime(tgt * 1000)}</button>`
      : `<button type="button" class="pf-chip pf-target" id="pf-target" aria-pressed="false" title="Show a target time" aria-label="Target time ${fmtTime(tgt * 1000)}, off: tap to turn on">🎯 Target ${fmtTime(tgt * 1000)}</button>`
    : '';
  sub.innerHTML = `${when}${diff}${tag}${
    rules.showTimer ? `<span class="pf-chip">⏱️ <span id="pf-timer">${fmtTime(meta.elapsedMs)}</span></span>` : ''
  }${target}`;
  renderMode();
  const tb = $('pf-target');
  if (tb)
    tb.onclick = () => {
      try {
        localStorage.setItem(TARGET_KEY, targetsOn() ? '0' : '1');
      } catch {
        /* private mode */
      }
      track('target', { k: targetsOn() ? 'on' : 'off' });
      render();
    };
  const root = $('pf-game');
  if (!puzzle) {
    root.innerHTML = custom?.broken
      ? `<div class="pf-empty">This puzzle link looks broken. Ask your friend to send it again, or <a class="pf-link" href="./">play today's puzzle</a>.</div>`
      : notLoaded
        ? `<div class="pf-empty" role="alert"><p>${notLoaded.status === 404
            ? "This puzzle isn't out yet. If your device's date is right, try again in a minute."
            : `We couldn't load ${date === today ? "today's" : 'this'} puzzle. Your streak and results are safe. Check your connection and try again.`}</p><p><button type="button" class="pf-btn" id="pf-reload">Try again</button></p></div>`
        : `<div class="pf-empty">No puzzle for ${date} yet. Check back soon!</div>`;
    if ($('pf-reload')) $('pf-reload').onclick = () => location.reload();
    $('pf-result').hidden = true;
    return;
  }
  const vsBox = $('pf-vs');
  if (vsBox && !(ghost && status() === 'playing' && $('pf-race'))) {
    vsBox.innerHTML = status() === 'playing' ? vsHTML(false) : '';
    if (ghost) ghost.shown = 0;
    tickGhost();
  }
  // Remember which grid cell had keyboard focus: render() replaces the board, grid() puts focus back.
  const act = document.activeElement;
  gridFocus.had = !!(act && root.contains(act) && act.dataset?.i !== undefined);
  if (gridFocus.had) gridFocus.i = Number(act.dataset.i);
  rules.render(root, { state, puzzle, status: status(), dispatch, toast, announce, date, grid, hint: walkStep() || hintShown, ...extra() });
  renderHint();
  renderWalk();
  renderReset();
  renderResult();
}

function setupAd() {
  const slot = $('pf-ad');
  const a = CFG.adsense || {};
  if (a.client && a.slot && !CFG.dev) {
    slot.innerHTML = `<ins class="adsbygoogle" style="display:block;width:100%;min-height:100px" data-ad-client="${a.client}" data-ad-slot="${a.slot}" data-ad-format="auto" data-full-width-responsive="true"></ins>`;
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      /* ad blockers */
    }
  } else if (CFG.dev) {
    slot.classList.add('pf-ad-dev');
    slot.textContent = 'Ad slot (below the game, never over it)';
  } else {
    slot.classList.add('pf-ad-empty');
  }
}

// ---------- keyboard grids ----------
const gridFocus = { i: null, had: false };
/**
 * Keyboard support for a game's board, called at the end of render: one Tab stop for the whole grid (roving
 * tabindex), arrow keys move between cells, and the focused cell keeps focus after the board re-renders.
 * `cells` = selector of the cells (each with data-i), `cols` = cells per row,
 * `onArrow(dir, i)` = optional: handle an arrow yourself (return true to stop the default move).
 */
function grid(root, { cells = '[data-i]', cols, onArrow, start } = {}) {
  const els = [...root.querySelectorAll(cells)];
  if (!els.length) return;
  const at = (i) => els.find((el) => Number(el.dataset.i) === i);
  if (!at(gridFocus.i)) gridFocus.i = at(start) ? start : Number(els[0].dataset.i);
  els.forEach((el) => (el.tabIndex = Number(el.dataset.i) === gridFocus.i ? 0 : -1));
  const go = (i) => {
    const el = at(i);
    if (!el) return;
    els.forEach((e) => (e.tabIndex = -1));
    el.tabIndex = 0;
    gridFocus.i = i;
    el.focus({ preventScroll: false });
  };
  if (gridFocus.had) at(gridFocus.i)?.focus({ preventScroll: true });
  const box = els[0].parentElement;
  box.addEventListener('focusin', (e) => {
    const el = e.target.closest?.('[data-i]');
    if (el && els.includes(el)) gridFocus.i = Number(el.dataset.i);
  });
  box.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    // Shift + arrow is the game's own (Fence: switch that side of the square)
    if (!d || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    e.stopPropagation();
    const i = gridFocus.i;
    if (onArrow && onArrow(d, i)) return;
    const r = Math.floor(i / cols) + d[0];
    const c = (i % cols) + d[1];
    if (c < 0 || c >= cols || r < 0) return;
    go(r * cols + c);
  });
  return { focus: go };
}

// ---------- boot ----------
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-pf-share]')) share();
  if (e.target.closest('[data-pf-image]')) shareImage();
  if (e.target.closest('[data-pf-showstats]')) showStats(true);
  const felt = e.target.closest('[data-pf-felt]')?.dataset.pfFelt;
  if (felt && !meta.felt) {
    meta.felt = felt;
    persist();
    track('feedback', { k: felt });
    renderResult();
    announce('Thanks, noted');
  }
  if (e.target.closest('[data-pf-close]')) closeModal();
  const gt = e.target.closest('#pf-ghost-taps');
  if (gt) {
    try {
      localStorage.setItem(ghostTapsKey, gt.checked ? '1' : '0');
    } catch {}
  }
});
site.onPlaySwitch($('pf-mode'), pickPlay);
$('pf-result').addEventListener('click', (e) => {
  if (e.target.closest('[data-pf-again]')) resetPuzzle();
  const act = e.target.closest('[data-pf-remind]')?.dataset.pfRemind;
  if (act) onRemind(act);
});
document.querySelector('.pf-main').addEventListener('click', onFriends);
document.querySelector('.pf-main').addEventListener('submit', onName);
$('pf-result').addEventListener('input', (e) => {
  if (e.target.id !== 'pf-remind-time') return;
  remind.time = goodTime(e.target.value);
  $('pf-remind-g').href = googleReminder(remindEvent());
});
site.setupDemos(document);
site.onReturn(renderMode);
site.setupTheme({ playing: date === today && !practice ? `${rules.id} ${date}` : '' });
if (embed) {
  document.body.classList.add('pf-embed');
  // Inside someone else's page every link leaves the frame for a full Puzzlix tab.
  document.querySelectorAll('a[href]').forEach((a) => (a.target = '_blank'));
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (a && !a.hasAttribute('download')) a.target = '_blank';
  }, true);
  $('pf-embed-bar').hidden = false;
}
$('pf-help').onclick = showHelp;
$('pf-stats').onclick = () => showStats();
$('pf-modal-close').onclick = closeModal;
$('pf-modal').addEventListener('click', (e) => {
  if (e.target.id === 'pf-modal') closeModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') return closeModal();
  if (!$('pf-modal').hidden || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('.pf-demo')) return;
  if (puzzle && rules.onKey && status() === 'playing') rules.onKey(e, { state, puzzle, dispatch });
});
let lastTick = Date.now();
let clockTicks = 0;
setInterval(() => {
  const now = Date.now();
  if (started && meta.moves.length && puzzle && status() === 'playing' && !document.hidden) {
    meta.elapsedMs += Math.max(0, Math.min(now - lastTick, 5000));
    const t = $('pf-timer');
    if (t) t.textContent = fmtTime(meta.elapsedMs);
    const tg = $('pf-target');
    if (tg && targetsOn()) tg.classList.toggle('over', meta.elapsedMs > targetSec() * 1000);
    if (store.results[rkey]) store.results[rkey].meta = meta;
    // save the clock every few seconds, not only on moves, so a reload doesn't wind it back to the last move
    if (++clockTicks % 5 === 0) persist();
  }
  lastTick = now;
  if (practice) renderResult(); // midnight can pass on the card: it names today's board
  document.querySelectorAll('[data-pf-countdown]').forEach((c) => (c.textContent = site.nextCountdown()));
}, 1000);
addEventListener('pagehide', persist);
// Left with the puzzle unfinished (they may be back: that counts as `resume`). Captured, so it runs before the stats go out.
addEventListener('pagehide', () => {
  if (!movedHere || meta.first || status() !== 'playing') return;
  movedHere = false;
  const at = rules.progress ? rules.progress(state, puzzle) : null;
  track('left_unfinished', { k: at === null ? '' : `${Math.min(75, Math.floor(at * 4) * 25)}%+`, v: playSec(), ...playFacts() });
}, true);
// New day while the tab sits open: reload into the new puzzle.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !asked && !practice && localDateStr() !== today) location.reload();
});

render();
if (storageBlocked && !embed) {
  const note = document.createElement('p');
  note.className = 'pf-storage-note';
  note.setAttribute('role', 'note');
  note.textContent = "Your browser is blocking storage, so nothing is saved: a reload or a new tab starts this puzzle over, and streaks and stats aren't kept.";
  $('pf-game').before(note);
}
loadInvite();
loadGhost();
setInterval(tickGhost, 250);
// Signed in: bring in what other devices played (a finish there reloads this page), then send this result.
syncNow().then(() => (status() === 'won' || status() === 'lost') && sendScore());
if (!embed) setupAd();
else $('pf-ad').classList.add('pf-ad-empty');
if (!isPreview) trackVisit();
if (meta.start === 'wait' && status() === 'playing' && rated()) sendStart();
if (saved && !meta.first && status() === 'playing') track('resume', { v: playSec() });
if (!puzzle) track('no_puzzle', { k: custom ? 'broken link' : notLoaded ? 'not loaded' : 'missing day' });
if (notLoaded) addEventListener('online', () => location.reload());
else if (mode === 'archive' || mode === 'custom') track('old_puzzle', { k: mode, v: mode === 'archive' ? diffDays(date, today) : undefined });
if (vs) track('challenge_open', { k: status() === 'playing' ? 'to play' : 'already played' });
if (storageBlocked) track('storage_blocked');
if (!store.seen.helped && !notLoaded) {
  store.seen.helped = true;
  persist();
  // read once is enough: practice first and then today's board, or the other way round
  const readBefore = site.readStore(rules.id, practice ? site.siteMode() : 'practice').seen?.helped;
  if (!saved && !readBefore && !params.has('nohelp')) showHelp(true);
}

// Hooks for the test runner and the preview pane.
window.PF = { rules, puzzle, date, number, mode, status, dispatch, shareText, cardImage, extra, getState: () => state, track };
