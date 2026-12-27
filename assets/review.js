// The owner's review list: signed-in players whose rated results look odd, and what to do about them. The score server
// decides who is listed and checks who may look (server/src/guard.js); nothing happens to a player until a button is pressed.
import * as site from './site.js';
import { mountSignIn } from './account.js';
import { loadLeagues } from './review-leagues.js';

const $ = (id) => document.getElementById(id);
const { esc } = site;
const titleOf = (slug) => site.ALL_GAMES.find((g) => g.slug === slug)?.title || slug;
const clock = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`);
const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;

const WHY = {
  start: 'no start was recorded (this can be a bad connection)',
  clock: 'the time claimed is longer than the real time since the start (this can be a bad connection)',
  times: "the times of the moves don't add up",
  fast: 'finished faster than hands can move',
};
/** What one result shows, in plain words. */
function what(r) {
  const out = [];
  if (r.why) out.push(`Not rated: ${WHY[r.why] || r.why}`);
  if (r.fast) out.push(`Took ${clock(r.seconds)} where ${clock(r.usual)} is usual`);
  if (r.even) out.push('Almost exactly the same pause before every move');
  if (r.away) out.push(`Claimed ${clock(r.seconds)}, but finished ${clock(r.real)} after starting`);
  return out.join('. ');
}
const signed = (d) => (d > 0 ? `+${d}` : d < 0 ? `−${-d}` : '0');
/** The rating part of one result: the points it gave, and a button to take them out or put them back. */
function ratingCell(r, name) {
  if (!r.removed && r.delta === null) return '';
  const of = esc(`${titleOf(r.game)}, ${site.prettyDate(r.date)}, ${name || 'player without a username'}`);
  const act = r.removed ? 'restore' : 'remove';
  return `<div class="rv-pts"><span>${r.removed ? `Removed: ${signed(r.delta)} points taken back` : `${signed(r.delta)} points`}</span><button type="button" class="pf-link rv-one" data-act="${act}" data-game="${esc(r.game)}" data-date="${esc(r.date)}" aria-label="${r.removed ? 'Put back' : 'Remove from ratings'}: ${of}">${r.removed ? 'Put back' : 'Remove from ratings'}</button></div>`;
}
/** Why a player is on the list. */
function reasons(c) {
  const out = [];
  if (c.bad) out.push(`${many(c.bad, 'result', 'results')} that couldn't have happened as claimed`);
  if (c.fast) out.push(`${many(c.fast, 'solve', 'solves')} at least 3 times faster than usual`);
  if (c.even) out.push(`${many(c.even, 'game', 'games')} with very even pauses between moves`);
  if (c.away) out.push(`${many(c.away, 'game', 'games')} where the real time was much longer than the claimed time (often just a break)`);
  return out;
}

const ACTS = {
  open: [['hide', 'Hide from leaderboard'], ['fine', 'Mark as fine']],
  hidden: [['back', 'Put back'], ['fine', 'Mark as fine']],
  fine: [['back', 'Undo: list again']],
};
const DONE = { hide: 'Hidden from the leaderboard', back: 'Put back', fine: 'Marked as fine', remove: 'Removed from ratings', restore: 'Put back into ratings' };
const person = (p, group) => {
  const name = p.name ? `<a href="../profile/?u=${encodeURIComponent(p.name)}">${esc(p.name)}</a>` : `No username yet <small>(${esc(p.account.slice(0, 6))})</small>`;
  const list = reasons(p.counts);
  return `<article class="lg-card rv" data-account="${esc(p.account)}"><h3>${name}</h3>
    ${p.since ? `<p class="st-sub">${group === 'hidden' ? 'Hidden' : 'Marked as fine'} on ${new Date(p.since).toLocaleDateString()}</p>` : ''}
    ${list.length ? `<ul>${list.map((x) => `<li>${x}</li>`).join('')}</ul><p class="st-sub">Out of ${many(p.games, 'rated game', 'rated games')}.</p>` : ''}
    ${p.results.length ? `<details><summary><b>Games and dates</b></summary><div class="st-scroll"><table><tr><th>Date</th><th class="l">Game</th><th class="l">What we saw</th></tr>${p.results
      .map((r) => `<tr><td>${site.prettyDate(r.date)}</td><td class="l">${esc(titleOf(r.game))}</td><td class="l wrap">${esc(what(r))}${ratingCell(r, p.name)}</td></tr>`).join('')}</table></div></details>` : ''}
    <p class="rv-acts">${ACTS[group].map(([a, t], i) => `<button type="button" class="pf-btn ${i || group !== 'open' ? 'ghost' : ''}" data-act="${a}" aria-label="${t}: ${esc(p.name || 'player without a username')}">${t}</button>`).join('')}</p></article>`;
};
const section = (h, sub, people, group, none) => `<section><h2>${h}</h2><p class="st-sub">${sub}</p>${people.length ? people.map((p) => person(p, group)).join('') : `<p class="st-none">${none}</p>`}</section>`;

const removedList = (rows) => rows.length
  ? `<div class="lg-card rv st-scroll"><table><tr><th>Date</th><th class="l">Game</th><th class="l">Player</th></tr>${rows.map((r) => `<tr class="rv" data-account="${esc(r.account)}"><td>${site.prettyDate(r.date)}</td><td class="l">${esc(titleOf(r.game))}</td><td class="l wrap">${esc(r.name || 'No username yet')}${ratingCell({ ...r, removed: true }, r.name)}</td></tr>`).join('')}</table></div>`
  : '<p class="st-none">No results are removed.</p>';
const LOG = { hide: 'Hid', back: 'Put back', fine: 'Marked as fine:', remove: 'Removed a result of', restore: 'Put back a result of' };
const logList = (rows) => (rows.length
  ? `<details class="lg-card rv"><summary><b>What was done here</b></summary><ul>${rows.map((x) => `<li>${new Date(x.at).toLocaleString()}: ${LOG[x.action] || esc(x.action)} ${esc(x.name || 'a player without a username')}${x.game ? ` (${esc(titleOf(x.game))}, ${site.prettyDate(x.date)})` : ''}${x.by ? `, by ${esc(x.by)}` : ''}</li>`).join('')}</ul></details>`
  : '');

function draw(d) {
  $('rv-note').hidden = true;
  $('rv-sign').hidden = true;
  $('rv').innerHTML =
    section('To review', `Signed-in players with repeated odd results in the last ${d.days} days. These are hints, not proof. Nothing happens until you choose.`, d.open, 'open', 'Nobody right now.') +
    section('Hidden', "Off the leaderboard, and their results don't affect other players or count in league averages. They can still play and see their own rating.", d.hidden, 'hidden', 'Nobody is hidden.') +
    section('Marked as fine', 'Back on the list only if newer results look odd.', d.fine, 'fine', 'Nobody yet.') +
    `<section><h2>Removed results</h2><p class="st-sub">Taken out of the player's ratings and the puzzle's, out of the results others are graded against, and out of league averages and the public league boards. Days older than about 3 days already have their final league score and keep it. Streaks, stats and a league's own points and weekly winner stay as they were. Putting one back undoes it.</p>${removedList(d.removed || [])}</section>${logList(d.log || [])}`;
}

async function load() {
  const note = $('rv-note');
  try {
    draw(await site.api('/review'));
    loadLeagues();
  } catch (e) {
    $('rv').innerHTML = '';
    note.hidden = false;
    if (e.status === 401) {
      note.textContent = "Sign in with the site owner's account to see this page.";
      $('rv-sign').hidden = false;
      return mountSignIn($('rv-sign'), (acc) => acc && load());
    }
    note.textContent = e.message + '.';
  }
}

$('rv').onclick = async (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const { act, game, date } = b.dataset;
  b.disabled = true;
  try {
    const name = game ? b.getAttribute('aria-label').split(': ')[1] : b.closest('.rv').querySelector('h3').textContent;
    const open = [...document.querySelectorAll('#rv details[open]')].map((x) => x.closest('[data-account]')?.dataset.account);
    draw(await site.api('/review', { account: b.closest('[data-account]').dataset.account, action: act, game, date }));
    for (const x of document.querySelectorAll('#rv details')) if (open.includes(x.closest('[data-account]')?.dataset.account)) x.open = true;
    $('rv-say').textContent = `${DONE[act]}: ${name}`;
  } catch (err) {
    b.disabled = false;
    $('rv-say').textContent = err.message + '.';
  }
};
site.setupTheme();
if (!site.online()) $('rv-note').textContent = 'This page needs the score server.';
else load();
