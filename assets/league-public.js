// The card on a league's own page that puts it on the public boards or takes it off. The server decides who may
// (server/src/public.js); older servers don't send `boards`, and then there's no card.
import * as site from './site.js';
import { missing } from './public-league.js';
import { areaHTML, areaFields, guessCountry } from './league-area.js';

const { esc } = site;
const mode = site.siteMode();

function cardHTML(b, name) {
  if (b.removed)
    return b.can ? `<h2>Public boards</h2><p class="lg-strong">The site's owner took this league off the public boards.</p>
      <p>It can't be made public again. Nothing else changes: your league works as before for its members.</p>` : '';
  if (!b.on)
    return b.can ? `<h2>Join the public boards</h2><p>See how ${esc(name)} compares with other leagues near you and worldwide. It's private now, and only you can change that.</p>
      <div class="lg-actions"><button type="button" class="pf-btn ghost" data-form>Make it public</button></div>` : '';
  const why = b.active === undefined ? '' : b.listed ? 'On the boards now.' : `Not listed yet. ${missing(b.active) || 'It shows up after its first finished day'}.`;
  return `<h2>Public league</h2><p class="lg-strong">Area: ${esc(b.area)}. ${why}</p>
    <p>Everyone can see its name, area, number of active members and score. ${b.can ? '' : "The league's creator can change this."}</p>
    ${b.can ? '<div class="lg-actions"><button type="button" class="pf-btn ghost" data-off>Make it private</button><button type="button" class="pf-btn ghost" data-form>Change area</button></div>' : ''}`;
}

function formHTML(lg) {
  const b = lg.boards;
  const named = lg.members.filter((m) => m.nick !== 'Player' && lg.name.toLowerCase().includes(m.nick.toLowerCase())).map((m) => m.nick);
  return `<h2>${b.on ? 'Change area' : 'Make it public'}</h2>
    ${areaHTML('lgp', b.on ? b : { cc: guessCountry() })}
    ${b.on ? '' : `<div class="lg-seen"><p class="lg-strong">Everyone will be able to see:</p>
      <ul><li>the league's name: <b><bdi>${esc(lg.name)}</bdi></b></li><li>the country, and the city if you pick one</li><li>how many members are active</li><li>its score, the league average</li></ul>
      ${named.length ? `<p class="lg-strong">This name includes a member's nickname (${esc(named.join(', '))}).</p>` : ''}
      <p>Members' names and the invite link stay private. You can switch it off again at any time.</p></div>`}
    <div class="lg-actions"><button type="button" class="pf-btn" data-on>${b.on ? 'Save' : 'Make it public'}</button><button type="button" class="pf-btn ghost" data-cancel>Cancel</button></div>`;
}

/** Draws into `el` (hidden when there's nothing to say). `onChange` hears of every switch, to refresh the boards below. */
export function mountPublic(el, lg, onChange) {
  let { boards } = lg;
  const say = (msg) => {
    const e = el.querySelector('.lg-error');
    e.textContent = '';
    e.textContent = msg;
  };
  const show = (html, focus) => {
    el.innerHTML = html && `${html}<div class="lg-error" role="alert"></div>`;
    if (focus) (el.querySelector(focus) || el.querySelector('button'))?.focus();
  };
  const card = (focus) => show(boards ? cardHTML(boards, lg.name) : '', focus);
  const send = async (btn, body, done) => {
    btn.disabled = true;
    try {
      const res = await site.api(`/leagues/${lg.id}/public`, { player: site.playerId(mode), date: site.today, ...body });
      const was = boards;
      boards = res.boards;
      if (was.on !== boards.on) site.track('league_public', { k: boards.on ? 'on' : 'off' });
      card('button');
      onChange(done);
    } catch (e) {
      btn.disabled = false;
      say(`${e.message}.`);
    }
  };
  el.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if ('form' in b.dataset) {
      show(formHTML({ ...lg, boards }), 'select');
      const value = areaFields('lgp', { onEnter: () => el.querySelector('[data-on]').click() });
      el.querySelector('[data-on]').onclick = async (ev) => {
        const on = ev.currentTarget;
        try {
          const area = await value();
          const was = boards.on;
          await send(on, { on: true, ...area }, was ? 'Area changed' : 'Your league is public now');
        } catch (err) {
          say(`${err.message}.`);
        }
      };
    } else if ('cancel' in b.dataset) card('[data-form]');
    else if ('off' in b.dataset) send(b, { on: false }, 'Your league is private again');
  };
  card();
}
