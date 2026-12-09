// Puzzlix leagues: no-signup group boards. Make one, share the link in a WhatsApp group,
// everyone picks a nickname, and each day's scores land on one board with a weekly champion.
import * as site from './site.js';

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

async function copyOrShare(text) {
  if (matchMedia('(pointer: coarse)').matches && navigator.share) {
    try {
      return await navigator.share({ text });
    } catch (e) {
      if (e?.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    toast('Invite copied! Paste it in your group');
  } catch {
    prompt('Copy this invite:', text);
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

// ---------- no league open: your leagues + make one ----------
function home() {
  const mine = site.myLeagues(mode);
  box.innerHTML = `
    ${mine.length ? `<div class="lg-card"><h2>Your leagues</h2><div class="lg-list">${mine.map((l) => `<a href="?id=${l.id}">${esc(l.name)}<span>→</span></a>`).join('')}</div></div>` : ''}
    <div class="lg-card">
      <h2>${mine.length ? 'Start another league' : 'Play with your people'}</h2>
      <p>Make a league for your family, friends or office and drop the link in your WhatsApp group. Everyone's daily scores land on one board, and whoever scores most by Sunday is the week's champion 👑</p>
      <p>No signup. Just pick a nickname.</p>
      <label class="lg-field">League name<input id="lg-name" maxlength="40" placeholder="e.g. Sharma Family"></label>
      ${nickField()}
      <div class="lg-actions"><button class="pf-btn" id="lg-create">✨ Create league</button></div>
      <div class="lg-error" id="lg-err"></div>
    </div>
    <div class="lg-card"><h2>How points work</h2>
      <p>Each game, each day: <b>10 points</b> for the best possible result, fewer for more tries, at least <b>1</b> for any finish, 0 for a miss. Play all ${GAMES.length} games to earn up to ${GAMES.length * 10} a day.</p></div>`;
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
      board(res, false, true);
    } catch (e) {
      showError(e);
      $('lg-join').disabled = false;
    }
  };
}

function board(lg, fresh = false, joined = false) {
  box.dataset.view = 'board';
  const leader = lg.members[0] && lg.members[0].week > 0 ? lg.members[0] : null;
  const cell = (m, g) => {
    const r = m.today[g.slug];
    return r ? `<td title="${esc(r.summary)}">${r.points ? esc(r.summary.split(' · ')[0].split(' ')[0]) : '❌'}</td>` : '<td><span style="opacity:.35">·</span></td>';
  };
  const todayPts = (m) => GAMES.reduce((a, g) => a + (m.today[g.slug]?.points || 0), 0);
  const todayRows = [...lg.members].sort((a, b) => todayPts(b) - todayPts(a));
  const me = lg.members.find((m) => m.you);
  const myLeft = me ? GAMES.filter((g) => !me.today[g.slug]) : [];
  box.innerHTML = `
    <div class="lg-card">
      <h2>${esc(lg.name)}</h2>
      <p>${lg.members.length} member${lg.members.length === 1 ? '' : 's'} · week of ${site.prettyDate(lg.weekStart, { month: 'short', day: 'numeric' })}</p>
      ${lg.lastWeekChampion ? `<div class="lg-champ">👑 Last week's champion: ${esc(lg.lastWeekChampion.nick)} (${lg.lastWeekChampion.points} pts)</div>` : ''}
      <div class="lg-actions"><button class="pf-btn" id="lg-invite">📨 Invite to league</button>
      ${myLeft.length ? `<a class="pf-btn ghost" href="../${myLeft[0].slug}/" style="--accent:${myLeft[0].accent}">Play ${myLeft[0].icon} ${esc(myLeft[0].title)}</a>` : ''}</div>
      ${fresh ? `<p style="margin-top:12px">Your league is ready! Send the invite to your group so they can join.</p>` : ''}
      ${joined ? `<p style="margin-top:12px">You're in! 🎉 Play today's puzzles and your scores show up here.</p>` : ''}
    </div>
    <div class="lg-card">
      <h2>Today</h2>
      <table class="lg-table"><tr><th></th>${GAMES.map((g) => `<th title="${esc(g.title)}">${g.icon}</th>`).join('')}<th>Pts</th></tr>
      ${todayRows.map((m) => `<tr class="${m.you ? 'you' : ''}"><td>${esc(m.nick)}${m.you ? ' (you)' : ''}</td>${GAMES.map((g) => cell(m, g)).join('')}<td class="pts">${todayPts(m)}</td></tr>`).join('')}
      </table>
    </div>
    <div class="lg-card">
      <h2>This week${leader ? ` · 👑 ${esc(leader.nick)}` : ''}</h2>
      <table class="lg-table"><tr><th></th><th>Days</th><th>Pts</th></tr>
      ${lg.members.map((m, i) => `<tr class="${m.you ? 'you' : ''}"><td>${i === 0 && m.week > 0 ? '👑 ' : `${i + 1}. `}${esc(m.nick)}</td><td>${m.days}</td><td class="pts">${m.week}</td></tr>`).join('')}
      </table>
      <p class="lg-small">The week runs Monday to Sunday. Top scorer on Sunday night is champion.</p>
    </div>
    <p class="lg-small" style="text-align:center"><a class="pf-link" href="./">All your leagues</a> · <button id="lg-leave">Leave this league</button></p>`;
  $('lg-invite').onclick = () => copyOrShare(inviteText(lg));
  $('lg-leave').onclick = async () => {
    if (!confirm(`Leave ${lg.name}? Your scores leave the board too.`)) return;
    try {
      await site.api(`/leagues/${lg.id}/leave`, { player: site.playerId(mode) });
    } catch {}
    site.forgetLeague(lg.id, mode);
    location.href = './';
  };
}

async function open(id) {
  box.innerHTML = '<div class="lg-card"><p>Loading the board…</p></div>';
  try {
    const lg = await site.api(`/leagues/${encodeURIComponent(id)}?date=${today}&player=${site.playerId(mode)}`);
    if (lg.member) site.rememberLeague(lg, mode);
    else site.forgetLeague(lg.id, mode);
    lg.member ? board(lg) : joinView(lg);
  } catch (e) {
    box.innerHTML = `<div class="lg-card"><h2>Hmm, we couldn't open that league</h2><p>${esc(e.message)}. Check the link, or start your own.</p>
      <div class="lg-actions"><a class="pf-btn" href="./">👥 Leagues</a></div></div>`;
  }
}

site.setupTheme();
if (!site.online()) {
  box.innerHTML = `<div class="lg-card"><h2>Leagues are coming soon</h2><p>Play with your family, friends or office on one board. Check back soon!</p></div>`;
} else if (params.get('id')) open(params.get('id'));
else home();
// Coming back from a game refreshes the board.
document.addEventListener('visibilitychange', () => {
  const id = new URLSearchParams(location.search).get('id');
  if (!document.hidden && id && box.dataset.view === 'board') open(id);
});
