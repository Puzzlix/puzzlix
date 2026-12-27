// Puzzlix site layer: shared by every game page, the hub and the archive.
// Branding helpers, theme, haptics, confetti, cross-game progress, Daily Trio and badges.
// Browser only (imported by engine.js, hub.js, archive.js), never by Node.
import { localDateStr, addDays, diffDays } from './dates.js';
import { mysteryFor, mysteryWord } from './mystery-words.js';
import { lateMystery } from './days.js';
import { mergeItem, mergeStats, statsFromResults, hashOf } from './progress.js';
import { track } from './pulse.js';
import { streakOf, solvedDays, isSolve, isDraw } from './streak.js';
import { pickGame, levelOn } from './next-game.js';
import { DIFFICULTY } from './scoring.js';
import './pixel.js'; // the Meta pixel, on the pages and for the people where it may run

export { track };

export const CFG = window.PF_CONFIG || {};
/** Daily solo games (the Full Set, hub cards). Games with `together: true` (Crossfire, Duet) are listed separately, but feed the streak and the daily goal. */
export const ALL_GAMES = CFG.games || [];
export const GAMES = ALL_GAMES.filter((g) => !g.together);
export const TOGETHER = ALL_GAMES.filter((g) => g.together);
export const today = localDateStr();
export const TRIO_NAME = GAMES.length === 3 ? 'Daily Trio' : 'Full Set';

// ---------- storage ----------
// live    = production, today's puzzle: real stats + streaks  -> pf:<id>
// archive = production, a past day: never touches streaks      -> pf:<id>:archive
// preview = dev server / playtests                              -> pf:<id>:preview
// practice = an easy board to learn a game on: never counts      -> pf:<id>:practice
export const storeKey = (slug, mode) => `pf:${slug}${mode === 'live' ? '' : `:${mode}`}`;
export function readJSON(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) || {};
  } catch {
    return {};
  }
}
export function writeJSON(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    /* storage full or blocked */
  }
}
export const readStore = (slug, mode) => readJSON(storeKey(slug, mode));
export const siteMode = () => (CFG.dev ? 'preview' : 'live');

/** The result a player has for one game on one day, looking in the live store first, then the archive. */
export function resultFor(slug, date, mode = siteMode()) {
  const a = readStore(slug, mode).results?.[date];
  if (a || mode !== 'live') return a ? { ...a, from: mode } : null;
  const b = readStore(slug, 'archive').results?.[date];
  return b ? { ...b, from: 'archive' } : null;
}

// ---------- site-wide progress ----------
const siteKey = (mode) => storeKey('site', mode);
export const readSite = (mode = siteMode()) => Object.assign({ trio: [], badges: {} }, readJSON(siteKey(mode)));
export const writeSite = (s, mode = siteMode()) => writeJSON(siteKey(mode), s);

/** Games done on `date` (same-day play only, archive plays don't count toward the Trio). */
export function doneOn(date, mode = siteMode()) {
  return GAMES.filter((g) => readStore(g.slug, mode).results?.[date]?.done);
}

/** Games solved on `date`, Crossfire and Puzzle Duet included: not lost, drawn or walked through. The daily goal counts these. */
export function solvedOn(date, mode = siteMode()) {
  return ALL_GAMES.filter((g) => isSolve(readStore(g.slug, mode).results?.[date]));
}
/** The daily goal: this many solved games. Finishing all of them is the bonus, offered once the goal is reached. */
export const GOAL = Math.min(3, GAMES.length);

/**
 * The one streak every page shows (rules in streak.js), plus the last 7 days and what today still needs:
 * lostToday = a puzzle was lost today and nothing solved yet, so today doesn't count so far.
 */
export function streakInfo(mode = siteMode()) {
  const all = allResults(mode);
  const days = solvedDays(all);
  const s = streakOf(days, today);
  // stats may remember a longer run than the results still on this device
  const best = Math.max(s.best, ...GAMES.map((g) => readStore(g.slug, mode).stats?.maxStreak || 0));
  const week = [...Array(7)].map((_, i) => addDays(today, i - 6)).map((date) => ({ date, on: days.has(date), saved: s.saved.includes(date) }));
  return { ...s, best, week, lostToday: !s.doneToday && all.some((r) => r.date === today) };
}
export const siteStreak = (mode = siteMode()) => streakInfo(mode).n;
/** "Wed, Dec 30": when the next streak saver is ready. */
export const saverLine = (s) => (s.saverReady ? 'Streak saver ready: it covers one missed day.' : `Next streak saver ready on ${prettyDate(s.nextSaver)}.`);

/** Nobody has finished a puzzle here yet, in any game (one that was only opened or started doesn't count). */
export const isNewPlayer = (mode = siteMode()) =>
  !ALL_GAMES.some((g) => [mode, ...(mode === 'live' ? ['archive'] : [])].some((m) => Object.values(readStore(g.slug, m).results || {}).some((r) => r?.done)));

/** Rankings and pages that need more players than we have yet: switched in site.config.json `show`. */
export const shows = (what) => CFG.show?.[what] === true;

/** Familiar games we don't lead with (site.config.json home.later): last within their level. */
const LATER = CFG.home?.later || [];
export const leadOrder = (games) => [...games].sort((a, b) => LATER.includes(a.slug) - LATER.includes(b.slug));

/** The one game a new visitor is offered (site.config.json home.firstGame). */
export const firstGame = (mode = siteMode()) => GAMES.find((g) => g.slug === CFG.home?.firstGame) || suggestGame({}, mode);

/**
 * The practice boards of the first game (rules.practice, on with site.config.json home.practice), or null when it has none.
 * Kept apart from every real result (pf:<slug>:practice): { going: one is unfinished, done: one was finished, won or lost }.
 */
export function practiceState(slug) {
  if (!GAMES.find((g) => g.slug === slug)?.practice) return null;
  const st = readStore(slug, 'practice');
  const recs = Object.values(st.results || {});
  const now = st.results?.[`board${st.at || 0}`];
  return { going: !!now && !now.done, done: recs.some((r) => r?.done) };
}
/** Today's board of a game: { level: 'hard', label: 'Hard', tough: too much for a first try }. */
export function boardToday(g, date = localDateStr()) {
  const level = levelOn(g, date);
  return { level, label: DIFFICULTY[level].label, tough: level === 'hard' || level === 'expert' };
}

const REGULAR_DAYS = 5; // finished a puzzle on this many different days
export const isRegular = (mode = siteMode()) => new Set(allResults(mode).map((r) => r.date)).size >= REGULAR_DAYS;

/** A game to offer that isn't finished today (see next-game.js), or null. */
export function suggestGame(opts = {}, mode = siteMode()) {
  const plays = {};
  for (const g of GAMES) {
    const st = readStore(g.slug, mode);
    const done = Object.values(st.results || {}).filter((r) => r?.done && !r.walked);
    plays[g.slug] = { wins: Math.max(st.stats?.wins || 0, done.filter((r) => r.won !== false).length), played: Math.max(st.stats?.played || 0, done.length) };
  }
  // ALL_GAMES so `after` can be a two-player game; those are never offered themselves
  const skip = new Set([...doneOn(today, mode), ...TOGETHER].map((g) => g.slug));
  return pickGame(ALL_GAMES, { date: today, plays, skip, regular: isRegular(mode), later: LATER, ...opts });
}

// ---------- badges ----------
export const BADGES = [
  { id: 'first', icon: '🎯', name: 'First solve', desc: 'Solve any puzzle' },
  { id: 'explorer', icon: '🧭', name: 'Explorer', desc: 'Play every game once' },
  { id: 'trio1', icon: '🏆', name: TRIO_NAME, desc: `Finish all ${GAMES.length || 3} games in one day` },
  { id: 'streak3', icon: '🔥', name: 'On a roll', desc: '3-day streak' },
  { id: 'streak7', icon: '⚡', name: 'Week warrior', desc: '7-day streak' },
  { id: 'trio7', icon: '🎖️', name: 'Trio regular', desc: `${TRIO_NAME} on 7 days` },
  { id: 'archive5', icon: '📚', name: 'Time traveller', desc: 'Solve 5 archive puzzles' },
  { id: 'streak30', icon: '🌋', name: 'Unstoppable', desc: '30-day streak' },
  { id: 'streak100', icon: '👑', name: 'Legend', desc: '100-day streak' },
];

export function badgeStatus(mode = siteMode()) {
  const stores = GAMES.map((g) => readStore(g.slug, mode));
  const wins = stores.reduce((a, s) => a + (s.stats?.wins || 0), 0);
  const playedAll = GAMES.length > 0 && stores.every((s) => (s.stats?.played || 0) > 0);
  const streak = streakInfo(mode).best;
  const trio = readSite(mode).trio.length;
  const arch = mode === 'live' ? GAMES.reduce((a, g) => a + Object.values(readStore(g.slug, 'archive').results || {}).filter((r) => r.won && !r.walked).length, 0) : 0;
  const have = { first: wins > 0 || allResults(mode).some((r) => r.won && !r.walked), explorer: playedAll, trio1: trio >= 1, streak3: streak >= 3, streak7: streak >= 7, trio7: trio >= 7, archive5: arch >= 5, streak30: streak >= 30, streak100: streak >= 100 };
  return BADGES.map((b) => ({ ...b, unlocked: !!have[b.id] }));
}

/** Records newly earned badges and returns them (for a toast). */
export function claimBadges(mode = siteMode()) {
  const site = readSite(mode);
  const fresh = badgeStatus(mode).filter((b) => b.unlocked && !site.badges[b.id]);
  for (const b of fresh) site.badges[b.id] = today;
  if (fresh.length) writeSite(site, mode);
  return fresh;
}

export function badgesHTML(mode = siteMode()) {
  return `<div class="pf-badges">${badgeStatus(mode)
    .map((b) => `<div class="pf-badge ${b.unlocked ? 'on' : ''}" title="${b.desc}"><span>${b.unlocked ? b.icon : '🔒'}</span><b>${b.name}</b><small>${b.desc}</small></div>`)
    .join('')}</div>`;
}

// ---------- theme ----------
export function currentTheme() {
  const t = document.documentElement.dataset.theme;
  if (t === 'light' || t === 'dark') return t;
  return matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}
export function toggleTheme() {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem('pf:theme', next);
  } catch {}
  syncThemeButton();
  track('theme', { k: next });
}
/** Line icons for site chrome (one stroke weight; emoji stay for game content and share grids). */
export const ICON = {
  flame: '<svg class="pf-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2.5c.2 4.2 5.8 6 5.8 11.5a6.8 6.8 0 0 1-13.6 0c0-2.6 1.1-4.7 2.9-6.4.1 2.1.7 3.4 1.9 4C9.7 8 10.6 4.7 13 2.5Z"/></svg>',
  user: '<svg class="pf-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/></svg>',
  sun: '<svg class="pf-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/></svg>',
  moon: '<svg class="pf-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/></svg>',
  back: '<svg class="pf-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5-7 7 7 7"/></svg>',
  next: '<svg class="pf-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 5 7 7-7 7"/></svg>',
  pause: '<svg class="pf-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5.5v13M15 5.5v13"/></svg>',
  play: '<svg class="pf-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5Z"/></svg>',
  reset: '<svg class="pf-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5L4.5 8.7"/><path d="M4.5 4v4.7h4.7"/></svg>',
  stats: '<svg class="pf-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20V11M12 20V4M19 20v-6"/></svg>',
  share: '<svg class="pf-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3.5M7.5 8 12 3.5 16.5 8"/><path d="M5 12.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-6.5"/></svg>',
  verified: '<svg class="pf-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5 5 6v5.5c0 4.3 2.9 7.4 7 9 4.1-1.6 7-4.7 7-9V6Z"/><path d="m8.8 11.8 2.3 2.3 4.2-4.4"/></svg>',
  shield: '<svg class="pf-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5 5 6v5.5c0 4.3 2.9 7.4 7 9 4.1-1.6 7-4.7 7-9V6Z"/></svg>',
  friends: '<svg class="pf-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8.5" r="3.5"/><path d="M2.8 19.5c.5-3.6 3-5.5 6.2-5.5s5.7 1.9 6.2 5.5M16 5.4a3.4 3.4 0 0 1 0 6.3M17.8 14.6c1.9.7 3.1 2.4 3.4 4.9"/></svg>',
  image: '<svg class="pf-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m20.5 16-5-5-8.5 8.5"/></svg>',
};
export function syncThemeButton() {
  const b = document.getElementById('pf-theme');
  if (b) b.innerHTML = currentTheme() === 'dark' ? ICON.sun : ICON.moon;
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = currentTheme() === 'dark' ? '#0e0f11' : '#f3f3f0';
}
export function setupTheme({ playing = '' } = {}) {
  sendHeld({ playing });
  setupPlayBar();
  const b = document.getElementById('pf-theme');
  if (b) b.onclick = toggleTheme;
  syncThemeButton();
  setupAccountChip();
  setupStreakChip();
}

// ---------- juice ----------
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function haptic(pattern = 10) {
  try {
    // only after the player has touched the page: browsers block (and log) vibrate before any gesture
    if (navigator.vibrate && matchMedia('(pointer: coarse)').matches && navigator.userActivation?.hasBeenActive !== false) navigator.vibrate(pattern);
  } catch {}
}

/** Restart a CSS animation class on an element. */
export function bump(el, cls) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  el.addEventListener('animationend', () => el.classList.remove(cls), { once: true });
}

export function confetti({ count = 140, spread = 1, colors } = {}) {
  if (reduced()) return;
  const cv = document.createElement('canvas');
  cv.className = 'pf-confetti';
  document.body.append(cv);
  const ctx = cv.getContext('2d');
  const dpr = Math.min(2, devicePixelRatio || 1);
  const W = innerWidth;
  const H = innerHeight;
  cv.width = W * dpr;
  cv.height = H * dpr;
  ctx.scale(dpr, dpr);
  const css = getComputedStyle(document.documentElement);
  const pal = colors || ['--brand', '--brand-2', '--brand-3', '--brand-4', '--accent'].map((v) => css.getPropertyValue(v).trim() || '#fff');
  const parts = [...Array(count)].map((_, i) => {
    const fromLeft = i % 2 === 0;
    return {
      x: fromLeft ? -10 : W + 10,
      y: H * (0.55 + Math.random() * 0.25),
      vx: (fromLeft ? 1 : -1) * (4 + Math.random() * 7) * spread,
      vy: -(9 + Math.random() * 9),
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.4,
      w: 6 + Math.random() * 6,
      h: 8 + Math.random() * 8,
      c: pal[i % pal.length],
      round: Math.random() < 0.3,
    };
  });
  const t0 = performance.now();
  (function frame(t) {
    const age = t - t0;
    ctx.clearRect(0, 0, W, H);
    for (const p of parts) {
      p.vy += 0.32;
      p.vx *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.r += p.vr;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - age / 3200);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.r);
      ctx.fillStyle = p.c;
      if (p.round) {
        ctx.beginPath();
        ctx.arc(0, 0, p.w / 2, 0, 7);
        ctx.fill();
      } else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 2)) + 2);
      ctx.restore();
    }
    if (age < 3200) requestAnimationFrame(frame);
    else cv.remove();
  })(t0);
}

// ---------- time ----------
export function nextCountdown() {
  const now = new Date();
  const mid = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const s = Math.max(0, Math.floor((mid - now) / 1000));
  const p = (n) => String(n).padStart(2, '0');
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}
export function tickCountdowns() {
  setInterval(() => document.querySelectorAll('[data-pf-countdown]').forEach((el) => (el.textContent = nextCountdown())), 1000);
}
export const prettyDate = (d, opts = { weekday: 'short', month: 'short', day: 'numeric' }) => new Date(d + 'T12:00').toLocaleDateString(undefined, opts);
export const puzzleNumber = (g, d) => diffDays(g.first, d) + 1;

/** Little "trio" tracker: one dot per game, filled when done on `date`. */
export function trioHTML(date, mode, current, base = '../') {
  const done = new Set(doneOn(date, mode).map((g) => g.slug));
  const n = done.size;
  const dots = GAMES.map(
    (g) =>
      `<a class="pf-trio-dot ${done.has(g.slug) ? 'on' : ''} ${g.slug === current ? 'cur' : ''}" href="${base}${g.slug}/" style="--accent:${g.accent}" title="${g.title}">${done.has(g.slug) ? '✓' : g.icon}</a>`
  ).join('');
  return `<div class="pf-trio"><div class="pf-trio-dots">${dots}</div><div class="pf-trio-label"><b>${TRIO_NAME}</b> ${n}/${GAMES.length}${n === GAMES.length ? ' 🏆' : ''}</div></div>`;
}
/** Today's goal as pips; once it's reached, the Full Set takes its place as the bonus. */
export function goalHTML(date, mode, current, base = '../') {
  const solved = solvedOn(date, mode);
  if (solved.length >= GOAL && GAMES.length > GOAL) return trioHTML(date, mode, current, base);
  const pips = [...Array(GOAL)].map((_, i) => `<span class="pf-trio-dot ${solved[i] ? 'on' : ''}">${solved[i] ? '✓' : ''}</span>`).join('');
  const n = Math.min(GOAL, solved.length);
  return `<div class="pf-trio"><div class="pf-trio-dots" aria-hidden="true">${pips}</div><div class="pf-trio-label"><b>Daily goal</b> ${n} of ${GOAL} solved</div></div>`;
}


// ---------- score server (optional: features hide themselves when CFG.scoresUrl is empty) ----------
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const online = () => !!CFG.scoresUrl;

/** Sign-in session token (optional accounts). Playtests keep their own. */
export const getSession = (mode = siteMode()) => {
  try {
    return localStorage.getItem(storeKey('session', mode)) || '';
  } catch {
    return '';
  }
};
export const setSession = (t, mode = siteMode()) => {
  try {
    t ? localStorage.setItem(storeKey('session', mode), t) : localStorage.removeItem(storeKey('session', mode));
    if (!t) localStorage.removeItem(storeKey('account', mode));
  } catch {}
  setupAccountChip();
};
/** The signed-in account's username, remembered so every page's top bar can show it without asking the server. */
export const accountName = (mode = siteMode()) => {
  try {
    return localStorage.getItem(storeKey('account', mode)) || '';
  } catch {
    return '';
  }
};
export const setAccountName = (name, mode = siteMode()) => {
  try {
    localStorage.setItem(storeKey('account', mode), name || '');
  } catch {}
  setupAccountChip();
};
/** Top bar: "Sign in" when signed out, your username (or "Signed in") when signed in. Links to your profile. */
export function setupAccountChip() {
  const a = document.getElementById('site-account');
  if (!a) return;
  if (!online()) return (a.hidden = true);
  a.hidden = false;
  const signed = !!getSession();
  const name = signed ? accountName() : '';
  a.classList.toggle('in', signed);
  a.innerHTML = signed ? `${ICON.user}<span>${name ? esc(name) : 'Signed in'}</span>` : '<span>Sign in</span>';
  a.setAttribute('aria-label', signed ? `Signed in${name ? ` as ${name}` : ''}. Your profile` : 'Sign in to save your progress');
}

/**
 * Top bar: a flame with the day streak on every page, lit once today counts. It opens a small panel with the last 7 days,
 * the best streak and what keeps it going. Drawn here so every header gets it.
 */
export function setupStreakChip() {
  const bar = document.querySelector('.site-bar, .pf-header');
  const actions = bar?.querySelector('.pf-actions');
  if (!actions || !GAMES.length || document.getElementById('streak')) return;
  const box = Object.assign(document.createElement('div'), { id: 'streak', className: 'streak' });
  box.innerHTML = `<button type="button" class="streak-btn" aria-expanded="false" aria-controls="streak-pop">${ICON.flame}<b></b></button>
    <div class="streak-pop" id="streak-pop" role="group" aria-label="Your streak" hidden></div>`;
  if (bar.classList.contains('site-bar')) actions.before(box);
  else actions.prepend(box);
  const btn = box.querySelector('button');
  const pop = box.querySelector('.streak-pop');
  let timer;
  const open = (on) => {
    pop.hidden = !on;
    btn.setAttribute('aria-expanded', on);
    clearInterval(timer);
    if (!on) return;
    refreshStreak();
    timer = setInterval(() => pop.querySelectorAll('[data-pf-countdown]').forEach((el) => (el.textContent = nextCountdown())), 1000);
  };
  btn.onclick = () => open(pop.hidden);
  document.addEventListener('click', (e) => !pop.hidden && !box.contains(e.target) && open(false));
  document.addEventListener('keydown', (e) => e.key === 'Escape' && !pop.hidden && (open(false), btn.focus()));
  box.addEventListener('focusout', (e) => e.relatedTarget && !box.contains(e.relatedTarget) && open(false));
  refreshStreak();
  onReturn(refreshStreak); // played in another tab since
}
/** Redraws the streak chip from what's saved now; the flame hops when today's first solve lights it. */
export function refreshStreak() {
  const box = document.getElementById('streak');
  if (!box) return;
  const s = streakInfo();
  const { n, best, doneToday, week } = s;
  const days = (k) => `${k} day${k === 1 ? '' : 's'}`;
  const btn = box.querySelector('button');
  if (doneToday && btn.dataset.lit === 'false') bump(btn, 'hop');
  btn.dataset.lit = doneToday;
  btn.querySelector('b').textContent = n || !best ? n : ''; // back after a streak ended: no bare 0
  btn.setAttribute('aria-label', `${n ? `${n}-day streak` : 'No streak yet'}. ${doneToday ? 'Today is done' : 'Nothing solved yet today'}`);
  const line = doneToday
    ? 'Today is in. Come back tomorrow to keep it going.'
    : `${s.lostToday ? 'Only a solved puzzle counts. ' : s.coveredYesterday ? 'Your streak saver covered yesterday. ' : ''}${
        n ? `Solve any ${s.lostToday ? 'other ' : ''}puzzle today to make it ${n + 1}.` : `Solve any ${s.lostToday ? 'other ' : ''}puzzle today to start ${best ? 'a new one' : 'one'}.`}`;
  box.querySelector('.streak-pop').innerHTML = `<p class="streak-n">${n ? `${n}-day streak` : 'No streak yet'}</p>
    <p class="streak-line">${line}</p>
    <ol class="streak-week">${week
      .map(({ date, on, saved }) => {
        const wd = (weekday) => prettyDate(date, { weekday });
        return `<li class="${on ? 'on' : saved ? 'saved' : ''}${date === today ? ' now' : ''}"><span aria-hidden="true">${wd('narrow')}</span><i aria-hidden="true">${on ? ICON.flame : saved ? ICON.shield : ''}</i><span class="streak-sr">${wd('long')}: ${on ? 'solved' : saved ? 'covered by your streak saver' : date === today ? 'not yet' : 'missed'}</span></li>`;
      })
      .join('')}</ol>
    ${n ? `<p class="streak-saver">${ICON.shield}<span>${saverLine(s)}</span></p>` : ''}
    <p class="streak-foot"><span>Best: <b>${days(best)}</b></span><span>New set in <b data-pf-countdown>${nextCountdown()}</b></span></p>`;
}

export async function api(path, body) {
  if (!CFG.scoresUrl) throw new Error('no score server');
  const headers = {};
  const sess = getSession();
  if (sess) headers['x-pf-session'] = sess;
  if (body) headers['content-type'] = 'application/json';
  // which call failed, without league ids or anything typed
  const failed = (status) => track('api_fail', { k: `${path.split('?')[0].replace(/^(\/leagues\/)[^/]+/, '$1:id')} ${status}` });
  let r;
  try {
    r = await fetch(CFG.scoresUrl.replace(/\/$/, '') + path, body ? { method: 'POST', headers, body: JSON.stringify(body) } : { headers });
  } catch {
    failed('offline');
    // the browser's own wording ("Failed to fetch", "Load failed", "NetworkError…") means nothing to a player
    throw Object.assign(new Error("Can't reach Puzzlix right now. Check your connection and try again"), { status: 0 });
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    failed(r.status);
    const msg = r.status >= 500 ? 'Puzzlix is having a moment. Try again in a minute' : j.error || `Something went wrong (${r.status})`;
    throw Object.assign(new Error(msg), { status: r.status });
  }
  return j;
}

/** A calm "couldn't load" box with a Retry button; `retry` re-runs the loader. */
export function loadError(el, what, e, retry) {
  if (!el) return;
  el.innerHTML = `<div class="pf-loaderr" role="status"><p><b>Couldn't load ${esc(what)}.</b> ${esc((e && e.message) || '')}${e && e.message && !/[.!?]$/.test(e.message) ? '.' : ''}</p>
    <button class="pf-btn" type="button">Try again</button></div>`;
  el.querySelector('button').onclick = () => {
    el.innerHTML = '<p class="pf-loading">Loading…</p>';
    retry();
  };
}

/** Anonymous player id made in this browser (no account). */
export function playerId(mode = siteMode()) {
  const k = storeKey('player', mode);
  let id = '';
  try {
    id = localStorage.getItem(k) || '';
    if (!id) {
      const b = crypto.getRandomValues(new Uint8Array(16));
      id = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(k, id);
    }
  } catch {}
  return id;
}
// ---------- account progress sync (signed in only; merge rules in progress.js) ----------
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const syncKey = (mode) => storeKey('sync', mode);
/** The stores a device syncs: live play keeps its archive alongside; playtests only their own. */
const gameStores = (mode) => (mode === 'live' ? ['live', 'archive'] : [mode]);

/** Every progress item on this device: { key: value } (see progress.js for the keys). */
export function progressItems(mode = siteMode()) {
  const items = {};
  for (const g of ALL_GAMES)
    for (const sm of gameStores(mode)) {
      const st = readStore(g.slug, sm);
      for (const [d, r] of Object.entries(st.results || {})) if (DAY_KEY.test(d) && r) items[`r:${g.slug}:${sm}:${d}`] = r;
      if (st.stats || st.seen) items[`s:${g.slug}:${sm}`] = { stats: st.stats, seen: st.seen };
    }
  for (const k of ['site', 'mystery', 'leagues']) {
    const raw = (() => {
      try {
        return localStorage.getItem(storeKey(k, mode));
      } catch {
        return null;
      }
    })();
    if (raw) items[`${k}:${mode}`] = readJSON(storeKey(k, mode));
  }
  return items;
}

/** Merges items from the account into this device's storage. Returns { key: hash written } for what it touched. */
export function applyProgress(items, mode = siteMode()) {
  const written = {};
  const byStore = new Map();
  for (const [k, v] of Object.entries(items || {})) {
    const p = k.split(':');
    if (p[0] === 'r' || p[0] === 's') {
      const sk = `${p[1]}:${p[2]}`;
      if (!byStore.has(sk)) byStore.set(sk, []);
      byStore.get(sk).push([k, v, p]);
    } else if (['site', 'mystery', 'leagues'].includes(p[0]) && p[1] === mode) {
      const local = localStorage.getItem(storeKey(p[0], mode)) ? readJSON(storeKey(p[0], mode)) : undefined;
      const m = mergeItem(k, local, v);
      writeJSON(storeKey(p[0], mode), m);
      written[k] = hashOf(m);
    }
  }
  for (const [sk, list] of byStore) {
    const [slug, sm] = sk.split(':');
    if (!gameStores(mode).includes(sm) || !ALL_GAMES.some((g) => g.slug === slug)) continue;
    // Read right before writing, so a move made while the sync was on the network is kept.
    const st = Object.assign({ results: {} }, readStore(slug, sm));
    st.results = { ...st.results };
    let game = null;
    for (const [k, v, p] of list) {
      if (p[0] === 'r') {
        st.results[p[3]] = mergeItem(k, st.results[p[3]], v);
        written[k] = hashOf(st.results[p[3]]);
      } else game = v;
    }
    const mine = { stats: st.stats, seen: st.seen };
    const g = mergeItem(`s:${sk}`, st.stats || st.seen ? mine : undefined, game || undefined) || mine;
    // Streaks and counts follow the merged results (stats only count same-day play, not the archive).
    if (sm !== 'archive') g.stats = mergeStats(g.stats, undefined, statsFromResults(st.results));
    if (g.stats) st.stats = g.stats;
    if (g.seen) st.seen = g.seen;
    writeJSON(storeKey(slug, sm), st);
    written[`s:${sk}`] = hashOf({ stats: st.stats, seen: st.seen });
  }
  return written;
}

/** Sign-in can happen on this site: Google or email sign-up is on, or a playtest (test sign-in). */
export const signInOffered = () => online() && (!!CFG.googleClientId || !!CFG.emailSignIn || !!CFG.dev);

// ---------- results the score server hasn't taken yet ----------
// A finished result is noted here before it's sent and crossed off once the server has answered. If the server or the connection was
// down, the next page of ours that opens sends it, up to 2 days back (the server decides: its own date window and time checks apply).
// The server keeps one result per player, game and day, so sending twice never counts twice. Not synced: each device sends its own.
const heldKey = (mode) => storeKey('unsent', mode);
const HOLD_GAP = 15e3; // a send this recent may still be on its way (another tab, or the game page just left)
const keyOf = (b) => `${b.game} ${b.date}`;
const heldList = (mode) => Object.values(readJSON(heldKey(mode)) || {}).filter((x) => x?.body?.game && x.body.date);
function saveHeld(list, mode) {
  try {
    if (list.length) writeJSON(heldKey(mode), Object.fromEntries(list.map((x) => [keyOf(x.body), x])));
    else localStorage.removeItem(heldKey(mode));
  } catch {}
}
/** Note a result (the whole POST /score body) that is about to be sent. */
export function holdResult(body, mode = siteMode()) {
  saveHeld([...heldList(mode).filter((x) => keyOf(x.body) !== keyOf(body)), { body, at: Date.now() }], mode);
}
/** The server has it, or will never take it. */
export function dropResult(game, date, mode = siteMode()) {
  if (heldList(mode).length) saveHeld(heldList(mode).filter((x) => keyOf(x.body) !== `${game} ${date}`), mode);
}
/** The server refused it for good (not a hiccup): sending it again would change nothing. */
export const refused = (e) => e?.status === 400 || e?.status === 404;
/** This browser's id became the account's main id, and the server moved its results along: the ones on hold go too. */
function moveHeld(from, to, mode) {
  const list = heldList(mode);
  if (list.length) saveHeld(list.map((x) => (x.body.player === from ? { ...x, body: { ...x.body, player: to } } : x)), mode);
}
let sendingHeld = null;
/** Send what's on hold. `playing`: "game date" of the page's own game, which sends itself. Resolves when done; never throws. */
export function sendHeld({ playing = '', mode = siteMode() } = {}) {
  if (sendingHeld) return sendingHeld;
  if (!online() || !heldList(mode).length) return Promise.resolve();
  return (sendingHeld = (async () => {
    await syncProgress(mode); // signed in: it may give this browser another id first
    for (const { body } of heldList(mode)) {
      const now = heldList(mode).find((x) => keyOf(x.body) === keyOf(body)); // another tab may have sent it by now
      if (!now || keyOf(body) === playing || Date.now() - now.at < HOLD_GAP) continue;
      if (Date.parse(today) - Date.parse(body.date) > 3 * 864e5) {
        dropResult(body.game, body.date, mode);
        continue;
      }
      holdResult(now.body, mode); // marks the time, so another tab leaves it alone
      let d;
      try {
        d = await api('/score', now.body);
      } catch (e) {
        if (!refused(e)) return; // still down: leave the rest for the next page
      }
      dropResult(body.game, body.date, mode);
      if (!d) continue;
      const st = readJSON(storeKey(body.game, mode));
      const rec = st?.results?.[body.date];
      if (!rec) continue;
      rec.sent = true;
      if (d.unrated) rec.unrated = d.unrated;
      if (d.removed) rec.removed = true;
      if (d.rating) rec.rating = d.rating;
      if (d.rating && body.date === today) saveRating(d.rating, mode);
      try {
        writeJSON(storeKey(body.game, mode), st);
      } catch {}
    }
  })()
    .catch(() => {})
    .finally(() => (sendingHeld = null)));
}
/** Boards wait for results on hold, so your own aren't missing, but never long. */
export const heldFirst = (mode = siteMode()) => Promise.race([sendHeld({ mode }), new Promise((ok) => setTimeout(ok, 4000))]);

let syncing = null;
/** Forget what was synced (another account signed in, or signed out): the next sync sends everything again. */
export const resetSync = (mode = siteMode()) => {
  try {
    localStorage.removeItem(syncKey(mode));
  } catch {}
};

/**
 * Signed in: send this device's changed progress to the account and bring back what other devices changed.
 * Resolves to the storage keys it changed here (empty when nothing came back). Never throws.
 */
export function syncProgress(mode = siteMode()) {
  if (!online() || !getSession(mode)) return Promise.resolve(new Set());
  if (syncing) return syncing;
  syncing = (async () => {
    const changed = new Set();
    const st = Object.assign({ seq: 0, hashes: {} }, readJSON(syncKey(mode)));
    try {
      const local = progressItems(mode);
      const dirty = Object.entries(local).filter(([k, v]) => st.hashes[k] !== hashOf(v));
      let more = true;
      for (let i = 0; more || i < dirty.length; i += 300) {
        const chunk = dirty.slice(i, i + 300);
        const res = await api('/sync', { player: playerId(mode), since: st.seq, items: Object.fromEntries(chunk) });
        for (const [k, v] of chunk) st.hashes[k] = hashOf(v);
        const got = Object.keys(res.items || {});
        if (got.length) {
          Object.assign(st.hashes, applyProgress(res.items, mode));
          for (const k of got) changed.add(k.split(':').slice(0, 3).join(':'));
        }
        st.seq = res.seq;
        more = res.more;
        if (res.player && res.player !== playerId(mode)) {
          // Use the account's main id from now on, so leagues and races are the same on every device.
          moveHeld(playerId(mode), res.player, mode);
          localStorage.setItem(storeKey('player', mode), res.player);
          changed.add('player');
        }
        writeJSON(syncKey(mode), st);
      }
    } catch (e) {
      if (/sign in first/.test(e.message)) setSession('', mode);
    } finally {
      syncing = null;
    }
    if (changed.size) refreshStreak();
    return changed;
  })();
  return syncing;
}

export const getNick = () => {
  try {
    return localStorage.getItem('pf:nick') || '';
  } catch {
    return '';
  }
};
export const setNick = (n) => {
  try {
    localStorage.setItem('pf:nick', n);
  } catch {}
};
export const myLeagues = (mode = siteMode()) => {
  const v = readJSON(storeKey('leagues', mode));
  return Array.isArray(v) ? v : [];
};
export function rememberLeague(lg, mode = siteMode()) {
  const was = myLeagues(mode).find((x) => x.id === lg.id);
  const list = myLeagues(mode).filter((x) => x.id !== lg.id);
  list.unshift({ id: lg.id, name: lg.name, ...(was?.seen ? { seen: was.seen } : {}) });
  writeJSON(storeKey('leagues', mode), list);
}
/** The winner card of the week starting `week` was shown (or there was none to show): it won't come up by itself again. */
export function sawWeek(id, week, mode = siteMode()) {
  const list = myLeagues(mode);
  const l = list.find((x) => x.id === id);
  if (l && !(l.seen >= week)) (l.seen = week), writeJSON(storeKey('leagues', mode), list);
}
export const hasSeenWeek = (id, week, mode = siteMode()) => myLeagues(mode).find((x) => x.id === id)?.seen >= week;
// A name for someone who never picked one, so playing with friends needs no form. The same browser always gets the same one.
const NICK_A = ['Quick', 'Calm', 'Bright', 'Clever', 'Lucky', 'Brave', 'Quiet', 'Swift', 'Sunny', 'Kind', 'Bold', 'Neat', 'Merry', 'Gentle', 'Nimble', 'Steady'];
const NICK_B = ['Fox', 'Otter', 'Panda', 'Tiger', 'Koala', 'Heron', 'Rabbit', 'Whale', 'Lynx', 'Gecko', 'Robin', 'Dolphin', 'Turtle', 'Falcon', 'Badger', 'Seal'];
export function nickOrNew(mode = siteMode()) {
  const n = parseInt(hash(playerId(mode)), 36);
  return getNick() || `${NICK_A[n % 16]} ${NICK_B[Math.floor(n / 16) % 16]}`;
}
/** A league in one tap: named after the player if they have a nickname, else a plain name their friends will recognise. */
export async function quickLeague(mode = siteMode()) {
  const name = getNick() ? `${getNick()}'s league` : 'Puzzle friends';
  const nick = nickOrNew(mode);
  const lg = await api('/leagues', { player: playerId(mode), nick, name, date: today });
  setNick(nick);
  rememberLeague(lg, mode);
  track('league_create', { k: 'result card' });
  return lg;
}
/** Joins, or for a member changes the name shown on the board. */
export async function joinLeague(id, nick, mode = siteMode()) {
  const lg = await api(`/leagues/${encodeURIComponent(id)}/join`, { player: playerId(mode), nick, date: today });
  setNick(nick);
  rememberLeague(lg, mode);
  return lg;
}
/**
 * Sends an invite (or a league's result): the share sheet on phones, else the clipboard. Resolves to 'text' or 'copied', 'cancel' when they closed the
 * sheet, 'blocked' when the browser wants a fresh tap first (making the league took too long).
 */
export async function sendInvite(text, what = 'league invite') {
  track('share', { k: what });
  const sent = (k) => (track(k === 'cancel' ? 'share_cancel' : 'share_done', k === 'cancel' ? {} : { k }), k);
  if (matchMedia('(pointer: coarse)').matches && navigator.share) {
    try {
      await navigator.share({ text });
      return sent('text');
    } catch (e) {
      if (e?.name === 'AbortError') return sent('cancel');
      if (e?.name === 'NotAllowedError') return 'blocked';
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return sent('copied');
  } catch {
    return 'blocked';
  }
}
export const forgetLeague = (id, mode = siteMode()) => writeJSON(storeKey('leagues', mode), myLeagues(mode).filter((x) => x.id !== id));

/**
 * How the player likes to play: 'rated', or 'fun' (the same puzzle, streak, stats and badges, with no rating). Remembered
 * for every game until they switch; each day's puzzle keeps the choice it was started with (meta.fun).
 */
const PLAY_KEY = 'pf:play';
export const playStyle = () => {
  try {
    return localStorage.getItem(PLAY_KEY) === 'fun' ? 'fun' : 'rated';
  } catch {
    return 'rated';
  }
};
export const setPlayStyle = (v) => {
  if (v !== playStyle()) track('play_style', { k: v }); // counted here, wherever the switch is drawn
  try {
    localStorage.setItem(PLAY_KEY, v === 'fun' ? 'fun' : 'rated');
  } catch {
    /* private mode */
  }
};
/** The two-way switch. `set` = this puzzle has started, so its choice stays. */
export function playSwitchHTML(style, set = false) {
  const opt = (v, icon, label, short) =>
    `<button type="button" role="radio" data-play="${v}" aria-label="${label}" aria-checked="${style === v}" tabindex="${style === v ? 0 : -1}"${set ? ' aria-disabled="true"' : ''}>${icon}<span class="full">${label}</span><span class="short">${short}</span></button>`;
  return `<div class="pf-play${set ? ' set' : ''}" role="radiogroup" aria-label="How to play">${opt('rated', ICON.stats, 'Rated', 'Rated')}${opt('fun', ICON.sun, 'Just for fun', 'Fun')}</div>`;
}
/** The switch in the top bar of every page but the games' (they have their own, tied to the puzzle on the board). */
function setupPlayBar() {
  const box = document.getElementById('site-mode');
  if (!box || !online()) return;
  const draw = () => (box.innerHTML = playSwitchHTML(playStyle()));
  draw();
  onPlaySwitch(box, (v) => {
    if (v === playStyle()) return;
    setPlayStyle(v);
    draw();
    note(PLAY_NOTE[v]);
    document.dispatchEvent(new CustomEvent('pf:play'));
  });
  // picked on another page or tab since: show what's true now
  onReturn(draw);
}
/** Runs fn when the player comes back to this page (another tab, or the Back button). */
export function onReturn(fn) {
  addEventListener('pageshow', (e) => e.persisted && fn());
  document.addEventListener('visibilitychange', () => !document.hidden && fn());
}
export const PLAY_NOTE = { fun: 'Just for fun: same puzzles, no rating', rated: 'Rated: results move your rating' };
let noteTimer;
/** A short toast on pages without the game engine. */
function note(msg) {
  let t = document.getElementById('pf-toast');
  if (!t) {
    t = Object.assign(document.createElement('div'), { id: 'pf-toast', className: 'pf-toast' });
    t.setAttribute('role', 'status');
    document.body.append(t);
    t.offsetWidth; // so the first one fades in too
  }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => t.classList.remove('show'), 2200);
}
/**
 * How-to-play demos (.pf-demo) as slides: they play by themselves, and the player can pause, swipe or step through them.
 * Any swipe or step pauses, so a slide stays until they move on. With reduced motion the frames stay stacked (CSS), all in view.
 */
const DEMO_MS = 4500;
export function setupDemos(root) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const box of root.querySelectorAll('.pf-demo:not(.js)')) {
    const stage = box.querySelector('.pf-demo-stage');
    const steps = stage ? [...stage.children] : [];
    if (steps.length < 2) continue;
    box.classList.add('js');
    box.removeAttribute('aria-hidden');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'Example, step by step');
    // the picture is decoration; its caption is what a screen reader reads
    steps.forEach((s) => [...s.children].forEach((c) => c.tagName !== 'FIGCAPTION' && c.setAttribute('aria-hidden', 'true')));
    box.querySelector('.pf-demo-dots')?.remove();
    const nav = document.createElement('div');
    nav.className = 'pf-demo-nav';
    nav.innerHTML = `<button type="button" data-demo="prev" aria-label="Previous step">${ICON.back}</button>
      <button type="button" data-demo="play"></button>
      <span class="pf-demo-dots" aria-hidden="true">${steps.map(() => '<i></i>').join('')}</span><span class="pf-demo-n"></span>
      <button type="button" data-demo="next" aria-label="Next step">${ICON.next}</button>`;
    box.append(nav);
    let at = 0;
    let playing = true;
    let since = Date.now();
    const draw = () => {
      nav.querySelectorAll('i').forEach((d, i) => d.classList.toggle('on', i === at));
      nav.querySelector('.pf-demo-n').textContent = `${at + 1} of ${steps.length}`;
      const b = nav.querySelector('[data-demo=play]');
      b.innerHTML = playing ? ICON.pause : ICON.play;
      b.setAttribute('aria-label', playing ? 'Pause the example' : 'Play the example');
    };
    const go = (i) => {
      at = (i + steps.length) % steps.length;
      since = Date.now();
      stage.scrollTo({ left: at * stage.clientWidth, behavior: 'smooth' });
      draw();
    };
    const pause = () => playing && ((playing = false), draw());
    const used = new Set(); // each control counts once per demo
    const count = (k) => used.has(k) || (used.add(k), track('demo', { k }));
    nav.addEventListener('click', (e) => {
      const act = e.target.closest('[data-demo]')?.dataset.demo;
      if (act) count(act === 'play' ? (playing ? 'pause' : 'play') : 'step');
      if (act === 'play') (playing = !playing), (since = Date.now()), draw();
      else if (act) pause(), go(at + (act === 'next' ? 1 : -1));
    });
    box.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      e.stopPropagation(); // not a move in the game behind
      count('step');
      pause();
      go(at + (e.key === 'ArrowRight' ? 1 : -1));
    });
    // a finger, a trackpad or a wheel sliding the frames: stop playing and follow where they land
    for (const ev of ['touchstart', 'wheel']) stage.addEventListener(ev, (e) => (ev === 'touchstart' || Math.abs(e.deltaX) > Math.abs(e.deltaY)) && pause(), { passive: true });
    stage.addEventListener('scroll', () => {
      if (playing || !stage.clientWidth) return;
      const i = Math.round(stage.scrollLeft / stage.clientWidth);
      clearTimeout(stage._t);
      stage._t = setTimeout(() => i !== at && ((at = i), draw(), count('swipe')), 80);
    });
    draw();
    const timer = setInterval(() => {
      if (!box.isConnected) return clearInterval(timer);
      const seen = !document.hidden && box.offsetParent;
      if (!playing || !seen) since = Date.now();
      else if (Date.now() - since >= DEMO_MS) go(at + 1);
    }, 250);
  }
}
/** Clicks and arrow keys on a switch inside `box`: calls pick('rated' | 'fun'), then puts focus on the chosen half. */
export function onPlaySwitch(box, pick) {
  const go = (v) => {
    pick(v);
    box.querySelector('.pf-play [aria-checked="true"]')?.focus({ preventScroll: true });
  };
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-play]');
    if (b) go(b.dataset.play);
  });
  box.addEventListener('keydown', (e) => {
    const b = e.target.closest('[data-play]');
    if (!b || !/^Arrow/.test(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    go(b.dataset.play === 'fun' ? 'rated' : 'fun');
  });
}

/** Your headline Puzzlix rating, cached from the score server's last answer (the server keeps the real one). */
export const getRating = (mode = siteMode()) => readJSON(storeKey('rating', mode));
// `start` is the rating at the start of today, so the home can show how far it moved today.
export function saveRating(rt, mode = siteMode()) {
  if (!rt) return;
  const was = getRating(mode);
  const start = was?.day === today && Number.isFinite(was.start) ? was.start : rt.r - (rt.delta || 0);
  writeJSON(storeKey('rating', mode), { r: rt.r, provisional: !!rt.provisional, verified: !!rt.verified, day: today, start });
}
/** What we promise about ratings, word for word the same wherever it's shown. */
export const FAIR_PLAY = 'Every rated game is timed and checked by our server. Suspicious results are reviewed and can be removed.';
const VERIFIED = "Verified: this player's rated games were timed and checked by our server.";
/** The Verified mark (the score server decides who has it). Never put it inside a link: it's a button that explains itself. */
export const verifiedHTML = (on, { word = true, cls = '' } = {}) =>
  on ? `<button type="button" class="pf-ver ${cls}" aria-expanded="false" aria-label="${VERIFIED}">${ICON.verified}${word ? '<span>Verified</span>' : ''}</button>` : '';
let verPop = null;
function closeVerified() {
  if (!verPop) return;
  verPop.for.setAttribute('aria-expanded', 'false');
  verPop.el.remove();
  verPop = null;
}
function openVerified(b) {
  if (verPop?.for === b) return;
  closeVerified();
  const el = document.createElement('div');
  el.className = 'pf-ver-pop';
  el.setAttribute('aria-hidden', 'true'); // the button's own label already says it
  el.textContent = VERIFIED;
  document.body.append(el);
  const r = b.getBoundingClientRect();
  const w = el.offsetWidth;
  const above = r.bottom + 8 + el.offsetHeight > innerHeight;
  el.style.left = `${Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2)) + scrollX}px`;
  el.style.top = `${(above ? r.top - 8 - el.offsetHeight : r.bottom + 8) + scrollY}px`;
  b.setAttribute('aria-expanded', 'true');
  verPop = { el, for: b };
}
if (typeof document !== 'undefined') {
  let shownByFocus = 0;
  document.addEventListener('focusin', (e) => {
    const b = e.target.closest?.('.pf-ver');
    if (!b) return closeVerified();
    if (verPop?.for !== b) openVerified(b), (shownByFocus = Date.now());
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('.pf-ver');
    if (!b) return closeVerified();
    if (verPop?.for !== b) openVerified(b);
    else if (Date.now() - shownByFocus > 500) closeVerified(); // a tap focuses first: that tap opens it, the next one closes it
  });
  document.addEventListener('keydown', (e) => e.key === 'Escape' && closeVerified());
}
/** How much the rating moved today (0 when nothing was rated today). */
export const ratingToday = (rt) => (rt?.day === today && Number.isFinite(rt.start) ? Math.round(rt.r) - Math.round(rt.start) : 0);

/** League points for one game: 10 for the best result down to 1 for any finish, 0 for a loss. */
export function pointsFor(bucket, buckets, won) {
  if (!won) return 0;
  const i = buckets ? buckets.indexOf(String(bucket)) : -1;
  if (i < 0 || buckets.length < 2) return 5;
  return Math.max(1, Math.round(10 * (1 - i / (buckets.length - 1))));
}

/** "You beat 72% of 1,204 players" from a server distribution. */
export function beatLine(d, bucket, buckets, won) {
  if (!d || !d.total || !buckets) return '';
  const fmt = (n) => n.toLocaleString();
  const others = d.total - 1;
  if (!won) {
    const solved = Object.entries(d.buckets).filter(([b]) => b !== 'X').reduce((a, [, n]) => a + n, 0);
    return `${Math.round((100 * solved) / d.total)}% of ${fmt(d.total)} players solved it today`;
  }
  if (others <= 0) return `🥇 You're the first to finish today!`;
  const i = buckets.indexOf(String(bucket));
  const worse = Object.entries(d.buckets).reduce((a, [b, n]) => a + (buckets.indexOf(b) > i ? n : 0), 0);
  const same = Math.max(0, (d.buckets[bucket] || 1) - 1);
  if (worse === 0 && same === others) return `You matched all ${fmt(others)} other player${others > 1 ? 's' : ''} today`;
  const pct = Math.round((100 * worse) / others);
  if (pct === 0) return `${fmt(d.total)} players finished today. Tomorrow's yours 💪`;
  return `📈 You beat <b>${pct}%</b> of ${fmt(d.total)} players today`;
}

// ---------- challenge links ----------
const b64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
export const encodeChallenge = (c) => b64(JSON.stringify(c));
export function decodeChallenge(s) {
  try {
    const c = JSON.parse(unb64(s));
    if (typeof c !== 'object' || typeof c.s !== 'string' || typeof c.b !== 'string') return null;
    // t = the sharer's finishing time in whole seconds, as their own result card showed it (links from before Dec 2026 have none)
    const t = Number.isFinite(c.t) && c.t >= 0 ? Math.round(c.t) : null;
    return { n: String(c.n || '').slice(0, 20), s: c.s.slice(0, 60), b: c.b.slice(0, 24), r: String(c.r || '').slice(0, 200).split('|').slice(0, 10), p: String(c.p || '').slice(0, 8), t };
  } catch {
    return null;
  }
}

/** A result in a few characters for boards and lines: the game's own mark (⭐⭐⭐, 🏆), or "3/6" for counted ones. */
export const shortResult = (r) => (r.bucket && !/^(\d+|X|win)$/.test(r.bucket) ? r.bucket : String(r.summary || '').split(' · ')[0].split(' ')[0] || r.bucket || '');

// ---------- Ghost Race replays ----------
// A finished solve as { moves, times } (times = ms of play when each move was made), packed small enough for a link:
// JSON -> UTF-8 -> LZW codes at one fixed width (first character) -> base64url. No dependencies, works the same in Node.
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export function pack(str) {
  const bytes = new TextEncoder().encode(str);
  const dict = new Map();
  let next = 256;
  let w = '';
  const codes = [];
  const code = (x) => (x.length === 1 ? x.charCodeAt(0) : dict.get(x));
  for (const b of bytes) {
    const wc = w + String.fromCharCode(b);
    if (!w || dict.has(wc)) {
      w = wc;
      continue;
    }
    codes.push(code(w));
    dict.set(wc, next++);
    w = String.fromCharCode(b);
  }
  if (w) codes.push(code(w));
  const width = Math.max(9, Math.ceil(Math.log2(next + 1)));
  let out = B64[width];
  let acc = 0;
  let n = 0;
  for (const c of codes)
    for (let k = width - 1; k >= 0; k--) {
      acc = (acc << 1) | ((c >> k) & 1);
      if (++n === 6) (out += B64[acc]), (acc = 0), (n = 0);
    }
  if (n) out += B64[acc << (6 - n)];
  return out;
}
export function unpack(s) {
  const width = B64.indexOf(s[0]);
  if (width < 9 || width > 24) throw new Error('bad pack');
  const codes = [];
  let acc = 0;
  let n = 0;
  for (const ch of s.slice(1)) {
    const v = B64.indexOf(ch);
    if (v < 0) throw new Error('bad pack');
    for (let k = 5; k >= 0; k--) {
      acc = acc * 2 + ((v >> k) & 1);
      if (++n === width) codes.push(acc), (acc = 0), (n = 0);
    }
  }
  const dict = [];
  for (let k = 0; k < 256; k++) dict.push(String.fromCharCode(k));
  let prev = null;
  let out = '';
  for (const c of codes) {
    let entry = c < dict.length ? dict[c] : c === dict.length && prev !== null ? prev + prev[0] : null;
    if (entry === null) throw new Error('bad pack');
    out += entry;
    if (prev !== null) dict.push(prev + entry[0]);
    prev = entry;
  }
  return new TextDecoder().decode(Uint8Array.from(out, (ch) => ch.charCodeAt(0)));
}
/** A solve for a link: moves plus the gap before each one in tenths of a second. */
export function encodeGhost({ moves, times }) {
  // round the running clock, not each gap, so rounding never adds up over a long solve
  const ds = times.map((t) => Math.round(t / 100));
  const gaps = ds.map((d, k) => Math.max(0, d - (k ? ds[k - 1] : 0)));
  return pack(JSON.stringify([moves, gaps]));
}
export function decodeGhost(str) {
  try {
    const [moves, gaps] = JSON.parse(unpack(str));
    if (!Array.isArray(moves) || !Array.isArray(gaps) || moves.length !== gaps.length || moves.length > 2000) return null;
    let t = 0;
    return { moves, times: gaps.map((g) => (t += Math.max(0, Number(g) || 0) * 100)) };
  } catch {
    return null;
  }
}

// ---------- player-made puzzles ----------
export const encodeCustom = (author, puzzle) => b64(JSON.stringify({ a: author || '', p: puzzle }));
export function decodeCustom(str) {
  try {
    const c = JSON.parse(unb64(str));
    if (typeof c !== 'object' || typeof c.p !== 'object' || !c.p) return null;
    return { a: String(c.a || '').slice(0, 20), p: c.p };
  } catch {
    return null;
  }
}
/** Short stable hash of a string (not for security: just a storage key). */
export function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

// ---------- rankings with nobody in them ----------
/** What the home page last learned: { cities: false (nobody yet) | the day someone scored }. Empty = not known yet. */
export const crowd = (mode = siteMode()) => readJSON(storeKey('crowd', mode));
export const setCrowd = (v, mode = siteMode()) => writeJSON(storeKey('crowd', mode), { ...crowd(mode), ...v });

// ---------- city ----------
export const getCity = () => {
  try {
    return localStorage.getItem('pf:city') || '';
  } catch {
    return '';
  }
};
/** Just the city, for short lines: "Mumbai" from "Mumbai, India". */
export const cityName = () => getCity().split(',')[0];
export const setCity = (c) => {
  try {
    c ? localStorage.setItem('pf:city', c) : localStorage.removeItem('pf:city');
  } catch {}
};

// ---------- result card image (for WhatsApp and friends) ----------

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Draws the 1080x1080 result card in the site's puzzle-book look: paper, ink, serif title, the game's own colour on its
 * tiles. Fixed colours (not the page theme), so a card looks the same whoever shares it. Resolves to a PNG blob.
 */
export async function resultCard({ title, icon, accent, number, date, summary, message, rows = [], streak = 0, url, kicker }) {
  try {
    await Promise.all([document.fonts?.load("400 80px 'Young Serif'"), document.fonts?.load("600 40px 'Schibsted Grotesk'")]);
  } catch {}
  const S = 1080;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  const PAPER = '#f3ecdf';
  const INK = '#221d16';
  const MUTED = '#6e6455';
  const RULE = '#c4b597';
  const RED = '#b23a2a';
  accent = /^#[0-9a-f]{6}$/i.test(accent || '') ? accent : RED;
  const TILE = { '🟩': '#3f8a5c', '🟨': '#c9971c', '⬛': '#d9cdb7', '⬜': '#e8dfcd', '🟥': RED, '🟦': accent, '🟪': accent, '🟧': '#d07a2b' };
  const serif = (px) => `400 ${px}px 'Young Serif', Georgia, serif`;
  const sans = (w, px) => `${w} ${px}px 'Schibsted Grotesk', system-ui, sans-serif`;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, S, S);
  // a printed frame: hairline inside a margin
  ctx.strokeStyle = RULE;
  ctx.lineWidth = 2;
  ctx.strokeRect(40, 40, S - 80, S - 80);
  // masthead: logo mark (three ink squares, one turned red), name, date; then a double rule
  const sq = (x, y, c, rot) => {
    ctx.save();
    ctx.translate(x + 15, y + 15);
    ctx.rotate(rot || 0);
    ctx.fillStyle = c;
    roundRect(ctx, -15, -15, 30, 30, 6);
    ctx.fill();
    ctx.restore();
  };
  sq(92, 92, INK);
  sq(128, 92, INK);
  sq(92, 128, INK);
  sq(129, 129, RED, 0.25);
  ctx.textBaseline = 'middle';
  ctx.fillStyle = INK;
  ctx.font = serif(54);
  ctx.textAlign = 'left';
  ctx.fillText('Puzzlix', 186, 126);
  ctx.textAlign = 'right';
  ctx.font = sans(500, 32);
  ctx.fillStyle = MUTED;
  if (date) ctx.fillText(prettyDate(date, { weekday: 'long', month: 'long', day: 'numeric' }), S - 92, 126);
  ctx.fillStyle = RULE;
  ctx.fillRect(92, 192, S - 184, 2);
  ctx.fillRect(92, 199, S - 184, 2);
  // title, the game's colour as a short rule under it, the message and the summary
  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  let tp = 92;
  const head = `${title}${number ? ` #${number}` : ''}`;
  do ctx.font = serif(tp);
  while (ctx.measureText(head).width > S - 220 && (tp -= 4) > 40);
  ctx.fillText(head, S / 2, 292);
  ctx.fillStyle = accent;
  ctx.fillRect(S / 2 - 40, 352, 80, 6);
  ctx.fillStyle = RED;
  ctx.font = serif(48);
  ctx.fillText(kicker || message || '', S / 2, 416);
  ctx.fillStyle = MUTED;
  let sp = 34;
  do ctx.font = sans(500, sp);
  while (ctx.measureText(summary || '').width > S - 200 && (sp -= 2) > 20);
  ctx.fillText(summary || '', S / 2, 474);
  // the grid: coloured squares as flat tiles, any other emoji drawn as itself
  const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('en', { granularity: 'grapheme' }) : null;
  const cells = rows.map((r) => (seg ? [...seg.segment(r)].map((g) => g.segment) : [...r]).filter((g) => g.trim()));
  const cols = Math.max(1, ...cells.map((r) => r.length));
  const n = Math.max(1, cells.length);
  const area = { top: 520, h: streak > 1 ? 340 : 380, w: 800 };
  const ratio = cols > 10 || n > 10 ? 0.06 : 0.14; // big pictures sit closer together
  const size = Math.min(100, area.w / (cols + (cols - 1) * ratio), area.h / (n + (n - 1) * ratio));
  const gap = size * ratio;
  const y0 = area.top + (area.h - (n * size + (n - 1) * gap)) / 2;
  cells.forEach((r, ri) => {
    const x0 = (S - (r.length * size + (r.length - 1) * gap)) / 2;
    r.forEach((g, ci) => {
      const x = x0 + ci * (size + gap);
      const y = y0 + ri * (size + gap);
      if (TILE[g]) {
        ctx.fillStyle = TILE[g];
        roundRect(ctx, x, y, size, size, Math.min(10, size * 0.16));
        ctx.fill();
      } else {
        ctx.font = `${size * 0.78}px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif`;
        ctx.fillStyle = INK;
        ctx.fillText(g, x + size / 2, y + size / 2 + 3);
      }
    });
  });
  // footer: streak, then the invitation
  ctx.fillStyle = RULE;
  ctx.fillRect(92, 918, S - 184, 2);
  ctx.textAlign = 'center';
  if (streak > 1) {
    ctx.fillStyle = RED;
    ctx.font = serif(40);
    ctx.fillText(`${streak}-day streak`, S / 2, 884);
  }
  ctx.fillStyle = INK;
  ctx.font = sans(600, 34);
  ctx.fillText(`Can you beat it?  ${url || 'puzzlix.app'}`, S / 2, 976);
  return new Promise((res) => cv.toBlob(res, 'image/png'));
}

// ---------- free walkthroughs ----------
/**
 * How many free walkthroughs one game has left this day or week (site.config.json "walkthrough": { free, per: "day" | "week" }).
 * Every game has its own. Counted from that game's results (meta.walk.on = the day it was started), so there is no separate counter to sync.
 */
export function walksLeft(slug, mode = siteMode()) {
  const { free = 1, per = 'week' } = CFG.walkthrough || {};
  const from = per === 'week' ? weekOf(today) : today;
  const used = new Set();
  for (const m of mode === 'preview' ? [mode] : ['live', 'archive'])
    for (const [d, r] of Object.entries(readStore(slug, m).results || {})) if (r?.meta?.walk?.on >= from) used.add(d);
  const max = CFG.dev ? Number(new URLSearchParams(location.search).get('walks') ?? free) : free;
  return { left: Math.max(0, max - used.size), per, used: used.size };
}

// ---------- your world: days played, island tiles, personality ----------
/** Every live result, Crossfire and Puzzle Duet included (won = solved, so not a draw): [{slug, date, won, bucket, elapsedMs, hour}] */
export function allResults(mode = siteMode()) {
  const out = [];
  for (const g of ALL_GAMES)
    for (const [date, r] of Object.entries(readStore(g.slug, mode).results || {}))
      if (r?.done && /^\d{4}-/.test(date))
        out.push({ slug: g.slug, date, won: r.won !== false && !isDraw(r), walked: !!r.walked, bucket: r.meta?.bucket, elapsedMs: r.meta?.elapsedMs || 0, hour: r.meta?.finishedAt ? new Date(r.meta.finishedAt).getHours() : null });
  return out;
}

const LAND = { 1: ['🌱', '🌷', '🌾', '🍄', '🌼'], 2: ['🌳', '🏡', '🌻', '🐑', '⛺', '🌴'], 3: ['🏰', '🎡', '🗼', '🌈', '⛲', '🏯'] };
/** One tile per day from your first play to today: land grows with each day played, missed days stay sea. */
export function islandDays(mode = siteMode()) {
  const per = {};
  for (const r of allResults(mode)) per[r.date] = (per[r.date] || 0) + 1;
  const days = Object.keys(per).sort();
  if (!days.length) return [];
  const out = [];
  for (let d = days[0]; d <= today; d = addDays(d, 1)) {
    const n = Math.min(3, per[d] || 0);
    const set = LAND[Math.min(n, GAMES.length >= 3 ? 3 : n)] || LAND[1];
    const big = n >= Math.min(3, GAMES.length) && n > 0;
    out.push({ date: d, n, item: n ? (big ? LAND[3] : set)[parseInt(hash(d), 36) % (big ? LAND[3] : set).length] : d === today ? '🏗️' : '🌊' });
  }
  return out;
}

export function islandHTML(days, { last = 0 } = {}) {
  const list = last ? days.slice(-last) : days;
  return `<div class="isl">${list
    .map((t) => `<div class="isl-t ${t.n ? `land l${t.n}` : t.item === '🏗️' ? 'build' : 'sea'}" title="${prettyDate(t.date)}">${t.item}</div>`)
    .join('')}</div>`;
}

export const PERSONALITIES = {
  owl: { icon: '🦉', name: 'The Night Owl', line: 'Your best thinking happens after dark.' },
  bird: { icon: '🐦', name: 'The Early Bird', line: 'Puzzles with your morning chai. Sharp from sunrise.' },
  speed: { icon: '⚡', name: 'The Speedrunner', line: 'In, solved, out. The clock is scared of you.' },
  genius: { icon: '🧠', name: 'The Careful Genius', line: 'You take your time and you rarely miss.' },
  complete: { icon: '🏆', name: 'The Completionist', line: 'One game is never enough. You finish the set.' },
  daredevil: { icon: '🎲', name: 'The Daredevil', line: 'Bold guesses, big swings, never boring.' },
  steady: { icon: '🧩', name: 'The Steady Solver', line: 'Calm, consistent, always shows up.' },
};
export const PERSONALITY_DAYS = 7;

/** Reads a week+ of play and picks a type. Returns {days, need} until there is enough to go on. */
export function personality(mode = siteMode()) {
  const res = allResults(mode).filter((r) => !r.walked);
  const days = new Set(res.map((r) => r.date)).size;
  if (days < PERSONALITY_DAYS) return { days, need: PERSONALITY_DAYS - days };
  const byGame = Object.fromEntries(ALL_GAMES.map((g) => [g.slug, g]));
  const wins = res.filter((r) => r.won);
  const winRate = wins.length / res.length;
  const pts = res.map((r) => pointsFor(r.bucket, byGame[r.slug]?.buckets, r.won));
  const accuracy = pts.reduce((a, b) => a + b, 0) / pts.length / 10;
  const times = res.map((r) => r.elapsedMs).filter(Boolean).sort((a, b) => a - b);
  const median = times.length ? times[Math.floor(times.length / 2)] / 1000 : 120;
  const speed = Math.max(0, Math.min(1, 1 - (median - 30) / 240));
  const hours = res.map((r) => r.hour).filter((h) => h !== null);
  const share = (f) => (hours.length ? hours.filter(f).length / hours.length : 0);
  const night = share((h) => h >= 21 || h < 4);
  const morning = share((h) => h >= 4 && h < 9);
  const trio = readSite(mode).trio.length;
  const completion = trio / days;
  let type = 'steady';
  if (night >= 0.6) type = 'owl';
  else if (morning >= 0.6) type = 'bird';
  else if (speed >= 0.75 && winRate >= 0.7) type = 'speed';
  else if (accuracy >= 0.65 && speed < 0.6) type = 'genius';
  else if (completion >= 0.6) type = 'complete';
  else if (winRate < 0.6) type = 'daredevil';
  const dedication = Math.min(1, days / 30);
  return { days, type, ...PERSONALITIES[type], traits: { Speed: speed, Accuracy: accuracy, Dedication: dedication } };
}

// ---------- the Daily Mystery ----------
/** Monday of the week holding date d. */
export function weekOf(d) {
  const day = new Date(d + 'T12:00Z').getUTCDay();
  return addDays(d, -((day + 6) % 7));
}
export const readMystery = (mode = siteMode()) => Object.assign({ solved: {} }, readJSON(storeKey('mystery', mode)));
export const writeMystery = (m, mode = siteMode()) => writeJSON(storeKey('mystery', mode), m);

/** This week's mystery: which letters you've earned (one per day you finished a game), clue, solved state. */
export function mysteryState(mode = siteMode(), date = today) {
  const week = weekOf(date);
  const m = mysteryFor(week) || lateMystery(week);
  if (!m) return null;
  const word = mysteryWord(m);
  const played = new Set(allResults(mode).map((r) => r.date));
  const days = [...Array(7)].map((_, i) => {
    const d = addDays(week, i);
    const state = d > date ? 'future' : played.has(d) ? 'open' : d === date ? 'today' : 'missed';
    return { date: d, state, letter: state === 'open' ? word[i] : '' };
  });
  const solved = readMystery(mode).solved[week] || null;
  const dayIndex = diffDays(week, date);
  return { week, clue: m.clue, clueOpen: dayIndex >= 3 || !!solved, days, solved, word: solved ? word : null, check: (g) => g.trim().toUpperCase() === word };
}

export function mysteryProgress(mode = siteMode()) {
  const st = mysteryState(mode);
  if (!st) return 'New mystery soon';
  if (st.solved) return '✅ Solved this week';
  return `${st.days.filter((d) => d.letter).length}/7 letters found`;
}
