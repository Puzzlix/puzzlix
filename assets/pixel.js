// Meta pixel: tells Meta which pages and puzzles are opened here, to measure our Facebook and Instagram ads.
// Runs on every page (site.js imports it). Off unless `analytics.metaPixelId` is set in site.config.json. The rules it keeps
// are in METRICS.md and promised on the privacy page, so change them together:
//   - Meta's script isn't requested at all until the pixel may run, so before that nothing reaches Meta.
//   - Europe: only after "Yes, allow". Elsewhere: on unless switched off on the privacy page.
//   - Never for a browser that asks not to be tracked, in an embed, on the pages in NEVER, or when the page's address (or
//     the page of ours before it) carries anything outside SAFE: the pixel sends both addresses to Meta.
//   - Only the fields in `send` calls below. Never a name, email, username, league or id.
import { browserSaysNo, embed, european, page, timeZone } from './pulse.js';

const CFG = window.PF_CONFIG || {};
const ID = String(CFG.metaPixelId || '');
const KEY = 'pf:pixel'; // { ok: 1 } allowed, { ok: 0 } refused or switched off
const SAFE = new Set(['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'date', 'game', 'practice']);
// not-found: a mistyped address can hold anything
const NEVER = new Set(['stats', 'review', 'profile', 'leagues', 'not-found']);
// A clock that names no place (UTC, "CET", a browser hiding its time zone) could be in Europe, so it gets the question too.
const ASK = european || !/^(Africa|America|Antarctica|Asia|Atlantic|Australia|Indian|Pacific)\//.test(timeZone);

// ---------- the player's answer ----------
const storage = (() => {
  try {
    localStorage.setItem('pf:probe', '1');
    localStorage.removeItem('pf:probe');
    return localStorage;
  } catch {
    return null; // an answer couldn't be kept, so the pixel stays off
  }
})();
/** true = allowed, false = refused or switched off, null = never answered */
function answer() {
  try {
    const a = JSON.parse(storage.getItem(KEY));
    return a?.ok === 1 ? true : a?.ok === 0 ? false : null;
  } catch {
    return null;
  }
}
export { browserSaysNo };
const bare = (host) => host.replace(/^www\./, '');
const ourHost = () => {
  try {
    return !CFG.siteUrl || bare(new URL(CFG.siteUrl).hostname) === bare(location.hostname);
  } catch {
    return false;
  }
};
/** The pixel exists on this site: set up, on the real address, and this browser can remember an answer. */
export const available = () => /^\d+$/.test(ID) && !CFG.dev && ourHost() && !!storage && (!navigator.webdriver || window.PF_PIXEL_TEST === true);
export const isOn = () => answer() ?? !ASK;

const safeQuery = (search) => [...new URLSearchParams(search).keys()].every((k) => SAFE.has(k));
function safeAddresses() {
  if (!safeQuery(location.search)) return false;
  if (!document.referrer) return true;
  try {
    const from = new URL(document.referrer);
    return bare(from.hostname) !== bare(location.hostname) || safeQuery(from.search);
  } catch {
    return false;
  }
}
/** Everything but the player's answer. Checked again for each event: a page can change its own address. */
const possible = () => available() && !browserSaysNo() && !embed && !NEVER.has(page) && safeAddresses();

// ---------- Meta's script ----------
let loaded = false;
function load() {
  if (loaded || !possible() || !isOn()) return;
  loaded = true;
  const q = (window.fbq = function () {
    q.callMethod ? q.callMethod.apply(q, arguments) : q.queue.push(arguments);
  });
  window._fbq = window._fbq || q;
  Object.assign(q, { push: q, loaded: true, version: '2.0', queue: [] });
  q.disablePushState = true; // one PageView a page, also when the page changes its own address
  q('set', 'autoConfig', false, ID); // no button clicks or page details collected on Meta's own account
  q('init', ID);
  q('track', 'PageView');
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://connect.facebook.net/en_US/fbevents.js';
  document.head.append(s);
}
/** Dropped, not kept for later, unless the pixel is running right now. */
function send(name, props) {
  try {
    if (loaded && possible() && isOn()) window.fbq('trackCustom', name, props);
  } catch {
    /* must never affect a game */
  }
}
/** The engine passes on its own events; these four are the only ones Meta gets. `link`: the shared text holds a challenge link. */
export function fromGame(event, k, { game, day, link }) {
  if (event === 'start') send('puzzle_start', { game });
  else if (event === 'finish' && k === 'won') send('puzzle_solved', { game, day });
  else if (event === 'share') send('share_clicked', { game });
  else if (event === 'share_done' && link) send('challenge_link_created', { game });
}

/** What the pixel left in this browser: its two cookies, on every domain they could be set for. */
function forget() {
  const parts = location.hostname.split('.');
  const domains = ['', ...parts.map((_, i) => `; domain=.${parts.slice(i).join('.')}`)];
  for (const c of ['_fbp', '_fbc']) for (const d of domains) document.cookie = `${c}=; max-age=0; path=/${d}`;
}
export function setAnswer(ok) {
  try {
    storage.setItem(KEY, JSON.stringify({ ok: ok ? 1 : 0 }));
  } catch {
    return; // storage is full: nothing changes, so a switch never claims what it couldn't keep
  }
  update();
}

// ---------- the question (Europe) ----------
let bar = null;
function removeBar() {
  bar?.stop();
  bar?.el.remove();
  bar = null;
  document.body.classList.remove('px-asking');
  document.documentElement.style.removeProperty('--px-h');
}
function ask() {
  if (bar) return;
  const el = document.createElement('section');
  el.className = 'px-ask';
  el.id = 'pf-pixel';
  el.setAttribute('aria-label', "Question about Meta's pixel");
  el.innerHTML = `<p>May we use Meta's pixel? It tells Meta which pages and puzzles you open here, so we can see whether our ads work and show them to the right people. Puzzlix works the same either way. <a href="${new URL('../privacy.html', import.meta.url).pathname}#meta-pixel">Privacy page</a></p>
    <div class="px-row"><button type="button" class="pf-btn ghost" data-px="no">No, thanks</button><button type="button" class="pf-btn ghost" data-px="yes">Yes, allow</button></div>`;
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-px]')?.dataset.px;
    if (b) setAnswer(b === 'yes'), removeBar();
  });
  // First in the page, so the keyboard and screen readers meet it early; it never takes the focus itself.
  document.body.prepend(el);
  // It waits at the bottom of the screen where there's room under the board. Where there isn't, it moves into the page
  // right below the game and stays there, so it can't lie over a board's buttons.
  const board = document.querySelector('.pf-main, #mk-root');
  const fit = () => {
    if (!el.classList.contains('dock')) return;
    if (board && board.getBoundingClientRect().bottom + scrollY > innerHeight - el.offsetHeight - 8) {
      el.classList.remove('dock');
      document.body.classList.remove('px-asking');
      document.documentElement.style.removeProperty('--px-h');
      return board.after(el);
    }
    document.documentElement.style.setProperty('--px-h', `${el.offsetHeight}px`);
  };
  const sizes = new ResizeObserver(fit);
  bar = { el, stop: () => (sizes.disconnect(), removeEventListener('resize', fit)) };
  el.classList.add('dock');
  document.body.classList.add('px-asking');
  fit();
  sizes.observe(el);
  if (board) sizes.observe(board);
  addEventListener('resize', fit);
}

/** Brings the page in line with the answer: at the start, after a change here, and after one in another tab. */
function update() {
  if (browserSaysNo() || answer() === false) forget();
  load();
  if (possible() && ASK && answer() === null) ask();
  else if (bar) removeBar();
  dispatchEvent(new Event('pf-pixel'));
}
function boot() {
  load();
  const start = () => requestAnimationFrame(update); // the board is drawn by now, so the question knows where it fits
  document.readyState === 'complete' ? start() : addEventListener('load', start);
  addEventListener('pageshow', (e) => e.persisted && update());
  addEventListener('storage', (e) => (e.key === KEY || e.key === null) && update());
}
try {
  if (available()) boot();
} catch {
  /* must never affect a page */
}
