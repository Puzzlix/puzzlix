// Plots: split the field into rectangles. Each rectangle holds exactly one number, and that number is its area.
// Some numbers carry a shape hint: ■ square, ▬ wider than tall, ▮ taller than wide.
// Can't lose: scored on mistakes (rectangles drawn against the rules) and time.
// Puzzles: { size, clues: [[cell, area, hint]], solution: [[row, col, height, width]] (one per clue), difficulty }
//   hint: '' none, 's' square, 'w' wide, 't' tall

let seen = null; // last render (browser only): new plots pop, a new mistake wiggles
let anchor = null; // keyboard: first corner picked with Space/Enter

const HINT = { s: { glyph: '■', name: 'square' }, w: { glyph: '▬', name: 'wide' }, t: { glyph: '▮', name: 'tall' } };
const hintOk = (hint, h, w) => !hint || (hint === 's' ? h === w : hint === 'w' ? w > h : h > w);
const cellsOf = (N, [r, c, h, w]) => {
  const out = [];
  for (let y = r; y < r + h; y++) for (let x = c; x < c + w; x++) out.push(y * N + x);
  return out;
};
const clueAt = (p) => new Map(p.clues.map(([i], k) => [i, k]));

/** Every rectangle a clue could be: right area, right shape, inside the field, no other number inside. */
function candidates(p) {
  const N = p.size;
  const at = clueAt(p);
  return p.clues.map(([i, n, hint], k) => {
    const out = [];
    const r0 = Math.floor(i / N);
    const c0 = i % N;
    for (let h = 1; h <= n; h++) {
      if (n % h) continue;
      const w = n / h;
      if (h > N || w > N || !hintOk(hint, h, w)) continue;
      for (let r = Math.max(0, r0 - h + 1); r <= Math.min(r0, N - h); r++)
        for (let c = Math.max(0, c0 - w + 1); c <= Math.min(c0, N - w); c++) {
          const cells = cellsOf(N, [r, c, h, w]);
          if (cells.every((j) => !at.has(j) || at.get(j) === k)) out.push({ rect: [r, c, h, w], cells });
        }
    }
    return out;
  });
}

/** All ways to tile the field (stops after `limit`): exact cover, always branching on the tightest cell. */
export function solutions(p, limit = 2) {
  const N = p.size;
  const cands = candidates(p);
  const cover = [...Array(N * N)].map(() => []);
  cands.forEach((list, k) => list.forEach((cd, j) => cd.cells.forEach((x) => cover[x].push([k, j]))));
  const used = new Uint8Array(N * N);
  const done = new Uint8Array(p.clues.length);
  const pick = Array(p.clues.length).fill(-1);
  const out = [];
  (function go() {
    if (out.length >= limit) return;
    let best = -1;
    let opts = null;
    for (let x = 0; x < N * N; x++) {
      if (used[x]) continue;
      const o = cover[x].filter(([k, j]) => !done[k] && cands[k][j].cells.every((y) => !used[y]));
      if (!o.length) return;
      if (!opts || o.length < opts.length) (best = x), (opts = o);
      if (o.length === 1) break;
    }
    if (best < 0) return void out.push(pick.map((j, k) => cands[k][j].rect));
    for (const [k, j] of opts) {
      const cs = cands[k][j].cells;
      cs.forEach((y) => (used[y] = 1));
      done[k] = 1;
      pick[k] = j;
      go();
      cs.forEach((y) => (used[y] = 0));
      done[k] = 0;
      pick[k] = -1;
    }
  })();
  return out;
}

/**
 * Solves like a person, with no guessing. basic = a number with one way left, a square only one number can reach,
 * squares every option of a number shares. deep = "this plot would leave a neighbour with nowhere to go".
 * Returns { solved, deep: how many deep steps were needed }.
 * opts (walkthrough): start = plots already drawn (all right ones); onPlace(k, rect, why) is called for each new plot with
 * the reasons that number lost its other shapes, and stops the solver by returning true.
 */
export function logicSolve(p, opts = {}) {
  const N = p.size;
  let cands = candidates(p);
  const owner = new Int16Array(N * N).fill(-1);
  const placed = Array(p.clues.length).fill(null);
  let deep = 0;
  const N_ = (x) => `row ${Math.floor(x / N) + 1}, column ${(x % N) + 1}`;
  const why = p.clues.map(() => []);
  const note = (k, kind, x) => opts.onPlace && !why[k].some((w) => w.kind === kind) && why[k].push({ kind, x });
  let stopped = false;
  const place = (k, cd) => {
    if (opts.onPlace?.(k, cd.rect, why[k])) stopped = true;
    placed[k] = cd.rect;
    cd.cells.forEach((x) => (owner[x] = k));
    cands[k] = [cd];
  };
  const prune = () => {
    let changed = false;
    cands = cands.map((list, k) => {
      if (placed[k]) return list;
      const next = list.filter((cd) => cd.cells.every((x) => owner[x] < 0));
      if (next.length !== list.length) (changed = true), note(k, 'blocked');
      return next;
    });
    return changed;
  };
  const reach = () => {
    const r = [...Array(N * N)].map(() => new Set());
    cands.forEach((list, k) => !placed[k] && list.forEach((cd) => cd.cells.forEach((x) => r[x].add(k))));
    return r;
  };
  const basic = () => {
    prune();
    for (let k = 0; k < cands.length; k++) {
      if (placed[k]) continue;
      if (!cands[k].length) return 'stuck';
      if (cands[k].length === 1) return place(k, cands[k][0]), true;
    }
    const r = reach();
    for (let x = 0; x < N * N; x++) {
      if (owner[x] >= 0) continue;
      if (!r[x].size) return 'stuck';
      if (r[x].size === 1) {
        // only one number can reach this square: drop its options that miss it
        const k = [...r[x]][0];
        const keep = cands[k].filter((cd) => cd.cells.includes(x));
        if (keep.length < cands[k].length) return note(k, 'only', N_(x)), (cands[k] = keep), true;
      }
    }
    // squares every option of a number covers belong to it: no other number may use them
    let changed = false;
    for (let k = 0; k < cands.length; k++) {
      if (placed[k] || !cands[k].length) continue;
      const common = cands[k][0].cells.filter((x) => cands[k].every((cd) => cd.cells.includes(x)));
      for (let o = 0; o < cands.length; o++) {
        if (o === k || placed[o]) continue;
        const keep = cands[o].filter((cd) => !cd.cells.some((x) => common.includes(x)));
        if (keep.length < cands[o].length) note(o, 'claimed', `the ${p.clues[k][1]} in ${N_(p.clues[k][0])}`), (cands[o] = keep), (changed = true);
      }
    }
    return changed;
  };
  const deepStep = () => {
    for (let k = 0; k < cands.length; k++) {
      if (placed[k] || cands[k].length < 2) continue;
      for (const cd of cands[k]) {
        const blocked = new Set(cd.cells);
        const starved = cands.findIndex((list, o) => o !== k && !placed[o] && list.every((e) => e.cells.some((x) => blocked.has(x))));
        const starves = starved >= 0;
        let orphan = false;
        let lone = -1;
        if (!starves) {
          // some empty square no plot could reach any more
          for (let x = 0; x < N * N && !orphan; x++) {
            if (owner[x] >= 0 || blocked.has(x)) continue;
            orphan = !cands.some((list, o) => o !== k && !placed[o] && list.some((e) => e.cells.includes(x) && !e.cells.some((y) => blocked.has(y))));
            if (orphan) lone = x;
          }
        }
        if (starves || orphan) {
          note(k, starves ? 'starves' : 'orphan', starves ? `the ${p.clues[starved][1]} in ${N_(p.clues[starved][0])}` : N_(lone));
          cands[k] = cands[k].filter((e) => e !== cd);
          return true;
        }
      }
    }
    return false;
  };
  for (const rect of opts.start || []) {
    const cells = cellsOf(N, rect);
    const k = p.clues.findIndex(([i]) => cells.includes(i));
    (placed[k] = rect), cells.forEach((x) => (owner[x] = k)), (cands[k] = [{ rect, cells }]);
  }
  for (let guard = 0; guard < 2000 && !stopped; guard++) {
    if (placed.every(Boolean)) return { solved: owner.every((x) => x >= 0), deep };
    const b = basic();
    if (b === 'stuck') return { solved: false, deep };
    if (b) continue;
    if (deepStep()) {
      deep++;
      continue;
    }
    return { solved: false, deep };
  }
  return { solved: false, deep };
}

// Field size by weekday: Mon 5, Tue 6, Wed/Thu 7, Fri/Sat 8, Sun 10 (9 before EXPERT_FROM).
export const SIZE_BY_DAY = [10, 5, 6, 7, 7, 8, 8];
// deep = how many look-ahead steps the field needs (Wed/Thu at least one, so never one-step logic alone);
// hints = shape hints are part of the answer: without them the field has more than one answer.
const TIER = {
  easy: { maxArea: 6, hints: false, deep: [0, 0] },
  medium: { maxArea: 8, hints: false, deep: [1, 4] },
  hard: { maxArea: 10, hints: true, deep: [1, 99] },
  // Sundays from EXPERT_FROM: 10x10, no plot longer than 5 squares (no long edge strips), at least 5 look-ahead steps
  expert: { maxArea: 9, maxSide: 5, hints: true, deep: [5, 99] },
};
const EXPERT_FROM = '2026-12-27';
const OLD_EXPERT = { maxArea: 12, hints: true, deep: [2, 99] };
const tierFor = (p) => (p.difficulty === 'expert' && p.date && p.date < EXPERT_FROM ? OLD_EXPERT : TIER[p.difficulty]);
// Fields from this day on are checked for both rules (earlier boards stay exactly as they were played:
// before it, Wed/Thu could be one-step fields and Fri hints could be spare).
const STRICT_FROM = '2026-12-19';
const shapeOf = (h, w) => (h === w ? 's' : w > h ? 'w' : 't');

/** Makes a field with exactly one answer, solvable by logic alone. `rnd` is a seeded 0..1 random function. */
export function generate(N, tier, rnd) {
  const T = TIER[tier] || TIER.medium;
  const pick = (n) => Math.floor(rnd() * n);
  for (;;) {
    const own = new Int16Array(N * N).fill(-1);
    const rects = [];
    for (let x = 0; x < N * N; x++) {
      if (own[x] >= 0) continue;
      const r = Math.floor(x / N);
      const c = x % N;
      const opts = [];
      for (let h = 1; h <= N - r; h++)
        for (let w = 1; w <= N - c; w++) {
          const a = h * w;
          if (a > T.maxArea || (a === 1 && rnd() < 0.85) || Math.max(h, w) > (T.maxSide || N)) continue;
          if (cellsOf(N, [r, c, h, w]).every((y) => own[y] < 0)) opts.push([r, c, h, w]);
        }
      if (!opts.length) opts.push([r, c, 1, 1]);
      // lean towards mid-sized plots: tiny ones make the field too easy, huge ones too open
      opts.sort((a, b) => b[2] * b[3] - a[2] * a[3]);
      const rect = opts[Math.min(opts.length - 1, pick(Math.ceil(opts.length * 0.7)))];
      cellsOf(N, rect).forEach((y) => (own[y] = rects.length));
      rects.push(rect);
    }
    if (rects.filter(([, , h, w]) => h * w === 1).length > Math.max(1, Math.floor(N / 4))) continue;
    const clues = rects.map((rect) => [cellsOf(N, rect)[pick(rect[2] * rect[3])], rect[2] * rect[3], '']);
    const order = clues.map((_, k) => k).sort((a, b) => clues[a][0] - clues[b][0]);
    const p = { size: N, clues: order.map((k) => clues[k]), solution: order.map((k) => rects[k]) };
    const fits = (least = T.deep[0]) => {
      const L = logicSolve(p);
      return L.solved && L.deep >= least && L.deep <= T.deep[1] && solutions(p).length === 1;
    };
    if (T.hints) {
      // the numbers alone must leave more than one answer; then give every plot its shape and take hints away
      // while the field stays unique and fair, so the hints that are left are the ones it needs
      if (solutions(p).length < 2) continue;
      p.clues.forEach((cl, k) => cl[1] > 1 && (cl[2] = shapeOf(p.solution[k][2], p.solution[k][3])));
      if (!fits(0)) continue;
      for (const k of p.clues.map((_, k) => k).sort(() => rnd() - 0.5)) {
        const was = p.clues[k][2];
        if (!was) continue;
        p.clues[k][2] = '';
        if (!fits(0)) p.clues[k][2] = was;
      }
      if (!fits()) continue;
      return p;
    }
    if (!fits()) continue;
    return p;
  }
}

/** Why a drawn rectangle breaks the rules, or null when it's a fair plot. */
function rectProblem(p, [r, c, h, w]) {
  const N = p.size;
  const inside = p.clues.filter(([i]) => Math.floor(i / N) >= r && Math.floor(i / N) < r + h && i % N >= c && i % N < c + w);
  if (inside.length === 0) return 'Every plot needs a number';
  if (inside.length > 1) return 'Only one number per plot';
  const [, n, hint] = inside[0];
  if (h * w !== n) return `That's ${h * w} square${h * w > 1 ? 's' : ''}, the number says ${n}`;
  if (!hintOk(hint, h, w)) return `This plot must be ${HINT[hint].name}`;
  return null;
}
const overlaps = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
const rating = (m) => (m === 0 ? '⭐⭐⭐' : m <= 2 ? '⭐⭐' : '⭐');
// field colours only: no pinks or reds, which read as "wrong" next to the red mistake marks
const PAL = ['#8fd694', '#ffd166', '#7cc6fe', '#c3a6ff', '#9be3d4', '#e6d47c', '#b8c4ff', '#a8d5a2', '#dcc79e', '#a3c9e2'];

const demo = (steps) =>
  `<div class="pf-demo" aria-hidden="true"><div class="pf-demo-stage">${steps.map(([art, cap]) => `<figure class="pf-demo-step">${art}<figcaption>${cap}</figcaption></figure>`).join('')}</div><div class="pf-demo-dots"><i></i><i></i><i></i></div></div>`;
// 4x4 demo field: numbers and its one answer.
const DEMO = (() => {
  const nums = { 1: 4, 7: 2, 8: 6, 14: 4 };
  const ans = [[0, 0, 1, 4], [1, 0, 2, 3], [1, 3, 2, 1], [3, 0, 1, 4]];
  const field = (show, tap) =>
    `<svg width="120" height="120" viewBox="0 0 4 4" style="border:2px solid #333;border-radius:8px;background:#fff">
      ${show.map((k) => { const [r, c, h, w] = ans[k]; return `<rect x="${c + 0.06}" y="${r + 0.06}" width="${w - 0.12}" height="${h - 0.12}" rx=".18" fill="${PAL[k]}" stroke="#333" stroke-width=".06"/>`; }).join('')}
      ${[1, 2, 3].map((k) => `<line x1="${k}" y1="0" x2="${k}" y2="4" stroke="#3333" stroke-width=".02"/><line x1="0" y1="${k}" x2="4" y2="${k}" stroke="#3333" stroke-width=".02"/>`).join('')}
      ${Object.entries(nums).map(([i, n]) => `<text x="${(i % 4) + 0.5}" y="${Math.floor(i / 4) + 0.7}" text-anchor="middle" font-size=".55" font-weight="700" fill="#222">${n}</text>`).join('')}
      ${tap ? `<path d="M${tap}" stroke="#7c5cff" stroke-width=".12" fill="none" stroke-linecap="round" stroke-dasharray=".2 .14"/>` : ''}</svg>`;
  return demo([
    [field([0], '0.3 0.5 L3.7 0.5'), 'Drag to draw a plot around a <b>number</b>'],
    [field([0, 1], '0.4 1.4 L2.6 2.6'), 'A plot\'s area <b>equals</b> its number'],
    [field([0, 1, 2, 3]), '<b>One number</b> in every plot'],
  ]);
})();

export default {
  id: 'plots',
  title: 'Plots',
  icon: '🟩',
  accent: '#3aa55d',
  level: 'medium',
  tagline: 'Split the field into rectangles. Each one holds one number: its area. A new field every day.',
  statsTitle: 'Stars',
  statsBuckets: ['⭐⭐⭐', '⭐⭐', '⭐'],
  showTimer: true,
  howToPlay: `${DEMO}
    <p>Split the whole field into <b>rectangles</b>, each holding exactly <b>one number</b>.</p>
    <p>That number is the rectangle's <b>area</b>: a 6 covers 6 squares.</p>
    <details class="pf-more"><summary>Controls and scoring</summary>
      <p>Drag corner to corner to draw a plot. Tap a plot to remove it.</p>
      <p>Keyboard: arrows move, Space marks one corner then the other, Delete removes.</p>
      <p>Some numbers show a shape: <b>■</b> square, <b>▬</b> wider than tall, <b>▮</b> taller than wide.</p>
      <p>A plot that breaks a rule isn't placed and counts as a mistake. No mistakes ⭐⭐⭐.</p>
    </details>`,
  seoTitle: 'Plots: Free Daily Rectangle Area Logic Puzzle',
  seoDescription: 'Divide the grid into rectangles so each one holds a single number equal to its area. A free daily logic puzzle that grows from 5x5 to 10x10 through the week.',
  about: `
    <h3>A daily rectangle puzzle</h3>
    <p>Split the field into rectangles so each holds one number and covers that many squares. Every field has one answer, with no guessing.</p>
    <h3>Harder through the week</h3>
    <p>5x5 on Monday, 6x6 on Tuesday, 7x7 midweek, 8x8 with shape clues on Friday and Saturday, 10x10 on Sunday.</p>
    <h3>Tips</h3>
    <ul><li>Start with big numbers near an edge or a corner.</li>
    <li>A square only one number can reach belongs to that number.</li>
    <li>5 and 7 are always a straight line.</li></ul>`,

  validatePuzzle(p) {
    const N = p.size;
    if (!(N >= 4 && N <= 10)) return 'size must be 4 to 10';
    if (!Array.isArray(p.clues) || !p.clues.length) return 'need clues';
    if (p.clues.some(([i, n, h]) => !(Number.isInteger(i) && i >= 0 && i < N * N && Number.isInteger(n) && n >= 1 && (h === '' || HINT[h]))))
      return 'bad clue';
    if (new Set(p.clues.map(([i]) => i)).size !== p.clues.length) return 'two clues on one square';
    if (p.clues.reduce((a, [, n]) => a + n, 0) !== N * N) return 'clue areas must add up to the field';
    if (p.difficulty) {
      if (tierFor(p)?.hints && p.date >= STRICT_FROM && solutions({ ...p, clues: p.clues.map(([i, n]) => [i, n, '']) }).length < 2)
        return 'the shape hints are never needed: the numbers alone have one answer';
      const L = logicSolve(p);
      if (!L.solved) return 'needs a guess: not solvable by logic alone';
      const T = tierFor(p);
      const least = T && p.date && p.date < STRICT_FROM ? 0 : T?.deep[0];
      if (T && (L.deep < least || L.deep > T.deep[1])) return `${p.difficulty} needs ${least}-${T.deep[1]} look-ahead steps, this field takes ${L.deep}`;
    }
    const sols = solutions(p);
    if (sols.length !== 1) return sols.length ? 'more than one answer' : 'no answer';
    if (p.solution && JSON.stringify(sols[0]) !== JSON.stringify(p.solution)) return 'solution does not match';
    return null;
  },

  init: () => ({ rects: [], mistakes: 0, history: [] }),

  // Moves: {type:'draw', r, c, h, w} | {type:'erase', i} (the plot covering square i) | {type:'undo'} | {type:'clear'}
  applyMove(state, move, p) {
    const N = p.size;
    if (move.type === 'draw') {
      const rect = [move.r, move.c, move.h, move.w];
      if (!rect.every(Number.isInteger) || move.h < 1 || move.w < 1 || move.r < 0 || move.c < 0 || move.r + move.h > N || move.c + move.w > N) return { error: 'bad plot' };
      const why = rectProblem(p, rect);
      if (why) return { state: { ...state, mistakes: state.mistakes + 1 }, message: why };
      if (state.rects.some((x) => x.join() === rect.join())) return { error: 'same', message: false };
      // a new plot replaces any it overlaps
      return { state: { rects: [...state.rects.filter((x) => !overlaps(x, rect)), rect], mistakes: state.mistakes, history: [...state.history, state.rects] } };
    }
    if (move.type === 'erase') {
      const r = Math.floor(move.i / N);
      const c = move.i % N;
      const k = state.rects.findIndex(([y, x, h, w]) => r >= y && r < y + h && c >= x && c < x + w);
      if (k < 0) return { error: 'empty', message: false };
      return { state: { rects: state.rects.filter((_, j) => j !== k), mistakes: state.mistakes, history: [...state.history, state.rects] } };
    }
    if (move.type === 'undo') {
      if (!state.history.length) return { error: 'nothing to undo', message: false };
      return { state: { rects: state.history[state.history.length - 1], mistakes: state.mistakes, history: state.history.slice(0, -1) } };
    }
    if (move.type === 'clear') {
      if (!state.rects.length) return { error: 'empty', message: false };
      return { state: { rects: [], mistakes: state.mistakes, history: [...state.history, state.rects] } };
    }
    return { error: 'unknown move' };
  },

  status(state, p) {
    const cover = state.rects.reduce((a, [, , h, w]) => a + h * w, 0);
    return cover === p.size * p.size && state.rects.length === p.clues.length ? 'won' : 'playing';
  },
  /** 0..1 for Ghost Race: share of the field covered. */
  progress: (state, p) => state.rects.reduce((a, [, , h, w]) => a + h * w, 0) / (p.size * p.size),
  attempts: (state) => state.mistakes,
  statsBucket: (state) => rating(state.mistakes),
  scoreInfo: (state, p) => ({ skill: Math.max(0, 1 - state.mistakes * 0.15), targetSec: { 5: 45, 6: 70, 7: 110, 8: 160, 9: 230, 10: 420 }[p.size] || 120 }),
  // each plot is a drag from corner to corner (or two key presses)
  minSeconds: (state) => 0.15 * (state.rects.length - 1),
  shareSummary: (state, p, x) => `${rating(state.mistakes)} ${state.mistakes ? `${state.mistakes} mistake${state.mistakes > 1 ? 's' : ''}` : 'no mistakes'}${x?.time ? ` · ⏱️${x.time}` : ''}`,
  shareRows: (state, p) => ['🟩'.repeat(Math.min(10, p.clues.length)), state.mistakes ? '🟥'.repeat(Math.min(state.mistakes, 8)) : '✅'],
  winMessage: (state) => (state.mistakes ? 'Field mapped!' : 'Flawless survey!'),

  /** Walkthrough: take off a plot that can't be right, else draw the next one logic settles, with why. */
  walk(state, p) {
    const N = p.size;
    const sol = p.solution || solutions(p, 1)[0];
    const right = new Set(sol.map((r) => r.join()));
    const at = (i) => `row ${Math.floor(i / N) + 1}, column ${(i % N) + 1}`;
    const clueIn = (rect) => p.clues.find(([i]) => cellsOf(N, rect).includes(i));
    const bad = state.rects.find((r) => !right.has(r.join()));
    if (bad) {
      const cells = cellsOf(N, bad);
      const [i, n] = clueIn(bad);
      return { cells, text: `The plot for the ${n} in ${at(i)} has the right area, but the rest of the field can't be filled around it. Take it off.`, moves: [{ type: 'erase', i: cells[0] }] };
    }
    let out = null;
    logicSolve(p, {
      start: state.rects,
      onPlace(k, rect, why) {
        const [r, c, h, w] = rect;
        const [i, n] = p.clues[k];
        const SAY = {
          blocked: () => "some shapes would run into plots already drawn",
          only: (x) => `no other number can reach ${x}, so this plot has to`,
          claimed: (x) => `some shapes would take squares that ${x} needs whichever way it lies`,
          starves: (x) => `some shapes would leave ${x} nowhere to go`,
          orphan: (x) => `some shapes would leave ${x} out of every plot's reach`,
        };
        const said = why.slice(-3).map((y) => SAY[y.kind](y.x));
        const because = said.length ? `: ${said.length > 1 ? `${said.slice(0, -1).join('; ')}; and ${said.at(-1)}` : said[0]}` : ": it's the only one that fits the field without taking in another number";
        out = { cells: cellsOf(N, rect), text: `The ${n} in ${at(i)} has only one shape left, ${h} tall and ${w} wide${because}.`, moves: [{ type: 'draw', r, c, h, w }] };
        return true;
      },
    });
    return out;
  },

  solve(p) {
    const sol = solutions(p, 1)[0];
    if (!sol) return { solved: false, moves: [] };
    return { solved: true, tries: 0, moves: sol.map(([r, c, h, w]) => ({ type: 'draw', r, c, h, w })) };
  },

  render(root, { state, puzzle, status, dispatch, date, grid, announce }) {
    const N = puzzle.size;
    const off = status !== 'playing';
    const prev = seen && seen.date === date ? seen : null;
    seen = { date, rects: state.rects.map((x) => x.join()), mistakes: state.mistakes };
    if (anchor !== null && (off || anchor >= N * N)) anchor = null;
    const at = clueAt(puzzle);
    const ownerOf = new Int16Array(N * N).fill(-1);
    // colour each plot by the number it holds, so it keeps its colour when redrawn
    const rects = state.rects.map((rect) => {
      const k = cellsOf(N, rect).map((x) => at.get(x)).find((v) => v !== undefined);
      cellsOf(N, rect).forEach((x) => (ownerOf[x] = k));
      return { rect, k, fresh: prev && !prev.rects.includes(rect.join()) };
    });
    const px = Math.min(54, Math.floor(440 / N));
    const S = `min(${px}px,calc((100vw - 18px) / ${N}))`;
    const won = status === 'won';
    const cells = [...Array(N * N)]
      .map((_, i) => {
        const r = Math.floor(i / N);
        const c = i % N;
        const k = at.get(i);
        const cl = k !== undefined ? puzzle.clues[k] : null;
        const label = `Row ${r + 1}, column ${c + 1}${cl ? `, number ${cl[1]}${cl[2] ? `, ${HINT[cl[2]].name}` : ''}` : ''}, ${ownerOf[i] >= 0 ? `in the plot of ${puzzle.clues[ownerOf[i]][1]}` : 'not in a plot'}${anchor === i ? ', corner marked' : ''}`;
        return `<button type="button" class="pl-cell ${anchor === i ? 'anchor' : ''}" data-i="${i}" aria-label="${label}">${cl ? `<b class="pl-num">${cl[1]}</b>${cl[2] ? `<i class="pl-hint h-${cl[2]}"></i>` : ''}` : ''}</button>`;
      })
      .join('');
    const plots = rects
      .map(({ rect: [r, c, h, w], k, fresh }, j) => `<div class="pl-plot ${fresh ? 'pop' : ''} ${won ? 'wave' : ''}" style="--r:${r};--c:${c};--h:${h};--w:${w};--pc:${PAL[k % PAL.length]};animation-delay:${won ? j * 60 : 0}ms"></div>`)
      .join('');
    const covered = state.rects.reduce((a, [, , h, w]) => a + h * w, 0);
    // screen readers hear each plot land (mistakes already speak through the toast)
    const landed = rects.find((x) => x.fresh);
    if (landed && status === 'playing') {
      const [r, c, h, w] = landed.rect;
      const span = (a, n) => (n > 1 ? `${a + 1} to ${a + n}` : `${a + 1}`);
      announce?.(`Plot of ${h * w} placed: row${h > 1 ? 's' : ''} ${span(r, h)}, column${w > 1 ? 's' : ''} ${span(c, w)}. ${covered} of ${N * N} squares covered.`);
    } else if (prev && state.rects.length < prev.rects.length) announce?.(`Plot removed. ${covered} of ${N * N} squares covered.`);
    const wiggle = prev && state.mistakes > prev.mistakes ? 'wiggle' : '';
    root.innerHTML = `<style>
      .pl-info{display:flex;gap:8px;margin-bottom:12px;font-size:.95rem}
      .pl-info span{background:var(--card);box-shadow:inset 0 0 0 1.5px var(--line);border-radius:999px;padding:4px 12px;color:var(--muted)}.pl-info b{color:var(--fg)}
      .pl-wrap{position:relative;margin-bottom:16px;touch-action:none;user-select:none;-webkit-user-select:none;--S:${S}}
      .pl-info b.wiggle{display:inline-block;animation:pf-wiggle .35s ease;color:var(--bad)}
      .pl-board{display:grid;grid-template-columns:repeat(${N},var(--S));border:3px solid var(--fg);border-radius:10px;overflow:hidden;background:color-mix(in srgb,var(--accent) 7%,var(--card));position:relative}
      .pl-cell{height:var(--S);border:0;border-radius:0;padding:0;background:none;box-shadow:inset 0 0 0 .5px color-mix(in srgb,var(--fg) 22%,transparent);position:relative;z-index:2;color:#1d2a1f;font:inherit}
      .pl-cell:focus-visible{outline:3px solid var(--fg);outline-offset:-4px;z-index:4}
      .pl-cell.anchor{box-shadow:inset 0 0 0 3px var(--accent)}
      .pl-num{display:inline-grid;place-items:center;min-width:72%;height:72%;border-radius:50%;background:var(--card);color:var(--fg);font-size:calc(var(--S) * .42);font-weight:700;box-shadow:0 1px 0 color-mix(in srgb,var(--fg) 30%,transparent);position:relative}
      .pl-hint{position:absolute;right:2px;top:2px;background:var(--fg);box-shadow:0 0 0 1.5px var(--card);border-radius:2px;width:max(9px,calc(var(--S) * .26));height:max(9px,calc(var(--S) * .26))}
      .pl-hint.h-w{width:max(13px,calc(var(--S) * .38));height:max(7px,calc(var(--S) * .19))}.pl-hint.h-t{width:max(7px,calc(var(--S) * .19));height:max(13px,calc(var(--S) * .38))}
      .pl-plot{position:absolute;z-index:1;left:calc(var(--c) * var(--S) + 3px);top:calc(var(--r) * var(--S) + 3px);width:calc(var(--w) * var(--S) - 6px);height:calc(var(--h) * var(--S) - 6px);
        background:var(--pc);border:2.5px solid #2a3a2c;border-radius:9px;box-shadow:inset 0 -3px 0 rgb(0 0 0/.12)}
      .pl-plot.pop{animation:pf-pop .25s ease}
      .pl-plot.wave{animation:pf-bounce .5s ease both}
      .pl-ghost{position:absolute;z-index:3;pointer-events:none;border:3px dashed var(--accent);border-radius:9px;background:color-mix(in srgb,var(--accent) 18%,transparent);display:none;place-items:center;font-weight:700;color:var(--fg)}
      .pl-ghost b{background:var(--card);border-radius:999px;padding:1px 8px;font-size:.85rem;box-shadow:0 1px 4px rgb(0 0 0/.2)}
      .pl-ghost.bad{border-color:var(--bad);background:color-mix(in srgb,var(--bad) 14%,transparent)}
      .pl-actions{display:flex;gap:8px;width:100%;max-width:340px}
      .pl-actions button{flex:1;height:50px;border-radius:14px;border:0;background:var(--card-2);font-weight:700;box-shadow:inset 0 0 0 2px var(--line),0 4px 0 var(--line)}
      .pl-actions button:disabled{opacity:.55}
    </style>
    <div class="pl-info"><span>Field <b>${covered}</b>/${N * N}</span><span>Plots <b>${state.rects.length}</b>/${puzzle.clues.length}</span><span>Mistakes <b class="${wiggle}">${state.mistakes}</b></span></div>
    <div class="pl-wrap"><div class="pl-board" role="group" aria-label="Plots field, ${N} by ${N}. Drag from corner to corner to draw a plot.">${cells}${plots}<div class="pl-ghost"><b></b></div></div></div>
    <div class="pl-actions"><button data-act="undo" ${off ? 'disabled' : ''}>↶ Undo</button><button data-act="clear" ${off ? 'disabled' : ''}>⟲ Clear</button></div>`;
    const board = root.querySelector('.pl-board');
    const ghost = root.querySelector('.pl-ghost');
    const cellAt = (e) => {
      const hit = document.elementFromPoint?.(e.clientX, e.clientY)?.closest?.('.pl-board [data-i]');
      if (hit) return { r: Math.floor(Number(hit.dataset.i) / N), c: Number(hit.dataset.i) % N };
      const b = board.getBoundingClientRect();
      const s = b.width / N;
      const c = Math.floor((e.clientX - b.left) / s);
      const r = Math.floor((e.clientY - b.top) / s);
      return { r: Math.max(0, Math.min(N - 1, r)), c: Math.max(0, Math.min(N - 1, c)) };
    };
    const span = (a, b) => ({ r: Math.min(a.r, b.r), c: Math.min(a.c, b.c), h: Math.abs(a.r - b.r) + 1, w: Math.abs(a.c - b.c) + 1 });
    const showGhost = (g) => {
      if (!g) return void (ghost.style.display = 'none');
      const bad = rectProblem(puzzle, [g.r, g.c, g.h, g.w]);
      Object.assign(ghost.style, { display: 'grid', left: `calc(${g.c} * var(--S) + 2px)`, top: `calc(${g.r} * var(--S) + 2px)`, width: `calc(${g.w} * var(--S) - 4px)`, height: `calc(${g.h} * var(--S) - 4px)` });
      ghost.classList.toggle('bad', !!bad);
      ghost.firstChild.textContent = g.h * g.w > 1 ? `${g.w}×${g.h} = ${g.w * g.h}` : '1';
    };
    let start = null;
    board.onpointerdown = (e) => {
      if (off || e.button > 0) return;
      e.preventDefault();
      start = cellAt(e);
      board.setPointerCapture?.(e.pointerId);
      showGhost(span(start, start));
    };
    board.onpointermove = (e) => {
      if (start) showGhost(span(start, cellAt(e)));
    };
    board.onpointerup = (e) => {
      if (!start) return;
      const end = cellAt(e);
      const g = span(start, end);
      start = null;
      showGhost(null);
      if (g.h * g.w === 1) {
        const i = g.r * N + g.c;
        if (ownerOf[i] >= 0) return dispatch({ type: 'erase', i });
        const k = at.get(i);
        if (k !== undefined && puzzle.clues[k][1] === 1) return dispatch({ type: 'draw', ...g });
        return;
      }
      dispatch({ type: 'draw', ...g });
    };
    board.onpointercancel = () => ((start = null), showGhost(null));
    root.onclick = (e) => {
      const a = e.target.closest('[data-act]');
      if (a) dispatch({ type: a.dataset.act });
    };
    grid?.(root, { cols: N });
    // Keyboard: Space/Enter marks the first corner, then the opposite corner draws the plot. Delete removes a plot.
    root.onkeydown = (e) => {
      const el = e.target.closest?.('[data-i]');
      if (!el || off || e.ctrlKey || e.metaKey || e.altKey) return;
      const i = Number(el.dataset.i);
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (anchor === null) {
          anchor = i;
          el.classList.add('anchor');
          return;
        }
        const g = span({ r: Math.floor(anchor / N), c: anchor % N }, { r: Math.floor(i / N), c: i % N });
        anchor = null;
        el.classList.remove('anchor');
        if (g.h * g.w === 1 && ownerOf[i] >= 0) return dispatch({ type: 'erase', i });
        dispatch({ type: 'draw', ...g });
        root.querySelectorAll('.anchor').forEach((x) => x.classList.remove('anchor'));
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        dispatch({ type: 'erase', i });
      } else if (e.key === 'Escape' && anchor !== null) {
        anchor = null;
        root.querySelectorAll('.anchor').forEach((x) => x.classList.remove('anchor'));
      }
    };
  },

  onKey(e, { dispatch }) {
    if (e.key === 'z' || e.key === 'u') dispatch({ type: 'undo' });
  },
};
