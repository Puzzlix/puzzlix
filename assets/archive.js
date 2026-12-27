// Puzzlix archive: every past day of every game, with what the player got.
import * as site from './site.js';
import { glyph } from './glyphs.js';
import { addDays, diffDays } from './dates.js';

const LEVELS = { e: 'Easy', m: 'Medium', h: 'Hard', x: 'Expert' };

const $ = (id) => document.getElementById(id);
const mode = site.siteMode();
const { GAMES, today } = site;
const params = new URLSearchParams(location.search);
// two-player games aren't among the tabs, but their own page links here: their tab shows while they're open
let current = site.ALL_GAMES.find((g) => g.slug === params.get('game')) || site.leadOrder(GAMES)[0];
const TABS = GAMES.includes(current) || !current ? GAMES : [current, ...GAMES];

function render() {
  if (!current) return ($('ar-grid').innerHTML = '<p class="pf-empty">No games yet.</p>');
  document.documentElement.style.setProperty('--accent', current.accent);
  $('ar-tabs').innerHTML = TABS.map(
    (g) => `<button class="ar-tab ${g === current ? 'on' : ''}" data-g="${g.slug}" style="--accent:${g.accent}">${glyph(g, 'ar-glyph')} ${g.title}</button>`
  ).join('');
  const days = [];
  for (let d = today; d >= current.first; d = addDays(d, -1)) days.push(d);
  $('ar-grid').innerHTML = days
    .map((d) => {
      const r = site.resultFor(current.slug, d, mode);
      const state = r?.walked ? 'walked' : r?.done ? (r.won === false ? 'missed' : 'won') : r ? 'started' : 'new';
      const label = { won: 'Solved', walked: 'Walked through', missed: 'Missed', started: 'In progress', new: 'Not played' }[state];
      const lvl = LEVELS[(window.PF_TIERS?.[current.slug] || '')[diffDays(current.first, d)]] || '';
      const href = d === today ? `../${current.slug}/` : `../${current.slug}/?date=${d}`;
      const when = d === today ? 'Today' : site.prettyDate(d, { weekday: 'short', month: 'short', day: 'numeric' });
      return `<a class="ar-day ${state}" href="${href}" aria-label="${current.title} #${site.puzzleNumber(current, d)}, ${when}${lvl ? `, ${lvl}` : ''}, ${label}">`
        + `<b>#${site.puzzleNumber(current, d)}</b><small>${when}</small>`
        + (lvl ? `<em class="ar-lvl l-${lvl.toLowerCase()}">${lvl}</em>` : '')
        + `<i>${label}</i></a>`;
    })
    .join('');
}

$('ar-tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-g]');
  if (!b) return;
  current = TABS.find((g) => g.slug === b.dataset.g);
  site.track('archive_game', { k: current.slug });
  history.replaceState(null, '', `?game=${current.slug}`);
  render();
});
site.setupTheme();
render();
addEventListener('pageshow', (e) => e.persisted && render());
