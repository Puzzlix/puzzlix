// Puzzlix archive: every past day of every game, with what the player got.
import * as site from './site.js';
import { addDays } from './dates.js';

const $ = (id) => document.getElementById(id);
const mode = site.siteMode();
const { GAMES, today } = site;
const params = new URLSearchParams(location.search);
let current = GAMES.find((g) => g.slug === params.get('game')) || GAMES[0];

function render() {
  if (!current) return ($('ar-grid').innerHTML = '<p class="pf-empty">No games yet.</p>');
  document.documentElement.style.setProperty('--accent', current.accent);
  $('ar-tabs').innerHTML = GAMES.map(
    (g) => `<button class="ar-tab ${g === current ? 'on' : ''}" data-g="${g.slug}" style="--accent:${g.accent}">${g.icon} ${g.title}</button>`
  ).join('');
  const days = [];
  for (let d = today; d >= current.first; d = addDays(d, -1)) days.push(d);
  $('ar-grid').innerHTML = days
    .map((d) => {
      const r = site.resultFor(current.slug, d, mode);
      const mark = r?.done ? (r.won === false ? '❌' : '✅') : r ? '⏳' : '';
      const href = d === today ? `../${current.slug}/` : `../${current.slug}/?date=${d}`;
      return `<a class="ar-day ${r?.done && r.won !== false ? 'won' : ''}" href="${href}"><b>#${site.puzzleNumber(current, d)}</b><small>${
        d === today ? 'Today' : site.prettyDate(d, { month: 'short', day: 'numeric' })
      }</small><i>${mark || '▶️'}</i></a>`;
    })
    .join('');
}

$('ar-tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-g]');
  if (!b) return;
  current = GAMES.find((g) => g.slug === b.dataset.g);
  history.replaceState(null, '', `?game=${current.slug}`);
  render();
});
site.setupTheme();
render();
addEventListener('pageshow', (e) => e.persisted && render());
