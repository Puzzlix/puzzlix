// Crossfire: a two-player duel on a grid of numbers, some of them negative. Player 1 takes a number from the lit
// row, then player 2 must take one from the COLUMN of that number, then player 1 from the ROW of that one, and so on.
// When the player to move has nothing left in their line, the game ends: the higher total wins.
// Play the daily board against the computer, pass one phone around, or challenge a friend by link (turn by turn,
// like correspondence chess: each link carries every move so far).
// Puzzles: { size: 5|6, cells: [numbers row by row], start: row player 1 starts in, ai: computer look-ahead 1..4, difficulty }

let seen = null; // last render (browser only): new picks pop
let synced = ''; // the link's moves we already applied (browser only)

const PLAYER = { 1: { line: 'row', colour: 'p1' }, 2: { line: 'column', colour: 'p2' } };
export const AI_BY_TIER = { easy: 1, medium: 2, hard: 4, expert: 6 };

/** Cells the player to move may take: their line through the last pick (or the start row), not yet taken. */
export function options(p, picks) {
  const N = p.size;
  const taken = new Set(picks);
  const k = picks.length;
  const cells = [];
  if (k === 0) for (let c = 0; c < N; c++) cells.push(p.start * N + c);
  else {
    const last = picks[k - 1];
    if (k % 2 === 0) for (let c = 0; c < N; c++) cells.push(Math.floor(last / N) * N + c); // player 1: row
    else for (let r = 0; r < N; r++) cells.push(r * N + (last % N)); // player 2: column
  }
  return cells.filter((i) => !taken.has(i));
}
export const totals = (p, picks) => picks.reduce((t, i, k) => ((t[k % 2] += p.cells[i]), t), [0, 0]);
const turnOf = (picks) => (picks.length % 2 === 0 ? 1 : 2);
const over = (p, picks) => options(p, picks).length === 0;

/**
 * Best pick for the player to move, looking `depth` picks ahead (negamax with alpha-beta: each side assumes the
 * other plays its best). Deterministic: ties go to the bigger number, then the lower square.
 */
export function bestPick(p, picks, depth) {
  const N = p.size;
  const v = p.cells;
  const taken = new Uint8Array(N * N);
  for (const i of picks) taken[i] = 1;
  const line = (last, mover, start) => {
    const out = [];
    if (last < 0) for (let c = 0; c < N; c++) out.push(start * N + c);
    else if (mover === 0) for (let c = 0; c < N; c++) out.push(Math.floor(last / N) * N + c);
    else for (let r = 0; r < N; r++) out.push(r * N + (last % N));
    return out.filter((i) => !taken[i]).sort((a, b) => v[b] - v[a] || a - b);
  };
  const search = (last, mover, d, alpha, beta) => {
    if (d === 0) return 0;
    const opts = line(last, mover, p.start);
    if (!opts.length) return 0;
    let best = -Infinity;
    for (const i of opts) {
      taken[i] = 1;
      const val = v[i] - search(i, 1 - mover, d - 1, -beta, -alpha);
      taken[i] = 0;
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  };
  const k = picks.length;
  const opts = line(k ? picks[k - 1] : -1, k % 2, p.start);
  let pick = null;
  let best = -Infinity;
  for (const i of opts) {
    taken[i] = 1;
    const val = v[i] - search(i, 1 - (k % 2), depth - 1, -Infinity, Infinity);
    taken[i] = 0;
    if (val > best) (best = val), (pick = i);
  }
  return pick;
}

/** The computer's reply (player 2) after each of your picks. */
const aiPick = (p, picks) => bestPick(p, picks, p.ai || 2);

/** Plays player 1 with a look-ahead of `depth` against the computer. Returns every pick and the final totals. */
export function playVsAi(p, depth) {
  const picks = [];
  while (!over(p, picks)) {
    picks.push(turnOf(picks) === 1 ? bestPick(p, picks, depth) : aiPick(p, picks));
  }
  return { picks, totals: totals(p, picks) };
}
const SOLVER_DEPTH = (p) => Math.min(9, (p.ai || 2) + 3);

/** Makes a daily board you can beat by thinking ahead, where grabbing the biggest number every time doesn't win. */
export function generate(tier, rnd) {
  const size = tier === 'hard' || tier === 'expert' ? 6 : 5;
  const ai = AI_BY_TIER[tier] || 2;
  const pick = (n) => Math.floor(rnd() * n);
  for (;;) {
    const cells = [...Array(size * size)].map(() => (rnd() < 0.3 ? -1 - pick(9) : 1 + pick(15)));
    const p = { size, cells, start: pick(size), ai };
    const smart = playVsAi(p, SOLVER_DEPTH(p)).totals;
    if (smart[0] - smart[1] < 2) continue;
    if (tier !== 'easy') {
      const greedy = playVsAi(p, 1).totals;
      if (greedy[0] > greedy[1]) continue; // must take more than grabbing the biggest number
    }
    return p;
  }
}

// ---------- links: the board and every move so far ----------
const B36 = '0123456789abcdefghijklmnopqrstuvwxyz';
export const encodePicks = (picks) => picks.map((i) => B36[i]).join('');
export const decodePicks = (s) => [...String(s || '')].map((ch) => B36.indexOf(ch));
/** Replays picks from the start; returns null if any is against the rules. */
function legal(p, picks) {
  for (let k = 0; k < picks.length; k++) if (!options(p, picks.slice(0, k)).includes(picks[k])) return null;
  return picks;
}

const bucketOf = (m) => (m >= 10 ? '🏆' : m > 0 ? '✅' : m === 0 ? '🤝' : '❌');
const names = (state) =>
  state.mode === 'ai' ? { 1: 'You', 2: 'Computer' } : state.mode === 'pass' ? { 1: 'Player 1', 2: 'Player 2' } : state.seat === 1 ? { 1: 'You', 2: state.opp || 'Friend' } : { 1: state.opp || 'Friend', 2: 'You' };
/** Your seat: 1 in the solo modes, your side in a link game. */
const mine = (state) => (state.mode === 'link' ? state.seat : 1);
const margin = (state, p) => {
  const t = totals(p, state.picks);
  return mine(state) === 1 ? t[0] - t[1] : t[1] - t[0];
};

const demo = (steps) =>
  `<div class="pf-demo" aria-hidden="true"><div class="pf-demo-stage">${steps.map(([art, cap]) => `<figure class="pf-demo-step">${art}<figcaption>${cap}</figcaption></figure>`).join('')}</div><div class="pf-demo-dots"><i></i><i></i><i></i></div></div>`;
const DEMO = (() => {
  const nums = [4, -2, 7, 3, 9, 5, -6, 1, 8];
  const board = (lit, mine, theirs) =>
    `<div style="display:grid;grid-template-columns:repeat(3,32px);gap:3px">${nums
      .map((n, i) => `<span style="height:32px;border-radius:8px;display:grid;place-items:center;font-weight:700;${mine.includes(i) ? 'background:#3b82f6;color:#fff' : theirs.includes(i) ? 'background:#e5484d;color:#fff' : lit.includes(i) ? 'background:#fff;color:#222;box-shadow:inset 0 0 0 2px #f59e0b' : 'background:#fff;color:#999'}">${n}</span>`)
      .join('')}</div>`;
  return demo([
    [board([0, 1, 2], [], []), 'You take any number in the <b>lit row</b>'],
    [board([1, 4, 7], [2], []), 'They must take from <b>that column</b>'],
    [board([3, 4, 5], [2], [5]), 'Then you, from <b>their row</b>. Highest total wins'],
  ]);
})();

export default {
  id: 'crossfire',
  title: 'Crossfire',
  icon: '🎯',
  accent: '#e5484d',
  together: true,
  linkGames: true,
  tagline: 'A number duel: you take from the row, they take from the column. Beat the computer or a friend.',
  statsTitle: 'Results',
  statsBuckets: ['🏆', '✅', '🤝', '❌'],
  howToPlay: `${DEMO}
    <p>Two players share one grid of numbers, some of them <b>negative</b>. Player 1 takes any number in the <b>lit row</b>.</p>
    <p>Player 2 must then take a number from the <b>column</b> of that pick, player 1 from the <b>row</b> of player 2's pick, and so on, turn by turn.</p>
    <p>When the player to move has nothing left in their line, the game ends. The <b>highest total</b> wins. Sometimes a small number now stops your opponent reaching a big one.</p>
    <p>Play today's board <b>against the computer</b> (it thinks further ahead as the week goes on), <b>pass one phone</b> around (counts as a draw in your stats), or <b>challenge a friend</b>: send your move by link and they send theirs back, whenever they like.</p>`,
  seoTitle: 'Crossfire: Free Daily Two-Player Number Strategy Game',
  seoDescription: 'Take numbers from the row while your opponent takes from the column. Beat the computer on the daily board or challenge a friend by link, turn by turn.',
  about: `
    <h3>A strategy duel with numbers</h3>
    <p>Crossfire is a two-player game of foresight. You pick from a row, your opponent from the column through your pick, and each choice
    decides what the other side can reach next. Grab a big number and you might hand them a bigger one.</p>
    <h3>A new board every day</h3>
    <p>Every day brings a fresh board to play against the computer. Early in the week it is a 5x5 grid and the computer is greedy.
    By the weekend the grid is 6x6 and the computer looks several moves ahead. Every daily board can be won against the computer if you think ahead.</p>
    <h3>Play with friends</h3>
    <p>Pass one phone around the table, or start a link game: make your move, send the link on WhatsApp, and your friend sends theirs back.
    The link carries the whole game, so there is nothing to sign up for.</p>
    <h3>Tips</h3>
    <ul><li>Before you take a number, look at the column it opens for your opponent.</li>
    <li>Taking a negative number can be worth it if it leaves them only negatives.</li>
    <li>Near the end, count which lines are empty: the player who can't move ends the game.</li></ul>`,

  validatePuzzle(p) {
    if (!(p.size === 5 || p.size === 6)) return 'size must be 5 or 6';
    if (!Array.isArray(p.cells) || p.cells.length !== p.size * p.size || p.cells.some((x) => !Number.isInteger(x) || x < -20 || x > 20)) return 'cells must be whole numbers -20..20';
    if (!(Number.isInteger(p.start) && p.start >= 0 && p.start < p.size)) return 'bad start row';
    if (p.difficulty) {
      // daily boards: winnable against the computer
      const t = playVsAi(p, SOLVER_DEPTH(p)).totals;
      if (t[0] <= t[1]) return 'the computer cannot be beaten on this board';
    }
    return null;
  },

  init: () => ({ mode: null, picks: [], seat: null, opp: '' }),

  // Moves: {type:'mode', mode:'ai'|'pass'|'link', seat?} | {type:'pick', i} | {type:'sync', picks:[...], from?} (a friend's link)
  applyMove(state, move, p) {
    if (move.type === 'mode') {
      if (state.mode) return { error: 'started', message: false };
      if (!['ai', 'pass', 'link'].includes(move.mode)) return { error: 'bad mode' };
      return { state: { ...state, mode: move.mode, seat: move.mode === 'link' ? (move.seat === 2 ? 2 : 1) : null } };
    }
    if (move.type === 'sync') {
      const picks = Array.isArray(move.picks) ? move.picks : [];
      if (!legal(p, picks)) return { error: 'bad link', message: 'That link has a move that breaks the rules' };
      if (state.mode && state.mode !== 'link') return { error: 'busy', message: false };
      const prefix = state.picks.every((x, k) => picks[k] === x);
      if (!prefix || picks.length <= state.picks.length) return { error: 'old', message: false };
      // opening a friend's link for the first time: you play whoever moves next
      const seat = state.mode === 'link' ? state.seat : turnOf(picks);
      if (state.mode === 'link' && picks.length - state.picks.length > 1 && turnOf(state.picks) === seat) return { error: 'skip', message: false };
      return { state: { mode: 'link', picks: [...picks], seat, opp: String(move.from || state.opp || '').slice(0, 20) } };
    }
    if (move.type === 'pick') {
      if (!state.mode) return { error: 'pick a mode', message: 'Choose how to play first' };
      if (over(p, state.picks)) return { error: 'over', message: false };
      const turn = turnOf(state.picks);
      if (state.mode === 'link' && turn !== state.seat) return { error: 'wait', message: 'Wait for your friend\'s move' };
      if (state.mode === 'ai' && turn !== 1) return { error: 'wait', message: false };
      const opts = options(p, state.picks);
      if (!opts.includes(move.i)) return { error: 'not in line', message: `Pick from the lit ${PLAYER[turn].line}` };
      const picks = [...state.picks, move.i];
      if (state.mode === 'ai' && !over(p, picks)) picks.push(aiPick(p, picks));
      return { state: { ...state, picks } };
    }
    return { error: 'unknown move' };
  },

  status(state, p) {
    if (!state.mode || !over(p, state.picks)) return 'playing';
    if (state.mode === 'pass') return 'won';
    return margin(state, p) > 0 ? 'won' : 'lost';
  },
  progress: (state, p) => state.picks.length / (p.size * p.size),
  attempts: (state, p) => Math.max(0, -margin(state, p)),
  statsBucket: (state, p) => (state.mode === 'pass' ? '🤝' : bucketOf(margin(state, p))),
  shareSummary(state, p) {
    const t = totals(p, state.picks);
    const n = names(state);
    if (state.mode === 'pass') return `${t[0]}–${t[1]} pass & play`;
    const me = mine(state);
    return `${bucketOf(margin(state, p))} ${t[me - 1]}–${t[2 - me]} vs ${state.mode === 'ai' ? '🤖' : n[3 - me]}`;
  },
  shareRows(state, p) {
    // one square per pick, in order: blue/red for a gain, yellow/black for a negative number
    const row = (k) => state.picks.filter((_, j) => j % 2 === k).slice(0, 10).map((i) => (p.cells[i] >= 0 ? (k ? '🟥' : '🟦') : k ? '⬛' : '🟨')).join('') || '⬜';
    return [row(0), row(1)];
  },
  winMessage(state, p) {
    if (state.mode === 'pass') {
      const t = totals(p, state.picks);
      return t[0] === t[1] ? "It's a draw!" : `${t[0] > t[1] ? 'Player 1' : 'Player 2'} wins!`;
    }
    return margin(state, p) >= 10 ? 'Crushing win!' : 'You win!';
  },
  loseMessage: (state, p) => (margin(state, p) === 0 ? "It's a draw!" : state.mode === 'ai' ? 'The computer wins this one' : `${state.opp || 'Your friend'} wins this one`),

  solve(p) {
    const { picks, totals: t } = playVsAi(p, SOLVER_DEPTH(p));
    return { solved: t[0] > t[1], tries: 0, moves: [{ type: 'mode', mode: 'ai' }, ...picks.filter((_, k) => k % 2 === 0).map((i) => ({ type: 'pick', i }))] };
  },

  /** In a link game the share button sends your move (the board and every move so far). */
  linkShare(state, p, { url, nick }) {
    const u = new URL(url);
    u.searchParams.set('xf', encodePicks(state.picks));
    u.searchParams.delete('host');
    u.searchParams.delete('nohelp');
    if (nick) u.searchParams.set('n', nick);
    else u.searchParams.delete('n');
    const t = totals(p, state.picks);
    const me = mine(state);
    const done = over(p, state.picks);
    return done
      ? `Crossfire 🎯 ${t[me - 1]}–${t[2 - me]}. ${margin(state, p) > 0 ? 'I win!' : margin(state, p) < 0 ? 'You win!' : "It's a draw!"} See the final board 👉 ${u.href}`
      : `Crossfire 🎯 Your move! I'm on ${t[me - 1]}, you're on ${t[2 - me]} 👉 ${u.href}`;
  },

  render(root, { state, puzzle: p, status, dispatch, date, grid, toast, announce }) {
    const N = p.size;
    const params = new URLSearchParams(location.search);
    const isLink = params.has('p');
    // a friend's link: apply their moves once (after this render, so dispatch isn't re-entered)
    const xf = params.get('xf');
    if (isLink && xf && synced !== xf) {
      synced = xf;
      setTimeout(() => dispatch({ type: 'sync', picks: decodePicks(xf), from: params.get('n') || '' }));
    }
    if (isLink && !xf && !state.mode && params.has('host')) setTimeout(() => dispatch({ type: 'mode', mode: params.get('host') === 'pass' ? 'pass' : 'link', seat: 1 }));
    // a new game on today's board in its own saved game (so the daily result stays): a friend by link, or pass and play
    const openGame = (kind) => {
      const board = { size: p.size, cells: p.cells, start: p.start, g: Math.random().toString(36).slice(2, 8) };
      const nick = (() => {
        try {
          return localStorage.getItem('pf:nick') || '';
        } catch {
          return '';
        }
      })();
      const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify({ a: nick, p: board })))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      location.href = `${location.pathname}?p=${b64}&host=${kind === 'pass' ? 'pass' : '1'}&nohelp`; // they just read how to play
    };
    const style = `<style>
      .xf-modes{display:grid;gap:10px;width:100%;max-width:360px}
      .xf-mode{display:flex;gap:12px;align-items:center;text-align:left;border:0;border-radius:18px;padding:14px 16px;background:var(--card);box-shadow:inset 0 0 0 2px var(--line),0 5px 0 var(--line);font:inherit;color:var(--fg)}
      .xf-mode span{font-size:1.9rem}.xf-mode b{display:block;font-size:1.05rem}.xf-mode small{color:var(--muted)}
      .xf-mode.main{box-shadow:inset 0 0 0 3px var(--accent),0 5px 0 var(--line)}
      .xf-score{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:10px;width:100%;max-width:360px;margin-bottom:10px}
      .xf-side{border-radius:16px;padding:8px 10px;text-align:center;background:var(--card);box-shadow:inset 0 0 0 2px var(--line)}
      .xf-side b{display:block;font-size:1.6rem;line-height:1.1}.xf-side small{color:var(--muted);font-weight:600;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .xf-side.p1 b{color:#3b82f6}.xf-side.p2 b{color:#e5484d}
      .xf-side.now{box-shadow:inset 0 0 0 3px var(--fg)}
      .xf-vs{color:var(--muted);font-weight:700}
      .xf-turn{min-height:1.4em;margin:0 0 10px;font-weight:600;text-align:center}
      .xf-board{display:grid;grid-template-columns:repeat(${N},min(54px,calc((100vw - 40px) / ${N})));gap:5px;margin-bottom:14px}
      .xf-cell{aspect-ratio:1;border:0;border-radius:12px;background:var(--card);color:var(--fg);font:inherit;font-weight:700;font-size:min(1.3rem,5vw);box-shadow:inset 0 0 0 1.5px var(--line);opacity:.55;padding:0}
      .xf-cell.neg{color:var(--bad)}
      .xf-cell.lit{opacity:1;box-shadow:inset 0 0 0 3px #f59e0b,0 4px 0 var(--line);cursor:pointer}
      .xf-cell.lit:hover{transform:translateY(-1px)}
      .xf-cell.lit.wait{box-shadow:inset 0 0 0 2px #f59e0b;border:0;cursor:default;opacity:.8;background-image:repeating-linear-gradient(-45deg,transparent 0 6px,color-mix(in srgb,#f59e0b 12%,transparent) 6px 12px)}
      .xf-cell.p1,.xf-cell.p2{opacity:1;color:#fff;box-shadow:none}
      .xf-cell.p1{background:#3b82f6}.xf-cell.p2{background:#e5484d}
      .xf-cell.last{outline:3px solid var(--fg);outline-offset:2px}
      .xf-cell.pop{animation:pf-pop .3s ease}.xf-cell.late{animation:pf-pop .3s ease .45s both}
      .xf-cell:focus-visible{outline:3px solid var(--fg);outline-offset:2px}
      .xf-actions{display:flex;gap:8px;width:100%;max-width:360px}
      .xf-actions .pf-btn{flex:1}
      .xf-note{color:var(--muted);font-size:.88rem;text-align:center;max-width:340px;margin:8px 0 0}
      .xf-more{display:grid;gap:10px;width:100%;max-width:360px;margin-top:14px}
      .xf-more h3{margin:0;font-size:1rem;text-align:center}
    </style>`;
    if (!state.mode) {
      const linkWait = isLink && !params.has('host');
      root.innerHTML = `${style}<div class="xf-modes">
        ${linkWait ? `<p class="xf-note">Opening your friend's game…</p>` : `
        <button class="xf-mode main" data-mode="ai"><span>🤖</span><div><b>Play the computer</b><small>Today's board. It thinks further ahead each day of the week.</small></div></button>
        <button class="xf-mode" data-mode="link"><span>🔗</span><div><b>Challenge a friend</b><small>Make a move, send the link, take turns whenever you like.</small></div></button>
        <button class="xf-mode" data-mode="pass"><span>📱</span><div><b>Pass and play</b><small>Two players, one phone. Counts as a draw in your stats.</small></div></button>`}
      </div>`;
      root.onclick = (e) => {
        const b = e.target.closest('[data-mode]');
        if (!b) return;
        if (b.dataset.mode !== 'link') return dispatch({ type: 'mode', mode: b.dataset.mode });
        openGame('link'); // a link game is its own saved game: same board, a fresh id, you as player 1
      };
      return;
    }
    const picks = state.picks;
    const prev = seen && seen.key === date + state.mode ? seen.picks : null;
    seen = { key: date + state.mode, picks: [...picks] };
    const where = (i) => `${p.cells[i]} from row ${Math.floor(i / N) + 1}, column ${(i % N) + 1}`;
    const t = totals(p, picks);
    const done = over(p, picks);
    const turn = turnOf(picks);
    const n = names(state);
    const myTurn = !done && (state.mode === 'pass' || (state.mode === 'ai' && turn === 1) || (state.mode === 'link' && turn === state.seat));
    const lit = new Set(done ? [] : options(p, picks));
    const owner = new Map(picks.map((i, k) => [i, (k % 2) + 1]));
    const last = picks[picks.length - 1];
    const cells = p.cells
      .map((v, i) => {
        const o = owner.get(i);
        const fresh = prev && !prev.includes(i);
        // the computer's reply pops a beat after yours
        const anim = fresh ? (state.mode === 'ai' && o === 2 ? 'late' : 'pop') : '';
        const label = `Row ${Math.floor(i / N) + 1}, column ${(i % N) + 1}: ${v}${o ? `, taken by ${n[o]}` : lit.has(i) ? ', can be taken now' : ''}`;
        return `<button type="button" class="xf-cell ${v < 0 ? 'neg' : ''} ${o ? `p${o}` : ''} ${lit.has(i) ? (myTurn ? 'lit' : 'lit wait') : ''} ${i === last ? 'last' : ''} ${anim}" data-i="${i}" ${!lit.has(i) || !myTurn ? 'aria-disabled="true"' : ''} aria-label="${label}">${v}</button>`;
      })
      .join('');
    const line = PLAYER[turn].line;
    const msg = done
      ? `Game over: ${t[0] === t[1] ? "it's a draw" : `${n[t[0] > t[1] ? 1 : 2]} ${n[t[0] > t[1] ? 1 : 2] === 'You' ? 'win' : 'wins'}`}`
      : state.mode === 'link' && !myTurn
        ? `Waiting for ${state.opp || 'your friend'} to take a number from the ${line}`
        : state.mode === 'pass'
          ? `${n[turn]}: take a number from the lit ${line}`
          : `Your turn: take a number from the lit ${line}`;
    // screen readers hear the other side's pick (the computer's reply, or a friend's move from their link)
    if (prev && picks.length > prev.length && state.mode !== 'pass') {
      const theirs = picks.filter((i, k) => !prev.includes(i) && (k % 2) + 1 !== mine(state));
      if (theirs.length) announce?.(`${state.mode === 'ai' ? 'The computer' : state.opp || 'Your friend'} took ${where(theirs[theirs.length - 1])}. ${msg}.`);
    }
    const more = done && !isLink
      ? `<div class="xf-more"><h3>Play this board again</h3>
        <button class="xf-mode" data-new="link"><span>🔗</span><div><b>Challenge a friend</b><small>Make a move, send the link, take turns whenever you like.</small></div></button>
        <button class="xf-mode" data-new="pass"><span>📱</span><div><b>Pass and play</b><small>Two players, one phone. Today's result stays as it is.</small></div></button></div>`
      : state.mode === 'pass' && !done
        ? `<p class="xf-note">Pass and play counts as a draw in your stats, whoever wins.</p>`
        : '';
    const sendBtn = state.mode === 'link' && !done && !myTurn && picks.length
      ? `<div class="xf-actions"><button class="pf-btn" data-act="send">📨 Send your move</button></div><p class="xf-note">Send this link to your friend. When they reply with theirs, open it here to continue.</p>`
      : state.mode === 'link' && !done && !picks.length
        ? `<p class="xf-note">You're player 1 (rows). Make your first pick, then send the link.</p>`
        : '';
    root.innerHTML = `${style}
      <div class="xf-score"><div class="xf-side p1 ${!done && turn === 1 ? 'now' : ''}"><b>${t[0]}</b><small>🟦 ${n[1]}</small></div><span class="xf-vs">vs</span><div class="xf-side p2 ${!done && turn === 2 ? 'now' : ''}"><b>${t[1]}</b><small>🟥 ${n[2]}</small></div></div>
      <div class="xf-turn" role="status">${msg}</div>
      <div class="xf-board" role="group" aria-label="Crossfire board, ${N} by ${N}">${cells}</div>
      ${sendBtn}${more}`;
    root.onclick = async (e) => {
      const nb = e.target.closest('[data-new]');
      if (nb) return openGame(nb.dataset.new);
      const c = e.target.closest('[data-i]');
      if (c) {
        if (status !== 'playing') return;
        if (!myTurn) return toast(state.mode === 'link' ? 'Wait for your friend\'s move' : 'Not your turn');
        return dispatch({ type: 'pick', i: Number(c.dataset.i) });
      }
      if (e.target.closest('[data-act=send]')) {
        const nick = (() => {
          try {
            return localStorage.getItem('pf:nick') || '';
          } catch {
            return '';
          }
        })();
        const text = this.linkShare(state, p, { url: location.href, nick });
        if (matchMedia('(pointer: coarse)').matches && navigator.share) {
          try {
            return await navigator.share({ text });
          } catch (err) {
            if (err?.name === 'AbortError') return;
          }
        }
        try {
          await navigator.clipboard.writeText(text);
          toast('Copied! Send it to your friend');
        } catch {
          prompt('Copy this link for your friend:', text);
        }
      }
    };
    grid?.(root, { cols: N, start: [...lit][0] });
  },
};
