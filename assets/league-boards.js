// "Top leagues": public leagues near you and worldwide, at the end of the Leagues page. The rules are in public-league.js.
import * as site from './site.js';
import { avg, BEST } from './league.js';
import { missing, NEED } from './public-league.js';
import { COUNTRIES } from './countries.js';
import { areaHTML, areaFields, guessCountry } from './league-area.js';

const { esc, today } = site;
const mode = site.siteMode();
const AREA = 'pf:area'; // the area picked on this browser
const el = document.getElementById('lg-boards');
let data = null;
let tab = 'near';
let picking = false;
let asked = 0;

function picked() {
  const a = site.readJSON(AREA);
  return Object.hasOwn(COUNTRIES, a.cc || '') ? { cc: a.cc, city: typeof a.city === 'string' ? a.city : '' } : null;
}

const row = (r) => `<tr class="${r.you ? 'you' : ''}"><td class="n">${r.rank}</td><th scope="row"><bdi>${esc(r.name)}</bdi>${r.you ? ' <span class="lg-mine">your league</span>' : ''}<small>${esc(r.area)}</small></th><td>${r.active}</td><td class="pts">${avg(r.score)}</td></tr>`;
function tableHTML(b, name) {
  if (!b.top.length) return emptyHTML(name);
  return `<table class="lg-top"><caption class="lg-sr">Top leagues ${name ? `in ${esc(name)}` : 'worldwide'}</caption>
    <thead><tr><th scope="col"><span aria-hidden="true">#</span><span class="lg-sr">Rank</span></th><th scope="col">League</th><th scope="col">Active<span class="lg-sr"> members</span></th><th scope="col">Score<span class="lg-sr"> out of ${BEST * 10}</span></th></tr></thead>
    <tbody>${b.top.map(row).join('')}${b.yours.length ? `<tr class="gap" aria-hidden="true"><td colspan="4">···</td></tr>${b.yours.map(row).join('')}` : ''}</tbody></table>`;
}
function emptyHTML(name) {
  if (data.pending) return '<p>Scores are still being added up. Look again in a minute.</p>';
  const mine = site.myLeagues(mode);
  const open = new URLSearchParams(location.search).get('id');
  const add = data.waiting.length ? '' : `<div class="lg-actions">${
    !mine.length ? '<button type="button" class="pf-btn ghost" data-start>Start a league</button>'
    : open ? (document.querySelector('#lg-public [data-form]') ? '<button type="button" class="pf-btn ghost" data-add>Add your league</button>' : '')
    : mine.length === 1 ? `<a class="pf-btn ghost" href="?id=${esc(mine[0].id)}#lg-public">Add your league</a>` : '<button type="button" class="pf-btn ghost" data-list>Add one of your leagues</button>'}</div>`;
  return `<p class="lg-strong">No public leagues ${name ? `in ${esc(name)} ` : ''}yet.</p><p>A league shows up once its creator makes it public and ${NEED} members are active.</p>${add}`;
}

function nearHTML() {
  const n = data.near;
  if (picking || !n)
    return `<h3>${n ? 'Change area' : 'Where are you?'}</h3><form id="lgb-form">${areaHTML('lgb', n || {})}
      <div class="lg-actions"><button class="pf-btn">Show leagues</button>${n ? '<button type="button" class="pf-btn ghost" data-keep>Cancel</button>' : ''}</div><div class="lg-error" role="alert"></div></form>`;
  return `<div class="lg-area"><h3>Top leagues in ${esc(n.name)}</h3><span>${n.city ? `<button type="button" class="pf-link" data-country>All of ${esc(COUNTRIES[n.cc])}</button>` : ''}<button type="button" class="pf-link" data-pick>Change area</button></span></div>${tableHTML(n, n.name)}`;
}

const day = (d) => site.prettyDate(d, { month: 'short', day: 'numeric' });
const TABS = [['near', 'Near you'], ['world', 'Worldwide']];
function draw(focus) {
  const days = data.from === data.to ? day(data.from) : `${day(data.from)} to ${day(data.to)}`;
  el.innerHTML = `<h2>Top leagues</h2><p>${data.last ? 'Last week' : 'This week so far'}: ${days}</p>
    <div class="ar-tabs" role="tablist" aria-label="Top leagues">${TABS.map(([k, t]) => `<button type="button" role="tab" id="lgb-${k}" class="ar-tab ${k === tab ? 'on' : ''}" aria-selected="${k === tab}" aria-controls="lgb-panel" tabindex="${k === tab ? 0 : -1}" data-tab="${k}">${t}</button>`).join('')}</div>
    <div role="tabpanel" id="lgb-panel" aria-labelledby="lgb-${tab}">${tab === 'near' ? nearHTML() : `<h3>Top leagues worldwide</h3>${tableHTML(data.world, '')}`}</div>
    ${data.waiting.map((w) => `<p class="lg-small"><b><bdi>${esc(w.name)}</bdi></b> isn't listed yet. ${missing(w.active) || 'It shows up after its first finished day'}.</p>`).join('')}
    ${data.pending && data.world.top.length ? '<p class="lg-small">Some leagues are still being added up.</p>' : ''}
    <p class="lg-small">The score is the league average for the week, out of ${BEST * 10}. Leagues are private unless their creator makes them public.</p>`;
  if (document.getElementById('lgb-form')) {
    const value = areaFields('lgb', { onEnter: () => document.getElementById('lgb-form').requestSubmit() });
    document.getElementById('lgb-form').onsubmit = async (e) => {
      e.preventDefault();
      try {
        pick(await value());
      } catch (err) {
        el.querySelector('.lg-error').textContent = `${err.message}.`;
      }
    };
  }
  if (focus) el.querySelector(focus)?.focus();
}
function pick(area) {
  site.writeJSON(AREA, area);
  picking = false;
  load('[data-pick]');
}

/** Loads (again). On an older score server there are no boards, so nothing shows. */
export async function load(focus) {
  if (!el || !site.online()) return;
  const mine = ++asked;
  el.hidden = false;
  if (!data) el.innerHTML = '<h2>Top leagues</h2><p class="pf-loading" role="status">Loading…</p>';
  const q = new URLSearchParams({ date: today, player: site.playerId(mode) });
  const area = picked();
  if (area) q.set('cc', area.cc), area.city && q.set('city', area.city);
  else if (guessCountry()) q.set('guess', guessCountry());
  try {
    const got = await site.api(`/league-boards?${q}`);
    if (mine !== asked) return; // asked again meanwhile
    if (!got.world) return void (el.hidden = true);
    data = got;
    draw(focus);
  } catch (e) {
    if (mine !== asked) return;
    if (e.status === 404) return void (el.hidden = true);
    data = null;
    el.innerHTML = '<h2>Top leagues</h2><div></div>';
    site.loadError(el.lastChild, 'the top leagues', e, () => load());
  }
}
export const hide = () => el && (el.hidden = true);

if (el) {
  el.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.tab) (tab = d.tab), (picking = false), draw(`#lgb-${tab}`);
    else if ('pick' in d) (picking = true), draw('select');
    else if ('keep' in d) (picking = false), draw('[data-pick]');
    else if ('country' in d) pick({ cc: data.near.cc, city: '' });
    else if ('start' in d) document.getElementById('lg-name')?.focus();
    else if ('add' in d) document.querySelector('#lg-public [data-form]')?.click();
    else if ('list' in d) document.querySelector('.lg-list a')?.focus();
  };
  el.addEventListener('keydown', (e) => {
    if (!e.target.dataset?.tab || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    tab = e.key === 'Home' ? 'near' : e.key === 'End' ? 'world' : tab === 'near' ? 'world' : 'near';
    picking = false;
    draw(`#lgb-${tab}`);
  });
}
