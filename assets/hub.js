// Puzzlix hub: today's games, what you've played, streak, Daily Trio progress and badges.
import * as site from './site.js';
import { tierOf, fmtRating } from './rating.js';
import { localDateStr } from './dates.js';

const $ = (id) => document.getElementById(id);
const mode = site.siteMode();
const { GAMES, today } = site;

/** "⭐⭐⭐ 6 taps (par 6) · 1:02" -> "⭐⭐⭐", "3/6" -> "3/6": short enough for the card button. */
function short(summary = '') {
  const s = summary.split(' · ')[0];
  return s.length > 8 ? s.split(' ')[0] : s;
}

function card(g) {
  const r = site.readStore(g.slug, mode).results?.[today];
  const cls = r?.done ? (r.won === false ? 'lost' : 'done') : r ? 'going' : '';
  const cta = r?.done ? (r.won === false ? `❌ ${short(r.summary) || 'Tomorrow!'}` : `✅ ${short(r.summary) || 'Solved'}`) : r ? 'Resume' : 'Play';
  return `<a class="g-card ${cls}" href="${g.slug}/" style="--accent:${g.accent}">
    <span class="g-icon">${g.icon}</span>
    <span class="g-body"><b>${g.title}</b><small>#${site.puzzleNumber(g, today)} · ${g.tagline.split(/(?<=\.) /)[0]}</small>${
      players[g.slug] ? `<span class="g-players">👥 ${players[g.slug].toLocaleString()} played today</span>` : ''
    }</span>
    <span class="g-cta">${cta}</span></a>`;
}

function render() {
  const done = site.doneOn(today, mode).length;
  const n = GAMES.length;
  const streak = site.siteStreak(mode);
  const rt = site.getRating(mode);
  // Difficulty follows the week: Mon/Tue easy, Wed/Thu medium, Fri/Sat hard, Sun expert.
  const hour = new Date().getHours();
  const hi = hour < 5 ? 'Up late?' : hour < 12 ? 'Good morning!' : hour < 18 ? 'Good afternoon!' : 'Good evening!';
  const line =
    done === n
      ? `<b>All done for today 🏆</b> Come back tomorrow to keep your streak.`
      : done
        ? `<b>${hi}</b> ${n - done} more to finish today's ${site.TRIO_NAME}.`
        : streak
          ? `<b>${hi}</b> Keep your ${streak}-day streak alive 🔥`
          : `<b>${hi}</b> ${n} fresh puzzles, a few minutes each.`;
  $('hub-hello').innerHTML = `${line}${CFG_DEV ? ' <span class="pf-preview-tag">playtest</span>' : ''}`;
  // Where today sits in the weekly ramp. Worded without Easy/Medium/Hard: those words are the per-game headings below.
  const RAMP = [
    'the week\'s biggest boards, take your time',
    'a gentle start to the week',
    'still warming up, the lightest boards of the week',
    'mid-week boards, a step up from Monday',
    'mid-week boards, a step up from Monday',
    'tougher boards for the weekend',
    'tougher boards for the weekend',
  ];
  const dow = new Date(today + 'T12:00Z').getUTCDay();
  $('hub-day').innerHTML = `📅 <b>${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][dow]}</b>: ${RAMP[dow]}`;
  $('hub-progress').innerHTML = `
    <div class="hub-stats">
      <div class="hub-stat fire"><b>${streak}${streak ? '🔥' : ''}</b><span>Day streak</span></div>
      <div class="hub-stat"><b>${done}/${n}</b><span>Today</span></div>
      ${site.online()
        ? rt.r
          ? `<a class="hub-stat rating" href="profile/" style="--tier:${tierOf(rt.r).color}"><b>${fmtRating(rt.r, rt.provisional ? 999 : 0)}</b><span>${tierOf(rt.r).name}${rank ? ` · #${rank}` : ''}</span></a>`
          : `<a class="hub-stat" href="leaderboard/"><b>${fmtRating(1000)}</b><span>Your rating starts here</span></a>`
        : `<div class="hub-stat"><b>${site.badgeStatus(mode).filter((b) => b.unlocked).length}</b><span>Badges</span></div>`}
    </div>
    <div class="hub-progress"><i style="width:${n ? (100 * done) / n : 0}%"></i></div>
    <div class="hub-progress-label"><span><b>${site.TRIO_NAME}</b> · finish all ${n} for a bonus badge</span><span>${done === n ? '🏆' : `${done}/${n}`}</span></div>`;
  // Games grouped by how demanding they are (rules.level), easiest first.
  const LEVELS = { easy: '🟢 Easy', medium: '🟡 Medium', hard: '🔴 Hard' };
  $('hub-cards').innerHTML = Object.entries(LEVELS)
    .map(([lv, label]) => [label, GAMES.filter((g) => (g.level || 'medium') === lv)])
    .filter(([, gs]) => gs.length)
    .map(([label, gs]) => `<h2 class="hub-h hub-level"><span>${label}</span></h2>${gs.map(card).join('')}`)
    .join('');
  $('hub-extras').innerHTML = `<h2 class="hub-h"><span>More ways to play</span></h2><div class="hub-tiles">
    ${site.TOGETHER.map((g) => {
      const r = site.readStore(g.slug, mode).results?.[today];
      return `<a class="hub-tile" href="${g.slug}/" style="--accent:${g.accent}"><span>${g.icon}</span><b>${g.title}</b><small>${r?.done ? '✅ done today' : 'Play with a friend'}</small></a>`;
    }).join('')}
    <a class="hub-tile" href="mystery/" style="--accent:#ff5c8a"><span>🕵️</span><b>Daily Mystery</b><small>${site.mysteryProgress(mode)}</small></a>
    <a class="hub-tile" href="make/" style="--accent:#22c3a6"><span>🛠️</span><b>Make a puzzle</b><small>Send one to a friend</small></a>
    ${site.online() ? `<a class="hub-tile" href="cities/" style="--accent:#ffb938"><span>🏙️</span><b>City vs City</b><small>${site.getCity() ? `Playing for ${site.esc(site.getCity())}` : 'Pick your city'}</small></a>` : ''}
    <a class="hub-tile" href="embed/" style="--accent:#7c5cff"><span>🧩</span><b>Embed</b><small>Put Puzzlix on your site</small></a>
  </div>`;
  const isl = site.islandDays(mode);
  const pers = site.personality(mode);
  $('hub-world').innerHTML = `<h2 class="hub-h"><span>Your world</span><a href="island/">Open →</a></h2>
    <a class="hub-island" href="island/"><div class="hub-island-top"><span>🏝️ Your island</span><small>${isl.filter((d) => d.n).length} days of land</small></div>
    ${site.islandHTML(isl.length ? isl : [{ date: today, n: 0, item: '🏗️' }], { last: 28 })}
    <div class="hub-island-top" style="margin-top:10px"><span>${pers.need ? '🔒 Puzzle personality' : `${pers.icon} ${pers.name}`}</span><small>${pers.need ? `unlocks in ${pers.need} day${pers.need > 1 ? 's' : ''}` : 'your type'}</small></div></a>`;
  const lg = leaguesHTML();
  $('hub-leagues').innerHTML = lg ? `<h2 class="hub-h"><span>Leagues</span><a href="leagues/">All →</a></h2>${lg}` : '';
}

const CFG_DEV = !!site.CFG.dev;
let players = {};
let rank = null;

async function loadRank() {
  if (!site.online()) return;
  try {
    const lb = await site.api(`/leaderboard?game=all&player=${site.playerId(mode)}`);
    rank = lb.you?.rank || null;
    if (lb.you) site.saveRating(lb.you, mode);
    render();
  } catch {}
}

function leaguesHTML() {
  if (!site.online()) return '';
  const mine = site.myLeagues(mode);
  if (!mine.length)
    return `<a class="hub-league" href="leagues/"><span>👥</span><div><b>Play with your people</b><small>Start a league, share it in your WhatsApp group. No signup.</small></div></a>`;
  return mine
    .slice(0, 3)
    .map((l) => `<a class="hub-league" href="leagues/?id=${l.id}"><span>🏆</span><div><b>${site.esc(l.name)}</b><small>See today's board →</small></div></a>`)
    .join('');
}

async function loadPlayers() {
  if (!site.online()) return;
  try {
    players = (await site.api(`/today?date=${today}`)).games || {};
    render();
  } catch {
    /* server down: cards just skip the count */
  }
}
function openModal(html) {
  $('pf-modal-body').innerHTML = html;
  $('pf-modal').hidden = false;
}
$('pf-modal-close').onclick = () => ($('pf-modal').hidden = true);
$('pf-modal').addEventListener('click', (e) => e.target.id === 'pf-modal' && ($('pf-modal').hidden = true));
document.addEventListener('keydown', (e) => e.key === 'Escape' && ($('pf-modal').hidden = true));
$('hub-badges').onclick = () =>
  openModal(`<h2>🏅 Badges</h2><p class="pf-note">Earn them by solving, keeping streaks and finishing the ${site.TRIO_NAME}.</p>${site.badgesHTML(mode)}`);

site.setupTheme();
render();
loadPlayers();
loadRank();
document.querySelectorAll('[data-pf-countdown]').forEach((c) => (c.textContent = site.nextCountdown()));
site.tickCountdowns();
// Coming back to the tab (after playing in another) refreshes the marks; a new day reloads.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (site.today !== localDateStr()) location.reload();
  else render(), loadPlayers();
});
addEventListener('pageshow', (e) => e.persisted && render());
