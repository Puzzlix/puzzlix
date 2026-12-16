// Lanterns: tap a lantern to flip it and its four neighbours. Light every lantern.
// Scored by moves against par (the fewest taps possible), not by guesses. You can't lose.

// Board size comes from the puzzle (5, 6 or 7); old puzzles are 5x5.
const sizeOf = (p) => p?.size || 5;
let seen = null; // last rendered board, so only flipped lanterns animate (browser only)
const PER_ROW = 5; // share-grid squares per row

function neighbours(i, N) {
  const r = Math.floor(i / N);
  const c = i % N;
  const out = [i];
  if (r > 0) out.push(i - N);
  if (r < N - 1) out.push(i + N);
  if (c > 0) out.push(i - 1);
  if (c < N - 1) out.push(i + 1);
  return out;
}

function press(board, i) {
  const N = Math.round(Math.sqrt(board.length));
  const b = board.split('');
  for (const j of neighbours(i, N)) b[j] = b[j] === '1' ? '0' : '1';
  return b.join('');
}

/** Every set of taps that lights the board, by light-chasing from each first-row pattern. Fewest first. */
export function solutions(board) {
  const N = Math.round(Math.sqrt(board.length));
  const sols = [];
  for (let mask = 0; mask < 1 << N; mask++) {
    let b = board;
    const taps = [];
    for (let c = 0; c < N; c++) if (mask & (1 << c)) (b = press(b, c)), taps.push(c);
    for (let r = 1; r < N; r++)
      for (let c = 0; c < N; c++)
        if (b[(r - 1) * N + c] === '0') (b = press(b, r * N + c)), taps.push(r * N + c);
    if (!b.includes('0')) sols.push(taps);
  }
  return sols.sort((a, b) => a.length - b.length);
}

const stars = (moves, par) => (moves <= par ? '⭐⭐⭐' : moves <= par + 4 ? '⭐⭐' : '⭐');

export default {
  id: 'lanterns',
  title: 'Lanterns',
  icon: '🏮',
  accent: '#ffa62b',
  level: 'easy',
  tagline: 'Light every lantern in as few taps as you can. A new board every day.',
  statsTitle: 'Stars',
  statsBuckets: ['⭐⭐⭐', '⭐⭐', '⭐'],
  showTimer: true,
  howToPlay: `
    <p>Tap a lantern to flip it <b>and its four neighbours</b> (up, down, left, right).</p>
    <p>Light <b>every</b> lantern. Today's board can be solved in <b>par</b> taps.</p>
    <p>⭐⭐⭐ at par · ⭐⭐ within 4 of par · ⭐ any finish</p>
    <p>Undo and Restart are free, but every tap counts.</p>`,
  seoTitle: "Lanterns: Free Daily Lights Out Puzzle",
  seoDescription: "Tap a lantern to flip it and its neighbours, and light the whole board in as few taps as you can. A free daily lights out puzzle with a new board every day.",
  // Shown under the game as plain page text (search engines read it); keep it spoiler-free.
  about: `
    <h3>A daily lights out puzzle</h3>
    <p>Lanterns is a classic lights out style logic puzzle. Each tap flips a lantern and the four lanterns next to it, so lighting one
    can put out another. Light every lantern on the board, and try to do it in par: the fewest taps that can solve today's board.
    You can't lose, so it's all about stars.</p>
    <h3>Bigger boards as the week goes on</h3>
    <p>Early in the week the board is 5x5 with a short par. Midweek the par gets longer, Friday and Saturday move to a 6x6 board,
    and Sunday's expert puzzle is a 7x7 board.</p>
    <h3>Tips</h3>
    <ul><li>The order of your taps doesn't matter, only which lanterns you tap.</li>
    <li>Tapping the same lantern twice cancels out, so a perfect solve never taps one twice.</li>
    <li>Try working row by row: tap under each dark lantern to light it, then fix the last row.</li></ul>`,

  validatePuzzle(p) {
    const n = sizeOf(p);
    if (![5, 6, 7].includes(n)) return 'size must be 5, 6 or 7';
    if (typeof p.board !== 'string' || p.board.length !== n * n || !/^[01]+$/.test(p.board)) return `board must be ${n * n} chars of 0/1`;
    if (!p.board.includes('0')) return 'board is already solved';
    const sols = solutions(p.board);
    if (!sols.length) return 'board has no solution';
    if (sols[0].length !== p.par) return `par is ${p.par} but the fewest taps is ${sols[0].length}`;
    return null;
  },

  init: (p) => ({ board: p.board, taps: [], moves: 0 }),

  // Moves: {type:'tap', i} | {type:'undo'} | {type:'restart'}
  applyMove(state, move, p) {
    if (move.type === 'tap') {
      if (!(Number.isInteger(move.i) && move.i >= 0 && move.i < state.board.length)) return { error: 'bad cell' };
      return { state: { board: press(state.board, move.i), taps: [...state.taps, move.i], moves: state.moves + 1 } };
    }
    if (move.type === 'undo') {
      if (!state.taps.length) return { error: 'nothing to undo', message: false };
      const last = state.taps[state.taps.length - 1];
      return { state: { board: press(state.board, last), taps: state.taps.slice(0, -1), moves: state.moves } };
    }
    if (move.type === 'restart') return { state: { board: p.board, taps: [], moves: state.moves } };
    return { error: 'unknown move' };
  },

  status: (state) => (state.board.includes('0') ? 'playing' : 'won'),
  attempts: (state) => state.moves,
  statsBucket: (state, p) => stars(state.moves, p.par),
  shareSummary: (state, p, x) => `${stars(state.moves, p.par)} ${state.moves} taps (par ${p.par})${x?.time ? ` · ${x.time}` : ''}`,
  // One square per tap: yellow up to par, red beyond. No spoilers: it never shows where you tapped.
  shareRows(state, p) {
    const sq = [...Array(state.moves)].map((_, i) => (i < p.par ? '🟨' : '🟥'));
    const rows = [];
    for (let i = 0; i < sq.length; i += PER_ROW) rows.push(sq.slice(i, i + PER_ROW).join(''));
    return rows.length > 6 ? [...rows.slice(0, 5), '🟥🟥➕'] : rows;
  },
  winMessage: (state, p) => (state.moves <= p.par ? 'Perfect, right on par!' : state.moves <= p.par + 4 ? 'Lit up!' : 'All lit!'),

  solve(p) {
    const best = solutions(p.board)[0];
    if (!best) return { solved: false, moves: [] };
    return { solved: true, tries: best.length, moves: best.map((i) => ({ type: 'tap', i })) };
  },

  scoreInfo: (state, p) => ({ skill: Math.max(0, 1 - (state.moves - p.par) / (2 * p.par)), targetSec: 30 + p.par * 6 }),

  render(root, { state, puzzle, status, dispatch, date, grid }) {
    const N = sizeOf(puzzle);
    const cellPx = N === 5 ? 60 : N === 6 ? 52 : 44;
    const cellVw = N === 5 ? 16.5 : N === 6 ? 13.5 : 11.5;
    const off = status !== 'playing' ? 'disabled' : '';
    const prev = seen && seen.date === date ? seen.board : null;
    seen = { date, board: state.board };
    const won = status === 'won';
    const cells = state.board
      .split('')
      .map((v, i) => {
        const anim = prev && prev[i] !== v ? (v === '1' ? 'pop' : 'dim') : '';
        const wave = won && prev && prev !== state.board ? ` style="animation-delay:${(Math.floor(i / N) + (i % N)) * 70}ms"` : '';
        return `<button class="ln-cell ${v === '1' ? 'on' : ''} ${anim} ${wave ? 'wave' : ''}" data-i="${i}" ${off}${wave} aria-label="lantern ${i + 1} ${v === '1' ? 'lit' : 'dark'}">${v === '1' ? '🏮' : ''}</button>`;
      })
      .join('');
    root.innerHTML = `<style>
      .ln-info{display:flex;gap:8px;margin-bottom:12px;font-size:.95rem}
      .ln-info span{background:var(--card);box-shadow:inset 0 0 0 1.5px var(--line);border-radius:999px;padding:4px 12px;color:var(--muted)}.ln-info b{color:var(--fg)}
      .ln-board{display:grid;grid-template-columns:repeat(${N},min(${cellPx}px,${cellVw}vw));gap:7px;margin-bottom:16px;padding:10px;border-radius:22px;background:color-mix(in srgb,var(--fg) 5%,transparent)}
      .ln-cell{height:min(${cellPx}px,${cellVw}vw);border-radius:16px;border:2px solid var(--line);background:color-mix(in srgb,var(--fg) 7%,var(--card));font-size:1.9rem;transition:background .2s,border-color .2s,box-shadow .2s}
      .ln-cell.on{background:radial-gradient(circle,#ffd66b66 0,#ffb13b22 60%,transparent 72%),var(--card);border-color:var(--accent);box-shadow:0 0 18px -4px #ffb13b99}
      .ln-cell.pop{animation:pf-pop .25s ease}
      .ln-cell.dim{animation:ln-dim .25s ease}
      .ln-cell.wave{animation:pf-bounce .5s ease both}
      @keyframes ln-dim{40%{transform:scale(.88)}}
      .ln-actions{display:flex;gap:8px;width:100%;max-width:340px}
      .ln-actions button{flex:1;height:50px;border-radius:14px;border:0;background:var(--card-2);font-weight:700;box-shadow:inset 0 0 0 2px var(--line),0 4px 0 var(--line)}
      .ln-actions button:not(:disabled):active{transform:translateY(3px)!important;box-shadow:0 1px 0 var(--line)}
      button:disabled{opacity:.55;cursor:default}
      .ln-cell:disabled{opacity:1}
    </style>
    <div class="ln-info"><span>Taps <b>${state.moves}</b></span><span>Par <b>${puzzle.par}</b></span><span>Lit <b>${state.board.split('1').length - 1}</b>/${N * N}</span></div>
    <div class="ln-board">${cells}</div>
    <div class="ln-actions"><button data-act="undo" ${off}>↶ Undo</button><button data-act="restart" ${off}>⟲ Restart</button></div>`;
    root.onclick = (e) => {
      const c = e.target.closest('[data-i]');
      if (c) return dispatch({ type: 'tap', i: Number(c.dataset.i) });
      const a = e.target.closest('[data-act]');
      if (a) dispatch({ type: a.dataset.act });
    };
    grid?.(root, { cols: N }); // keyboard: one Tab stop, arrows move between cells, focus stays after a press
  },

  /** Make-your-own: design a board of dark lanterns. Par is worked out for you. Browser only. */
  maker(root, { submit }) {
    const N = 5;
    let board = '1111110001101011000111111';
    const draw = () => {
      const sols = board.includes('0') ? solutions(board) : [];
      const ok = sols.length > 0;
      root.innerHTML = `<style>
        .lm-board{display:grid;grid-template-columns:repeat(${N},52px);gap:6px;justify-content:center;margin:8px 0}
        .lm-c{height:52px;border-radius:14px;border:2px solid var(--line);background:var(--card-2);font-size:1.6rem}
        .lm-c.on{border-color:var(--accent);background:var(--card)}
        .lm-info{text-align:center;color:var(--muted);font-size:.92rem;margin:8px 0}.lm-info b{color:var(--fg)}</style>
        <p class="lm-info">Tap squares to set which lanterns start dark. Your friend has to light them all.</p>
        <div class="lm-board">${board.split('').map((v, i) => `<button class="lm-c ${v === '1' ? 'on' : ''}" data-i="${i}">${v === '1' ? '🏮' : ''}</button>`).join('')}</div>
        <p class="lm-info">${!board.includes('0') ? 'Make at least one lantern dark.' : ok ? `Solvable in <b>${sols[0].length}</b> taps (par)` : '❌ This board can\'t be solved. Change a square or two.'}</p>`;
      root.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => {
        const i = Number(b.dataset.i);
        board = board.slice(0, i) + (board[i] === '1' ? '0' : '1') + board.slice(i + 1);
        draw();
      }));
      submit(ok ? { board, par: sols[0].length } : null);
    };
    draw();
  },

  onKey(e, { dispatch }) {
    if (e.key === 'z' || e.key === 'u') dispatch({ type: 'undo' });
  },
};
