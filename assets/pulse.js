// Puzzlix usage stats: what gets opened, played, shared and given up on, so we can decide what to build next.
// Runs on every page (site.js imports it) and sends small batches to our own score server (POST /e, server/src/pulse.js).
// The events, their meaning and the privacy rules are listed in METRICS.md. Never send names, emails, league names,
// links people typed, or anything read from another player.
//
// An event is [name, seconds since the page opened, key, value, extras]: `key` is its main breakdown (who won, which
// button), `value` its main number (seconds, usually).
const CFG = window.PF_CONFIG || {};
const KEY = 'pf:stats';
const read = (store, k) => {
  try {
    return JSON.parse(store.getItem(k)) || {};
  } catch {
    return {};
  }
};
const write = (store, k, v) => {
  try {
    store.setItem(k, JSON.stringify(v));
  } catch {
    /* storage blocked */
  }
};
const local = () => { try { return localStorage; } catch { return { getItem: () => null, setItem() {} }; } };
const session = () => { try { return sessionStorage; } catch { return { getItem: () => null, setItem() {} }; } };
const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const rid = (n = 8) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, '0')).join('');

// ---------- the page ----------
const slug = location.pathname.replace(/index\.html$/, '').split('/').filter(Boolean).pop()?.replace(/\.html$/, '') || '';
// A practice board (/<game>/?practice) counts as a page of its own, so it never adds to the game's own numbers.
const practice = new URLSearchParams(location.search).has('practice') && (CFG.games || []).some((g) => g.slug === slug && g.practice);
const game = !practice && (CFG.games || []).some((g) => g.slug === slug) ? slug : '';
export const page = document.documentElement.dataset.page || (practice ? 'practice' : game ? 'game' : slug || 'home');

// ---------- may we count, and how much? ----------
/** The browser asks not to be tracked (Global Privacy Control, Do Not Track): we count nothing. */
export const browserSaysNo = () => navigator.globalPrivacyControl === true || navigator.doNotTrack === '1';
export const optedOut = () => read(local(), KEY).off === 1;
/** Usage stats exist on this build (there is a score server and they aren't switched off in site.config.json). */
export const available = () => !!CFG.scoresUrl && CFG.stats !== false;
export const active = () => available() && !browserSaysNo() && !optedOut() && (CFG.dev || !navigator.webdriver) && page !== 'stats' && page !== 'review';
/** The switch on the privacy page. Turning it off also forgets this browser's id, so older counts can't be tied to it. */
export function setOptOut(off) {
  write(local(), KEY, off ? { off: 1 } : {});
  if (off) queue = [];
}
export const embed = new URLSearchParams(location.search).has('embed');
/** The device's time zone; '' when the browser doesn't say. */
export const timeZone = (() => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    return '';
  }
})();
/** On a European clock (EU, EEA, UK, Switzerland and neighbours). A missing time zone counts as Europe. */
export const european = !timeZone || /^(Europe\/|Arctic\/|Atlantic\/(Reykjavik|Canary|Madeira|Azores|Faroe)|Asia\/(Nicosia|Famagusta)|Africa\/Ceuta|Indian\/(Reunion|Mayotte)|America\/(Martinique|Guadeloupe|Cayenne|Marigot))/.test(timeZone);
/**
 * Europe and embeds: nothing is stored on or read from the device for stats, and each day stands alone (the server makes a
 * code for the day that can't be followed to the next). Elsewhere a random id tells new players from returning ones.
 * The server checks the country too.
 */
export const limited = embed || european;

const ID_DAYS = 390; // an id lives 13 months at most, then a new one is made
let who = null;
function identity() {
  if (limited) return {};
  if (who) return who;
  const today = day();
  let me = read(local(), KEY);
  if (!me.id || daysBetween(me.made, today) > ID_DAYS) {
    // someone who already played before stats existed isn't a new player
    const seen = (CFG.games || []).map((g) => read(local(), `pf:${g.slug}`).seen?.first).filter(Boolean).sort()[0];
    me = { id: rid(), made: today, first: me.first || seen || today, last: '', days: me.days || 0 };
  }
  if (me.last !== today) (me.days = (me.days || 0) + 1), (me.last = today);
  write(local(), KEY, me);
  let v = read(session(), 'pf:visit');
  if (!v.id || Date.now() - v.at > 30 * 60e3) v = { id: rid(6) };
  v.at = Date.now();
  write(session(), 'pf:visit', v);
  return (who = { vid: me.id, sid: v.id, age: Math.max(0, daysBetween(me.first, today)), days: me.days });
}

/** Where the visit came from: a campaign tag, another site, or one of our own shared links. */
function source() {
  const q = new URLSearchParams(location.search);
  const tag = q.get('utm_source') || q.get('ref');
  if (tag) return `tag:${[tag, q.get('utm_medium'), q.get('utm_campaign')].filter(Boolean).join('/').slice(0, 60)}`;
  let host = '';
  try {
    host = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, '') : '';
  } catch {}
  const own = host === location.hostname.replace(/^www\./, '');
  const link = q.get('gh') || q.get('vs') ? 'challenge link' : q.get('p') ? 'puzzle link' : (page === 'leagues' && q.get('id')) || (game && q.get('league')) ? 'league invite' : q.get('verify') || q.get('reset') ? 'our email' : '';
  if (own) return 'own';
  return link || (embed ? `embed:${host}` : host || 'direct');
}

const context = () => {
  const css = document.documentElement.dataset.theme;
  const c = { theme: css || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'), app: matchMedia('(display-mode: standalone)').matches ? 1 : 0 };
  if (limited) return c;
  const id = identity();
  let signed = 0;
  try {
    signed = localStorage.getItem('pf:session') ? 1 : 0;
  } catch {}
  const leagues = read(local(), 'pf:leagues');
  return { ...c, age: id.age, days: id.days, signed, leagues: Array.isArray(leagues) ? leagues.length : 0 };
};
const device = () => {
  const w = Math.min(screen.width, screen.height);
  return !matchMedia('(pointer: coarse)').matches ? 'computer' : w >= 600 ? 'tablet' : 'phone';
};

const kind = device(); // read once: a page on its way out can answer differently

// ---------- queue ----------
let queue = [];
let opened = performance.now();
let view = rid();
let part = 0;
const MAX = 40;

/** Count something. track('share', { k: 'image' }), track('finish', { k: 'won', v: 83, mistakes: 1 }) */
export function track(name, { k, v, ...rest } = {}) {
  try {
    if (!active()) return;
    const e = [name, Math.round((performance.now() - opened) / 100) / 10];
    e.push(k === undefined || k === null ? '' : String(k).slice(0, 80), Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);
    if (Object.keys(rest).length) e.push(rest);
    queue.push(e);
    if (CFG.dev) console.debug('[pf]', ...e);
    if (queue.length >= MAX) flush();
  } catch {
    /* counting must never break the game */
  }
}

export function flush() {
  if (!queue.length || !active()) return;
  const id = identity();
  const body = JSON.stringify({
    id: `${view}-${part++}`,
    day: day(),
    hour: new Date().getHours(),
    vid: id.vid,
    sid: id.sid,
    page,
    game,
    device: kind,
    lang: (navigator.language || '').slice(0, 12),
    src: source(),
    ctx: context(),
    ev: queue,
  });
  queue = [];
  const url = CFG.scoresUrl.replace(/\/$/, '') + '/e';
  try {
    // a plain string is sent as text/plain, so the browser needs no extra permission request first
    if (navigator.sendBeacon?.(url, body)) return;
  } catch {}
  fetch(url, { method: 'POST', body, keepalive: true, credentials: 'omit' }).catch(() => {});
}

// ---------- counted on every page ----------
/** A name for what was pressed: ids and data attributes we wrote ourselves, never the words on it (they can be a league's name). */
function nameOf(el) {
  if (el.dataset.m) return el.dataset.m;
  if (el.id) return el.id;
  const [k, v] = Object.entries(el.dataset)[0] || [];
  if (k) return /^[a-z0-9-]{1,20}$/i.test(v) ? `${k}:${v}` : k;
  return el.classList[0] || el.tagName.toLowerCase();
}
const placeOf = (el) => {
  const p = el.parentElement?.closest('[id], nav, header, footer');
  return p?.closest('footer') ? 'footer' : p?.id || p?.tagName.toLowerCase() || 'page';
};
function onClick(e) {
  const el = e.target.closest?.('a[href], button, summary, [role=button]');
  if (!el || el.closest('#pf-game')) return; // taps on a board are moves: the engine counts those
  if (el.tagName !== 'A') return track('click', { k: nameOf(el) });
  let u;
  try {
    u = new URL(el.href);
  } catch {
    return;
  }
  if (!/^http/.test(u.protocol)) return track('click', { k: nameOf(el) });
  if (u.hostname !== location.hostname) return track('out', { k: u.hostname });
  track('go', { k: `${placeOf(el)}: ${u.pathname.split('/').filter(Boolean).pop() || 'home'}` });
}

const clean = (s) => String(s || '').replace(/\bhttps?:\/\/\S+?([^/\s?]*)(\?\S*)?(?=[\s)]|$)/g, '$1').replace(/\S+@\S+/g, '(email)').slice(0, 80);
let errors = 0;
const oops = (msg, file, line) => ++errors <= 5 && track('error', { k: clean(`${msg}${file ? ` (${String(file).split('?')[0].split('/').slice(-2).join('/')}:${line || 0})` : ''}`) });

let lcp = 0;
let cls = 0;
let inp = 0;
let sentVitals = false;
function watch(type, fn, opts = {}) {
  try {
    new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: true, ...opts });
  } catch {
    /* this browser doesn't measure it */
  }
}

let activeFrom = document.hidden ? null : performance.now();
let lastTouch = performance.now();
let deepest = 0;
const IDLE = 60e3; // a page left open with nobody touching it stops counting after a minute
function spent() {
  if (activeFrom === null) return 0;
  const end = Math.min(performance.now(), lastTouch + IDLE);
  const s = Math.max(0, end - activeFrom) / 1000;
  activeFrom = performance.now();
  return s;
}
let owed = 0; // seconds not worth a message of their own yet
function leaving() {
  owed += spent();
  activeFrom = null;
  if (!sentVitals && lcp) {
    sentVitals = true;
    track('lcp', { k: kind, v: lcp / 1000 });
    track('cls', { k: kind, v: cls });
    if (inp) track('inp', { k: kind, v: inp / 1000 });
    track('scroll', { k: `${Math.ceil(Math.min(100, deepest * 100) / 25) * 25}%` });
  }
  if (queue.length || owed >= 5) {
    if (owed >= 1) track('time', { v: owed }), (owed = 0);
    flush();
  }
}

function boot() {
  const depth = () => (deepest = Math.max(deepest, (scrollY + innerHeight) / Math.max(1, document.documentElement.scrollHeight)));
  const touch = () => {
    const now = performance.now();
    // back after a long pause: count up to the pause, then start again
    if (now - lastTouch > IDLE && activeFrom !== null) (owed += spent()), (activeFrom = now);
    lastTouch = now;
  };
  track('view');
  depth();
  document.addEventListener('click', onClick, true);
  for (const t of ['pointerdown', 'keydown', 'scroll']) addEventListener(t, touch, { capture: true, passive: true });
  addEventListener('scroll', depth, { passive: true });
  addEventListener('error', (e) => e.message && oops(e.message, e.filename, e.lineno));
  addEventListener('unhandledrejection', (e) => oops(e.reason?.message || e.reason));
  addEventListener('appinstalled', () => track('install'));
  watch('largest-contentful-paint', (e) => (lcp = e.startTime));
  watch('layout-shift', (e) => !e.hadRecentInput && (cls += e.value));
  watch('event', (e) => e.interactionId && (inp = Math.max(inp, e.duration)), { durationThreshold: 40 });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return leaving();
    activeFrom = lastTouch = performance.now();
  });
  addEventListener('pagehide', leaving);
  // Back button: the browser shows the page it kept, which is a new view of it.
  addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    (view = rid()), (part = 0), (opened = activeFrom = lastTouch = performance.now()), (who = null);
    track('view');
  });
}
if (available()) boot();
