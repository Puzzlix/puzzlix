// Pointers on the home page: a small card names a feature further down the page, takes you there, and rings it in ink.
// At most one a day, never on a first visit before anything is played, never for a feature you already use, home page only.
// Playtests: ?tip shows the next one now, ?tip=<id> shows that one (ids below).
import * as site from './site.js';

const mode = site.siteMode();
const KEY = site.storeKey('tips', mode); // { first, last, off, seen: { id: times }, done: { id: 1 } }
const DELAY = 1400;
const LIMIT = 2; // a pointer nobody answers comes back once more, then never

const played = (slug, m = mode) => Object.keys(site.readStore(slug, m).results || {}).length > 0;
const art = (inner) => `<svg class="tip-art" viewBox="0 0 72 56" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
const each = (list, fn) => list.map((x, i) => fn(x, i)).join('');

/** In the order they're offered. `at` is the link on the home page, `ink` the words in it to ring, `used` skips it. */
const TIPS = [
  {
    id: 'mystery', at: '#hub-mystery a.hub-mystery', ink: 'b', open: 'Open the mystery',
    title: 'Daily Mystery', text: 'One seven-letter word, all week. Each day you finish a puzzle, another letter turns over.',
    art: art(each([4, 27, 50], (x, i) => `<g class="ta-flip" style="--i:${i}"><rect x="${x}" y="17" width="18" height="22" rx="2.5"/><path class="ta-q" d="M${x + 6.5} 25.5a2.6 2.6 0 1 1 3.6 2.4c-.8.4-1.1.8-1.1 1.8M${x + 9} 33v.1"/><path class="ta-a" d="${[`M${x + 5} 33l4-10.5 4 10.5M${x + 6.5} 29.5h5`, `M${x + 6} 33V22.5h6.5M${x + 6} 27.5h5M${x + 6} 33h6.5`, `M${x + 6} 22.5V33h6.5`][i]}"/></g>`)),
  },
  {
    id: 'leagues', at: '#hub-leagues a.hub-league', ink: 'b', open: 'See leagues', used: () => !site.online() || site.myLeagues(mode).length > 0,
    title: 'Play with your people', text: 'Start a league, send the link to friends or family, and see everyone on one board each day.',
    art: art(each([[8, 22], [28, 34], [48, 15]], ([x, h], i) => `<rect class="ta-rise${i === 1 ? ' hot' : ''}" style="--i:${i}" x="${x}" y="${50 - h}" width="16" height="${h}" rx="1.5"/><circle class="ta-in" style="--i:${i + 3}" cx="${x + 8}" cy="${50 - h - 7}" r="3.6"/>`)),
  },
  {
    id: 'make', at: '#hub-extras a[href="make/"]', ink: 'b', open: 'Make one',
    title: 'Make a puzzle', text: 'Set a puzzle of your own and send it to a friend as a link. They can play it straight away.',
    art: art(each([0, 1, 2, 3, 4, 5, 6, 7, 8], (n) => `<rect class="ta-in${[1, 3, 8].includes(n) ? ' hot' : ''}" style="--i:${n * 0.7}" x="${14 + (n % 3) * 15}" y="${6 + Math.floor(n / 3) * 15}" width="13" height="13" rx="2"/>`)),
  },
  {
    id: 'cities', at: '#hub-extras a[href="cities/"]', ink: 'b', open: 'Pick your city', used: () => !site.online() || !!site.getCity(),
    title: 'City vs City', text: 'Pick your city, anywhere in the world. Every puzzle you solve adds to its score for the day.',
    art: art(`<path d="M3 50h66"/>${each([[6, 18, 10], [16, 32, 10], [44, 24, 10], [54, 38, 11]], ([x, h, w], i) => `<path class="ta-rise${i > 1 ? ' hot' : ''}" style="--i:${i}" d="M${x} 50V${50 - h}h${w}V50"/>`)}`),
  },
  {
    id: 'archive', at: '.site-nav a[href="archive/"]', open: 'Open the archive', used: () => mode === 'live' && site.GAMES.some((g) => played(g.slug, 'archive')),
    title: 'Missed a day?', text: 'Every past puzzle is in the archive. Playing one there never changes your streak.',
    art: art(`<rect x="14" y="9" width="44" height="40" rx="3"/><path d="M14 19h44M25 5v8M47 5v8"/>${each([[25, 28], [36, 28], [47, 28], [25, 39], [36, 39]], ([x, y], i) => `<path class="ta-draw" pathLength="1" style="--i:${i}" d="M${x - 3.5} ${y}l2.5 3 4.5-6"/>`)}`),
  },
];

const read = () => ({ seen: {}, done: {}, ...site.readJSON(KEY) });
const save = (fn) => {
  const s = read();
  fn(s);
  site.writeJSON(KEY, s);
};
const target = (t) => document.querySelector(t.at);
const fits = (t, s) => !s.done[t.id] && (s.seen[t.id] || 0) < LIMIT && !t.used?.() && target(t);
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let now = null; // { tip, card, ink, state: 'dock' | 'move' | 'land', io }
let waiting = 0;

/** Called when the home page opens or comes back into view. Shows a pointer if today's hasn't been. */
export function offerTip() {
  const q = new URLSearchParams(location.search);
  const forced = site.CFG.dev && q.has('tip');
  const s = read();
  if (!s.first) save((x) => (x.first = site.today));
  if (now || waiting) return;
  // A new visitor's first job is today's puzzles: wait until they've finished one, or come back another day.
  const ready = !s.off && s.last !== site.today && (site.allResults(mode).length > 0 || (s.first && s.first < site.today));
  if (!forced && !ready) return;
  waiting = setTimeout(() => {
    waiting = 0;
    if (document.hidden || !document.getElementById('pf-modal').hidden) return;
    const st = read();
    const tip = (forced && TIPS.find((t) => t.id === q.get('tip') && target(t))) || TIPS.find((t) => fits(t, st)) || (forced && TIPS.find(target));
    if (!tip) return;
    if (inView(tip)) land(tip);
    else dock(tip);
  }, DELAY);
}

// ---------- the card ----------
const ARROW = '<svg class="pf-ico tip-way" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.5v15M5.5 13l6.5 6.5 6.5-6.5"/></svg>';
const live = document.createElement('p');
live.className = 'tip-sr';
live.setAttribute('aria-live', 'polite');
document.body.append(live);

function makeCard(tip, buttons) {
  const el = document.createElement('section');
  el.className = 'tip';
  el.id = 'pf-tip';
  el.setAttribute('aria-label', `Tip: ${tip.title}`);
  el.innerHTML = `${tip.art}<div class="tip-body"><b>${tip.title}</b><p>${tip.text}</p></div>
    <button class="tip-x" type="button" data-tip="close" aria-label="Close this tip">&times;</button>
    <div class="tip-row">${buttons}</div>`;
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tip]')?.dataset.tip;
    if (b === 'show') return site.track('tip_follow', { k: tip.id }), go(tip);
    if (b === 'next') return next(tip);
    if (b === 'off') return save((s) => (s.off = site.today)), site.track('tips_off', { k: tip.id }), close();
    if (b === 'close') return site.track('tip_closed', { k: tip.id }), retire(tip), close();
    if (b === 'open') return site.track('tip_open', { k: tip.id }), retire(tip), close();
  });
  return el;
}
const retire = (tip) => save((s) => (s.done[tip.id] = 1));

function shown(tip) {
  save((s) => ((s.last = site.today), (s.seen[tip.id] = (s.seen[tip.id] || 0) + 1)));
  site.track('tip_shown', { k: tip.id });
  live.textContent = `Tip: ${tip.title}. ${tip.text}`;
}

/** The feature is out of sight: the card waits at the bottom of the screen, its arrow pointing the way. */
function dock(tip, again = false) {
  const card = makeCard(tip, `<button class="pf-btn" type="button" data-tip="show">Show me ${ARROW}</button><button class="tip-quiet" type="button" data-tip="off">No more tips</button>`);
  card.classList.add('dock');
  document.body.append(card);
  now = { tip, card, state: 'dock' };
  aim();
  if (!again) shown(tip);
  // Scrolled there without pressing anything? The card meets them at the feature.
  let still;
  const meet = () => {
    if (now?.card !== card) return removeEventListener('scroll', onScroll);
    if (inView(tip)) removeEventListener('scroll', onScroll), leave(), land(tip, { again: true });
  };
  const onScroll = () => (aim(), clearTimeout(still), (still = setTimeout(meet, 160)));
  addEventListener('scroll', onScroll, { passive: true });
}
/** Which way the arrow on "Show me" points. */
function aim() {
  if (now?.state !== 'dock') return;
  const r = target(now.tip)?.getBoundingClientRect();
  if (r) now.card.classList.toggle('up', r.bottom < innerHeight / 2);
}

/** Takes the card off the way it came (it's already forgotten by then, so a new one can start). */
function leave() {
  const old = now;
  now = null;
  if (!old) return;
  for (const el of [old.card, old.ink]) {
    if (!el) continue;
    el.removeAttribute('id');
    el.inert = true;
    el.classList.add('bye');
    setTimeout(() => el.remove(), 220);
  }
}
function close() {
  if (!now) return;
  const inside = now.card.contains(document.activeElement);
  const back = target(now.tip);
  const landed = now.state === 'land';
  leave();
  live.textContent = '';
  if (inside && landed) back?.focus({ preventScroll: true });
}

// ---------- getting there ----------
const words = (tip) => {
  const el = target(tip);
  if (!el) return null;
  const r = document.createRange();
  r.selectNodeContents((tip.ink && el.querySelector(tip.ink)) || el);
  const b = r.getBoundingClientRect();
  return { left: b.left + scrollX, top: b.top + scrollY, width: b.width, height: b.height };
};
function inView(tip) {
  const w = words(tip);
  return !!w && w.top - scrollY > 8 && w.top + w.height - scrollY < innerHeight * 0.62;
}
let trip = 0;
function go(tip) {
  const w = words(tip);
  if (!w) return close();
  const id = ++trip;
  leave();
  const want = Math.max(0, w.top + w.height / 2 - innerHeight * 0.34);
  scrollTo({ top: want, behavior: calm() ? 'auto' : 'smooth' });
  // Land once the page has settled (or they took over the scrolling).
  const began = performance.now();
  let last = -1;
  let same = 0;
  (function wait() {
    if (id !== trip || now) return;
    same = Math.abs(scrollY - last) < 0.5 ? same + 1 : 0;
    last = scrollY;
    const t = performance.now() - began;
    if ((same < 6 || t < 160) && t < 2500) return void requestAnimationFrame(wait);
    if (inView(tip)) land(tip, { again: true, focus: true });
    else dock(tip, true);
  })();
}
function next(tip) {
  retire(tip);
  const s = read();
  const t = TIPS.find((x) => x.id !== tip.id && fits(x, s));
  if (!t) return close();
  shown(t);
  go(t);
}

// ---------- at the feature: a ring of ink, an arrow, and the card ----------
const NS = 'http://www.w3.org/2000/svg';
/** A loop drawn by hand: a rounded oval whose end overshoots its start. */
function loop({ left, top, width, height }) {
  const cx = left + width / 2;
  const cy = top + height / 2;
  const rx = width / 2 + 13;
  const ry = height / 2 + 5;
  const pts = [];
  for (let i = 0; i <= 72; i++) {
    const a = ((-115 + (i / 72) * 392) * Math.PI) / 180;
    const drift = 0.97 + (i / 72) * 0.07;
    const c = Math.cos(a);
    const s = Math.sin(a);
    pts.push(`${(cx + Math.sign(c) * Math.abs(c) ** 0.75 * (rx + 5 * (drift - 1) * 10)).toFixed(1)} ${(cy + Math.sign(s) * Math.abs(s) ** 0.75 * ry * drift + c * 1.2).toFixed(1)}`);
  }
  return `M${pts.join('L')}`;
}
function land(tip, { again = false, focus = false } = {}) {
  const more = TIPS.some((x) => x.id !== tip.id && fits(x, read()));
  const card = makeCard(tip, `<a class="pf-btn" data-tip="open" href="${target(tip).getAttribute('href')}">${tip.open}</a>${more ? '<button class="tip-quiet" type="button" data-tip="next">Next tip</button>' : ''}`);
  card.classList.add('land');
  const ink = document.createElementNS(NS, 'svg');
  ink.setAttribute('class', 'tip-ink');
  ink.setAttribute('aria-hidden', 'true');
  ink.innerHTML = '<path class="ring" pathLength="1"/><path class="line" pathLength="1"/><path class="head" pathLength="1"/>';
  document.body.append(ink, card);
  now = { tip, card, ink, state: 'land' };
  place();
  if (!again) shown(tip);
  else live.textContent = `${tip.title} is here.`;
  if (focus) card.querySelector('.pf-btn').focus({ preventScroll: true });
}
/** Everything is placed from where the feature is now; run again whenever the page changes size or redraws. */
function place() {
  if (now?.state !== 'land') return;
  const { tip, card, ink } = now;
  const t = words(tip);
  if (!t || !t.width) return leave();
  const W = document.documentElement.clientWidth;
  const cw = card.offsetWidth;
  const right = t.left + t.width + 15;
  const midY = t.top + t.height / 2;
  let from, to, bend;
  if (W >= 900 && !tip.at.includes('nav') && right + 84 + cw < W - 16) {
    // beside it, where there's room
    const top = Math.max(12, midY - 52);
    card.style.left = `${right + 84}px`;
    card.style.top = `${top}px`;
    card.style.transformOrigin = '0 52px';
    from = [right + 76, top + 74];
    to = [right + 9, midY + 2];
    bend = [right + 34, top + 84];
  } else {
    const left = Math.min(Math.max(16, t.left - 4), W - 16 - cw);
    const top = t.top + t.height + 60;
    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
    const x = t.left + t.width / 2;
    card.style.transformOrigin = `${x - left}px 0`;
    // up the empty space after the words and in from the side, so it doesn't cross the line under them
    to = [right + 7, midY + 1];
    from = [right + 52, top - 7];
    bend = [right + 56, midY + 4];
    if (tip.at.includes('nav')) {
      // other links sit beside this one: come from straight below instead
      const x = t.left + t.width / 2;
      to = [x + 4, t.top + t.height + 13];
      from = [x + 44, top - 7];
      bend = [x + 8, top - 12];
    }
  }
  const a = Math.atan2(to[1] - bend[1], to[0] - bend[0]);
  const barb = (d) => `${(to[0] - 10 * Math.cos(a + d)).toFixed(1)} ${(to[1] - 10 * Math.sin(a + d)).toFixed(1)}`;
  const [ring, line, head] = ink.children;
  ring.setAttribute('d', loop(t));
  line.setAttribute('d', `M${from.join(' ')}Q${bend.join(' ')} ${to.join(' ')}`);
  head.setAttribute('d', `M${barb(0.55)}L${to.join(' ')}L${barb(-0.55)}`);
}

new ResizeObserver(place).observe(document.querySelector('main.hub'));
addEventListener('resize', () => (place(), aim()));
document.fonts?.ready.then(place);
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !now || !document.getElementById('pf-modal').hidden) return;
  site.track('tip_closed', { k: now.tip.id });
  retire(now.tip);
  close();
});
// Opened a feature on their own: they know where it is.
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href]');
  const t = a && !a.closest('.tip') && TIPS.find((x) => a.matches(x.at));
  if (!t) return;
  retire(t);
  if (now?.tip === t) close();
});
