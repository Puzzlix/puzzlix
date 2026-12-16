// Stars: place one star in every row, every column and every coloured region. Stars never touch, not even corners.
// Can't lose: scored on mistakes (stars placed against the rules) and time.
// Puzzles: { size: 6..9, regions: 'row-by-row region digits', solution: [star column for each row], difficulty }

let seen = null; // last rendered stars, so only new ones animate (browser only)

const sizeOf = (p) => p.size;
const regionAt = (p, i) => Number(p.regions[i]);

/** Every way to place the stars (stops after `limit`). Row by row, so it's fast up to 9x9. */
export function solutions(p, limit = 2) {
  const N = sizeOf(p);
  const out = [];
  const cols = Array(N).fill(-1);
  const usedC = new Set();
  const usedR = new Set();
  (function go(r) {
    if (out.length >= limit) return;
    if (r === N) return void out.push([...cols]);
    for (let c = 0; c < N; c++) {
      if (usedC.has(c)) continue;
      if (r > 0 && Math.abs(cols[r - 1] - c) <= 1) continue;
      const reg = regionAt(p, r * N + c);
      if (usedR.has(reg)) continue;
      cols[r] = c;
      usedC.add(c);
      usedR.add(reg);
      go(r + 1);
      usedC.delete(c);
      usedR.delete(reg);
    }
  })(0);
  return out;
}

/**
 * Solves like a person, with no guessing, and reports which techniques it needed:
 *  basic  = singles, crossing out around stars, a region stuck in one row/column, "this star would empty a line"
 *  multi  = k regions confined to k rows (or columns), so those rows' stars belong to them (k = 2..3)
 * Returns { solved, multi: how many multi-region steps were used }.
 */
export function logicSolve(p) {
  const N = p.size;
  const NN = N * N;
  const reg = [...Array(NN)].map((_, i) => regionAt(p, i));
  const units = [];
  for (let k = 0; k < N; k++) {
    units.push([...Array(N)].map((_, c) => k * N + c)); // rows 0..N-1
    units.push([...Array(N)].map((_, r) => r * N + k)); // cols
  }
  for (let g = 0; g < N; g++) units.push([...Array(NN).keys()].filter((i) => reg[i] === g));
  const rowOf = (i) => Math.floor(i / N);
  const colOf = (i) => i % N;
  const cand = new Uint8Array(NN).fill(1);
  const star = new Uint8Array(NN);
  let multi = 0;
  const kills = (i) => {
    const out = [];
    for (let j = 0; j < NN; j++) {
      if (j === i || !cand[j]) continue;
      if (rowOf(j) === rowOf(i) || colOf(j) === colOf(i) || reg[j] === reg[i] || (Math.abs(rowOf(j) - rowOf(i)) <= 1 && Math.abs(colOf(j) - colOf(i)) <= 1)) out.push(j);
    }
    return out;
  };
  const place = (i) => {
    star[i] = 1;
    cand[i] = 0;
    for (const j of kills(i)) cand[j] = 0;
  };
  const hasStar = (u) => u.some((i) => star[i]);
  const candsOf = (u) => u.filter((i) => cand[i]);
  const basic = () => {
    for (const u of units) {
      if (hasStar(u)) continue;
      const c = candsOf(u);
      if (c.length === 0) return 'stuck';
      if (c.length === 1) return place(c[0]), true;
    }
    // a region (or row/col) whose candidates share one row/col claims that line
    let changed = false;
    for (const u of units) {
      if (hasStar(u)) continue;
      const c = candsOf(u);
      for (const [key, lineUnit] of [[rowOf, (v) => units[2 * v]], [colOf, (v) => units[2 * v + 1]]]) {
        if (new Set(c.map(key)).size !== 1) continue;
        for (const j of lineUnit(key(c[0]))) if (cand[j] && !c.includes(j)) (cand[j] = 0), (changed = true);
      }
      const gs = new Set(c.map((i) => reg[i]));
      if (gs.size === 1) for (const j of units[2 * N + [...gs][0]]) if (cand[j] && !c.includes(j)) (cand[j] = 0), (changed = true);
    }
    if (changed) return true;
    // a star here would leave some other line or region with nowhere to go
    for (let i = 0; i < NN; i++) {
      if (!cand[i]) continue;
      const gone = new Set([i, ...kills(i)]);
      if (units.some((u) => !hasStar(u) && !u.includes(i) && u.every((j) => !cand[j] || gone.has(j)))) return (cand[i] = 0), true;
    }
    return false;
  };
  const multiStep = () => {
    const open = [...Array(N).keys()].filter((g) => !hasStar(units[2 * N + g]));
    for (const k of [2, 3]) {
      for (const lineKey of [rowOf, colOf]) {
        const lines = lineKey === rowOf ? (v) => units[2 * v] : (v) => units[2 * v + 1];
        const combos = (arr, k, start = 0, acc = []) => (acc.length === k ? [acc] : arr.slice(start).flatMap((x, idx) => combos(arr, k, start + idx + 1, [...acc, x])));
        for (const gs of combos(open, k)) {
          const cells = gs.flatMap((g) => candsOf(units[2 * N + g]));
          const ls = new Set(cells.map(lineKey));
          if (ls.size !== k) continue;
          let changed = false;
          for (const v of ls) for (const j of lines(v)) if (cand[j] && !gs.includes(reg[j])) (cand[j] = 0), (changed = true);
          if (changed) return true;
        }
      }
    }
    return false;
  };
  for (let guard = 0; guard < 500; guard++) {
    if (star.reduce((a, x) => a + x, 0) === N) return { solved: true, multi };
    const b = basic();
    if (b === 'stuck') return { solved: false, multi };
    if (b) continue;
    if (multiStep()) {
      multi++;
      continue;
    }
    return { solved: false, multi };
  }
  return { solved: false, multi };
}

/** Makes a puzzle with exactly one answer. `rnd` is a seeded 0..1 random function. */
export function generate(N, opts, rnd) {
  if (typeof opts === 'function') (rnd = opts), (opts = {});
  const minRegion = opts?.minRegion || 1;
  const pick = (n) => Math.floor(rnd() * n);
  for (;;) {
    // stars: a column per row, no two in a column, never touching
    const cols = [];
    const place = (r) => {
      if (r === N) return true;
      const opts = [...Array(N).keys()].filter((c) => !cols.includes(c) && (r === 0 || Math.abs(cols[r - 1] - c) > 1));
      for (let k = opts.length - 1; k > 0; k--) {
        const j = pick(k + 1);
        [opts[k], opts[j]] = [opts[j], opts[k]];
      }
      for (const c of opts) {
        cols[r] = c;
        if (place(r + 1)) return true;
      }
      cols.length = r;
      return false;
    };
    if (!place(0)) continue;
    // regions grow outwards from each star, one random cell at a time
    const reg = Array(N * N).fill(-1);
    cols.forEach((c, r) => (reg[r * N + c] = r));
    let left = N * N - N;
    while (left) {
      const i = pick(N * N);
      if (reg[i] >= 0) continue;
      const r = Math.floor(i / N);
      const c = i % N;
      const nb = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].filter(([a, b]) => a >= 0 && a < N && b >= 0 && b < N && reg[a * N + b] >= 0);
      if (!nb.length) continue;
      const [a, b] = nb[pick(nb.length)];
      reg[i] = reg[a * N + b];
      left--;
    }
    // relabel regions by first appearance so the string reads nicely
    const map = new Map();
    const regions = reg.map((x) => (map.has(x) ? map.get(x) : (map.set(x, map.size), map.size - 1))).join('');
    const p = { size: N, regions, solution: cols };
    if (Math.min(...regionSizes(p)) < minRegion) continue;
    // solvable by logic alone (which also proves the answer is unique); Expert needs a multi-region step
    if (solutions(p).length !== 1) continue; // cheap test first
    const L = logicSolve(p);
    if (!L.solved || (opts?.needMulti && !L.multi)) continue;
    return p;
  }
}

const regionSizes = (p) => {
  const n = Array(p.size).fill(0);
  for (const ch of p.regions) n[Number(ch)]++;
  return n;
};
// Grading rules for boards dated from GRADED_FROM (earlier days may already have been played, so they stay as they are):
// no 1-cell regions from Medium up, every board solvable without guessing, Expert needs a multi-region step.
const GRADED_FROM = '2026-12-16';
const NO_SINGLES = new Set(['medium', 'hard', 'expert']);
const HARD = new Set(['hard', 'expert']);

const conflicts = (p, stars, i) => {
  const N = sizeOf(p);
  const r = Math.floor(i / N);
  const c = i % N;
  return stars.filter((j) => {
    if (j === i) return false;
    const rr = Math.floor(j / N);
    const cc = j % N;
    return rr === r || cc === c || regionAt(p, j) === regionAt(p, i) || (Math.abs(rr - r) <= 1 && Math.abs(cc - c) <= 1);
  });
};
const starsOf = (cells) => cells.flatMap((v, i) => (v === 2 ? [i] : []));
const rating = (m) => (m === 0 ? '⭐⭐⭐' : m <= 2 ? '⭐⭐' : '⭐');
// Region colours, picked to stay tellable apart with common colour-vision deficiencies (light and dark themes).
const PALETTE = [
  { c: '#5fa8e8', name: 'blue' },
  { c: '#ffd92f', name: 'yellow' },
  { c: '#b8e986', name: 'lime' },
  { c: '#d4b9da', name: 'mauve' },
  { c: '#fb8072', name: 'coral' },
  { c: '#66c2a5', name: 'teal' },
  { c: '#ffffb3', name: 'cream' },
  { c: '#a6761d', name: 'brown' },
  { c: '#9aa7c7', name: 'slate' },
];
const hexRgb = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16) / 255);
// How a colour looks to protan / deutan / tritan viewers (Machado et al. 2009, severity 1).
const CVD = [
  [[0.152, 1.053, -0.205], [0.115, 0.786, 0.099], [-0.004, -0.048, 1.052]],
  [[0.367, 0.861, -0.228], [0.28, 0.673, 0.047], [-0.012, 0.043, 0.969]],
  [[1.256, -0.077, -0.179], [-0.078, 0.931, 0.148], [0.005, 0.691, 0.304]],
];
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const views = (h) => {
  const l = hexRgb(h).map(lin);
  return [l, ...CVD.map((m) => m.map((row) => row[0] * l[0] + row[1] * l[1] + row[2] * l[2]))];
};
const VIEWS = PALETTE.map((x) => views(x.c));
/** Smallest difference between two palette colours across normal and colour-blind views. */
const apart = (a, b) => Math.min(...VIEWS[a].map((v, k) => Math.hypot(...v.map((x, j) => Math.sqrt(Math.max(x, 0)) - Math.sqrt(Math.max(VIEWS[b][k][j], 0))))));
/** Colour each region so touching regions get colours that differ the most, even with colour blindness. */
function regionColours(p) {
  const N = p.size;
  const nb = [...Array(N)].map(() => new Set());
  for (let i = 0; i < N * N; i++) {
    const a = regionAt(p, i);
    if (i % N < N - 1 && regionAt(p, i + 1) !== a) (nb[a].add(regionAt(p, i + 1)), nb[regionAt(p, i + 1)].add(a));
    if (i + N < N * N && regionAt(p, i + N) !== a) (nb[a].add(regionAt(p, i + N)), nb[regionAt(p, i + N)].add(a));
  }
  const col = Array(N).fill(-1);
  const order = [...Array(N).keys()].sort((a, b) => nb[b].size - nb[a].size || a - b);
  for (const r of order) {
    let best = -1;
    let bestScore = -1;
    for (let c = 0; c < PALETTE.length; c++) {
      if (col.includes(c)) continue;
      const score = Math.min(9, ...[...nb[r]].filter((o) => col[o] >= 0).map((o) => apart(c, col[o])));
      if (score > bestScore + 1e-9) (best = c), (bestScore = score);
    }
    col[r] = best;
  }
  return col;
}
let colourCache = { key: '', col: [] };
const demo = (steps) =>
  `<div class="pf-demo" aria-hidden="true"><div class="pf-demo-stage">${steps.map(([art, cap]) => `<figure class="pf-demo-step">${art}<figcaption>${cap}</figcaption></figure>`).join('')}</div><div class="pf-demo-dots"><i></i><i></i><i></i></div></div>`;
// 4x4 demo board: regions and its one answer (star column per row).
const DEMO = (() => {
  const reg = 'AABBAABBCCDBCDDD';
  const col = { A: '#5fa8e8', B: '#ffd92f', C: '#b8e986', D: '#fb8072' };
  const sol = [1, 3, 0, 2];
  const board = (mark, tap) =>
    `<div style="position:relative;display:grid;grid-template-columns:repeat(4,30px);border:2px solid #333;border-radius:6px;overflow:hidden">${[...reg]
      .map((g, i) => `<span style="height:30px;display:grid;place-items:center;background:${col[g]};color:#2a1f00;font-weight:700;box-shadow:inset 0 0 0 .5px #3335">${mark(i) || ''}</span>`)
      .join('')}${tap !== undefined ? `<i class="pf-demo-tap" style="left:${(tap % 4) * 30 + 15}px;top:${Math.floor(tap / 4) * 30 + 15}px"></i>` : ''}</div>`;
  return demo([
    [board((i) => ([0, 4, 5].includes(i) ? '✕' : ''), 5), 'Tap once: <b>✕</b> marks a square with no star'],
    [board((i) => (i === 1 ? '★' : [0, 4, 5].includes(i) ? '✕' : ''), 1), 'Tap twice: <b>★</b> places a star'],
    [board((i) => (sol[Math.floor(i / 4)] === i % 4 ? '★' : '')), 'One per <b>row</b>, <b>column</b> and <b>colour</b>. Never touching'],
  ]);
})();


export default {
  id: 'stars',
  title: 'Stars',
  icon: '⭐',
  accent: '#f5b301',
  level: 'hard',
  tagline: 'One star in every row, column and colour. Stars never touch. A new board every day.',
  statsTitle: 'Stars',
  statsBuckets: ['⭐⭐⭐', '⭐⭐', '⭐'],
  showTimer: true,
  howToPlay: `${DEMO}
    <p>Place <b>one star</b> in every <b>row</b>, every <b>column</b> and every <b>coloured region</b>.</p>
    <p>Stars can <b>never touch</b>, not even at the corners.</p>
    <p>Tap once for a ✕ (a note to yourself), twice for a ⭐, three times to clear. Keyboard: arrows move, Space cycles.</p>
    <p>A star that breaks a rule turns red and counts as a mistake. ⭐⭐⭐ with no mistakes.</p>`,
  seoTitle: 'Stars: Free Daily Star Placement Logic Puzzle',
  seoDescription: 'Place one star in every row, column and coloured region, with no two stars touching. A free daily logic puzzle that gets harder through the week.',
  about: `
    <h3>A daily star placement puzzle</h3>
    <p>Stars is a pure logic puzzle: every row, every column and every coloured region holds exactly one star, and no two stars may touch,
    not even diagonally. Each board has exactly one answer, and you never need to guess.</p>
    <h3>Bigger boards as the week goes on</h3>
    <p>Monday and Tuesday are 6x6. Midweek moves to 7x7, Friday and Saturday to 8x8, and Sunday's expert board is 9x9 and always needs the two-region trick below. From midweek on, no region is a single square.</p>
    <h3>Tips</h3>
    <ul><li>Start with the smallest region: its star can only go in a few places.</li>
    <li>Mark ✕ around every star: those cells can never hold another one.</li>
    <li>If two regions sit entirely inside the same two rows, those rows' stars belong to them, so cross out the rest of both rows.</li></ul>`,

  validatePuzzle(p) {
    const N = p.size;
    if (!(N >= 5 && N <= 9)) return 'size must be 5 to 9';
    if (typeof p.regions !== 'string' || p.regions.length !== N * N) return `regions must be ${N * N} digits`;
    if (new Set(p.regions).size !== N) return `need exactly ${N} regions`;
    if (HARD.has(p.difficulty) && Math.min(...regionSizes(p)) < 2) return 'hard and expert boards have no 1-cell regions';
    if (p.difficulty && p.date >= GRADED_FROM) {
      if (NO_SINGLES.has(p.difficulty) && Math.min(...regionSizes(p)) < 2) return 'medium and up have no 1-cell regions';
      const L = logicSolve(p);
      if (!L.solved) return 'needs a guess: not solvable by logic alone';
      if (p.difficulty === 'expert' && !L.multi) return 'expert needs a multi-region step';
    }
    const sols = solutions(p);
    if (sols.length !== 1) return sols.length ? 'more than one answer' : 'no answer';
    if (sols[0].join() !== p.solution.join()) return 'solution does not match';
    return null;
  },

  init: (p) => ({ cells: Array(p.size * p.size).fill(0), mistakes: 0, history: [], last: null }),

  // Moves: {type:'tap', i} (✕ → ⭐ → empty) | {type:'set', i, v} | {type:'undo'} | {type:'clear'}
  applyMove(state, move, p) {
    const NN = p.size * p.size;
    if (move.type === 'tap' || move.type === 'set') {
      if (!(Number.isInteger(move.i) && move.i >= 0 && move.i < NN)) return { error: 'bad cell' };
      const v = move.type === 'tap' ? (state.cells[move.i] + 1) % 3 : move.v;
      if (![0, 1, 2].includes(v)) return { error: 'bad value' };
      if (v === state.cells[move.i]) return { error: 'same', message: false };
      const cells = [...state.cells];
      cells[move.i] = v;
      const bad = v === 2 && conflicts(p, starsOf(state.cells), move.i).length > 0;
      // repeated taps on one cell (✕ then ⭐) are one change, so a single Undo empties the cell again
      const same = move.type === 'tap' && state.last === move.i;
      const top = state.history[state.history.length - 1];
      const history = !same ? [...state.history, state.cells] : top && top.join() === cells.join() ? state.history.slice(0, -1) : state.history;
      return { state: { cells, mistakes: state.mistakes + (bad ? 1 : 0), history, last: move.type === 'tap' ? move.i : null } };
    }
    if (move.type === 'undo') {
      if (!state.history.length) return { error: 'nothing to undo', message: false };
      return { state: { cells: state.history[state.history.length - 1], mistakes: state.mistakes, history: state.history.slice(0, -1), last: null } };
    }
    if (move.type === 'clear') {
      if (!state.cells.some((v) => v)) return { error: 'empty', message: false };
      return { state: { cells: Array(NN).fill(0), mistakes: state.mistakes, history: [...state.history, state.cells], last: null } };
    }
    return { error: 'unknown move' };
  },

  status(state, p) {
    const s = starsOf(state.cells);
    const N = p.size;
    return s.length === N && s.every((i) => p.solution[Math.floor(i / N)] === i % N) ? 'won' : 'playing';
  },
  attempts: (state) => state.mistakes,
  statsBucket: (state) => rating(state.mistakes),
  scoreInfo: (state, p) => ({ skill: Math.max(0, 1 - state.mistakes * 0.15), targetSec: { 6: 60, 7: 100, 8: 160, 9: 240 }[p.size] || 120 }),
  shareSummary: (state, p, x) => `${rating(state.mistakes)} ${state.mistakes ? `${state.mistakes} mistake${state.mistakes > 1 ? 's' : ''}` : 'no mistakes'}${x?.time ? ` · ⏱️${x.time}` : ''}`,
  shareRows: (state, p) => ['⭐'.repeat(p.size), state.mistakes ? '🟥'.repeat(Math.min(state.mistakes, 8)) : '✅'],
  winMessage: (state) => (state.mistakes ? 'All stars placed!' : 'Flawless!'),

  solve(p) {
    const sol = solutions(p)[0];
    if (!sol) return { solved: false, moves: [] };
    return { solved: true, tries: 0, moves: sol.map((c, r) => ({ type: 'set', i: r * p.size + c, v: 2 })) };
  },

  render(root, { state, puzzle, status, dispatch, date, grid }) {
    const N = puzzle.size;
    const off = status !== 'playing' ? 'disabled' : '';
    const prev = seen && seen.date === date ? seen.cells : null;
    seen = { date, cells: [...state.cells] };
    const stars = starsOf(state.cells);
    const bad = new Set(stars.filter((i) => conflicts(puzzle, stars, i).length));
    if (colourCache.key !== puzzle.regions) colourCache = { key: puzzle.regions, col: regionColours(puzzle) };
    const colOf = (reg) => PALETTE[colourCache.col[reg]];
    const patOf = (reg) => colourCache.col[reg];
    // Board spans the phone's full width (spilling into the page padding) so 9x9 cells stay as big as they can.
    const cellPx = Math.min(56, Math.floor(460 / N));
    const S = `min(${cellPx}px,calc((100vw - 14px) / ${N}))`;
    const won = status === 'won';
    const cells = state.cells
      .map((v, i) => {
        const r = Math.floor(i / N);
        const c = i % N;
        const reg = regionAt(puzzle, i);
        const edge = (rr, cc) => rr < 0 || rr >= N || cc < 0 || cc >= N || regionAt(puzzle, rr * N + cc) !== reg;
        const bw = [edge(r - 1, c), edge(r, c + 1), edge(r + 1, c), edge(r, c - 1)].map((e) => (e ? '3px' : '0.5px')).join(' ');
        const anim = prev && prev[i] !== v && v === 2 ? 'pop' : '';
        const rc = colOf(reg);
        const wave = won ? ` style="--bw:${bw};--rc:${rc.c};animation-delay:${(r + c) * 50}ms"` : ` style="--bw:${bw};--rc:${rc.c}"`;
        const label = `Row ${r + 1}, column ${c + 1}, ${rc.name} region: ${['empty', 'crossed out', 'star'][v]}${bad.has(i) ? ', breaks a rule' : ''}`;
        return `<button class="st-cell pt${patOf(reg)} ${bad.has(i) ? 'bad' : ''} ${anim} ${won && v === 2 ? 'wave' : ''}" data-i="${i}" ${off}${wave} aria-label="${label}">${v === 2 ? '★' : v === 1 ? '✕' : ''}</button>`;
      })
      .join('');
    root.innerHTML = `<style>
      .st-info{display:flex;gap:8px;margin-bottom:12px;font-size:.95rem}
      .st-info span{background:var(--card);box-shadow:inset 0 0 0 1.5px var(--line);border-radius:999px;padding:4px 12px;color:var(--muted)}.st-info b{color:var(--fg)}
      .st-board{display:grid;grid-template-columns:repeat(${N},${S});flex-shrink:0;margin-bottom:16px;border:3px solid #333;border-radius:10px;overflow:hidden}
      .st-cell{height:${S};border:0;border-style:solid;border-color:#333;border-width:var(--bw);background:var(--rc);color:#2a1f00;font-size:calc(${S} * .62);font-weight:700;padding:0;border-radius:0}
      .st-cell:disabled{opacity:1;cursor:default}
      .st-cell{--ink:rgb(0 0 0/.13)}
      .st-cell.pt1{background-image:radial-gradient(var(--ink) 1.6px,transparent 2px);background-size:9px 9px}
      .st-cell.pt2{background-image:repeating-linear-gradient(45deg,var(--ink) 0 2px,transparent 2px 8px)}
      .st-cell.pt3{background-image:repeating-linear-gradient(0deg,var(--ink) 0 2px,transparent 2px 8px)}
      .st-cell.pt4{background-image:repeating-linear-gradient(-45deg,var(--ink) 0 2px,transparent 2px 8px)}
      .st-cell.pt5{background-image:linear-gradient(var(--ink) 1.5px,transparent 1.5px),linear-gradient(90deg,var(--ink) 1.5px,transparent 1.5px);background-size:9px 9px}
      .st-cell.pt6{background-image:repeating-linear-gradient(90deg,var(--ink) 0 2px,transparent 2px 8px)}
      .st-cell.pt7{--ink:rgb(255 255 255/.22);background-image:radial-gradient(var(--ink) 1.2px,transparent 1.6px);background-size:6px 6px}
      .st-cell.pt8{background-image:repeating-linear-gradient(45deg,var(--ink) 0 1.5px,transparent 1.5px 7px),repeating-linear-gradient(-45deg,var(--ink) 0 1.5px,transparent 1.5px 7px)}
      .st-cell.bad{color:#a00000;box-shadow:inset 0 0 0 3px #d00000;background:repeating-linear-gradient(45deg,var(--rc) 0 6px,color-mix(in srgb,#d00000 25%,var(--rc)) 6px 12px)}
      .st-cell:focus-visible{outline:3px solid var(--fg);outline-offset:-5px;z-index:2;position:relative}
      .st-cell.pop{animation:pf-pop .25s ease}
      .st-cell.wave{animation:pf-bounce .5s ease both}
      .st-actions{display:flex;gap:8px;width:100%;max-width:340px}
      .st-actions button{flex:1;height:50px;border-radius:14px;border:0;background:var(--card-2);font-weight:700;box-shadow:inset 0 0 0 2px var(--line),0 4px 0 var(--line)}
      .st-actions button:disabled{opacity:.55}
    </style>
    <div class="st-info"><span>Stars <b>${stars.length}</b>/${N}</span><span>Mistakes <b>${state.mistakes}</b></span></div>
    <div class="st-board" role="group" aria-label="Stars board, ${N} by ${N}">${cells}</div>
    <div class="st-actions"><button data-act="undo" ${off}>↶ Undo</button><button data-act="clear" ${off}>⟲ Clear</button></div>`;
    root.onclick = (e) => {
      const c = e.target.closest('[data-i]');
      if (c) return dispatch({ type: 'tap', i: Number(c.dataset.i) });
      const a = e.target.closest('[data-act]');
      if (a) dispatch({ type: a.dataset.act });
    };
    // Keyboard: arrows move, Space/Enter cycles ✕ → ⭐ → empty, X / S set a ✕ / star, Delete clears.
    grid?.(root, { cols: N });
    root.onkeydown = (e) => {
      const c = e.target.closest?.('[data-i]');
      if (!c || off || e.ctrlKey || e.metaKey || e.altKey) return;
      const v = { x: 1, s: 2, '*': 2, Delete: 0, Backspace: 0 }[e.key];
      if (v === undefined) return;
      e.preventDefault();
      e.stopPropagation();
      dispatch({ type: 'set', i: Number(c.dataset.i), v });
    };
  },

  onKey(e, { dispatch }) {
    if (e.key === 'z' || e.key === 'u') dispatch({ type: 'undo' });
  },
};
