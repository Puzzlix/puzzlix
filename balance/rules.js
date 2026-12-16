// Balance: fill the grid with two shapes. Every row and column holds as many of one as the other,
// never three of a kind in a line, no two rows (or columns) the same, and the = and × signs between cells must hold.
// Can't lose: scored on mistakes and time. A cell is judged only once the player settles on it (moves to another cell,
// or ~2 s idle → {type:'settle'}), so passing through a circle on the way to a diamond never counts.
// Puzzles: { size: 6|8|10, solution: '1'/'2' per cell, givens: [cell], hints: [[a, b, '=' | 'x']], difficulty }

let seen = null;
let settleTimer = null;
const SETTLE_MS = 2000; // idle time before the cell you're on is judged
let press = null; // long-press timer (touch)
let pressed = false;
let touchy = false; // last press was touch/pen

const rowsCache = new Map();
/** Every legal line of length N: balanced, no three in a row. */
function lines(N) {
  if (rowsCache.has(N)) return rowsCache.get(N);
  const out = [];
  for (let m = 0; m < 1 << N; m++) {
    const r = [...Array(N)].map((_, k) => ((m >> k) & 1) + 1);
    if (r.filter((x) => x === 1).length !== N / 2) continue;
    if (r.some((x, k) => k >= 2 && x === r[k - 1] && x === r[k - 2])) continue;
    out.push(r);
  }
  rowsCache.set(N, out);
  return out;
}

/** Every grid that fits the clues (stops after `limit`). Row by row over the legal lines. */
export function solutions(p, limit = 2) {
  const N = p.size;
  const sol = p.solution;
  const fixed = new Map(p.givens.map((i) => [i, Number(sol[i])]));
  const horiz = [...Array(N)].map(() => []);
  const vert = [...Array(N)].map(() => []);
  for (const [a, b, t] of p.hints) {
    const [lo, hi] = a < b ? [a, b] : [b, a];
    if (hi - lo === 1) horiz[Math.floor(lo / N)].push([lo % N, hi % N, t]);
    else vert[Math.floor(hi / N)].push([lo % N, t]); // between row r-1 and r, column c
  }
  const L = lines(N);
  const grid = [];
  const colCount = Array(N).fill(0); // how many 1s so far per column
  const out = [];
  const distinctCols = () => {
    const cols = new Set();
    for (let c = 0; c < N; c++) cols.add(grid.map((row) => row[c]).join(''));
    return cols.size === N;
  };
  (function go(r) {
    if (out.length >= limit) return;
    if (r === N) return void (distinctCols() && out.push(grid.flat().join('')));
    for (const row of L) {
      if (grid.includes(row)) continue; // no two rows the same
      let ok = true;
      for (let c = 0; c < N && ok; c++) {
        const f = fixed.get(r * N + c);
        if (f && f !== row[c]) ok = false;
        if (r >= 2 && row[c] === grid[r - 1][c] && row[c] === grid[r - 2][c]) ok = false;
        const ones = colCount[c] + (row[c] === 1);
        if (ones > N / 2 || r + 1 - ones > N / 2) ok = false;
      }
      if (!ok) continue;
      if (horiz[r].some(([a, b, t]) => (row[a] === row[b]) !== (t === '='))) continue;
      if (r > 0 && vert[r].some(([c, t]) => (row[c] === grid[r - 1][c]) !== (t === '='))) continue;
      grid.push(row);
      row.forEach((x, c) => (colCount[c] += x === 1));
      go(r + 1);
      row.forEach((x, c) => (colCount[c] -= x === 1));
      grid.pop();
    }
  })(0);
  return out;
}

/** Makes a puzzle with one answer. `extra` = clues added back on easier days. */
export function generate(N, extra, rnd) {
  const pick = (n) => Math.floor(rnd() * n);
  const shuffle = (a) => {
    for (let k = a.length - 1; k > 0; k--) {
      const j = pick(k + 1);
      [a[k], a[j]] = [a[j], a[k]];
    }
    return a;
  };
  // random answer: shuffle the line order and take the first full grid
  const L = shuffle([...lines(N)]);
  rowsCache.set(N, L);
  const answer = solutions({ size: N, solution: '', givens: [], hints: [] }, 1)[0];
  const clues = [];
  for (let i = 0; i < N * N; i++) clues.push({ g: i });
  for (let i = 0; i < N * N; i++) {
    if (i % N < N - 1) clues.push({ h: [i, i + 1] });
    if (i + N < N * N) clues.push({ h: [i, i + N] });
  }
  shuffle(clues);
  const build = (cs) => ({
    size: N,
    solution: answer,
    givens: cs.filter((c) => c.g !== undefined).map((c) => c.g).sort((a, b) => a - b),
    hints: cs.filter((c) => c.h).map((c) => [...c.h, answer[c.h[0]] === answer[c.h[1]] ? '=' : 'x']),
  });
  // add clues until there's one answer, then drop any that aren't needed
  const used = [];
  for (const c of clues) {
    used.push(c);
    if (used.length > N && solutions(build(used)).length === 1) break;
  }
  for (const c of [...used]) {
    const fewer = used.filter((x) => x !== c);
    if (solutions(build(fewer)).length === 1) used.splice(used.indexOf(c), 1);
  }
  const rest = clues.filter((c) => !used.includes(c) && c.g !== undefined);
  for (let k = 0; k < extra && k < rest.length; k++) used.push(rest[k]);
  return build(used);
}

/** Cells that break a rule right now (triples, too many of one shape, a broken sign). */
function broken(p, cells) {
  const N = p.size;
  const bad = new Set();
  const at = (r, c) => cells[r * N + c];
  for (let r = 0; r < N; r++)
    for (let c = 0; c < N; c++) {
      const v = at(r, c);
      if (!v) continue;
      if (c >= 2 && at(r, c - 1) === v && at(r, c - 2) === v) [0, 1, 2].forEach((k) => bad.add(r * N + c - k));
      if (r >= 2 && at(r - 1, c) === v && at(r - 2, c) === v) [0, 1, 2].forEach((k) => bad.add((r - k) * N + c));
    }
  for (let k = 0; k < N; k++)
    for (const v of [1, 2]) {
      const row = [...Array(N)].map((_, c) => k * N + c);
      const col = [...Array(N)].map((_, r) => r * N + k);
      for (const line of [row, col]) if (line.filter((i) => cells[i] === v).length > N / 2) line.forEach((i) => cells[i] === v && bad.add(i));
    }
  for (const [a, b, t] of p.hints) if (cells[a] && cells[b] && (cells[a] === cells[b]) !== (t === '=')) (bad.add(a), bad.add(b));
  // two full rows (or columns) that are the same
  for (const lineOf of [(k, j) => k * N + j, (k, j) => j * N + k]) {
    const full = new Map();
    for (let k = 0; k < N; k++) {
      const idx = [...Array(N)].map((_, j) => lineOf(k, j));
      if (idx.some((i) => !cells[i])) continue;
      const key = idx.map((i) => cells[i]).join('');
      if (full.has(key)) [...idx, ...full.get(key)].forEach((i) => bad.add(i));
      else full.set(key, idx);
    }
  }
  return bad;
}

function initState(p) {
  const cells = Array(p.size * p.size).fill(0);
  for (const g of p.givens) cells[g] = Number(p.solution[g]);
  return { cells, mistakes: 0, history: [], pending: null, pendingWasBad: false };
}

/** Judge the cell the player was working on: a mistake if it now breaks a rule it didn't break before. */
function settle(p, state) {
  const i = state.pending;
  if (i === null || i === undefined) return state;
  const bad = state.cells[i] !== 0 && broken(p, state.cells).has(i) && !state.pendingWasBad;
  return { ...state, mistakes: state.mistakes + (bad ? 1 : 0), pending: null, pendingWasBad: false };
}

const demo = (steps) =>
  `<div class="pf-demo" aria-hidden="true"><div class="pf-demo-stage">${steps.map(([art, cap]) => `<figure class="pf-demo-step">${art}<figcaption>${cap}</figcaption></figure>`).join('')}</div><div class="pf-demo-dots"><i></i><i></i><i></i></div></div>`;
// One row of 4 in the demo: two circles force a diamond, then the row balances.
const DEMO = (() => {
  const circ = '<i style="width:60%;height:60%;border-radius:50%;background:#f59e0b;display:block"></i>';
  const dia = '<i style="width:48%;height:48%;background:#3b82f6;transform:rotate(45deg);border-radius:3px;display:block"></i>';
  const row = (cells, tap, sign) =>
    `<div style="position:relative;display:grid;grid-template-columns:repeat(4,36px);gap:6px">${cells
      .map((c) => `<span style="height:36px;border-radius:9px;border:2px solid var(--line);background:var(--card);display:grid;place-items:center">${c === 1 ? circ : c === 2 ? dia : ''}</span>`)
      .join('')}${sign ? `<span style="position:absolute;left:${3 * 42 - 3}px;top:18px;transform:translate(-50%,-50%);width:20px;height:20px;border-radius:50%;background:var(--fg);color:var(--card);font-weight:800;font-size:14px;line-height:20px;text-align:center">=</span>` : ''}${tap !== undefined ? `<i class="pf-demo-tap" style="left:${tap * 42 + 18}px;top:18px"></i>` : ''}</div>`;
  return demo([
    [row([1, 1, 0, 0], 1), 'Tap: circle, then diamond, then empty'],
    [row([1, 1, 2, 0], 2), 'Never <b>three</b> of a kind in a line'],
    [row([1, 1, 2, 2], undefined, true), 'Half and half. <b>=</b> means the same, <b>×</b> different'],
  ]);
})();
const rating = (m) => (m === 0 ? '⭐⭐⭐' : m <= 2 ? '⭐⭐' : '⭐');
const SHAPE = ['', '<i class="bl-a"></i>', '<i class="bl-b"></i>'];

export default {
  id: 'balance',
  title: 'Balance',
  icon: '☯️',
  accent: '#14b8a6',
  level: 'medium',
  tagline: 'Two shapes, perfectly balanced. Fill the grid by logic alone. A new grid every day.',
  statsTitle: 'Stars',
  statsBuckets: ['⭐⭐⭐', '⭐⭐', '⭐'],
  showTimer: true,
  howToPlay: `${DEMO}
    <p>Fill every cell with a <b>circle</b> or a <b>diamond</b>.</p>
    <p>Each <b>row</b> and <b>column</b> has as many circles as diamonds, and never <b>three of a kind</b> in a line.</p>
    <p>No two rows are the same, and no two columns are the same.</p>
    <p><b>=</b> between two cells means they match. <b>×</b> means they are different.</p>
    <p>Tap a cell to cycle circle, diamond, empty, or <b>right-click / press and hold</b> for a diamond straight away. Keyboard: arrows move, Space cycles, C and D place a shape.</p>
    <p>A shape is judged when you move on to another cell (or after 2 seconds). If it breaks a rule it turns red and counts as a mistake.</p>`,
  seoTitle: 'Balance: Free Daily Binary Logic Puzzle',
  seoDescription: 'Fill the grid with circles and diamonds so every row and column is balanced, with no three in a row. A free daily logic puzzle.',
  about: `
    <h3>A daily balance puzzle</h3>
    <p>Balance is a two-symbol logic puzzle. Every row and column holds the same number of circles and diamonds, no three of the
    same shape sit next to each other in a line, no two rows or columns are identical, and the = and × signs tell you which neighbours
    match. Each grid has exactly one answer.</p>
    <h3>Harder through the week</h3>
    <p>Early in the week the grid is 6x6 with plenty of shapes already placed. Later boards give fewer clues, Friday and Saturday move to 8x8,
    and Sunday's expert grid is 10x10.</p>
    <h3>Tips</h3>
    <ul><li>Two of a kind side by side? The cells on either end must be the other shape.</li>
    <li>A gap between two of a kind must be the other shape too.</li>
    <li>Once a row has its half of one shape, the rest of it is the other shape.</li>
    <li>A row with only two gaps left can't copy a finished row: that often decides which way round they go.</li></ul>`,

  validatePuzzle(p) {
    const N = p.size;
    if (![6, 8, 10].includes(N)) return 'size must be 6, 8 or 10';
    if (typeof p.solution !== 'string' || p.solution.length !== N * N || !/^[12]+$/.test(p.solution)) return 'bad solution';
    const sols = solutions(p);
    if (sols.length !== 1) return sols.length ? 'more than one answer' : 'no answer';
    if (sols[0] !== p.solution) return 'solution does not match';
    return null;
  },

  init: (p) => initState(p),

  // Moves: {type:'tap', i} (circle → diamond → empty) | {type:'put', i, v} (a chosen shape, judged on settle like a tap) |
  //   {type:'set', i, v} (judged at once: solver, replays) | {type:'settle'} | {type:'undo'} | {type:'clear'}
  applyMove(state, move, p) {
    const NN = p.size * p.size;
    if (move.type === 'tap' || move.type === 'set' || move.type === 'put') {
      if (!(Number.isInteger(move.i) && move.i >= 0 && move.i < NN)) return { error: 'bad cell' };
      if (p.givens.includes(move.i)) return { error: 'given', message: false };
      const v = move.type === 'tap' ? (state.cells[move.i] + 1) % 3 : move.v;
      if (![0, 1, 2].includes(v) || v === state.cells[move.i]) return { error: 'same', message: false };
      // moving to another cell settles the one before it
      const base = state.pending !== null && state.pending !== undefined && state.pending !== move.i ? settle(p, state) : state;
      const fresh = base.pending === null || base.pending === undefined;
      const cells = [...base.cells];
      cells[move.i] = v;
      // taps on the same cell are one change: a single Undo clears it back to how it was
      const backToStart = !fresh && base.history.at(-1)?.join() === cells.join();
      const next = {
        cells,
        mistakes: base.mistakes,
        history: fresh ? [...base.history, base.cells] : backToStart ? base.history.slice(0, -1) : base.history,
        pending: backToStart ? null : move.i, // cycled back to where it started: nothing to judge
        pendingWasBad: fresh ? base.cells[move.i] !== 0 && broken(p, base.cells).has(move.i) : backToStart ? false : base.pendingWasBad,
      };
      // a set move (keyboard, solver, replay) is final straight away
      return { state: move.type === 'set' ? settle(p, next) : next };
    }
    if (move.type === 'settle') {
      if (state.pending === null || state.pending === undefined) return { error: 'nothing to settle', message: false };
      return { state: settle(p, state) };
    }
    if (move.type === 'undo') {
      if (!state.history.length) return { error: 'nothing to undo', message: false };
      return { state: { cells: state.history[state.history.length - 1], mistakes: state.mistakes, history: state.history.slice(0, -1), pending: null, pendingWasBad: false } };
    }
    if (move.type === 'clear') {
      const fresh = initState(p).cells;
      if (fresh.join() === state.cells.join()) return { error: 'empty', message: false };
      return { state: { cells: fresh, mistakes: state.mistakes, history: [...state.history, state.cells], pending: null, pendingWasBad: false } };
    }
    return { error: 'unknown move' };
  },

  status: (state, p) => (state.cells.join('') === p.solution ? 'won' : 'playing'),
  attempts: (state) => state.mistakes,
  statsBucket: (state) => rating(state.mistakes),
  scoreInfo: (state, p) => ({ skill: Math.max(0, 1 - state.mistakes * 0.15), targetSec: { 6: 100, 8: 240, 10: 420 }[p.size] || 240 }),
  shareSummary: (state, p, x) => `${rating(state.mistakes)} ${state.mistakes ? `${state.mistakes} mistake${state.mistakes > 1 ? 's' : ''}` : 'no mistakes'}${x?.time ? ` · ⏱️${x.time}` : ''}`,
  shareRows: (state) => ['🟠🔷🟠🔷', state.mistakes ? '🟥'.repeat(Math.min(state.mistakes, 8)) : '✅'],
  winMessage: (state) => (state.mistakes ? 'Balanced!' : 'Perfect balance!'),

  solve(p) {
    const sol = solutions(p)[0];
    if (!sol) return { solved: false, moves: [] };
    const moves = [];
    for (let i = 0; i < sol.length; i++) if (!p.givens.includes(i)) moves.push({ type: 'set', i, v: Number(sol[i]) });
    return { solved: true, tries: 0, moves };
  },

  render(root, { state, puzzle, status, dispatch, date, grid }) {
    const N = puzzle.size;
    const off = status !== 'playing' ? 'disabled' : '';
    const prev = seen && seen.date === date ? seen.cells : null;
    seen = { date, cells: [...state.cells] };
    const pending = state.pending ?? null;
    // The cell being worked on isn't judged (or shown red) until the player settles on it.
    clearTimeout(settleTimer);
    if (pending !== null && status === 'playing') settleTimer = setTimeout(() => dispatch({ type: 'settle' }), SETTLE_MS);
    const shown = pending !== null ? state.cells.map((v, i) => (i === pending ? 0 : v)) : state.cells;
    const bad = broken(puzzle, shown);
    const won = status === 'won';
    const px = { 6: 52, 8: 40, 10: 34 }[N];
    const vw = { 6: 13.2, 8: 10, 10: 7.8 }[N];
    const gap = N === 10 ? 4 : 6;
    const badge = { 6: 24, 8: 22, 10: 19 }[N];
    // a sign rides on the right or bottom edge of the first of its two cells
    const signAt = new Map();
    const said = new Map(); // cell -> spoken clues, e.g. "equal to the cell on the right"
    const speak = (i, txt) => said.set(i, [...(said.get(i) || []), txt]);
    for (const [a, b, t] of puzzle.hints) {
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const side = hi - lo === 1 ? 'r' : 'd';
      const rel = t === '=' ? 'same as' : 'different from';
      signAt.set(lo, [...(signAt.get(lo) || []), `<span class="bl-sign ${side}" aria-hidden="true">${t === '=' ? '=' : '×'}</span>`]);
      speak(lo, `${rel} the cell ${side === 'r' ? 'to the right' : 'below'}`);
      speak(hi, `${rel} the cell ${side === 'r' ? 'to the left' : 'above'}`);
    }
    const cells = state.cells
      .map((v, i) => {
        const g = puzzle.givens.includes(i);
        const anim = prev && prev[i] !== v && v ? 'pop' : '';
        const wave = won ? ` style="animation-delay:${(Math.floor(i / N) + (i % N)) * 45}ms"` : '';
        const empty = state.cells.filter((v) => !v).length;
        const last = won || empty > 3 ? '' : v ? '' : 'last'; // point at the last few empty cells
        const label = [`Row ${Math.floor(i / N) + 1}, column ${(i % N) + 1}: ${['empty', 'circle', 'diamond'][v]}`, g ? 'given' : '', bad.has(i) ? 'breaks a rule' : '', ...(said.get(i) || [])]
          .filter(Boolean)
          .join(', ');
        return `<button class="bl-cell ${last} ${g ? 'given' : ''} ${bad.has(i) ? 'bad' : ''} ${anim} ${won ? 'wave' : ''}" data-i="${i}" ${off}${wave} aria-label="${label}">${SHAPE[v]}${(signAt.get(i) || []).join('')}</button>`;
      })
      .join('');
    root.innerHTML = `<style>
      .bl-info{display:flex;gap:8px;margin-bottom:12px;font-size:.95rem}
      .bl-info span{background:var(--card);box-shadow:inset 0 0 0 1.5px var(--line);border-radius:999px;padding:4px 12px;color:var(--muted)}.bl-info b{color:var(--fg)}
      .bl-board{position:relative;display:grid;grid-template-columns:repeat(${N},min(${px}px,${vw}vw));gap:${gap}px;padding:8px;border-radius:18px;background:color-mix(in srgb,var(--fg) 5%,transparent);margin-bottom:16px}
      .bl-cell{position:relative;height:min(${px}px,${vw}vw);border-radius:${N === 10 ? 9 : 12}px;border:2px solid var(--line);background:var(--card);display:grid;place-items:center;padding:0}
      .bl-cell.given{background:var(--card-2);border-style:dashed}
      .bl-cell.last{border-color:var(--accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 35%,transparent);animation:bl-glow 1.6s ease-in-out infinite}
      @keyframes bl-glow{50%{box-shadow:0 0 0 6px color-mix(in srgb,var(--accent) 15%,transparent)}}
      .bl-cell:focus-visible{outline:3px solid var(--fg);outline-offset:2px;z-index:3}
      .bl-cell.bad{border-color:var(--bad);background:color-mix(in srgb,var(--bad) 18%,var(--card))}
      .bl-cell:disabled{opacity:1;cursor:default}
      .bl-cell.pop{animation:pf-pop .22s ease}.bl-cell.wave{animation:pf-bounce .5s ease both}
      .bl-a{width:58%;height:58%;border-radius:50%;background:#f59e0b;display:block}
      .bl-b{width:48%;height:48%;background:#3b82f6;transform:rotate(45deg);border-radius:4px;display:block}
      .bl-sign{position:absolute;z-index:2;transform:translate(-50%,-50%);width:${badge}px;height:${badge}px;border-radius:50%;background:var(--fg);color:var(--card);font-size:${badge - 5}px;font-weight:800;line-height:${badge}px;text-align:center;pointer-events:none;box-shadow:0 0 0 2px var(--card)}
      .bl-sign.r{left:calc(100% + ${gap / 2}px + 2px);top:50%}.bl-sign.d{top:calc(100% + ${gap / 2}px + 2px);left:50%}
      .bl-actions{display:flex;gap:8px;width:100%;max-width:340px}
      .bl-actions button{flex:1;height:50px;border-radius:14px;border:0;background:var(--card-2);font-weight:700;box-shadow:inset 0 0 0 2px var(--line),0 4px 0 var(--line)}
      .bl-actions button:disabled{opacity:.55}
    </style>
    <div class="bl-info"><span>Filled <b>${state.cells.filter(Boolean).length}</b>/${N * N}</span><span>Mistakes <b>${state.mistakes}</b></span></div>
    <div class="bl-board" role="group" aria-label="Balance grid, ${N} by ${N}">${cells}</div>
    <div class="bl-actions"><button data-act="undo" ${off}>↶ Undo</button><button data-act="clear" ${off}>⟲ Clear</button></div>`;
    root.onclick = (e) => {
      const c = e.target.closest('[data-i]');
      if (c) {
        if (pressed) return void (pressed = false); // that touch was a long-press: the diamond is already down
        return dispatch({ type: 'tap', i: Number(c.dataset.i) });
      }
      const a = e.target.closest('[data-act]');
      if (a) dispatch({ type: a.dataset.act });
    };
    // Straight to a diamond: right-click, or press and hold on a touch screen. (On a diamond it clears the cell.)
    const diamond = (i) => dispatch({ type: 'put', i, v: state.cells[i] === 2 ? 0 : 2 });
    root.oncontextmenu = (e) => {
      const c = e.target.closest('[data-i]');
      if (!c || off) return;
      e.preventDefault();
      if (touchy) return; // on touch screens the long-press timer places it
      diamond(Number(c.dataset.i));
    };
    root.onpointerdown = (e) => {
      const c = e.target.closest('[data-i]');
      clearTimeout(press);
      pressed = false;
      touchy = e.pointerType !== 'mouse';
      if (!c || off || !touchy) return;
      press = setTimeout(() => ((pressed = true), diamond(Number(c.dataset.i))), 450);
    };
    root.onpointerup = root.onpointercancel = () => clearTimeout(press);
    // Moving to another cell settles the one you were on.
    root.onfocusin = (e) => {
      const c = e.target.closest('[data-i]');
      if (c && pending !== null && Number(c.dataset.i) !== pending) dispatch({ type: 'settle' });
    };
    // Keyboard: arrows move, Space/Enter cycles, C / D put a circle / diamond, Delete clears.
    grid?.(root, { cols: N, start: state.cells.findIndex((v, i) => !v && !puzzle.givens.includes(i)) });
    root.onkeydown = (e) => {
      const c = e.target.closest?.('[data-i]');
      if (!c || off || e.ctrlKey || e.metaKey || e.altKey) return;
      const v = { c: 1, o: 1, 1: 1, d: 2, 2: 2, Delete: 0, Backspace: 0, 0: 0 }[e.key];
      if (v === undefined) return;
      e.preventDefault();
      e.stopPropagation();
      dispatch({ type: 'put', i: Number(c.dataset.i), v });
    };
  },

  onKey(e, { dispatch }) {
    if (e.key === 'z' || e.key === 'u') dispatch({ type: 'undo' });
  },
};
