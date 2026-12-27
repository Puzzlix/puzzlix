// Public leagues on the owner's review page: take one off the boards, or put it back. The score server checks who may
// (server/src/public.js); an older one doesn't have this list, and then the section stays away.
import * as site from './site.js';

const { esc } = site;
const el = document.getElementById('rv-leagues');
const say = (t) => (document.getElementById('rv-say').textContent = t);

const card = (l) => `<article class="lg-card rv" data-n="${l.n}"><h3><bdi>${esc(l.name)}</bdi></h3>
    <p class="st-sub">${l.shown ? `${esc(l.area)}, public since ${new Date(l.since).toLocaleDateString()}` : 'Private now'}</p>
    <p class="rv-acts"><button type="button" class="pf-btn ghost" data-league="${l.removed ? 'restore' : 'remove'}" aria-label="${l.removed ? 'Allow on the boards again' : 'Take off the boards'}: ${esc(l.name)}">${l.removed ? 'Allow on the boards again' : 'Take off the boards'}</button></p></article>`;

function draw({ leagues }) {
  const on = leagues.filter((l) => !l.removed);
  const off = leagues.filter((l) => l.removed);
  el.innerHTML = `<section><h2>Public leagues</h2><p class="st-sub">Their names are shown to everyone. A league you take off can't be made public again by its creator, who is told so.</p>${on.length ? on.map(card).join('') : '<p class="st-none">No league is public.</p>'}</section>
    <section><h2>Taken off the boards</h2>${off.length ? off.map(card).join('') : '<p class="st-none">None.</p>'}</section>`;
}
export async function loadLeagues() {
  try {
    draw(await site.api('/review/leagues'));
  } catch (e) {
    if (e.status !== 404) site.loadError(el, 'the public leagues', e, loadLeagues);
  }
}
el.onclick = async (e) => {
  const b = e.target.closest('[data-league]');
  if (!b) return;
  const { league } = b.dataset;
  const box = b.closest('.rv');
  const name = box.querySelector('h3').textContent;
  b.disabled = true;
  try {
    draw(await site.api('/review/leagues', { n: Number(box.dataset.n), action: league }));
    say(`${league === 'remove' ? 'Taken off the boards' : 'Allowed on the boards again'}: ${name}`);
  } catch (err) {
    b.disabled = false;
    say(`${err.message}.`);
  }
};
