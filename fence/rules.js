// Fence: draw one closed fence along the grid lines. A number says how many of its square's four sides are fence.
// The fence never crosses or touches itself and never branches. Can't lose: scored on mistakes and time.
// Puzzles: { size, clues: N*N chars ('0'-'3', '.' = no number), solution: edge bits, difficulty }
// Edges: horizontal h(r, c) = r * N + c for r in 0..N, c in 0..N-1; then vertical v(r, c) = N*(N+1) + r*(N+1) + c.

let seen = null; // last drawn edges (browser only), so new lines animate
let focusCell = 0;
let drag = null;

const GEO = {};
function geo(N) {
  if (GEO[N]) return GEO[N];
  const H = N * (N + 1);
  const E = 2 * N * (N + 1);
  const h = (r, c) => r * N + c;
  const v = (r, c) => H + r * (N + 1) + c;
  const cellEdges = [...Array(N * N)].map((_, i) => {
    const r = Math.floor(i / N);
    const c = i % N;
    return [h(r, c), v(r, c + 1), h(r + 1, c), v(r, c)]; // top, right, bottom, left
  });
  // vertices (N+1)^2: edges meeting there
  const vertEdges = [...Array((N + 1) ** 2)].map((_, k) => {
    const r = Math.floor(k / (N + 1));
    const c = k % (N + 1);
    const out = [];
    if (c > 0) out.push(h(r, c - 1));
    if (c < N) out.push(h(r, c));
    if (r > 0) out.push(v(r - 1, c));
    if (r < N) out.push(v(r, c));
    return out;
  });
  // each edge's two end vertices and the cells beside it
  const ends = [...Array(E)].map((_, e) => {
    if (e < H) {
      const r = Math.floor(e / N);
      const c = e % N;
      return [r * (N + 1) + c, r * (N + 1) + c + 1];
    }
    const k = e - H;
    const r = Math.floor(k / (N + 1));
    const c = k % (N + 1);
    return [r * (N + 1) + c, (r + 1) * (N + 1) + c];
  });
  const cellsOf = [...Array(E)].map(() => []);
  cellEdges.forEach((es, i) => es.forEach((e) => cellsOf[e].push(i)));
  return (GEO[N] = { N, H, E, h, v, cellEdges, vertEdges, ends, cellsOf });
}
const clueAt = (p, i) => (p.clues[i] === '.' ? -1 : Number(p.clues[i]));
const where = (N, i) => `row ${Math.floor(i / N) + 1}, column ${(i % N) + 1}`;
const dotName = (N, k) => `the dot at the ${['top', 'bottom'][Math.floor(k / (N + 1)) === N ? 1 : 0]}`;

/** Union-find over vertices for the lines drawn so far: which dots each line chain joins. */
function chains(G, ed) {
  const par = [...Array((G.N + 1) ** 2).keys()];
  const find = (x) => (par[x] === x ? x : (par[x] = find(par[x])));
  for (let e = 0; e < G.E; e++) if (ed[e] === 1) par[find(G.ends[e][0])] = find(G.ends[e][1]);
  return find;
}

/**
 * Checks a (partial) board. Returns null when nothing is broken yet, else a reason in words:
 * a number with too many or too few sides left, a dot with three lines or a dead end, or a loop closed too early.
 */
function brokenWhy(p, G, ed) {
  const N = G.N;
  for (let i = 0; i < N * N; i++) {
    const k = clueAt(p, i);
    if (k < 0) continue;
    const es = G.cellEdges[i];
    const on = es.filter((e) => ed[e] === 1).length;
    const open = es.filter((e) => ed[e] === 0).length;
    if (on > k) return `the ${k} in ${where(N, i)} would get too many sides`;
    if (on + open < k) return `the ${k} in ${where(N, i)} couldn't get enough sides`;
  }
  for (let k = 0; k < G.vertEdges.length; k++) {
    const es = G.vertEdges[k];
    const on = es.filter((e) => ed[e] === 1).length;
    const open = es.filter((e) => ed[e] === 0).length;
    if (on > 2) return 'the fence would branch at a dot';
    if (on === 1 && open === 0) return 'the fence would hit a dead end';
  }
  // a closed loop is only allowed if it's the whole fence and every number is happy
  const find = chains(G, ed);
  const deg = new Map();
  let lines = 0;
  for (let e = 0; e < G.E; e++) if (ed[e] === 1) {
    lines++;
    for (const x of G.ends[e]) deg.set(x, (deg.get(x) || 0) + 1);
  }
  if (!lines) return null;
  const comps = new Map();
  for (const [x, d] of deg) {
    const r = find(x);
    const c = comps.get(r) || { open: 0 };
    if (d === 1) c.open++;
    comps.set(r, c);
  }
  const closed = [...comps.values()].filter((c) => !c.open).length;
  if (closed && comps.size > 1) return 'a small loop would close, leaving other fence outside it';
  if (closed) {
    for (let i = 0; i < N * N; i++) {
      const k = clueAt(p, i);
      if (k >= 0 && G.cellEdges[i].filter((e) => ed[e] === 1).length !== k) return 'the loop would close before every number has its sides';
    }
  }
  return null;
}

/**
 * Solves like a person, one step at a time, with no guessing. Steps:
 *  basic : a number already has its sides (cross out the rest) or needs every side left; a dot with two lines, or one line
 *          and one way out, or no lines and one way out; joining two ends that would close a loop too early
 *  ahead : "if this side were fence (or not), something would break a few steps later" (one look-ahead)
 * Returns { solved, steps: [{ kind, edges, value, text }], ed }. opts.start = known edges; opts.one = stop after a step.
 */
export function logicSolve(p, opts = {}) {
  const N = p.size;
  const G = geo(N);
  const ed = new Uint8Array(G.E);
  if (opts.start) for (let e = 0; e < G.E; e++) ed[e] = opts.start[e];
  const steps = [];
  const basicStep = (ed, record) => {
    // numbers
    for (let i = 0; i < N * N; i++) {
      const k = clueAt(p, i);
      if (k < 0) continue;
      const es = G.cellEdges[i];
      const on = es.filter((e) => ed[e] === 1).length;
      const open = es.filter((e) => ed[e] === 0);
      if (!open.length) continue;
      if (on === k) {
        open.forEach((e) => (ed[e] = 2));
        record?.({ kind: 'basic', edges: open, value: 2, focus: { cell: i }, text: k === 0 ? `The 0 in ${where(N, i)} has no fence around it: cross out its sides.` : `The ${k} in ${where(N, i)} already has its ${k} side${k > 1 ? 's' : ''}: cross out the rest.` });
        return true;
      }
      if (on + open.length === k) {
        open.forEach((e) => (ed[e] = 1));
        record?.({ kind: 'basic', edges: open, value: 1, focus: { cell: i }, text: `The ${k} in ${where(N, i)} needs every side it has left.` });
        return true;
      }
    }
    // dots
    for (let k = 0; k < G.vertEdges.length; k++) {
      const es = G.vertEdges[k];
      const on = es.filter((e) => ed[e] === 1).length;
      const open = es.filter((e) => ed[e] === 0);
      if (!open.length) continue;
      if (on === 2) {
        open.forEach((e) => (ed[e] = 2));
        record?.({ kind: 'basic', edges: open, value: 2, focus: { dot: k }, text: 'This dot already has two pieces of fence, so no more can meet there: cross out the others.' });
        return true;
      }
      if (on === 1 && open.length === 1) {
        ed[open[0]] = 1;
        record?.({ kind: 'basic', edges: open, value: 1, focus: { dot: k }, text: 'The fence comes into this dot and has only one way out.' });
        return true;
      }
      if (on === 0 && open.length === 1) {
        ed[open[0]] = 2;
        record?.({ kind: 'basic', edges: open, value: 2, focus: { dot: k }, text: 'Only one side is still open at this dot, and the fence can\'t stop at a dot: cross it out.' });
        return true;
      }
    }
    // loops closed too early
    const find = chains(G, ed);
    let lines = 0;
    for (let e = 0; e < G.E; e++) lines += ed[e] === 1;
    for (let e = 0; e < G.E; e++) {
      if (ed[e]) continue;
      const [a, b] = G.ends[e];
      if (find(a) !== find(b) || !G.vertEdges[a].some((x) => ed[x] === 1)) continue;
      // would close a loop: fine only if it finishes the puzzle
      ed[e] = 1;
      const finishes = !brokenWhy(p, G, ed) && isComplete(p, G, ed);
      ed[e] = 0;
      if (finishes) continue;
      ed[e] = 2;
      record?.({ kind: 'basic', edges: [e], value: 2, text: 'Joining these two ends would close a loop too early, with other fence or numbers left outside it. Cross it out.' });
      return true;
    }
    return false;
  };
  const settle = (ed) => {
    for (let g = 0; g < 4000; g++) {
      if (brokenWhy(p, G, ed)) return brokenWhy(p, G, ed);
      if (!basicStep(ed)) return null;
    }
    return null;
  };
  const record = (s) => steps.push(s);
  for (let guard = 0; guard < 5000; guard++) {
    if (brokenWhy(p, G, ed)) return { solved: false, broken: true, steps, ed };
    if (isComplete(p, G, ed)) return { solved: true, steps, ed };
    if (opts.one && steps.length) return { solved: false, steps, ed };
    if (basicStep(ed, record)) continue;
    if (opts.basicOnly) return { solved: false, steps, ed };
    // look one step ahead on each open side
    let moved = false;
    for (let e = 0; e < G.E && !moved; e++) {
      if (ed[e]) continue;
      for (const [val, word] of [[1, 'fence'], [2, 'empty']]) {
        const t = ed.slice();
        t[e] = val;
        const why = settle(t);
        if (!why) continue;
        ed[e] = val === 1 ? 2 : 1;
        steps.push({ kind: 'ahead', edges: [e], value: ed[e], text: `Try it: if this side were ${word}, ${why}. So it ${val === 1 ? 'must stay empty: cross it out' : 'must be fence'}.` });
        moved = true;
        break;
      }
    }
    if (!moved) return { solved: false, steps, ed };
  }
  return { solved: false, steps, ed };
}
/** Every side decided, one loop, every number happy. */
function isComplete(p, G, ed) {
  let lines = 0;
  for (let e = 0; e < G.E; e++) lines += ed[e] === 1;
  if (!lines) return false;
  for (let i = 0; i < G.N * G.N; i++) {
    const k = clueAt(p, i);
    if (k >= 0 && G.cellEdges[i].filter((e) => ed[e] === 1).length !== k) return false;
  }
  for (const es of G.vertEdges) {
    const on = es.filter((e) => ed[e] === 1).length;
    if (on !== 0 && on !== 2) return false;
  }
  const find = chains(G, ed);
  const roots = new Set();
  for (let e = 0; e < G.E; e++) if (ed[e] === 1) roots.add(find(G.ends[e][0]));
  return roots.size === 1;
}

/** Makes a puzzle with one answer that the solver reaches. tier: easy (no look-ahead) .. expert (several look-aheads). */
export function generate(N, tier, rnd) {
  const G = geo(N);
  const pick = (n) => Math.floor(rnd() * n);
  const nb = (i) => [i - N, i + N, i % N ? i - 1 : -1, i % N < N - 1 ? i + 1 : -1].filter((j) => j >= 0 && j < N * N);
  const want = { easy: [0, 0], medium: [1, 3], hard: [3, 99], expert: [5, 99] }[tier];
  for (;;) {
    // grow a blob of squares with no holes and no corner-only touches: its outline is one loop
    const inside = new Uint8Array(N * N);
    inside[pick(N * N)] = 1;
    const target = Math.floor(N * N * (0.42 + rnd() * 0.16));
    let size = 1;
    const okBlob = () => {
      // no square of the outside is cut off from the edge of the board
      const seen2 = new Uint8Array(N * N);
      const q = [];
      for (let i = 0; i < N * N; i++) {
        const r = Math.floor(i / N);
        const c = i % N;
        if (!inside[i] && (r === 0 || c === 0 || r === N - 1 || c === N - 1)) (seen2[i] = 1), q.push(i);
      }
      while (q.length) for (const j of nb(q.pop())) if (!inside[j] && !seen2[j]) (seen2[j] = 1), q.push(j);
      for (let i = 0; i < N * N; i++) if (!inside[i] && !seen2[i]) return false;
      // no two inside squares (or outside squares) meeting only at a corner
      for (let r = 0; r + 1 < N; r++) for (let c = 0; c + 1 < N; c++) {
        const a = inside[r * N + c], b = inside[r * N + c + 1], d = inside[(r + 1) * N + c], e = inside[(r + 1) * N + c + 1];
        if (a === e && b === d && a !== b) return false;
      }
      return true;
    };
    for (let guard = 0; size < target && guard < 20000; guard++) {
      const i = pick(N * N);
      if (inside[i] || !nb(i).some((j) => inside[j])) continue;
      inside[i] = 1;
      if (okBlob()) size++;
      else inside[i] = 0;
    }
    if (size < target * 0.8) continue;
    const ed = new Uint8Array(G.E);
    for (let e = 0; e < G.E; e++) {
      const cs = G.cellsOf[e];
      const a = cs.map((i) => inside[i]);
      ed[e] = (cs.length === 1 ? a[0] : a[0] !== a[1]) ? 1 : 2;
    }
    const full = [...Array(N * N)].map((_, i) => G.cellEdges[i].filter((e) => ed[e] === 1).length);
    const p = { size: N, clues: full.join(''), solution: [...ed].map((x) => (x === 1 ? '1' : '0')).join('') };
    // take numbers away while the solver still finishes (easy days keep more numbers and never need a look-ahead)
    const clues = [...p.clues];
    const order = [...Array(N * N).keys()].sort(() => rnd() - 0.5);
    const ahead = () => {
      const L = logicSolve(p, tier === 'easy' ? { basicOnly: true } : {});
      return L.solved ? L.steps.filter((s) => s.kind === 'ahead').length : -1;
    };
    for (const i of order) {
      const was = clues[i];
      clues[i] = '.';
      p.clues = clues.join('');
      const a = ahead();
      if (a < 0 || a > want[1]) clues[i] = was;
    }
    p.clues = clues.join('');
    const a = ahead();
    if (a < want[0] || a > want[1]) continue;
    if (tier === 'easy') {
      // hand back a few numbers so Monday stays gentle
      for (const i of order) if (clues[i] === '.' && rnd() < 0.12) clues[i] = String(full[i]);
      p.clues = clues.join('');
    }
    return p;
  }
}

const rating = (m) => (m === 0 ? '⭐⭐⭐' : m <= 2 ? '⭐⭐' : '⭐');
const slips = (state) => state.mistakes + (state.hints || 0);
export const SIZE_BY_TIER = { easy: 6, medium: 7, hard: 8, expert: 10 };

const demo = (steps) =>
  `<div class="pf-demo" aria-hidden="true"><div class="pf-demo-stage">${steps.map(([art, cap]) => `<figure class="pf-demo-step">${art}<figcaption>${cap}</figcaption></figure>`).join('')}</div><div class="pf-demo-dots"><i></i><i></i><i></i></div></div>`;
// 3x3 demo: clues and the one loop (outline of a 2x2 block plus the square to its right on the top row)
const DEMO = (() => {
  const clues = ['2', '2', '1', '', '2', '0', '', '', ''];
  // loop around squares (0,0),(0,1),(1,0)? drawn as path coordinates in square units
  const loop = 'M0 0 H2 V1 H1 V2 H0 Z';
  const s = 34;
  const board = (path, xs) => `<svg width="${3 * s + 12}" height="${3 * s + 12}" viewBox="-6 -6 ${3 * s + 12} ${3 * s + 12}">
    ${clues.map((k, i) => (k ? `<text x="${(i % 3) * s + s / 2}" y="${Math.floor(i / 3) * s + s / 2 + 6}" text-anchor="middle" font-size="17" font-weight="700" fill="currentColor">${k}</text>` : '')).join('')}
    ${path ? `<path d="${path}" transform="scale(${s})" fill="none" stroke="#e8590c" stroke-width="${4 / s}" stroke-linejoin="round"/>` : ''}
    ${xs || ''}
    ${[...Array(16)].map((_, k) => `<circle cx="${(k % 4) * s}" cy="${Math.floor(k / 4) * s}" r="2.6" fill="currentColor"/>`).join('')}</svg>`;
  const cross = (x, y) => `<text x="${x}" y="${y + 5}" text-anchor="middle" font-size="14" fill="#888">✕</text>`;
  return demo([
    [board('M0 0 H1', ''), 'Tap between two dots to draw <b>fence</b>'],
    [board('M0 0 H2', `${cross(2 * s, s * 0.5 + 0)}${cross(2.5 * s, s)}`.replace('', '')), 'Tap again for ✕: <b>no fence</b> here'],
    [board(loop), 'One <b>closed loop</b>. Numbers count fenced sides'],
  ]);
})();

// Image card once solved: the board as tiles in the game's colour, 🟥 where a mistake was made and 💡 where a hint
// pointed (no answers shown). state.slips = [[square, 'm' | 'h'], ...]
const slipMap = (N, slips = [], skip = () => false) => {
  const at = new Map(slips.map(([i, k]) => [i, k]));
  return [...Array(N)].map((_, r) => [...Array(N)].map((_, c) => { const i = r * N + c; return skip(i) ? '⬛' : at.get(i) === 'm' ? '🟥' : at.get(i) === 'h' ? '💡' : '🟦'; }).join(''));
};
const hintSlip = (state, move) => [...(state.slips || []), ...(Number.isInteger(move.cells?.[0]) ? [[move.cells[0], 'h']] : [])];

let press = 0; // long-press timer (touch): a ✕ without going through fence
export default {
  id: 'fence',
  title: 'Fence',
  icon: '➰',
  accent: '#e8590c',
  level: 'hard',
  tagline: 'Draw one closed loop of fence. Each number counts the fenced sides of its square.',
  statsTitle: 'Stars',
  statsBuckets: ['⭐⭐⭐', '⭐⭐', '⭐'],
  showTimer: true,
  howToPlay: `${DEMO}
    <p>Draw <b>one closed loop</b> between the dots. It never crosses, touches itself or branches.</p>
    <p>A <b>number</b> counts how many of its square's sides are fenced. No number means any count.</p>
    <details class="pf-more"><summary>Controls and scoring</summary>
      <p>Tap a side for fence, again for ✕ (no fence here), again to clear. Right-click or long-press puts a ✕ straight away. Drag to draw several sides.</p>
      <p>Keyboard: arrows move, Shift + arrow switches that side of the square.</p>
      <p>Wrong fence turns red and counts as a mistake, even if you undo it. A 💡 hint counts like one too. No mistakes ⭐⭐⭐, up to two ⭐⭐. Changing it to a ✕ with your very next tap is free.</p>
    </details>`,
  seoTitle: 'Fence: Free Daily Loop Logic Puzzle',
  seoDescription: 'Draw one closed loop through the grid so every number counts its fenced sides. A free daily loop puzzle with one answer, solvable by logic, harder through the week.',
  about: `
    <h3>A daily loop puzzle</h3>
    <p>Draw a single closed loop so every number equals the fenced sides of its square. Every board has one answer, and you never need to guess.</p>
    <h3>Harder through the week</h3>
    <p>6x6 on Monday and Tuesday, 7x7 midweek, 8x8 on Friday and Saturday, 10x10 on Sunday.</p>
    <h3>Tips</h3>
    <ul><li>Cross out every side of a 0 first.</li>
    <li>A line can never stop at a dot: it passes through or stays away.</li>
    <li>A 3 in a corner of the board always uses both outer sides.</li></ul>`,

  validatePuzzle(p) {
    const N = p.size;
    if (!(N >= 4 && N <= 12)) return 'size must be 4 to 12';
    const G = geo(N);
    if (typeof p.clues !== 'string' || p.clues.length !== N * N || !/^[0-3.]+$/.test(p.clues)) return `clues must be ${N * N} chars 0-3 or .`;
    if (typeof p.solution !== 'string' || p.solution.length !== G.E || !/^[01]+$/.test(p.solution)) return `solution must be ${G.E} bits`;
    const sol = Uint8Array.from(p.solution, (b) => (b === '1' ? 1 : 2));
    if (!isComplete(p, G, sol)) return 'solution is not one loop that fits the numbers';
    const L = logicSolve(p, p.difficulty === 'easy' ? { basicOnly: true } : {});
    if (!L.solved) return 'needs a guess: not solvable by logic alone';
    if ([...L.ed].map((x) => (x === 1 ? '1' : '0')).join('') !== p.solution) return 'solution does not match';
    const ahead = L.steps.filter((s) => s.kind === 'ahead').length;
    if ((p.difficulty === 'hard' || p.difficulty === 'expert') && ahead < 2) return 'hard and expert boards need look-ahead steps';
    return null;
  },

  init: (p) => ({ edges: Array(geo(p.size).E).fill(0), mistakes: 0, hints: 0, history: [], last: null }),

  // Moves: {type:'tap', e} (fence → ✕ → empty) | {type:'set', e, v} (0 empty, 1 fence, 2 ✕) | {type:'undo'} | {type:'clear'} | {type:'hint'}
  applyMove(state, move, p) {
    const G = geo(p.size);
    if (move.type === 'hint') return { state: { ...state, hints: (state.hints || 0) + 1, slips: hintSlip(state, move), last: null } };
    if (move.type === 'tap' || move.type === 'set') {
      if (!(Number.isInteger(move.e) && move.e >= 0 && move.e < G.E)) return { error: 'bad side' };
      const v = move.type === 'tap' ? (state.edges[move.e] + 1) % 3 : move.v;
      if (![0, 1, 2].includes(v)) return { error: 'bad value' };
      if (v === state.edges[move.e]) return { error: 'same', message: false };
      const edges = [...state.edges];
      edges[move.e] = v;
      const bad = v === 1 && p.solution[move.e] !== '1';
      // tap-tap is how you cross a side out (empty → fence → ✕): a wrong fence turned straight into a ✕ by the next
      // tap on the same side was never meant, so its mistake is taken back (lab: crossing out a 0 cost four mistakes)
      const refund = move.type === 'tap' && state.last === move.e && state.lastBad && v === 2;
      // repeated taps on one side count as one change, so a single Undo clears it again
      const same = move.type === 'tap' && state.last === move.e;
      const top = state.history[state.history.length - 1];
      // move.join: a later side of one drag, so one Undo takes back the whole stroke
      const history = move.join && state.history.length ? state.history : !same ? [...state.history, state.edges] : top && top.join() === edges.join() ? state.history.slice(0, -1) : state.history;
      return { state: { ...state, edges, mistakes: state.mistakes + (bad ? 1 : 0) - (refund ? 1 : 0), slips: refund ? (state.slips || []).slice(0, -1) : bad ? [...(state.slips || []), [G.cellsOf[move.e][0], 'm']] : state.slips || [], history, last: move.type === 'tap' ? move.e : null, lastBad: bad } };
    }
    if (move.type === 'undo') {
      if (!state.history.length) return { error: 'nothing to undo', message: false };
      return { state: { ...state, edges: state.history[state.history.length - 1], history: state.history.slice(0, -1), last: null } };
    }
    if (move.type === 'clear') {
      if (!state.edges.some((v) => v)) return { error: 'empty', message: false };
      return { state: { ...state, edges: Array(G.E).fill(0), history: [...state.history, state.edges], last: null } };
    }
    return { error: 'unknown move' };
  },

  status: (state, p) => ([...p.solution].every((b, e) => (b === '1') === (state.edges[e] === 1)) ? 'won' : 'playing'),
  progress: (state, p) => state.edges.filter((v, e) => v === 1 && p.solution[e] === '1').length / [...p.solution].filter((b) => b === '1').length,
  attempts: (state) => state.mistakes,
  statsBucket: (state) => rating(slips(state)),
  scoreInfo: (state, p) => ({ skill: Math.max(0, 1 - slips(state) * 0.15), targetSec: { 6: 150, 7: 240, 8: 360, 10: 720 }[p.size] || 300 }),
  // one drag draws many sides (join), so those count little; a tapped side counts as a tap
  minSeconds(state, p, moves) {
    const cost = new Map();
    for (const m of moves) if (m.e !== undefined && state.edges[m.e] === 1) cost.set(m.e, Math.min(cost.get(m.e) ?? 1, m.join ? 0.03 : 0.1));
    return [...cost.values()].reduce((a, x) => a + x, 0) - 0.1;
  },
  shareSummary: (state, p, x) => `${rating(slips(state))} ${state.mistakes ? `${state.mistakes} mistake${state.mistakes > 1 ? 's' : ''}` : 'no mistakes'}${state.hints ? ` · 💡${state.hints}` : ''}${x?.time ? ` · ⏱️${x.time}` : ''}`,
  cardRows: (state, p) => slipMap(p.size, state.slips),
  shareRows: (state) => [state.mistakes || state.hints ? '🟥'.repeat(Math.min(state.mistakes, 8)) + '💡'.repeat(Math.min(state.hints || 0, 8 - Math.min(state.mistakes, 8))) : '✅'],
  winMessage: (state) => (slips(state) ? 'Fence closed!' : 'Flawless!'),

  /** Next logical step from the player's board: a wrong piece of fence first, else what logic gives next. */
  hint(state, p) {
    const N = p.size;
    const G = geo(N);
    const badLine = state.edges.findIndex((v, e) => v === 1 && p.solution[e] !== '1');
    if (badLine >= 0) return { edges: [badLine], cells: G.cellsOf[badLine], text: "This piece of fence isn't part of the loop (the puzzle's one answer doesn't use it). Take it off; the next step shows what proves where the fence goes.", moves: [{ type: 'set', e: badLine, v: 0 }] };
    const badX = state.edges.findIndex((v, e) => v === 2 && p.solution[e] === '1');
    if (badX >= 0) return { edges: [badX], cells: G.cellsOf[badX], text: "This ✕ is on a side the loop has to use (the puzzle's one answer goes through it). Clear it; the next step shows what proves where the fence goes from there.", moves: [{ type: 'set', e: badX, v: 0 }] };
    const L = logicSolve(p, { start: state.edges, one: true });
    const st = L.steps[0];
    if (!st) return null;
    return { edges: st.edges, cells: [...new Set(st.edges.flatMap((e) => G.cellsOf[e]))], text: st.text, moves: st.edges.map((e) => ({ type: 'set', e, v: st.value })) };
  },

  solve(p) {
    const moves = [...p.solution].flatMap((b, e) => (b === '1' ? [{ type: 'set', e, v: 1 }] : []));
    return { solved: true, tries: 0, moves };
  },

  render(root, { state, puzzle: p, status, dispatch, date, grid, hint }) {
    const N = p.size;
    const G = geo(N);
    const off = status !== 'playing';
    const won = status === 'won';
    const prev = seen && seen.date === date ? seen.edges : null;
    seen = { date, edges: [...state.edges] };
    const hinted = new Set(hint?.edges || []);
    const U = 40; // svg units per square
    const pad = 8;
    const sz = N * U + 2 * pad;
    const xy = (k) => [(k % (N + 1)) * U + pad, Math.floor(k / (N + 1)) * U + pad];
    // which numbers are already satisfied / overfull, so solvers can see progress at a glance
    const numState = [...Array(N * N)].map((_, i) => {
      const k = clueAt(p, i);
      if (k < 0) return '';
      const on = G.cellEdges[i].filter((e) => state.edges[e] === 1).length;
      const open = G.cellEdges[i].filter((e) => state.edges[e] === 0).length;
      // grey once every side is decided and the count is right; red when it has too many
      return on > k ? 'over' : on === k && !open ? 'done' : '';
    });
    const lines = [];
    const marks = [];
    for (let e = 0; e < G.E; e++) {
      const [a, b] = G.ends[e].map(xy);
      const v = state.edges[e];
      const bad = v === 1 && p.solution[e] !== '1';
      if (v === 1) lines.push(`<line class="fc-line ${bad ? 'bad' : ''} ${prev && prev[e] !== 1 ? 'new' : ''} ${won ? 'won' : ''}" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>`);
      if (v === 2) marks.push(`<text class="fc-x" x="${(a[0] + b[0]) / 2}" y="${(a[1] + b[1]) / 2 + 4}">✕</text>`);
      if (hinted.has(e) && !off) marks.push(`<line class="fc-hint" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>`);
    }
    const nums = [...Array(N * N)]
      .map((_, i) => {
        const k = clueAt(p, i);
        if (k < 0) return '';
        return `<text class="fc-num ${numState[i]}" x="${(i % N) * U + U / 2 + pad}" y="${Math.floor(i / N) * U + U / 2 + pad + 7}">${k}</text>`;
      })
      .join('');
    const dots = [...Array((N + 1) ** 2)].map((_, k) => {
      const [x, y] = xy(k);
      return `<circle class="fc-dot" cx="${x}" cy="${y}" r="3"/>`;
    }).join('');
    const sideWord = (v) => ['open', 'fence', 'crossed'][v];
    const cells = [...Array(N * N)]
      .map((_, i) => {
        const k = clueAt(p, i);
        const sides = G.cellEdges[i].map((e, j) => `${['top', 'right', 'bottom', 'left'][j]} ${sideWord(state.edges[e])}`).join(', ');
        return `<button type="button" class="fc-cell" data-i="${i}" ${off ? 'tabindex="-1"' : ''} aria-label="Row ${Math.floor(i / N) + 1}, column ${(i % N) + 1}${k >= 0 ? `, number ${k}` : ''}: ${sides}"></button>`;
      })
      .join('');
    const lineCount = state.edges.filter((v) => v === 1).length;
    const px = `min(${Math.min(58, Math.floor(580 / N))}px,calc((100vw - 40px) / ${N}),calc((100dvh - 260px) / ${N}))`;
    root.innerHTML = `<style>
      .fc-info{display:flex;gap:8px;margin-bottom:12px;font-size:.95rem}
      .fc-info span{background:var(--card);box-shadow:inset 0 0 0 1.5px var(--line);border-radius:999px;padding:4px 12px;color:var(--muted)}.fc-info b{color:var(--fg)}
      .fc-wrap{position:relative;width:calc(${px} * ${N} + ${(2 * pad * 100) / (N * U)}% * 0);touch-action:none;margin-bottom:14px;user-select:none;-webkit-user-select:none}
      .fc-svg{display:block;width:calc(${px} * ${N} * ${sz / (N * U)});height:auto;color:var(--fg)}
      .fc-cells{position:absolute;left:calc(${px} * ${N} * ${pad / (N * U)});top:calc(${px} * ${N} * ${pad / (N * U)});width:calc(${px} * ${N});height:calc(${px} * ${N});display:grid;grid-template-columns:repeat(${N},1fr)}
      .fc-cell{background:none;border:0;padding:0;border-radius:4px;cursor:pointer}
      .fc-cell:focus-visible{outline:3px solid var(--accent);outline-offset:-6px}
      .fc-dot{fill:var(--fg);opacity:.75}
      .fc-num{font-size:24px;font-weight:700;font-family:inherit;text-anchor:middle;fill:var(--fg)}
      .fc-num.done{fill:var(--muted)}.fc-num.over{fill:var(--bad)}
      .fc-line{stroke:var(--accent);stroke-width:6;stroke-linecap:round}
      .fc-line.bad{stroke:var(--bad);stroke-dasharray:6 5}
      .fc-line.new{animation:fc-draw .18s ease-out}
      .fc-line.won{animation:fc-glow 1.2s ease}
      .fc-x{font-size:13px;text-anchor:middle;fill:var(--muted)}
      .fc-hint{stroke:#1d4ed8;stroke-width:10;stroke-linecap:round;opacity:.45;animation:fc-pulse 1s ease-in-out infinite alternate}
      .fc-bg{fill:var(--card)}
      @keyframes fc-draw{from{opacity:.2;stroke-width:2}}
      @keyframes fc-glow{50%{stroke-width:9}}
      @keyframes fc-pulse{to{opacity:.15}}
      @media (prefers-reduced-motion:reduce){.fc-line.new,.fc-line.won,.fc-hint{animation:none}}
      .fc-actions{display:flex;gap:8px;width:100%;max-width:340px}
      .fc-actions button{flex:1;height:50px;border-radius:14px;border:0;background:var(--card-2);font-weight:700;box-shadow:inset 0 0 0 2px var(--line),0 4px 0 var(--line)}
      .fc-actions button:disabled{opacity:.55}.fc-actions button.sure{color:var(--bad);box-shadow:inset 0 0 0 2px var(--bad)}
    </style>
    <div class="fc-info"><span>Fence <b>${lineCount}</b></span><span>Mistakes <b>${state.mistakes}</b></span>${state.hints ? `<span>Hints <b>${state.hints}</b></span>` : ''}</div>
    <div class="fc-wrap" role="group" aria-label="Fence board, ${N} by ${N}">
      <svg class="fc-svg" viewBox="0 0 ${sz} ${sz}" aria-hidden="true"><rect class="fc-bg" x="0" y="0" width="${sz}" height="${sz}" rx="10"/>${nums}${marks.join('')}${lines.join('')}${dots}</svg>
      <div class="fc-cells">${cells}</div>
    </div>
    <div class="fc-actions"><button data-act="undo" ${off ? 'disabled' : ''}>↶ Undo</button><button data-act="clear" ${off ? 'disabled' : ''}>⟲ Clear</button></div>`;
    const wrap = root.querySelector('.fc-wrap');
    const svg = root.querySelector('.fc-svg');
    /** Nearest side to a point on the board, or -1 when the tap is too far from every side. */
    const edgeAt = (ev) => {
      const r = svg.getBoundingClientRect();
      const x = ((ev.clientX - r.left) / r.width) * sz - pad;
      const y = ((ev.clientY - r.top) / r.height) * sz - pad;
      const fx = x / U;
      const fy = y / U;
      let best = -1;
      let bd = 0.42;
      for (let e = 0; e < G.E; e++) {
        const [a, b] = G.ends[e];
        const mx = ((a % (N + 1)) + (b % (N + 1))) / 2;
        const my = (Math.floor(a / (N + 1)) + Math.floor(b / (N + 1))) / 2;
        const horiz = e < G.H;
        // distance across the side counts more than along it, so taps near a dot pick the side they lean towards
        const d = horiz ? Math.hypot((fx - mx) * 0.7, fy - my) : Math.hypot(fx - mx, (fy - my) * 0.7);
        if (d < bd) (bd = d), (best = e);
      }
      return best;
    };
    // right-click, or a long press on touch, puts a ✕ straight away (or clears one)
    wrap.oncontextmenu = (ev) => {
      ev.preventDefault();
      const e = off ? -1 : edgeAt(ev);
      if (e < 0) return;
      clearTimeout(press);
      drag = null;
      dispatch({ type: 'set', e, v: state.edges[e] === 2 ? 0 : 2 });
    };
    wrap.onpointerdown = (ev) => {
      if (off || ev.button > 0) return;
      const e = edgeAt(ev);
      if (e < 0) return;
      ev.preventDefault();
      clearTimeout(press);
      if (ev.pointerType === 'touch')
        press = setTimeout(() => {
          if (drag && !drag.moved && drag.first === e) (drag = null), dispatch({ type: 'set', e, v: state.edges[e] === 2 ? 0 : 2 });
        }, 500);
      drag = { first: e, moved: false, mode: state.edges[e] === 0 ? 1 : null, done: new Set([e]) };
      wrap.setPointerCapture?.(ev.pointerId);
    };
    wrap.onpointermove = (ev) => {
      if (!drag || off) return;
      const e = edgeAt(ev);
      if (e < 0 || drag.done.has(e)) return;
      // dragging draws fence (or, starting on fence, erases it) along the way
      if (!drag.moved) {
        drag.moved = true;
        drag.mode = state.edges[drag.first] === 1 ? 0 : 1;
        dispatch({ type: 'set', e: drag.first, v: drag.mode });
      }
      drag.done.add(e);
      if (drag.mode === 1 && state.edges[e] === 1) return;
      if (drag.mode === 0 && state.edges[e] !== 1) return;
      dispatch({ type: 'set', e, v: drag.mode, join: true });
    };
    wrap.onpointerup = (ev) => {
      clearTimeout(press);
      if (!drag) return;
      const d = drag;
      drag = null;
      if (d.moved || off) return;
      dispatch({ type: 'tap', e: d.first });
    };
    wrap.onpointercancel = () => (drag = null);
    root.onclick = (ev) => {
      const a = ev.target.closest('[data-act]');
      if (!a) return;
      // Clear asks for a second tap (lab: one stray tap wiped the board; Undo brings it back, but it scared people)
      if (a.dataset.act === 'clear' && !a.classList.contains('sure')) {
        a.classList.add('sure');
        a.textContent = 'Clear all?';
        return setTimeout(() => a.isConnected && (a.classList.remove('sure'), (a.textContent = '⟲ Clear')), 3000);
      }
      dispatch({ type: a.dataset.act });
    };
    grid?.(root, { cols: N });
    root.onkeydown = (ev) => {
      const c = ev.target.closest?.('[data-i]');
      if (!c || off || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const i = Number(c.dataset.i);
      const side = { ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3 }[ev.key];
      if (ev.shiftKey && side !== undefined) {
        ev.preventDefault();
        ev.stopPropagation();
        dispatch({ type: 'tap', e: G.cellEdges[i][side] });
      }
    };
  },

  onKey(e, { dispatch }) {
    if (e.key === 'z' || e.key === 'u') dispatch({ type: 'undo' });
  },
};
