// Puzzlix hub: a first game for new visitors, today's games, what you've played, the streak and the Daily Mystery.
import * as site from './site.js';
import { glyph } from './glyphs.js';
import { tierOf, fmtRating, fmtChange } from './rating.js';
import { localDateStr, addDays } from './dates.js';
import { isLater, loadDay } from './days.js';
import { offerTip } from './tips.js';
import { weekStart, isFinalDay, gapLine, winnerLine, avg, seenAndSaid, BEST } from './league.js';
import { leftHTML, tickLeft, clockTime } from './league-cards.js';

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
  const cta = r?.walked ? 'Walked through' : r?.done ? (r.won === false ? `Missed${short(r.summary) ? ' · ' + short(r.summary) : ''}` : `Solved${short(r.summary) ? ' · ' + short(r.summary) : ''}`) : r ? 'Resume' : 'Play';
  return `<a class="g-card ${cls}" href="${g.slug}/" style="--accent:${g.accent}">
    <span class="g-icon" aria-hidden="true">${glyph(g)}</span>
    <span class="g-body"><b>${g.title}</b><small>${g.tagline.split(/(?<=\.) /)[0]}</small>${
      players[g.slug] ? `<span class="g-players">${players[g.slug].toLocaleString()} played today</span>` : ''
    }</span>
    <span class="g-cta">${cta}</span></a>`;
}

/**
 * A new visitor's first game: one big card above everything else. On a day when its board is hard or expert, an easy
 * practice board comes first (site.practiceState), with a way straight to today's; once that's finished, today's board does.
 */
function firstCard(words, g) {
  const going = site.readStore(g.slug, mode).results?.[today];
  const board = site.boardToday(g, today);
  const pr = site.practiceState(g.slug);
  const learn = pr && board.tough && !pr.done && !going;
  let line = g.tagline;
  let to = `<a class="pf-btn" href="${g.slug}/">${going ? 'Resume' : 'Play'} ${g.title}</a>`;
  let alt = '';
  if (learn) {
    line = 'An easy practice board to learn the game.';
    to = `<a class="pf-btn" href="${g.slug}/?practice">${pr.going ? 'Resume' : 'Play'} the practice board</a>`;
    alt = `<a class="hub-first-alt" href="${g.slug}/">Go straight to today's board (${board.label.toLowerCase()})</a>`;
  } else if (pr && board.tough) line = `${board.label} board today. ${g.tagline.split(/(?<=\.) /)[0]}`;
  if (!learn && !going && pr?.done && board.tough) words = 'Up next';
  if (!learn && pr?.going) alt = `<a class="hub-first-alt" href="${g.slug}/?practice">Finish your practice board</a>`;
  else if (!learn && pr?.done && board.tough) alt = `<a class="hub-first-alt" href="${g.slug}/?practice=new">Another practice board</a>`;
  return `<section class="hub-first" style="--accent:${g.accent}" aria-labelledby="hub-first-h"><span class="g-icon" aria-hidden="true">${glyph(g)}</span>
    <div><p>${words}</p><h2 id="hub-first-h">${g.title}</h2><p class="hub-first-line">${line}</p></div>
    ${to}${alt}</section>`;
}

function render() {
  const done = site.doneOn(today, mode).length;
  const n = GAMES.length;
  const s = site.streakInfo(mode);
  const streak = s.n;
  const rt = site.getRating(mode);
  const fun = site.playStyle() === 'fun';
  // Difficulty follows the week: Mon/Tue easy, Wed/Thu medium, Fri/Sat hard, Sun expert.
  const hour = new Date().getHours();
  const hi = hour < 5 ? 'Up late?' : hour < 12 ? 'Good morning.' : hour < 18 ? 'Good afternoon.' : 'Good evening.';
  const solved = site.solvedOn(today, mode).length;
  const left = site.GOAL - solved;
  const bonus = left <= 0 && n > site.GOAL; // the goal is reached: the rest of the games are the bonus
  const days = `${streak}-day streak`;
  let line; // the one thing to know now
  let pick = null; // [words above it, the game to suggest]
  const suggest = (words, want) => {
    const g = site.suggestGame({ want }, mode);
    pick = g && [words, g];
  };
  const fresh = site.isNewPlayer(mode);
  if (fresh) {
    line = `<b>Welcome.</b> ${n} short puzzles, new every day.`;
    pick = ['Start here', site.firstGame(mode)];
  } else if (s.lostToday) {
    line = streak
      ? `<b>Your ${days} still needs a solve today.</b> Only a solved puzzle counts.`
      : `<b>Today still needs a solve.</b> Only a solved puzzle starts a streak.`;
    suggest(streak ? 'An easy one to keep it going' : 'An easy one to try next', 'next');
  } else if (!s.doneToday && !streak && s.best) {
    line = `<b>Welcome back.</b> ${s.best > 1 ? `Your best streak is ${s.best} days. Start a new one today.` : 'Start a new streak today.'}`;
    suggest('Pick up where you left off', 'favourite');
  } else if (!s.doneToday && streak) {
    line = s.coveredYesterday
      ? `<b>Your streak saver covered yesterday.</b> Solve any puzzle today to keep your ${days}.`
      : `<b>${hi}</b> Keep your ${days} alive.`;
    suggest('Start with this one', 'next');
  } else if (done === n) line = `<b>All ${n} done for today.</b> Come back tomorrow to keep your streak.`;
  else if (s.doneToday && left <= 0) line = `<b>${n > site.GOAL ? "That's your daily goal." : 'All done for today.'}</b> Come back tomorrow to keep your ${days}.`;
  else if (s.doneToday) {
    line = `<b>${hi}</b> ${solved ? `${left} more ${left === 1 ? 'solve reaches' : 'solves reach'} today's goal.` : `Solve ${site.GOAL} to reach today's goal.`}`;
    suggest('Up next', 'next');
  }
  else line = `<b>${hi}</b> ${n} fresh puzzles, a few minutes each.`;
  // which day was saved, and when the next one is ready, for as long as yesterday is the saved day
  if (s.coveredYesterday) line += `<small class="hub-saver">${s.doneToday ? 'Your streak saver covered yesterday. ' : ''}${site.saverLine(s)}</small>`;
  $('hub-pick').innerHTML = !pick ? '' : fresh ? firstCard(...pick) : `<div class="hub-pick"><p>${pick[0]}</p>${card(pick[1])}</div>`;
  $('hub-hello').innerHTML = line;
  // Where today sits in the weekly ramp. Worded without Easy/Medium/Hard: those words are the per-game headings below.
  const RAMP = [
    'the week\'s biggest boards, take your time',
    'a gentle start to the week',
    'still warming up: every game is on its lightest board of the week',
    'mid-week boards, a step up from Monday',
    'mid-week boards, a step up from Monday',
    'tougher boards for the weekend',
    'tougher boards for the weekend',
  ];
  const dow = new Date(today + 'T12:00Z').getUTCDay();
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const [, mm, dd] = today.split('-').map(Number);
  $('hub-date').innerHTML = `${DAYS[dow]} <span>${dd} ${MONTHS[mm - 1]}</span>`;
  $('hub-day').innerHTML = `${RAMP[dow][0].toUpperCase() + RAMP[dow].slice(1)}.<span class="hub-count">New set in <span class="pf-countdown-big" data-pf-countdown>${site.nextCountdown()}</span></span>`;
  $('hub-progress').innerHTML = `
    <div class="hub-stats">
      <div class="hub-stat fire">${streak || !s.best ? `<b>${streak}</b><span>Day streak</span>` : `<b>${s.best}</b><span>Best streak</span>`}</div>
      <div class="hub-stat"><b>${bonus ? `${done}/${n}` : `${Math.min(solved, site.GOAL)}/${site.GOAL}`}</b><span>${bonus ? site.TRIO_NAME : 'Solved today'}</span></div>
      ${site.online() && fun
        ? `<a class="hub-stat" href="profile/"><b>${site.allResults(mode).filter((r) => r.won).length}</b><span>Puzzles solved</span></a>`
        : site.online()
        ? rt.r
          ? `<a class="hub-stat rating" href="profile/" style="--tier:${tierOf(rt.r).color}"><b>${fmtRating(rt.r, rt.provisional ? 999 : 0)}</b><span>${site.ratingToday(rt) ? `<em class="${site.ratingToday(rt) > 0 ? 'up' : 'down'}">${fmtChange(site.ratingToday(rt))} today</em> · ` : ''}${tierOf(rt.r).name}${rank && site.shows('leaderboard') ? ` · #${rank}` : ''}</span></a>${site.verifiedHTML(rt.verified, { cls: 'hub-ver' })}`
          : `<a class="hub-stat" href="profile/" title="Everyone starts at 1,000. Finish today's puzzles and it moves up or down with how you do against each puzzle."><b>${fmtRating(1000)}</b><span>Starting rating</span></a>`
        : `<div class="hub-stat"><b>${site.allResults(mode).filter((r) => r.won).length}</b><span>Puzzles solved</span></div>`}
    </div>
    <div class="hub-progress"><i style="width:${bonus ? (100 * done) / n : site.GOAL ? (100 * Math.min(solved, site.GOAL)) / site.GOAL : 0}%"></i></div>
    <div class="hub-progress-label">${bonus
      ? `<span><b>${site.TRIO_NAME}</b> · goal reached. Bonus: finish all ${n}</span><span>${done}/${n}</span>`
      : `<span><b>Daily goal</b> · solve any ${site.GOAL}</span><span>${Math.min(solved, site.GOAL)}/${site.GOAL}</span>`}</div>
    ${saveNudge(streak)}`;
  // Games grouped by how demanding they are (rules.level), easiest first. Within a level: the ones still to play first, familiar
  // games after the others. A new visitor's first game is above, so it isn't repeated here.
  const doneToday = (g) => (site.readStore(g.slug, mode).results?.[today]?.done ? 1 : 0);
  const listed = site.leadOrder(GAMES).filter((g) => !(fresh && g.slug === pick?.[1]?.slug)).sort((a, b) => doneToday(a) - doneToday(b));
  const LEVELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
  $('hub-cards').innerHTML = Object.entries(LEVELS)
    .map(([lv, label]) => [lv, label, listed.filter((g) => (g.level || 'medium') === lv)])
    .filter(([, , gs]) => gs.length)
    .map(([lv, label, gs]) => `<section class="hub-level-col"><h2 class="hub-h hub-level lv-${lv}"><i aria-hidden="true"><em></em></i><span>${label}</span></h2><div class="g-list">${gs.map(card).join('')}</div></section>`)
    .join('');
  const my = site.mysteryState(mode);
  $('hub-mystery').innerHTML = !my ? '' : `<h2 class="hub-h"><span>Daily Mystery</span><a href="mystery/">Open →</a></h2>
    <a class="hub-mystery" href="mystery/"><span class="hub-letters" aria-hidden="true">${my.days.map((d, i) => { const l = my.word ? my.word[i] : d.letter; return `<i class="${l ? 'on' : d.state}">${l || (d.state === 'today' ? '?' : '')}</i>`; }).join('')}</span>
    <b>${my.solved ? 'Solved this week' : `${my.days.filter((d) => d.letter).length} of 7 letters found`}</b>
    <small>${my.solved ? 'A new word starts on Monday.' : my.days.find((d) => d.date === today)?.letter ? "Today's letter is open. Come back tomorrow for the next one." : "One secret word a week. Finish any puzzle to open today's letter."}</small></a>`;
  $('hub-extras').innerHTML = `<h2 class="hub-h"><span>More ways to play</span></h2><div class="hub-tiles">
    <a class="hub-tile" href="make/" style="--accent:#22c3a6"><span>🛠️</span><b>Make a puzzle</b><small>Send one to a friend</small></a>
    ${site.TOGETHER.map((g) => {
      const r = site.readStore(g.slug, mode).results?.[today];
      return `<a class="hub-tile" href="${g.slug}/" style="--accent:${g.accent}"><span class="hub-glyph" style="color:${g.accent}">${glyph(g)}</span><b>${g.title}</b><small>${r?.done ? 'Done today' : 'With a friend or the computer'}</small></a>`;
    }).join('')}
    ${showCities() ? `<a class="hub-tile" href="cities/" style="--accent:#ffb938"><span>🏙️</span><b>City vs City</b><small>${site.getCity() ? `Playing for ${site.esc(site.cityName())}` : 'Pick your city'}</small></a>` : ''}
    <a class="hub-tile" href="embed/" style="--accent:#7c5cff"><span>🧩</span><b>Embed</b><small>Put Puzzlix on your site</small></a>
  </div>`;
  const lg = leaguesHTML();
  $('hub-leagues').innerHTML = lg ? `<h2 class="hub-h"><span>Leagues</span><a href="leagues/">All →</a></h2>${lg}` : '';
}

const CFG_DEV = !!site.CFG.dev;

/** Signed out with something worth keeping: a quiet link to sign in (never a popup). */
function saveNudge(streak) {
  if (!site.online() || site.getSession(mode) || !site.signInOffered()) return '';
  const days = site.islandDays(mode).filter((d) => d.n).length;
  if (streak < 2 && days < 3) return '';
  return `<a class="hub-save" href="profile/"><span>${streak >= 2 ? `Keep your ${streak}-day streak safe` : `Keep your ${days} days of progress safe`} on every device. <b>Sign in →</b></span></a>`;
}
let players = {};
let rank = null;

async function loadRank() {
  if (!site.online()) return;
  try {
    // The rank shows only with the public leaderboard. Without it, asking for the rating alone costs the server a few rows, not every player's.
    if (!site.shows('leaderboard')) {
      const mine = (await site.api(`/rating?player=${site.playerId(mode)}`)).ratings?.all;
      if (mine) site.saveRating(mine, mode), render();
      return;
    }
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
    return `<a class="hub-league" href="leagues/"><span>👥</span><div><b>Play with your people</b><small>Start a league, share it in your group chat. No signup.</small></div></a>`;
  return mine
    .slice(0, 3)
    .map((l) => `<a class="hub-league" href="leagues/?id=${l.id}${!isFinalDay(today) && newResult(l) ? `&week=${lastWeek}` : ''}"><span>🏆</span><div><b>${site.esc(l.name)}${leagueAverage(l)}</b>${leagueNews(l)}</div></a>`)
    .join('');
}

// Next to the name: today's league average. Below it on Sunday: the gap and the time left; from Monday until you've seen it: who won.
const boards = {};
const asked = {}; // answered, or couldn't be reached
const lastWeek = addDays(weekStart(today), -7);
/** Last week's result, while it's final and this member hasn't seen its card. */
function newResult(l) {
  const r = boards[l.id]?.last;
  return r?.final && r.member && r.top.length && !site.hasSeenWeek(l.id, r.week, mode) ? r : null;
}
function leagueAverage(l) {
  const a = boards[l.id]?.average;
  return !a || a.alone || a.today === null ? '' : seenAndSaid(` · ${avg(a.today)} today`, `, league average today, ${avg(a.today)} out of ${BEST * 10}`);
}
function leagueNews(l) {
  const b = boards[l.id];
  const news = weekNews(l, b);
  if (news) return `<small>${news}</small>`;
  if (b?.average?.alone) return '<small>Invite someone to start your league average</small>';
  // nothing under the name while asking, so the line doesn't jump when the average arrives
  return leagueAverage(l) || !asked[l.id] ? '' : "<small>See today's board →</small>";
}
function weekNews(l, b) {
  if (b && isFinalDay(today)) return `<b class="hub-news">${site.esc(gapLine(b.members.map((m) => ({ name: m.nick, points: m.week, perfect: m.perfect, you: m.you }))))}</b> Final day · ${leftHTML(b.weekStart)}`;
  const r = newResult(l);
  if (r) return `<b class="hub-news">${r.size === 1 ? "Last week's result is in" : `Last week: ${site.esc(winnerLine(r, { short: true }))}`}</b> See the result`;
  if (b?.last.top.length && b.last.member && !b.last.final) return `Last week's result is final ${site.esc(clockTime(b.last.finalAt))}`;
  return '';
}
async function loadLeagues() {
  if (!site.online() || localDateStr() !== today) return;
  const ask = site.myLeagues(mode).slice(0, 3);
  if (ask.length) await site.heldFirst(mode);
  await Promise.all(ask.map(async (l) => {
    try {
      const b = await site.api(`/leagues/${encodeURIComponent(l.id)}?date=${today}&player=${site.playerId(mode)}`);
      if (!b.member || !b.last) return; // not in it any more, or an older server
      boards[l.id] = b;
      if (b.last.final && !(b.last.member && b.last.top.length)) site.sawWeek(l.id, b.last.week, mode); // nothing to show for last week
    } catch {
      /* a plain link */
    } finally {
      asked[l.id] = true;
    }
  }));
  if (ask.length) render(), tickLeft();
}

// City vs City shows here once someone has scored in the last two days (or you already picked a city). Until the server has
// answered we go by what it said last time; if it can't be reached and we never knew, the link stays.
let citiesUnknown = false;
const showCities = () => site.shows('cityVsCity') && site.online() && !!(site.getCity() || (site.crowd(mode).cities ?? citiesUnknown));
async function loadCities() {
  if (!site.shows('cityVsCity') || !site.online() || site.crowd(mode).cities === today) return;
  try {
    let some = false;
    for (const date of [today, addDays(today, -1)]) some = some || (await site.api(`/cities?date=${date}`)).cities?.length > 0;
    site.setCrowd({ cities: some ? today : false }, mode);
  } catch {
    citiesUnknown = true;
  }
  render();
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
$('pf-modal-close').onclick = () => ($('pf-modal').hidden = true);
$('pf-modal').addEventListener('click', (e) => e.target.id === 'pf-modal' && ($('pf-modal').hidden = true));
document.addEventListener('keydown', (e) => e.key === 'Escape' && ($('pf-modal').hidden = true));

document.addEventListener('pf:play', () => render()); // the switch in the top bar
site.setupTheme();
// Playtest builds: the tag sits by the logo, not inside the greeting.
if (CFG_DEV) document.querySelector('.site-bar .hub-logo')?.insertAdjacentHTML('afterend', '<span class="pf-preview-tag">playtest</span>');
render();
// Today began after the last build: fetch its puzzles now, so the games open at once and this week's mystery is known.
if (isLater(today)) loadDay(today).then(render, () => {});
loadPlayers();
loadCities();
loadLeagues();
// Signed in: bring in what you played on your other devices first (it can change streaks, marks and your id).
site.syncProgress(mode).then((changed) => {
  if (changed.size) render();
  loadRank();
});
offerTip(); // points out a feature further down the page, at most once a day
document.querySelectorAll('[data-pf-countdown]').forEach((c) => (c.textContent = site.nextCountdown()));
site.tickCountdowns();
// Coming back to the tab (after playing in another) refreshes the marks; a new day reloads.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (site.today !== localDateStr()) location.reload();
  else render(), loadPlayers(), loadLeagues(), site.syncProgress(mode).then((c) => c.size && render()), offerTip();
});
addEventListener('pageshow', (e) => e.persisted && (render(), loadLeagues(), offerTip()));
