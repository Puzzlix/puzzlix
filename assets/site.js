// Puzzlix site layer: shared by every game page, the hub and the archive.
// Branding helpers, theme, haptics, confetti, cross-game progress, Daily Trio and badges.
// Browser only (imported by engine.js, hub.js, archive.js), never by Node.
import { localDateStr, addDays, diffDays } from './dates.js';
import { mysteryFor, mysteryWord } from './mystery-words.js';

export const CFG = window.PF_CONFIG || {};
/** Daily solo games (the Trio, streaks, hub cards). Games with `together: true` (Duets) are listed separately. */
export const ALL_GAMES = CFG.games || [];
export const GAMES = ALL_GAMES.filter((g) => !g.together);
export const TOGETHER = ALL_GAMES.filter((g) => g.together);
export const today = localDateStr();
export const TRIO_NAME = GAMES.length === 3 ? 'Daily Trio' : 'Full Set';

// ---------- storage ----------
// live    = production, today's puzzle: real stats + streaks  -> pf:<id>
// archive = production, a past day: never touches streaks      -> pf:<id>:archive
// preview = dev server / playtests                              -> pf:<id>:preview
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

/** Days in a row with at least one finished game (today counts once it's played; yesterday keeps it alive). */
export function siteStreak(mode = siteMode()) {
  const stores = GAMES.map((g) => readStore(g.slug, mode).results || {});
  const played = (d) => stores.some((r) => r[d]?.done && r[d]?.won !== false);
  let d = played(today) ? today : addDays(today, -1);
  let n = 0;
  while (played(d)) n++, (d = addDays(d, -1));
  return n;
}

export function bestStreak(mode = siteMode()) {
  return Math.max(0, ...GAMES.map((g) => readStore(g.slug, mode).stats?.maxStreak || 0));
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
  const streak = Math.max(bestStreak(mode), siteStreak(mode));
  const trio = readSite(mode).trio.length;
  const arch = mode === 'live' ? GAMES.reduce((a, g) => a + Object.values(readStore(g.slug, 'archive').results || {}).filter((r) => r.won).length, 0) : 0;
  const have = { first: wins > 0, explorer: playedAll, trio1: trio >= 1, streak3: streak >= 3, streak7: streak >= 7, trio7: trio >= 7, archive5: arch >= 5, streak30: streak >= 30, streak100: streak >= 100 };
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
}
export function syncThemeButton() {
  const b = document.getElementById('pf-theme');
  if (b) b.textContent = currentTheme() === 'dark' ? '☀️' : '🌙';
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = currentTheme() === 'dark' ? '#15121f' : '#fbf7f0';
}
export function setupTheme() {
  const b = document.getElementById('pf-theme');
  if (b) b.onclick = toggleTheme;
  syncThemeButton();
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
  } catch {}
};

export async function api(path, body) {
  if (!CFG.scoresUrl) throw new Error('no score server');
  const headers = {};
  const sess = getSession();
  if (sess) headers['x-pf-session'] = sess;
  if (body) headers['content-type'] = 'application/json';
  const r = await fetch(CFG.scoresUrl.replace(/\/$/, '') + path, body ? { method: 'POST', headers, body: JSON.stringify(body) } : { headers });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `server said ${r.status}`);
  return j;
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
  const list = myLeagues(mode).filter((x) => x.id !== lg.id);
  list.unshift({ id: lg.id, name: lg.name });
  writeJSON(storeKey('leagues', mode), list);
}
export const forgetLeague = (id, mode = siteMode()) => writeJSON(storeKey('leagues', mode), myLeagues(mode).filter((x) => x.id !== id));

/** Your headline Puzzlix rating, cached from the score server's last answer (the server keeps the real one). */
export const getRating = (mode = siteMode()) => readJSON(storeKey('rating', mode));
export const saveRating = (rt, mode = siteMode()) => rt && writeJSON(storeKey('rating', mode), { r: rt.r, provisional: !!rt.provisional });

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

// ---------- city ----------
export const getCity = () => {
  try {
    return localStorage.getItem('pf:city') || '';
  } catch {
    return '';
  }
};
export const setCity = (c) => {
  try {
    c ? localStorage.setItem('pf:city', c) : localStorage.removeItem('pf:city');
  } catch {}
};

// ---------- result card image (for WhatsApp and friends) ----------
const SQUARES = { '🟩': '--good', '🟨': '--near', '⬛': '--miss', '⬜': '--line', '🟥': '--bad', '🟦': '--brand', '🟪': '--brand', '🟧': '--brand-3' };

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Draws a 1080x1080 brand card: game, number, message, the emoji grid as real tiles, streak, link. Resolves to a PNG blob. */
export async function resultCard({ title, icon, accent, number, date, summary, message, rows = [], streak = 0, url, kicker }) {
  try {
    await document.fonts?.load('700 40px Fredoka');
  } catch {}
  const S = 1080;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  const css = getComputedStyle(document.documentElement);
  const v = (n, d) => css.getPropertyValue(n).trim() || d;
  const font = (w, px) => `${w} ${px}px Fredoka, ui-rounded, system-ui, sans-serif`;
  const brand = [v('--brand', '#7c5cff'), v('--brand-2', '#ff5c8a'), v('--brand-3', '#ffb938'), v('--brand-4', '#22c3a6')];
  accent = accent || brand[0];
  // background: deep ink with dots and a coloured glow
  ctx.fillStyle = '#15121f';
  ctx.fillRect(0, 0, S, S);
  const glow = ctx.createRadialGradient(S * 0.8, S * 0.1, 40, S * 0.8, S * 0.1, S * 0.8);
  glow.addColorStop(0, accent + '66');
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = '#2a2440';
  for (let x = 18; x < S; x += 36) for (let y = 18; y < S; y += 36) ctx.fillRect(x, y, 3, 3);
  // top rainbow bar
  const bar = ctx.createLinearGradient(0, 0, S, 0);
  brand.forEach((c, i) => bar.addColorStop(i / 3, c));
  ctx.fillStyle = bar;
  ctx.fillRect(0, 0, S, 16);
  // logo
  const L = (x, y, c, rot) => {
    ctx.save();
    ctx.translate(x + 22, y + 22);
    ctx.rotate(rot || 0);
    ctx.fillStyle = c;
    roundRect(ctx, -20, -20, 40, 40, 12);
    ctx.fill();
    ctx.restore();
  };
  L(70, 70, brand[0]);
  L(118, 70, brand[1]);
  L(70, 118, brand[3]);
  L(120, 120, brand[2], 0.25);
  ctx.fillStyle = '#f5f3ff';
  ctx.font = font(700, 64);
  ctx.textBaseline = 'middle';
  ctx.fillText('Puzzlix', 190, 116);
  ctx.textAlign = 'right';
  ctx.font = font(600, 36);
  ctx.fillStyle = '#a39dbd';
  if (date) ctx.fillText(prettyDate(date, { weekday: 'short', month: 'short', day: 'numeric' }), S - 70, 116);
  // title
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f5f3ff';
  ctx.font = font(700, 76);
  ctx.fillText(`${icon || ''} ${title}${number ? ` #${number}` : ''}`, S / 2, 250);
  ctx.font = font(600, 46);
  ctx.fillStyle = accent;
  ctx.fillText(kicker || message || '', S / 2, 330);
  ctx.fillStyle = '#d9d4ee';
  ctx.font = font(600, 40);
  ctx.fillText(summary || '', S / 2, 392);
  // grid
  const cells = rows.map((r) => [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(r)].map((g) => g.segment).filter((g) => g.trim()));
  const cols = Math.max(1, ...cells.map((r) => r.length));
  const area = { top: 440, h: 430, w: 820 };
  const gap = 12;
  const size = Math.min(110, (area.w - gap * (cols - 1)) / cols, (area.h - gap * (cells.length - 1)) / Math.max(1, cells.length));
  const gw = cols * size + (cols - 1) * gap;
  const gh = cells.length * size + (cells.length - 1) * gap;
  const x0 = (S - gw) / 2;
  const y0 = area.top + (area.h - gh) / 2;
  cells.forEach((r, ri) =>
    r.forEach((g, ci) => {
      const x = x0 + ci * (size + gap);
      const y = y0 + ri * (size + gap);
      const varName = SQUARES[g];
      if (varName) {
        ctx.fillStyle = varName === '--miss' ? '#3b3552' : varName === '--line' ? '#4a4463' : v(varName, '#888');
        roundRect(ctx, x, y, size, size, size * 0.22);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.12)';
        roundRect(ctx, x, y, size, size * 0.45, size * 0.22);
        ctx.fill();
      } else {
        ctx.font = `${size * 0.8}px system-ui, sans-serif`;
        ctx.fillText(g, x + size / 2, y + size / 2 + 4);
      }
    })
  );
  // footer
  ctx.font = font(700, 44);
  ctx.fillStyle = '#ffb938';
  if (streak > 1) ctx.fillText(`🔥 ${streak} day streak`, S / 2, 930);
  ctx.fillStyle = '#f5f3ff';
  ctx.font = font(600, 38);
  ctx.fillText(`Can you beat it? ${url || 'puzzlix.app'}`, S / 2, streak > 1 ? 998 : 960);
  return new Promise((res) => cv.toBlob(res, 'image/png'));
}

// ---------- your world: days played, island tiles, personality ----------
/** Every live result across solo games: [{slug, date, won, bucket, elapsedMs, hour}] */
export function allResults(mode = siteMode()) {
  const out = [];
  for (const g of GAMES)
    for (const [date, r] of Object.entries(readStore(g.slug, mode).results || {}))
      if (r?.done && /^\d{4}-/.test(date))
        out.push({ slug: g.slug, date, won: r.won !== false, bucket: r.meta?.bucket, elapsedMs: r.meta?.elapsedMs || 0, hour: r.meta?.finishedAt ? new Date(r.meta.finishedAt).getHours() : null });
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
  const res = allResults(mode);
  const days = new Set(res.map((r) => r.date)).size;
  if (days < PERSONALITY_DAYS) return { days, need: PERSONALITY_DAYS - days };
  const byGame = Object.fromEntries(GAMES.map((g) => [g.slug, g]));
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
  const m = mysteryFor(week);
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
