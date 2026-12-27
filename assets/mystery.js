// The Daily Mystery page: this week's letters, the clue, your guess, and the solvers wall.
import * as site from './site.js';
import { isLater, loadDay } from './days.js';

const $ = (id) => document.getElementById(id);
const mode = site.siteMode();
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const base = (site.CFG.siteUrl || location.origin).replace(/\/$/, '');

function toast(msg) {
  const t = $('pf-toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 1800);
}

let asked = false;
/** This week began after the last build: its word comes with today's puzzles. */
function load() {
  $('my-card').innerHTML = '<p class="pf-loading">Loading…</p>';
  loadDay(site.today).then(() => ((asked = true), render()), (e) => (e.status === 404 ? ((asked = true), render()) : site.loadError($('my-card'), "this week's mystery", new Error('Check your connection and try again'), load)));
}

function render() {
  const st = site.mysteryState(mode);
  if (!st && isLater(site.today) && !asked) return load();
  if (!st) return ($('my-card').innerHTML = '<p>A new mystery starts soon. Check back on Monday!</p>');
  const found = st.days.filter((d) => d.letter).length;
  const tiles = st.days
    .map((d, i) => {
      const letter = st.word ? st.word[i] : d.letter;
      return `<div class="my-tile ${letter ? 'open' : d.state}"><b>${letter || (d.state === 'missed' ? '✕' : d.state === 'today' ? '?' : '')}</b><small>${DAYS[i]}</small></div>`;
    })
    .join('');
  const todayTile = st.days.find((d) => d.date === site.today);
  $('my-card').innerHTML = `
    <div class="my-row">${tiles}</div>
    <p style="text-align:center">${st.solved ? `🎉 You cracked it: <b>${st.word}</b>` : `<b>${found}</b> of 7 letters found${todayTile?.state === 'today' ? ` · <a class="pf-link" href="../">play a puzzle to unlock today's →</a>` : ''}`}</p>
    <div class="my-clue">${st.clueOpen ? `💡 Clue: <b>${site.esc(st.clue)}</b>` : '💡 The clue unlocks on Thursday'}</div>
    ${st.solved
      ? `<div class="lg-actions" style="justify-content:center"><button class="pf-btn" id="my-share">📤 Brag about it</button></div>`
      : `<label class="lg-field">Your guess<input id="my-guess" maxlength="7" autocomplete="off" autocapitalize="characters" placeholder="7 letters"></label>
         ${site.online() && site.shows('mysteryWall') ? `<label class="lg-field">Name for the solvers wall<input id="my-nick" maxlength="20" value="${site.esc(site.getNick())}" placeholder="optional"></label>` : ''}
         <div class="lg-actions"><button class="pf-btn" id="my-go">🔍 Solve it</button></div>`}
    <p class="lg-small">A new mystery every Monday.</p>`;
  $('my-go')?.addEventListener('click', guess);
  $('my-guess')?.addEventListener('keydown', (e) => e.key === 'Enter' && guess());
  $('my-share')?.addEventListener('click', () => shareSolve(st, found));
  wall(st.week);
}

async function guess() {
  const st = site.mysteryState(mode);
  const g = $('my-guess').value.trim().toUpperCase();
  if (g.length !== 7) return toast('The word has 7 letters'), site.bump($('my-card'), 'pf-shake');
  site.track('mystery_guess', { k: st.check(g) ? 'right' : 'wrong', v: st.days.filter((d) => d.letter).length });
  if (!st.check(g)) {
    site.haptic([25, 40, 25]);
    site.bump($('my-card'), 'pf-shake');
    return toast('Not quite. Keep digging 🔎');
  }
  const m = site.readMystery(mode);
  const letters = st.days.filter((d) => d.letter).length;
  m.solved[st.week] = { date: site.today, letters };
  site.writeMystery(m, mode);
  const nick = $('my-nick')?.value.trim();
  if (nick) site.setNick(nick);
  site.confetti({ count: 200 });
  site.haptic([20, 60, 20, 60, 40]);
  if (site.online() && nick)
    try {
      await site.api('/mystery/solve', { player: site.playerId(mode), nick, week: st.week, answer: g, letters, date: site.today });
    } catch {}
  render();
}

function shareSolve(st, found) {
  site.track('share', { k: 'mystery' });
  const tiles = st.days.map((d) => (d.letter ? '🟩' : d.state === 'missed' ? '⬛' : '⬜')).join('');
  const text = `🕵️ I cracked this week's Puzzlix Mystery with ${st.solved.letters ?? found}/7 letters!\n${tiles}\n\nCan you? 👉 ${base}/mystery/`;
  (matchMedia('(pointer: coarse)').matches && navigator.share ? navigator.share({ text }).catch(() => {}) : navigator.clipboard.writeText(text).then(() => toast('Copied! Paste it anywhere')));
}

async function wall(week) {
  if (!site.online() || !site.shows('mysteryWall')) return;
  try {
    const w = await site.api(`/mystery?week=${week}`);
    const box = $('my-wall');
    box.hidden = !w.solvers.length; // the wall appears with its first name
    box.innerHTML = `<h2>🏅 Mystery Solvers wall</h2><ol class="my-wall">${w.solvers.map((s) => `<li><b>${site.esc(s.nick)}</b><small>${s.letters}/7 letters</small></li>`).join('')}</ol>${w.total > w.solvers.length ? `<p class="lg-small">and ${w.total - w.solvers.length} more</p>` : ''}`;
  } catch {}
}

site.setupTheme();
render();
