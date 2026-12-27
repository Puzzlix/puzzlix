// Trail: draw one path that fills every cell, starting at 1 and passing the numbered dots in order. Walls block the way.
// Can't lose: scored on backtracks (times you had to back up) and time.
// Puzzles: { size, dots: [cell, ...] in order (first = start, last = end), walls: [[a, b]], path: [the answer], difficulty }

let seen = null;
let dragging = false;
let keyNav = false; // an arrow key moved the line: keep focus on its end

const wallKey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);
const wallSet = (p) => new Set((p.walls || []).map(([a, b]) => wallKey(a, b)));
function nbrs(N, i) {
  const r = Math.floor(i / N);
  const c = i % N;
  const out = [];
  if (r > 0) out.push(i - N);
  if (r < N - 1) out.push(i + N);
  if (c > 0) out.push(i - 1);
  if (c < N - 1) out.push(i + 1);
  return out;
}

/** Every path that fits the clues (stops after `limit`). Depth-first with a "rest must stay connected" check. */
export function solutions(p, limit = 2, stats = null) {
  const N = p.size;
  const NN = N * N;
  const walls = wallSet(p);
  const dotIndex = new Map(p.dots.map((d, k) => [d, k]));
  const adj = [...Array(NN)].map((_, i) => nbrs(N, i).filter((j) => !walls.has(wallKey(i, j))));
  const used = new Uint8Array(NN);
  const path = [p.dots[0]];
  used[p.dots[0]] = 1;
  const out = [];
  const end = p.dots[p.dots.length - 1];
  const connected = (from) => {
    // every unused cell must be reachable from the head through unused cells
    const left = NN - path.length;
    if (!left) return true;
    const seenC = new Uint8Array(NN);
    const stack = [];
    for (const j of adj[from]) if (!used[j] && !seenC[j]) (seenC[j] = 1), stack.push(j);
    let n = 0;
    while (stack.length) {
      const x = stack.pop();
      n++;
      for (const j of adj[x]) if (!used[j] && !seenC[j]) (seenC[j] = 1), stack.push(j);
    }
    return n === left;
  };
  let nodes = 0;
  (function go(head, nextDot) {
    if (out.length >= limit || nodes > 3e6) return;
    nodes++;
    if (path.length === NN) {
      if (head === end) out.push([...path]);
      return;
    }
    if (head === end) return;
    if (!connected(head)) return;
    // a dead end other than the finish means no full path
    let deadEnds = 0;
    for (let x = 0; x < NN; x++) {
      if (used[x] || x === end) continue;
      let free = 0;
      for (const j of adj[x]) if (!used[j] || j === head) free++;
      if (free < 2 && ++deadEnds > 1) return;
      if (free === 0) return;
    }
    for (const j of adj[head]) {
      if (used[j]) continue;
      const k = dotIndex.get(j);
      if (k !== undefined && k !== nextDot) continue;
      used[j] = 1;
      path.push(j);
      go(j, k !== undefined ? nextDot + 1 : nextDot);
      path.pop();
      used[j] = 0;
    }
  })(p.dots[0], 1);
  if (stats) stats.nodes = nodes;
  return nodes > 3e6 ? out.concat([null, null]).slice(0, Math.max(out.length, 2)) : out; // too slow = treat as not unique
}

/** How much searching the board takes: nodes the solver visits to find the route and prove it's the only one. */
export function depth(p) {
  const stats = {};
  solutions(p, 2, stats);
  return stats.nodes;
}

/** A random path through every cell (backbite moves from a snake). */
function randomPath(N, rnd) {
  const pick = (n) => Math.floor(rnd() * n);
  let path = [];
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) path.push(r * N + (r % 2 ? N - 1 - c : c));
  for (let step = 0; step < N * N * 60; step++) {
    if (rnd() < 0.5) path.reverse();
    const head = path[path.length - 1];
    const opts = nbrs(N, head);
    const j = opts[pick(opts.length)];
    const k = path.indexOf(j);
    if (k === path.length - 2) continue;
    path = [...path.slice(0, k + 1), ...path.slice(k + 1).reverse()];
  }
  return path;
}

/** Makes a puzzle with one answer. `extraDots` makes easier days; `useWalls` adds walls on harder days. */
// Difficulty is graded by search depth (solver nodes), not just size, so each step of the week is really harder.
// Applies to boards dated from GRADED_FROM; earlier days may have been played and stay as they are.
export const DEPTH = { easy: [0, 300], medium: [600, 2500], hard: [4000, 30000], expert: [30000, 2e6] };
const GRADED_FROM = '2026-12-16';

export function generate(N, { extraDots = 0, useWalls = false, tier = null } = {}, rnd) {
  const pick = (n) => Math.floor(rnd() * n);
  for (;;) {
    const path = randomPath(N, rnd);
    const pos = new Map(path.map((c, k) => [c, k]));
    const onPath = new Set(path.slice(1).map((c, k) => wallKey(path[k], c)));
    let dotPos = [0, path.length - 1];
    const walls = [];
    const mk = () => ({ size: N, dots: [...dotPos].sort((a, b) => a - b).map((k) => path[k]), walls: [...walls], path });
    let guard = 0;
    for (;;) {
      const sols = solutions(mk());
      if (sols.length === 1) break;
      if (++guard > 40) break;
      const alt = sols.find((s) => s && s.join() !== path.join());
      let k = alt ? alt.findIndex((c, idx) => c !== path[idx]) : 1 + pick(path.length - 2);
      if (k < 1) k = 1 + pick(path.length - 2);
      // on wall days, block the step the other answer takes (if it's not on our path); otherwise drop a dot there
      if (useWalls && alt && rnd() < 0.6) {
        const e = wallKey(alt[k - 1], alt[k]);
        if (!onPath.has(e) && !walls.some(([a, b]) => wallKey(a, b) === e)) {
          walls.push([alt[k - 1], alt[k]]);
          continue;
        }
      }
      const at = Math.min(path.length - 2, k + pick(2));
      if (!dotPos.includes(at)) dotPos.push(at);
      else dotPos.push(1 + pick(path.length - 2));
      dotPos = [...new Set(dotPos)];
    }
    if (guard > 40) continue;
    // drop dots and walls that aren't needed
    for (const k of [...dotPos]) {
      if (k === 0 || k === path.length - 1) continue;
      const keep = dotPos;
      dotPos = dotPos.filter((x) => x !== k);
      if (solutions(mk()).length !== 1) dotPos = keep;
    }
    for (const w of [...walls]) {
      const i = walls.indexOf(w);
      walls.splice(i, 1);
      if (solutions(mk()).length !== 1) walls.splice(i, 0, w);
    }
    for (let e = 0; e < extraDots; e++) {
      const k = 1 + pick(path.length - 2);
      if (!dotPos.includes(k)) dotPos.push(k);
    }
    const p = mk();
    void pos;
    if (p.dots.length > 12) continue;
    if (tier) {
      const d = depth(p);
      if (d < DEPTH[tier][0] || d > DEPTH[tier][1]) continue;
    }
    return p;
  }
}

// Expert boards give ⭐⭐⭐ only for a clean run; other days allow 2 backtracks.
const demo = (steps) =>
  `<div class="pf-demo" aria-hidden="true"><div class="pf-demo-stage">${steps.map(([art, cap]) => `<figure class="pf-demo-step">${art}<figcaption>${cap}</figcaption></figure>`).join('')}</div><div class="pf-demo-dots"><i></i><i></i><i></i></div></div>`;
// 3x3 demo: dots 1, 2, 3 and the line growing through every square.
const DEMO = (() => {
  const route = [0, 1, 2, 5, 4, 3, 6, 7, 8];
  const dots = { 0: 1, 4: 2, 8: 3 };
  const board = (n) => {
    const pts = route.slice(0, n).map((i) => `${(i % 3) * 32 + 16},${Math.floor(i / 3) * 32 + 16}`).join(' ');
    return `<svg width="96" height="96" viewBox="0 0 96 96" style="border:2px solid var(--line);border-radius:10px;background:var(--card)">
      ${[...Array(9)].map((_, i) => `<rect x="${(i % 3) * 32}" y="${Math.floor(i / 3) * 32}" width="32" height="32" fill="${route.slice(0, n).includes(i) ? 'color-mix(in srgb,var(--accent) 16%,var(--card))' : 'none'}" stroke="var(--line)" stroke-width=".5"/>`).join('')}
      <polyline points="${pts}" fill="none" stroke="var(--accent)" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>
      ${Object.entries(dots).map(([i, k]) => `<circle cx="${(i % 3) * 32 + 16}" cy="${Math.floor(i / 3) * 32 + 16}" r="10" fill="${route.slice(0, n).includes(Number(i)) ? 'var(--accent)' : 'var(--fg)'}"/><text x="${(i % 3) * 32 + 16}" y="${Math.floor(i / 3) * 32 + 20}" text-anchor="middle" font-size="12" font-weight="700" fill="${route.slice(0, n).includes(Number(i)) ? '#fff' : 'var(--card)'}">${k}</text>`).join('')}</svg>`;
  };
  return demo([
    [board(3), 'Drag from <b>1</b> through the squares'],
    [board(5), 'Pass the numbers <b>in order</b>'],
    [board(9), 'Fill <b>every square</b>'],
  ]);
})();
const rating = (b, p) => (b <= (p?.difficulty === 'expert' ? 0 : 2) ? '⭐⭐⭐' : b <= 8 ? '⭐⭐' : '⭐');

export default {
  id: 'trail',
  title: 'Trail',
  icon: '〰️',
  accent: '#8b5cf6',
  level: 'easy',
  tagline: 'One line through every square, past the numbers in order. A new trail every day.',
  statsTitle: 'Stars',
  statsBuckets: ['⭐⭐⭐', '⭐⭐', '⭐'],
  showTimer: true,
  howToPlay: `${DEMO}
    <p>Draw <b>one line</b> from <b>1</b> through <b>every square</b>, once each.</p>
    <p>Pass the numbers <b>in order</b> and end on the last one. Thick lines are <b>walls</b>.</p>
    <details class="pf-more"><summary>Controls and scoring</summary>
      <p>Drag from the end of your line, or tap the next square. Drag back or press Undo to back up.</p>
      <p>Keyboard: arrow keys draw, Backspace backs up.</p>
      <p>Each time you start backing up counts as one backtrack, and so does Clear. ⭐⭐⭐ for 2 or fewer (none at all on Sunday).</p>
    </details>`,
  seoTitle: 'Trail: Free Daily Path Puzzle',
  seoDescription: 'Draw one line through every square, passing the numbers in order. A free daily path logic puzzle that gets harder through the week.',
  about: `
    <h3>A daily path puzzle</h3>
    <p>One line, every square, numbers in order. Every board has exactly one route.</p>
    <h3>Harder through the week</h3>
    <p>5x5 on Monday, 6x6 midweek with fewer numbers and some walls, 7x7 on Friday and Saturday, 8x8 on Sunday.</p>
    <h3>Tips</h3>
    <ul><li>Plan corners and squares next to walls first.</li>
    <li>Never cut the board in two.</li>
    <li>Count the squares you must cover before the next number.</li></ul>`,

  validatePuzzle(p) {
    if (p.difficulty && p.date >= GRADED_FROM && DEPTH[p.difficulty]) {
      const d = depth(p);
      const [lo, hi] = DEPTH[p.difficulty];
      if (d < lo || d > hi) return `${p.difficulty} needs ${lo}-${hi} search nodes, this board takes ${d}`;
    }
    const N = p.size;
    if (!(N >= 4 && N <= 8)) return 'size must be 4 to 8';
    if (!Array.isArray(p.dots) || p.dots.length < 2) return 'need at least 2 dots';
    const sols = solutions(p);
    if (sols.length !== 1 || !sols[0]) return sols.length ? 'more than one route' : 'no route';
    if (p.path && sols[0].join() !== p.path.join()) return 'path does not match';
    return null;
  },

  init: (p) => ({ path: [p.dots[0]], backs: 0, backing: false }),

  // Moves: {type:'go', i, tap?} (extend to a neighbour, or back up to a square already on the line) | {type:'undo'} | {type:'clear'}
  applyMove(state, move, p) {
    const N = p.size;
    if (move.type === 'go') {
      const i = move.i;
      if (!(Number.isInteger(i) && i >= 0 && i < N * N)) return { error: 'bad cell' };
      const at = state.path.indexOf(i);
      if (at === state.path.length - 1) return { error: 'same', message: false };
      if (at >= 0) return { state: { path: state.path.slice(0, at + 1), backs: state.backs + (state.backing ? 0 : 1), backing: true } };
      const head = state.path[state.path.length - 1];
      // a tap (not a drag passing over squares) gets told why nothing happened
      if (!nbrs(N, head).includes(i)) return { error: 'not next to the line', message: move.tap ? 'Tap a square next to the end of your line' : false };
      if (wallSet(p).has(wallKey(head, i))) return { error: 'wall', message: move.tap ? 'A wall is in the way' : false };
      if (head === p.dots[p.dots.length - 1]) return { error: 'finished', message: false };
      const k = p.dots.indexOf(i);
      const passed = p.dots.filter((d) => state.path.includes(d)).length;
      if (k >= 0 && k !== passed) return { error: 'order', message: `Go to ${passed + 1} first` };
      return { state: { path: [...state.path, i], backs: state.backs, backing: false } };
    }
    if (move.type === 'undo') {
      if (state.path.length < 2) return { error: 'nothing to undo', message: false };
      return { state: { path: state.path.slice(0, -1), backs: state.backs + (state.backing ? 0 : 1), backing: true } };
    }
    if (move.type === 'clear') {
      if (state.path.length < 2) return { error: 'empty', message: false };
      return { state: { path: [p.dots[0]], backs: state.backs + 1, backing: false } };
    }
    return { error: 'unknown move' };
  },

  status: (state, p) => (state.path.length === p.size * p.size && state.path[state.path.length - 1] === p.dots[p.dots.length - 1] ? 'won' : 'playing'),
  attempts: (state) => state.backs,
  statsBucket: (state, p) => rating(state.backs, p),
  scoreInfo: (state, p) => ({ skill: Math.max(0, 1 - Math.min(state.backs, 20) * 0.03), targetSec: { 5: 40, 6: 70, 7: 120, 8: 180 }[p.size] || 90 }),
  // one drag passes many squares, so the limit is per square and low: 33 squares a second
  minSeconds: (state) => 0.03 * (state.path.length - 2),
  shareSummary: (state, p, x) => `${rating(state.backs, p)} ${state.backs} backtrack${state.backs === 1 ? '' : 's'}${x?.time ? ` · ⏱️${x.time}` : ''}`,
  shareRows: (state, p) => ['🟪'.repeat(Math.min(p.size, 8)), state.backs ? '↩️'.repeat(Math.min(state.backs, 8)) : '✅'],
  winMessage: (state) => (state.backs === 0 ? 'Straight to it!' : 'Trail complete!'),

  /**
   * Walkthrough: back up to where the line last agreed with the one route, then one decision at a time (with why the
   * other ways fail), carrying on through every square that has a single way on.
   */
  walk(state, p) {
    const N = p.size;
    const sol = p.path || solutions(p)[0];
    const at = (i) => `row ${Math.floor(i / N) + 1}, column ${(i % N) + 1}`;
    let k = 0;
    while (k < state.path.length && state.path[k] === sol[k]) k++;
    if (k < state.path.length) return { cells: [sol[k - 1]], text: `From where your line is now, no route fills the board. The last square that works is ${at(sol[k - 1])}: back up to it.`, moves: [{ type: 'go', i: sol[k - 1] }] };
    const walls = wallSet(p);
    const adj = (i) => nbrs(N, i).filter((j) => !walls.has(wallKey(i, j)));
    const end = p.dots[p.dots.length - 1];
    // squares the line may step to next, by the rules alone
    const open = (path) => {
      const used = new Set(path);
      const next = p.dots.find((d) => !used.has(d));
      return adj(path[path.length - 1]).filter((j) => !used.has(j) && (!p.dots.includes(j) || j === next) && (j !== end || path.length === N * N - 1));
    };
    /** Why stepping to j ruins the board, or null if nothing shows at once. */
    const ruins = (path, j) => {
      const used = new Set([...path, j]);
      const rest = [...Array(N * N).keys()].filter((x) => !used.has(x));
      for (const x of rest) {
        const ways = adj(x).filter((y) => !used.has(y) || y === j).length;
        if (ways < (x === end ? 1 : 2)) return ways ? `${at(x)} would have a way in but no way out` : `${at(x)} would be sealed off`;
      }
      const reach = new Set(adj(j).filter((y) => !used.has(y)));
      const todo = [...reach];
      while (todo.length) for (const y of adj(todo.pop())) if (!used.has(y) && !reach.has(y)) reach.add(y), todo.push(y);
      return reach.size < rest.length ? 'the empty squares would be cut in two' : null;
    };
    const dir = (a, b) => (b === a + 1 ? 'right' : b === a - 1 ? 'left' : b > a ? 'down' : 'up');
    const path = sol.slice(0, k);
    const head = path[path.length - 1];
    const others = open(path).filter((j) => j !== sol[k]);
    const why = others.map((j) => [dir(head, j), ruins(path, j)]);
    const run = [sol[k]];
    path.push(sol[k]);
    while (path.length < sol.length && open(path).length === 1) run.push(sol[path.length]), path.push(sol[path.length]);
    const go = dir(head, sol[k]);
    const first = !others.length
      ? `There is only one way on: ${go}.${sol[k] !== end && adj(head).includes(end) ? ' (The finish has to come last.)' : ''}`
      : `Go ${go}. ${why.map(([d, w]) => (w ? `Going ${d}, ${w}` : `Going ${d} looks fine at first, but every route that way gets stuck before the board is full`)).join('. ')}.`;
    const more = run.length - 1;
    const ends = path.length === sol.length;
    return { cells: run, text: `${first}${more ? ` After that the next ${more > 1 ? `${more} squares have` : 'square has'} only one way on${ends ? ', all the way to the finish' : ''}.` : ''}`, moves: run.map((i) => ({ type: 'go', i })) };
  },

  solve(p) {
    const sol = solutions(p)[0];
    if (!sol) return { solved: false, moves: [] };
    return { solved: true, tries: 0, moves: sol.slice(1).map((i) => ({ type: 'go', i })) };
  },

  render(root, { state, puzzle, status, dispatch, date, grid }) {
    const N = puzzle.size;
    const off = status !== 'playing';
    const prevLen = seen && seen.date === date ? seen.len : state.path.length;
    seen = { date, len: state.path.length };
    const px = Math.floor(320 / N);
    const vw = (84 / N).toFixed(2);
    const S = `min(${px}px,${vw}vw)`;
    const on = new Set(state.path);
    const head = state.path[state.path.length - 1];
    const won = status === 'won';
    const ws = wallSet(puzzle);
    const step = new Map(state.path.map((c, k) => [c, k + 1]));
    const cells = [...Array(N * N)]
      .map((_, i) => {
        const k = puzzle.dots.indexOf(i);
        const dot = k >= 0 ? `<b class="tr-dot ${on.has(i) ? 'hit' : ''}" aria-hidden="true">${k + 1}</b>` : '';
        const r = Math.floor(i / N);
        const c = i % N;
        const walls = [[i - N, 'above', r > 0], [i + N, 'below', r < N - 1], [i - 1, 'left', c > 0], [i + 1, 'right', c < N - 1]]
          .filter(([j, , ok]) => ok && ws.has(wallKey(i, j)))
          .map(([, side]) => side);
        const label = [
          `Row ${r + 1}, column ${c + 1}`,
          k >= 0 ? `number ${k + 1}${k === 0 ? ', start' : k === puzzle.dots.length - 1 ? ', finish' : ''}` : '',
          walls.length ? `wall ${walls.join(' and ')}` : '',
          i === head ? `end of your line, step ${step.get(i)}` : on.has(i) ? `on the line, step ${step.get(i)}` : 'empty',
        ].filter(Boolean).join(', ');
        return `<button type="button" class="tr-cell ${on.has(i) ? 'on' : ''} ${i === head && !off ? 'head' : ''}" data-i="${i}" aria-label="${label}">${dot}</button>`;
      })
      .join('');
    const xy = (i) => [(i % N) + 0.5, Math.floor(i / N) + 0.5];
    const line = state.path.map((i) => xy(i).join(',')).join(' ');
    const walls = (puzzle.walls || [])
      .map(([a, b]) => {
        const [lo, hi] = a < b ? [a, b] : [b, a];
        const r = Math.floor(lo / N);
        const c = lo % N;
        return hi - lo === 1 ? `<line x1="${c + 1}" y1="${r}" x2="${c + 1}" y2="${r + 1}"/>` : `<line x1="${c}" y1="${r + 1}" x2="${c + 1}" y2="${r + 1}"/>`;
      })
      .join('');
    const grow = state.path.length > prevLen ? 'grow' : '';
    root.innerHTML = `<style>
      .tr-info{display:flex;gap:8px;margin-bottom:12px;font-size:.95rem}
      .tr-info span{background:var(--card);box-shadow:inset 0 0 0 1.5px var(--line);border-radius:999px;padding:4px 12px;color:var(--muted)}.tr-info b{color:var(--fg)}
      .tr-wrap{position:relative;margin-bottom:16px;touch-action:none;user-select:none;-webkit-user-select:none}
      .tr-board{display:grid;grid-template-columns:repeat(${N},${S});border:2px solid var(--line);border-radius:14px;overflow:hidden;background:var(--card)}
      .tr-cell{height:${S};box-shadow:inset 0 0 0 .5px var(--line);display:grid;place-items:center;transition:background .15s;border:0;border-radius:0;background:none;padding:0;color:inherit;font:inherit}
      .tr-cell:focus-visible{outline:3px solid var(--fg);outline-offset:-4px;position:relative;z-index:3}
      .tr-cell.on{background:color-mix(in srgb,var(--accent) 16%,var(--card))}
      .tr-dot{position:relative;z-index:2;width:62%;height:62%;border-radius:50%;background:var(--fg);color:var(--card);display:grid;place-items:center;font-size:min(${Math.round(px * 0.32)}px,${(vw * 0.32).toFixed(2)}vw)}
      .tr-dot.hit{background:var(--accent);color:#fff}
      .tr-svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1}
      .tr-svg polyline{fill:none;stroke:var(--accent);stroke-width:.34;stroke-linecap:round;stroke-linejoin:round;opacity:.9}
      .tr-svg .walls line{stroke:var(--fg);stroke-width:.12;stroke-linecap:round}
      .tr-svg.won polyline{animation:tr-glow 1s ease}
      @keyframes tr-glow{50%{stroke-width:.5}}
      .tr-actions{display:flex;gap:8px;width:100%;max-width:340px}
      .tr-actions button{flex:1;height:50px;border-radius:14px;border:0;background:var(--card-2);font-weight:700;box-shadow:inset 0 0 0 2px var(--line),0 4px 0 var(--line)}
      .tr-actions button:disabled{opacity:.55}
    </style>
    <div class="tr-info"><span>Squares <b>${state.path.length}</b>/${N * N}</span><span>Backtracks <b>${state.backs}</b></span></div>
    <div class="tr-wrap ${grow}"><div class="tr-board" role="group" aria-label="Trail board, ${N} by ${N}. Arrow keys extend your line, Backspace backs up.">${cells}</div>
      <svg class="tr-svg ${won ? 'won' : ''}" viewBox="0 0 ${N} ${N}" preserveAspectRatio="none"><polyline points="${line}"/><g class="walls">${walls}</g></svg></div>
    <div class="tr-actions"><button data-act="undo" ${off ? 'disabled' : ''}>↶ Undo</button><button data-act="clear" ${off ? 'disabled' : ''}>⟲ Clear</button></div>`;
    const cellAt = (e) => {
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-i]');
      return el ? Number(el.dataset.i) : null;
    };
    let last = null;
    const wrap = root.querySelector('.tr-wrap');
    wrap.onpointerdown = (e) => {
      if (off) return;
      dragging = true;
      last = cellAt(e);
      if (last !== null) dispatch({ type: 'go', i: last, tap: true });
    };
    root.onpointermove = (e) => {
      if (!dragging || off) return;
      const i = cellAt(e);
      if (i !== null && i !== last) (last = i), dispatch({ type: 'go', i });
    };
    root.onpointerup = root.onpointercancel = () => (dragging = false);
    root.onclick = (e) => {
      const a = e.target.closest('[data-act]');
      if (a) return dispatch({ type: a.dataset.act });
      // Enter / Space on a focused square (pointer taps are handled on pointerdown)
      const c = e.target.closest('[data-i]');
      if (c && e.detail === 0 && !off) dispatch({ type: 'go', i: Number(c.dataset.i), tap: true });
    };
    // Keyboard: the board is one Tab stop; arrows grow the line from its end (or back it up), focus follows the end.
    const g = grid?.(root, {
      cols: N,
      start: head,
      onArrow: ([dr, dc]) => {
        if (off) return true;
        const r = Math.floor(head / N) + dr;
        const c = (head % N) + dc;
        if (r < 0 || r >= N || c < 0 || c >= N) return true;
        keyNav = true;
        dispatch({ type: 'go', i: r * N + c, tap: true });
        keyNav = false; // a refused move doesn't re-render
        return true;
      },
    });
    // while the board has focus, keep it on the end of the line (after arrows, Backspace, Undo by key)
    const act = typeof document !== 'undefined' ? document.activeElement : null;
    if (g && (keyNav || (act && root.contains(act) && act.dataset.i !== undefined))) g.focus(head);
    keyNav = false;
  },

  onKey(e, { dispatch }) {
    if (e.key === 'z' || e.key === 'u' || e.key === 'Backspace') dispatch({ type: 'undo' });
  },
};
