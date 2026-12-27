// Puzzlix leagues: no-signup group boards. Make one, share the link in a group chat,
// everyone picks a nickname, and each day's scores land on one board with a weekly champion.
import * as site from './site.js';
import { glyph } from './glyphs.js';
import { localDateStr } from './dates.js';
import { bestOn, isFinalDay, winnerLine, avg, seenAndSaid, weekLine, BEST } from './league.js';
import { mountPublic } from './league-public.js';
import * as boards from './league-boards.js';
import { finishHTML, winnerHTML, winnerText, tickLeft, clockTime } from './league-cards.js';
import { NEED } from './public-league.js';

const $ = (id) => document.getElementById(id);
const { GAMES, today, esc } = site;
const mode = site.siteMode();
const params = new URLSearchParams(location.search);
const box = $('lg');
const siteBase = (site.CFG.siteUrl || location.origin).replace(/\/$/, '');

let toastTimer;
function toast(msg) {
  const t = $('pf-toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
}

async function copyOrShare(text, what = 'league invite', copied = 'Invite copied! Paste it in your group') {
  site.track('share', { k: what });
  if (matchMedia('(pointer: coarse)').matches && navigator.share) {
    try {
      await navigator.share({ text });
      return site.track('share_done', { k: 'text' });
    } catch (e) {
      if (e?.name === 'AbortError') return site.track('share_cancel');
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    toast(copied);
    site.track('share_done', { k: 'copied' });
  } catch {
    prompt('Copy this:', text);
  }
}

const nickField = () =>
  `<label class="lg-field">Your nickname<input id="lg-nick" maxlength="20" autocomplete="nickname" placeholder="e.g. Sam" value="${esc(site.getNick())}"></label>`;

function readNick() {
  const n = $('lg-nick').value.trim().replace(/\s+/g, ' ');
  if (!n) {
    $('lg-nick').focus();
    throw new Error('Pick a nickname first');
  }
  site.setNick(n);
  return n;
}

function showError(e) {
  const el = $('lg-err');
  if (el) el.textContent = e.message || String(e);
}

const BEST3 = `<b>Best ${BEST} count:</b> your three highest game scores each day make your score. Playing more can only raise it.`;

// ---------- no league open: your leagues + make one ----------
function home() {
  const mine = site.myLeagues(mode);
  box.innerHTML = `
    ${mine.length ? `<div class="lg-card"><h2>Your leagues</h2><div class="lg-list">${mine.map((l) => `<a href="?id=${l.id}">${esc(l.name)}<span>→</span></a>`).join('')}</div></div>` : ''}
    <div class="lg-card">
      <h2>${mine.length ? 'Start another league' : 'Play with your people'}</h2>
      <p>Make a league for your family, friends or office and drop the link in your group chat. Everyone's daily scores land on one board, and whoever scores most by Sunday is the week's champion 👑</p>
      <p>No signup. Just pick a nickname.</p>
      <label class="lg-field">League name<input id="lg-name" maxlength="40" placeholder="e.g. Weekend Puzzlers"></label>
      ${nickField()}
      <div class="lg-actions"><button class="pf-btn" id="lg-create">✨ Create league</button></div>
      <div class="lg-error" id="lg-err"></div>
    </div>
    <div class="lg-card"><h2>How points work</h2>
      <p>Each game, each day: <b>10 points</b> for the best possible result, fewer for more tries, at least <b>1</b> for any finish, 0 for a miss. ${bestOn(today, site.CFG.leagues?.best3From) ? `${BEST3} That's up to ${BEST * 10} points a day.` : `For the weekly crown every game counts: up to ${GAMES.length * 10} points a day.`}</p>
      <p>Your best ${BEST} games each day count towards the league average. Results we've ruled out as unfair don't.</p>
      <p>Public leagues are ranked by that average for the week, if at least ${NEED} members were active on the last finished day.</p></div>`;
  boards.load();
  $('lg-create').onclick = async () => {
    try {
      const name = $('lg-name').value.trim();
      if (!name) {
        $('lg-name').focus();
        throw new Error('Give your league a name');
      }
      const nick = readNick();
      $('lg-create').disabled = true;
      const lg = await site.api('/leagues', { player: site.playerId(mode), nick, name, date: today });
      site.rememberLeague(lg, mode);
      history.replaceState(null, '', `?id=${lg.id}`);
      site.track('league_create', { k: 'leagues page' });
      board(lg, true);
    } catch (e) {
      showError(e);
      $('lg-create').disabled = false;
    }
  };
}

// ---------- one league ----------
function inviteText(lg) {
  return `Join my Puzzlix league "${lg.name}" 🧩\nDaily puzzles, one board, a champion every week. No signup.\n👉 ${siteBase}/leagues/?id=${lg.id}`;
}

function joinView(lg) {
  boards.hide(); // the invitation comes first; the boards are there once you're in
  site.track('league_invited', { v: lg.members.length });
  box.dataset.view = 'join';
  box.innerHTML = `<div class="lg-card">
      <h2>You're invited to ${esc(lg.name)} 🎉</h2>
      <p>${lg.members.length} member${lg.members.length === 1 ? '' : 's'}: ${lg.members.slice(0, 8).map((m) => esc(m.nick)).join(', ')}${lg.members.length > 8 ? '…' : ''}</p>
      <p>Play today's ${GAMES.length} puzzles and your scores show up on the league board. No signup.</p>
      ${nickField()}
      <div class="lg-actions"><button class="pf-btn" id="lg-join">🙌 Join league</button></div>
      <div class="lg-error" id="lg-err"></div>
    </div>`;
  $('lg-join').onclick = async () => {
    try {
      const nick = readNick();
      $('lg-join').disabled = true;
      const res = await site.api(`/leagues/${lg.id}/join`, { player: site.playerId(mode), nick, date: today });
      site.rememberLeague(res, mode);
      site.track('league_join', { v: res.members.length });
      board(res, false, true);
    } catch (e) {
      showError(e);
      $('lg-join').disabled = false;
    }
  };
}

// ---------- the league average: one score for the whole league ----------
function averageHTML(lg) {
  const a = lg.average; // older servers don't send it
  if (!a) return '';
  if (a.alone) return '<p class="lg-avg none">Invite someone to start your league average</p>';
  const max = BEST * 10;
  const week = weekLine(a);
  return `<div class="lg-avg">${a.today === null ? '<p>League average today: no score yet</p>'
    : `<p>${seenAndSaid(`League average today: <b>${avg(a.today)}</b> of ${max}`, `League average today, ${avg(a.today)} out of ${max}`)}</p>`}${week ? `<p class="lg-small">${week}</p>` : ''}</div>`;
}

// ---------- League Vault: a shared daily code lock ----------
const iconOf = (slug) => site.ALL_GAMES.find((g) => g.slug === slug)?.icon || '🧩';
function vaultHTML(lg) {
  const v = lg.vault;
  if (!v) return '';
  const found = v.digits.filter((d) => d !== null).length;
  const left = v.size - found;
  const days = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const at = v.opened ? new Date(v.opened.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '';
  const action = v.opened
    ? `<div class="lg-vault-done">🎉 Opened by <b>${esc(v.opened.nick)}</b> at ${at}. See you tomorrow!</div>`
    : left
      ? `<p class="lg-small">${left} more solve${left > 1 ? 's' : ''} to go before midnight. Any game counts, by anyone in the league.</p>`
      : `<div class="lg-actions"><button class="pf-btn" id="lg-open">🔓 Open the vault</button></div>`;
  return `<div class="lg-card lg-vault ${v.opened ? 'open' : ''}" id="lg-vault">
    <div class="lg-vault-top"><h2>${v.opened ? '🔓' : '🔐'} Today's vault</h2>${v.streak ? `<span class="lg-vault-streak">🔥 ${v.streak}-day streak</span>` : ''}</div>
    <p>${v.opened ? 'Your team cracked today\'s code together.' : `Every game a member solves today reveals one digit. Find all ${v.size} and open it together before midnight.`}</p>
    <div class="lg-dials" style="--n:${v.size}">${v.digits
      .map((d, k) => `<div class="lg-dial ${d === null ? '' : 'on'}" title="${v.by[k] ? `${esc(v.by[k].nick)} solved ${iconOf(v.by[k].game)}` : 'not found yet'}"><b>${d ?? '?'}</b><small>${v.by[k] ? `${iconOf(v.by[k].game)} ${esc(v.by[k].nick)}` : ''}</small></div>`)
      .join('')}</div>
    <div class="lg-vault-bar"><i style="width:${(100 * found) / v.size}%"></i></div>
    <p class="lg-small" style="text-align:center">${found} of ${v.size} digits found</p>
    ${action}
    <div class="lg-week">${v.week.map((w, k) => `<span class="${w.open ? 'open' : w.date > today ? 'future' : w.date === today ? 'today' : ''}" title="${site.prettyDate(w.date)}"><i>${w.open ? '🔓' : w.date > today ? '·' : w.date === today ? '🔐' : '🔒'}</i>${days[k]}</span>`).join('')}</div>
    <p class="lg-small" style="text-align:center">This week: ${v.week.filter((w) => w.open).length}/7 opened${v.best > 1 ? ` · best streak ${v.best} days` : ''}</p>
  </div>`;
}
async function openVault(lg) {
  const btn = $('lg-open');
  btn.disabled = true;
  // the dials spin into place one by one, then the team's code goes to the server
  const dials = [...document.querySelectorAll('.lg-dial b')];
  for (const [k, el] of dials.entries()) {
    el.parentElement.classList.add('spin');
    await new Promise((r) => setTimeout(r, 140));
    el.textContent = lg.vault.digits[k];
  }
  try {
    const res = await site.api(`/leagues/${lg.id}/vault`, { player: site.playerId(mode), date: today, code: lg.vault.digits.join('') });
    board(res);
    site.confetti({ count: 180 });
    site.track('vault_open', { v: lg.vault.size });
    toast('Vault open! 🎉');
  } catch (e) {
    toast(e.message);
    btn.disabled = false;
  }
}

let jumped = false; // came for the public boards card (#lg-public)
function board(lg, fresh = false, joined = false) {
  box.dataset.view = 'board';
  // the crown: most points, then more perfect solves; still level, it's shared (older servers send no crown flag)
  const crowned = lg.members.filter((m) => m.crown ?? m === lg.members[0]).filter((m) => m.week > 0);
  const leader = crowned.length ? crowned.map((m) => esc(m.nick)).join(' & ') : '';
  const levelOnPoints = crowned.length && lg.members.some((m) => !crowned.includes(m) && m.week === crowned[0].week);
  const cell = (m, g) => {
    const r = m.today[g.slug];
    if (!r) return '<td><span style="opacity:.35">·</span></td>';
    const what = `${r.summary}${r.counts ? `${r.summary ? ', ' : ''}counts today` : ''}`;
    return `<td class="${r.counts ? 'counts' : ''}" title="${esc(what)}">${r.points ? `<span>${esc(site.shortResult(r))}</span>` : '❌'}${r.counts ? '<span class="lg-sr"> counts</span>' : ''}</td>`;
  };
  // Crossfire and Duet earn points too: a column each on days someone in the league played them
  const cols = [...GAMES, ...site.TOGETHER.filter((g) => lg.members.some((m) => m.today[g.slug]))];
  const todayPts = (m) => m.todayPoints ?? cols.reduce((a, g) => a + (m.today[g.slug]?.points || 0), 0);
  const todayRows = [...lg.members].sort((a, b) => todayPts(b) - todayPts(a));
  const me = lg.members.find((m) => m.you);
  const myNext = me && GAMES.some((g) => !me.today[g.slug]) ? site.suggestGame({}, mode) : null;
  box.innerHTML = `
    <div class="lg-card">
      <h2>${esc(lg.name)}</h2>
      <p>${lg.members.length} member${lg.members.length === 1 ? '' : 's'} · week of ${site.prettyDate(lg.weekStart, { month: 'short', day: 'numeric' })}</p>
      ${averageHTML(lg)}
      ${lastLine(lg)}${!lg.last && lg.lastWeekChampion ? `<div class="lg-champ">👑 Last week's champion${lg.lastWeekChampion.nick.includes(' & ') ? 's' : ''}: ${esc(lg.lastWeekChampion.nick)} (${lg.lastWeekChampion.points} pts${lg.lastWeekChampion.byPerfect ? ', won on perfect solves' : ''})</div>` : ''}
      <div class="lg-actions"><button class="pf-btn" id="lg-invite">📨 Invite to league</button>
      ${myNext ? `<a class="pf-btn ghost" href="../${myNext.slug}/" style="--accent:${myNext.accent}">Play ${esc(myNext.title)}</a>` : ''}</div>
      ${fresh ? `<p style="margin-top:12px">Your league is ready! Send the invite to your group so they can join.</p>` : ''}
      ${joined ? `<p style="margin-top:12px">You're in! 🎉 Play today's puzzles and your scores show up here.</p>` : ''}
    </div>
    ${isFinalDay(lg.date) && lg.finalAt ? finishHTML({ sides: sidesOf(lg), week: lg.weekStart, finalAt: lg.finalAt }) : ''}
    <div id="lg-result"></div>
    ${vaultHTML(lg)}
    <div class="lg-card">
      <h2>Today</h2>
      <div class="lg-scroll"><table class="lg-table"><tr><th></th>${cols.map((g) => `<th title="${esc(g.title)}" aria-label="${esc(g.title)}" style="color:${g.accent}">${glyph(g, 'ar-glyph')}</th>`).join('')}<th>Pts</th></tr>
      ${todayRows.map((m) => `<tr class="${m.you ? 'you' : ''}"><td>${esc(m.nick)}${m.you ? ' (you)' : ''}</td>${cols.map((g) => cell(m, g)).join('')}<td class="pts">${todayPts(m)}</td></tr>`).join('')}
      </table></div>
      ${lg.best ? `<p class="lg-small">${BEST3}${lg.members.some((m) => Object.values(m.today).some((r) => r.counts)) ? ' The ringed results count today.' : ''}</p>` : lg.bestFrom ? `<p class="lg-small">From ${site.prettyDate(lg.bestFrom)}, only your best ${BEST} games each day count for the weekly crown.</p>` : ''}
    </div>
    <div class="lg-card">
      <h2>This week${leader ? ` · 👑 ${leader}` : ''}</h2>
      <table class="lg-table"><tr><th></th><th>Days</th><th title="Perfect solves: 10-point results${lg.best ? ' among the games that count' : ''}">💯</th><th>Pts</th></tr>
      ${lg.members.map((m, i) => `<tr class="${m.you ? 'you' : ''}"><td>${crowned.includes(m) ? '👑 ' : `${i + 1}. `}${esc(m.nick)}</td><td>${m.days}</td><td>${m.perfect ?? ''}</td><td class="pts">${m.week}</td></tr>`).join('')}
      </table>
      <p class="lg-small">The week runs Monday to Sunday. Top scorer on Sunday night is champion. Level on points? More perfect solves (💯, a 10-point result) wins; still level, the crown is shared.${levelOnPoints ? ' <b>Right now the lead is decided on perfect solves.</b>' : ''}</p>
    </div>
    <div class="lg-card" id="lg-public"></div>
    <p class="lg-small" style="text-align:center"><a class="pf-link" href="./">All your leagues</a> · <button id="lg-leave">Leave this league</button></p>`;
  $('lg-invite').onclick = () => copyOrShare(inviteText(lg));
  mountPublic($('lg-public'), lg, (msg) => (toast(msg), boards.load()));
  boards.load();
  if (location.hash === '#lg-public' && !jumped) (jumped = true), $('lg-public').scrollIntoView();
  if ($('lg-last')) $('lg-last').onclick = () => showResult(lg, lg.last, 'opened again');
  lastWeek(lg);
  tickLeft(() => location.reload()); // midnight: a new day, and on Monday a new week
  if ($('lg-open')) $('lg-open').onclick = () => openVault(lg);
  $('lg-leave').onclick = async () => {
    if (!confirm(`Leave ${lg.name}? Your scores leave the board too.`)) return;
    try {
      await site.api(`/leagues/${lg.id}/leave`, { player: site.playerId(mode), date: localDateStr() });
    } catch {}
    site.forgetLeague(lg.id, mode);
    site.track('league_leave');
    location.href = './';
  };
}

// ---------- the finished week: its winner card ----------
const sidesOf = (lg) => lg.members.map((m) => ({ name: m.nick, points: m.week, perfect: m.perfect, you: m.you }));

/** The line under the league's name that opens last week's result again. */
function lastLine(lg) {
  const r = lg.last;
  if (!r?.top.length) return '';
  const words = r.final ? (r.size === 1 ? `Last week: ${r.top[0].points} pts` : `Last week: ${winnerLine(r, { short: true })}`) : `Last week's result is final ${clockTime(r.finalAt)}`;
  return `<button type="button" class="lg-champ" id="lg-last"><span>${esc(words)}</span><span aria-hidden="true">→</span></button>`;
}

/** Comes up by itself once per member, league and week (site.sawWeek); the line above, or ?week=, opens it any time. */
async function lastWeek(lg) {
  if (shown) return showResult(lg, shown, '', false);
  const r = lg.last;
  const asked = params.get('week');
  if (asked) {
    params.delete('week');
    history.replaceState(null, '', `?id=${lg.id}`);
    if (asked !== r?.week) return otherWeek(lg, asked);
  }
  if (!r) return;
  const fresh = r.final && !site.hasSeenWeek(lg.id, r.week, mode);
  if (asked || (fresh && r.member && r.top.length)) {
    showResult(lg, r, fresh ? 'first time' : 'opened again', !!asked);
    if (fresh && r.size > 1 && r.top.some((s) => s.you && s.place === 1)) site.confetti({ count: 140 });
  }
  if (fresh) site.sawWeek(lg.id, r.week, mode);
}

async function otherWeek(lg, week) {
  try {
    const r = await site.api(`/leagues/${lg.id}/week?start=${encodeURIComponent(week)}&player=${site.playerId(mode)}`);
    showResult(lg, r, 'another week');
  } catch (e) {
    toast(e.message);
  }
}

let shown = null; // the result on the page, so refreshing the board (back from the group chat, say) keeps it
function showResult(lg, r, how, scroll = true) {
  shown = r;
  if (how) site.track('league_result', { k: how, v: r.size });
  const step = (days) => {
    const d = new Date(`${r.week}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };
  const el = $('lg-result');
  const line = $('lg-last'); // says the same as the card, so only one of them shows
  if (line) line.style.display = r.week === lg.last.week ? 'none' : '';
  el.innerHTML = winnerHTML({ name: lg.name, result: r, actions: `${r.final && r.top.length ? `<button type="button" class="pf-btn" id="lg-share">Share result</button>` : ''}<button type="button" class="pf-btn ghost" id="lg-close">Close</button>`,
    foot: `<p class="lg-small lg-weeks">${r.earlier ? '<button type="button" id="lg-earlier">Earlier week</button>' : ''}${r.later ? '<button type="button" id="lg-later">Later week</button>' : ''}</p>` });
  if ($('lg-share')) $('lg-share').onclick = () => copyOrShare(winnerText({ name: lg.name, result: r, url: `${siteBase}/leagues/?id=${lg.id}` }), 'league result', 'Result copied! Paste it in your group');
  $('lg-close').onclick = () => {
    shown = null;
    el.innerHTML = '';
    if (line) (line.style.display = ''), line.focus();
  };
  if ($('lg-earlier')) $('lg-earlier').onclick = () => otherWeek(lg, step(-7));
  if ($('lg-later')) $('lg-later').onclick = () => otherWeek(lg, step(7));
  if (scroll) el.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

async function open(id) {
  if (localDateStr() !== today) return location.reload(); // the page was left open past midnight
  if (box.dataset.view !== 'board') box.innerHTML = '<div class="lg-card"><p>Loading the board…</p></div>';
  try {
    await site.heldFirst(mode);
    const lg = await site.api(`/leagues/${encodeURIComponent(id)}?date=${today}&player=${site.playerId(mode)}`);
    if (lg.member) site.rememberLeague(lg, mode);
    else site.forgetLeague(lg.id, mode);
    if (lg.member) site.track('league_board', { v: lg.members.length });
    lg.member ? board(lg) : joinView(lg);
  } catch (e) {
    if (!(e.status >= 400 && e.status < 500)) {
      box.innerHTML = '<div class="lg-card"></div>';
      return site.loadError(box.firstChild, 'this league', e, () => open(id));
    }
    box.innerHTML = `<div class="lg-card"><h2>Hmm, we couldn't open that league</h2><p>${esc(e.message)}. Check the link, or start your own.</p>
      <div class="lg-actions"><a class="pf-btn" href="./">👥 Leagues</a></div></div>`;
  }
}

site.setupTheme();
if (!site.online()) {
  box.innerHTML = `<div class="lg-card"><h2>Leagues aren't available right now</h2><p>You can still share any result with a friend from its result card.</p></div>`;
} else if (params.get('id')) open(params.get('id'));
else home();
// Coming back from a game refreshes the board.
document.addEventListener('visibilitychange', () => {
  const id = new URLSearchParams(location.search).get('id');
  if (!document.hidden && id && box.dataset.view === 'board') open(id);
});
