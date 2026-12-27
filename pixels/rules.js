// Pixels: a daily nonogram. The numbers beside each row and above each column give the runs of filled squares in
// that line, in order. Fill the right squares and a hand-drawn picture appears, which you can share when you're done.
// Every picture is solvable line by line, with no guessing, so it has exactly one answer.
// Can't lose: scored on mistakes (a filled square that isn't in the picture) and time.
// Puzzles: { size, name, pic: ["..##..", ...] ('#' filled), difficulty }

let seen = null; // last render (browser only): new squares pop, a mistake wiggles, the picture blooms on the win
let mode = 'fill'; // touch mode: 'fill' or 'cross'
let zoom = null; // phones, big boards: { r, c } = the first row and column of the part on screen (null = the whole board)
const ZOOM_UNDER = 26; // offer it when a square would be smaller than this many pixels under a finger
const SPAN = (N) => (N > 12 ? 10 : 8); // squares across while zoomed in

const runsOf = (cells) => {
  const out = [];
  let run = 0;
  for (const v of cells) {
    if (v) run++;
    else if (run) out.push(run), (run = 0);
  }
  if (run) out.push(run);
  return out;
};
const gridOf = (p) => p.pic.join('').split('').map((ch) => (ch === '#' ? 1 : 0));
const lineIx = (N, kind, k) => [...Array(N)].map((_, x) => (kind === 'row' ? k * N + x : x * N + k));
export function cluesOf(p) {
  const N = p.size;
  const g = gridOf(p);
  return {
    rows: [...Array(N)].map((_, r) => runsOf(lineIx(N, 'row', r).map((i) => g[i]))),
    cols: [...Array(N)].map((_, c) => runsOf(lineIx(N, 'col', c).map((i) => g[i]))),
  };
}

/**
 * Line logic: given a line's runs and what is known (-1 unknown, 0 empty, 1 filled), fixes every square that is the same
 * in all the ways the runs can still fit. Returns the new line, or null when the runs can't fit at all.
 */
export function solveLine(runs, line) {
  const n = line.length;
  const k = runs.length;
  const fit = [...Array(n + 2)].map(() => new Uint8Array(k + 1));
  const has = (a, b, v) => {
    for (let x = a; x < b; x++) if (line[x] === v) return true;
    return false;
  };
  for (let i = n; i >= 0; i--) {
    fit[i][k] = has(i, n, 1) ? 0 : 1;
    for (let j = k - 1; j >= 0; j--) {
      const L = runs[j];
      let ok = i < n && line[i] !== 1 && fit[i + 1][j];
      if (!ok && i + L <= n && !has(i, i + L, 0))
        ok = j === k - 1 ? fit[i + L][k] : i + L < n && line[i + L] !== 1 && fit[i + L + 1][j + 1];
      fit[i][j] = ok ? 1 : 0;
    }
  }
  if (!fit[0][0]) return null;
  const canFill = new Uint8Array(n);
  const canEmpty = new Uint8Array(n);
  const reach = [...Array(n + 2)].map(() => new Uint8Array(k + 1));
  reach[0][0] = 1;
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= k; j++) {
      if (!reach[i][j] || !fit[i][j]) continue;
      if (j === k) {
        for (let x = i; x < n; x++) canEmpty[x] = 1;
        continue;
      }
      if (i < n && line[i] !== 1 && fit[i + 1][j]) (canEmpty[i] = 1), (reach[i + 1][j] = 1);
      const L = runs[j];
      if (i + L > n || has(i, i + L, 0)) continue;
      if (j === k - 1) {
        if (fit[i + L][k]) {
          for (let x = i; x < i + L; x++) canFill[x] = 1;
          reach[i + L][k] = 1;
        }
      } else if (i + L < n && line[i + L] !== 1 && fit[i + L + 1][j + 1]) {
        for (let x = i; x < i + L; x++) canFill[x] = 1;
        canEmpty[i + L] = 1;
        reach[i + L + 1][j + 1] = 1;
      }
    }
  const out = line.slice();
  for (let x = 0; x < n; x++) {
    if (!canFill[x] && !canEmpty[x]) return null;
    if (out[x] === -1 && canFill[x] !== canEmpty[x]) out[x] = canFill[x] ? 1 : 0;
  }
  return out;
}

/** How many passes over every row and column line logic takes to settle the picture (a measure of how hard it is). */
function passes(p) {
  const N = p.size;
  const cl = cluesOf(p);
  let known = Array(N * N).fill(-1);
  for (let n = 0; ; n++) {
    const next = known.slice();
    let changed = false;
    for (const kind of ['row', 'col'])
      for (let k = 0; k < N; k++) {
        const ix = lineIx(N, kind, k);
        const res = solveLine((kind === 'row' ? cl.rows : cl.cols)[k], ix.map((i) => known[i]));
        if (!res) return n;
        res.forEach((v, x) => v !== -1 && next[ix[x]] === -1 && ((next[ix[x]] = v), (changed = true)));
      }
    if (!changed) return n;
    known = next;
  }
}

/** The line that settles the most squares from what is known, or null. { kind, k, fill: [cells], empty: [cells] } */
function bestLine(p, known) {
  const N = p.size;
  const cl = cluesOf(p);
  let best = null;
  for (const kind of ['row', 'col'])
    for (let k = 0; k < N; k++) {
      const ix = lineIx(N, kind, k);
      const line = ix.map((i) => known[i]);
      const res = solveLine((kind === 'row' ? cl.rows : cl.cols)[k], line);
      if (!res) return { broken: true };
      const fill = [];
      const empty = [];
      res.forEach((v, x) => v !== line[x] && (v ? fill : empty).push(ix[x]));
      const gain = fill.length * 2 + empty.length; // filling is the step people feel; crosses count less
      if (gain && (!best || gain > best.gain)) best = { kind, k, fill, empty, gain };
    }
  return best;
}

/** Solves line by line from an empty grid. { solved, steps } — solved means one answer, reachable without guessing. */
export function logicSolve(p) {
  const N = p.size;
  const known = Array(N * N).fill(-1);
  let steps = 0;
  for (;;) {
    const b = bestLine(p, known);
    if (!b || b.broken) break;
    b.fill.forEach((i) => (known[i] = 1));
    b.empty.forEach((i) => (known[i] = 0));
    steps++;
  }
  const g = gridOf(p);
  return { solved: known.every((v, i) => v === g[i]), steps };
}

// Picture size by weekday: Mon/Tue 8, Wed/Thu 10, Fri/Sat 12, Sun 14.
export const SIZE_BY_TIER = { easy: 8, medium: 10, hard: 12, expert: 15 };
// Sundays from EXPERT_FROM are 15x15 (14x14 before) and need at least 5 passes of line logic
export const EXPERT_FROM = '2026-12-27';
const rating = (m, h = 0) => (m + h === 0 ? '⭐⭐⭐' : m + h <= 2 ? '⭐⭐' : '⭐');
const count = (s, ch) => [...s].filter((c) => c === ch).length;
const PAINT = { '1': '■', '2': '✕', '0': '' };

const demo = (steps) =>
  `<div class="pf-demo" aria-hidden="true"><div class="pf-demo-stage">${steps.map(([art, cap]) => `<figure class="pf-demo-step">${art}<figcaption>${cap}</figcaption></figure>`).join('')}</div><div class="pf-demo-dots"><i></i><i></i><i></i></div></div>`;
// 5x5 demo: a little house. Frames: row clue "5" fills a whole row; "1 1" leaves a gap; the picture appears.
const DEMO = (() => {
  const pic = ['..#..', '.###.', '#####', '.#.#.', '.###.'];
  const rows = ['1', '3', '5', '1 1', '3'];
  const art = (show, cross = [], ring = -1) =>
    `<svg width="150" height="130" viewBox="-2.2 -0.2 7.4 5.4" style="border-radius:8px;background:#fff">
      ${rows.map((t, r) => `<text x="-0.25" y="${r + 0.68}" text-anchor="end" font-size=".5" font-weight="700" fill="${r === ring ? '#c0392b' : '#333'}">${t.split(' ').join('\u2002')}</text>`).join('')}
      ${[...Array(25)].map((_, i) => { const r = Math.floor(i / 5); const c = i % 5; const on = show(r, c); return `<rect x="${c + 0.04}" y="${r + 0.04}" width=".92" height=".92" rx=".1" fill="${on ? '#3b6fd8' : '#f3f1ea'}" stroke="#bbb" stroke-width=".03"/>`; }).join('')}
      ${cross.map(([r, c]) => `<path d="M${c + 0.3} ${r + 0.3}l.4 .4M${c + 0.7} ${r + 0.3}l-.4 .4" stroke="#777" stroke-width=".08"/>`).join('')}
      ${ring >= 0 ? `<rect x="-.02" y="${ring - 0.02}" width="5.04" height="1.04" fill="none" stroke="#c0392b" stroke-width=".08" rx=".12"/>` : ''}</svg>`;
  return demo([
    [art((r) => r === 2, [], 2), '<b>5</b>: fill all five squares'],
    [art((r, c) => r === 2 || (r === 3 && (c === 1 || c === 3)), [[3, 0], [3, 2], [3, 4]], 3), '<b>1 1</b>: two squares with a gap'],
    [art((r, c) => pic[r][c] === '#'), 'Finish and a <b>picture</b> appears'],
  ]);
})();

export default {
  id: 'pixels',
  title: 'Pixels',
  icon: '🖼️',
  accent: '#3b6fd8',
  level: 'medium',
  tagline: 'Fill the squares the numbers ask for and a picture appears. A new picture every day.',
  statsTitle: 'Stars',
  statsBuckets: ['⭐⭐⭐', '⭐⭐', '⭐'],
  showTimer: true,
  howToPlay: `${DEMO}
    <p>Each number is a <b>run of filled squares</b> in its row or column, in order, with a gap between runs.</p>
    <p><b>3 1</b> means three together, a gap, then one. Get every line right and a <b>picture</b> appears.</p>
    <details class="pf-more"><summary>Controls and scoring</summary>
      <p>Tap or drag to fill. Switch to <b>✕</b> (or right-click) to mark squares you know are empty.</p>
      <p>On a phone, your square's row and column light up while you press, and it fills when you let go. Slide off the board to cancel. On big boards, 🔍 zooms in.</p>
      <p>Keyboard: arrows move, Space fills, X crosses, Delete clears.</p>
      <p>A wrong square counts as a mistake, even if you undo it. A 💡 hint counts like one too. No mistakes ⭐⭐⭐, up to two ⭐⭐.</p>
    </details>`,
  seoTitle: 'Pixels: Free Daily Nonogram Picture Logic Puzzle',
  seoDescription: 'A free daily nonogram: use the number clues on each row and column to fill the grid and reveal a hand-drawn picture. Grows from 8x8 to 15x15 through the week.',
  about: `
    <h3>A daily picture puzzle</h3>
    <p>A nonogram, also called a griddler or paint by numbers. Fill the runs the numbers ask for and a small hand-drawn picture appears. No guessing needed.</p>
    <h3>Harder through the week</h3>
    <p>8x8 on Monday and Tuesday, 10x10 midweek, 12x12 on Friday and Saturday, 15x15 on Sunday.</p>
    <h3>Tips</h3>
    <ul><li>Start with big numbers: in a line of 10, a run of 7 always covers the middle four.</li>
    <li>If the runs and gaps fill the line exactly, the whole line is settled.</li>
    <li>Cross out empty squares. Crosses are free.</li></ul>`,

  validatePuzzle(p) {
    const N = p.size;
    if (!(Number.isInteger(N) && N >= 4 && N <= 15)) return 'size must be 4 to 15';
    if (!Array.isArray(p.pic) || p.pic.length !== N || p.pic.some((r) => typeof r !== 'string' || !/^[#.]+$/.test(r) || r.length !== N)) return 'pic must be N rows of N # or .';
    if (typeof p.name !== 'string' || !p.name) return 'needs a name';
    if (p.difficulty === 'expert' && p.date >= EXPERT_FROM) {
      if (N !== 15) return 'expert pictures are 15x15';
      if (passes(p) < 5) return 'expert pictures need at least 5 passes of line logic';
    }
    const g = gridOf(p);
    const filled = g.reduce((a, b) => a + b, 0);
    if (filled < N || filled > N * N - N) return 'picture too empty or too full';
    const cl = cluesOf(p);
    if ([...cl.rows, ...cl.cols].some((r) => !r.length) && filled < N * 2) return 'too sparse';
    if (!logicSolve(p).solved) return 'not solvable line by line: more than one answer, or needs a guess';
    return null;
  },

  init: (p) => ({ cells: '0'.repeat(p.size * p.size), mistakes: 0, hints: 0, history: [] }),

  // Moves: {type:'fill'|'cross'|'clear', cells:[i,...]} | {type:'undo'} | {type:'hint'}
  // cells: '0' blank, '1' filled (always right: a wrong fill is refused, counted and crossed), '2' crossed
  applyMove(state, move, p) {
    const N = p.size;
    const g = gridOf(p);
    if (move.type === 'hint') return { state: { ...state, hints: (state.hints || 0) + 1 } };
    if (move.type === 'undo') {
      if (!state.history.length) return { error: 'nothing to undo', message: false };
      return { state: { ...state, cells: state.history[state.history.length - 1], history: state.history.slice(0, -1) } };
    }
    if (!['fill', 'cross', 'clear'].includes(move.type)) return { error: 'unknown move' };
    const list = Array.isArray(move.cells) ? move.cells : [];
    if (!list.length || list.some((i) => !Number.isInteger(i) || i < 0 || i >= N * N)) return { error: 'bad cells' };
    const c = state.cells.split('');
    let mistakes = state.mistakes;
    let wrong = null;
    for (const i of list) {
      if (move.type === 'fill') {
        if (c[i] !== '0') continue;
        if (!g[i]) {
          // stop the stroke at the first wrong square: count it once and cross it so it can't be filled again
          c[i] = '2';
          mistakes++;
          wrong = i;
          break;
        }
        c[i] = '1';
      } else if (move.type === 'cross') {
        if (c[i] === '0') c[i] = '2';
      } else if (c[i] === '2') c[i] = '0';
    }
    const cells = c.join('');
    if (cells === state.cells && mistakes === state.mistakes) return { error: 'no change', message: false };
    const history = [...state.history, state.cells].slice(-150);
    const next = { ...state, cells, mistakes, history };
    if (wrong !== null) return { state: next, message: `Not in the picture: row ${Math.floor(wrong / N) + 1}, column ${(wrong % N) + 1}` };
    return { state: next };
  },

  status(state, p) {
    const g = gridOf(p);
    return g.every((v, i) => !v || state.cells[i] === '1') ? 'won' : 'playing';
  },
  progress: (state, p) => count(state.cells, '1') / Math.max(1, gridOf(p).reduce((a, b) => a + b, 0)),
  attempts: (state) => state.mistakes,
  statsBucket: (state) => rating(state.mistakes, state.hints),
  scoreInfo: (state, p) => ({ skill: Math.max(0, 1 - state.mistakes * 0.15 - (state.hints || 0) * 0.1), targetSec: { 8: 120, 10: 240, 12: 420, 14: 660, 15: 780 }[p.size] || 300 }),
  // a stroke fills many squares but is one move: count strokes, not squares
  minSeconds: (state, p, moves) => 0.1 * (new Set(moves.filter((m) => m.type === 'fill').map((m) => m.cells?.[0])).size - 1),
  shareSummary: (state, p, x) =>
    `${rating(state.mistakes, state.hints)} ${state.mistakes ? `${state.mistakes} mistake${state.mistakes > 1 ? 's' : ''}` : 'no mistakes'}${state.hints ? ` · ${state.hints} hint${state.hints > 1 ? 's' : ''}` : ''} · ${p.size}×${p.size}${x?.time ? ` · ⏱️${x.time}` : ''}`,
  // text share stays spoiler-free; the picture itself goes on the image card (cardRows)
  shareRows: (state) => [state.mistakes ? '🟥'.repeat(Math.min(state.mistakes, 8)) : '✅', ...(state.hints ? ['💡'.repeat(Math.min(state.hints, 8))] : [])],
  cardRows: (state, p) => p.pic.map((r) => r.replace(/#/g, '🟦').replace(/\./g, '⬜')),
  winMessage: (state, p) => `It's ${p.name}!`,

  /** Next logical step from what the player has on the board: { cells, text } or null. */
  hint(state, p) {
    const N = p.size;
    const g = gridOf(p);
    const badCross = [...state.cells].findIndex((v, i) => v === '2' && g[i]);
    if (badCross >= 0) return { cells: [badCross], text: 'This ✕ is on a square that belongs to the picture. Clear it.', moves: [{ type: 'clear', cells: [badCross] }] };
    const known = [...state.cells].map((v) => (v === '1' ? 1 : v === '2' ? 0 : -1));
    const b = bestLine(p, known);
    if (!b || b.broken) return null;
    const cl = cluesOf(p);
    const runs = ((b.kind === 'row' ? cl.rows : cl.cols)[b.k] || []).join(' ') || '0';
    const name = `${b.kind === 'row' ? 'Row' : 'Column'} ${b.k + 1} (${runs})`;
    const parts = [];
    if (b.fill.length) parts.push(`${b.fill.length} square${b.fill.length > 1 ? 's' : ''} must be filled`);
    if (b.empty.length) parts.push(`${b.empty.length} must be empty`);
    const moves = [...(b.fill.length ? [{ type: 'fill', cells: b.fill }] : []), ...(b.empty.length ? [{ type: 'cross', cells: b.empty }] : [])];
    return { cells: [...b.fill, ...b.empty], text: `${name}: whichever way the runs fit, ${parts.join(' and ')}.`, moves };
  },

  solve(p) {
    const N = p.size;
    const L = logicSolve(p);
    if (!L.solved) return { solved: false, moves: [] };
    const g = gridOf(p);
    // fill line by line, in the order the logic finds them
    const known = Array(N * N).fill(-1);
    const moves = [];
    for (;;) {
      const b = bestLine(p, known);
      if (!b || b.broken) break;
      b.fill.forEach((i) => (known[i] = 1));
      b.empty.forEach((i) => (known[i] = 0));
      if (b.fill.length) moves.push({ type: 'fill', cells: b.fill });
      if (b.empty.length) moves.push({ type: 'cross', cells: b.empty });
    }
    return { solved: g.every((v, i) => known[i] === v), tries: 0, moves };
  },

  render(root, { state, puzzle, status, dispatch, date, grid, announce, hint }) {
    const hl = new Set(hint?.cells || []); // the engine's 💡 Hint: outline the squares it points at
    const N = puzzle.size;
    const off = status !== 'playing';
    const won = status === 'won';
    const prev = seen && seen.date === date ? seen : null;
    seen = { date, cells: state.cells, mistakes: state.mistakes };
    const g = gridOf(puzzle);
    const cl = cluesOf(puzzle);
    const lineDone = (kind, k) => lineIx(N, kind, k).every((i) => !g[i] || state.cells[i] === '1');
    const maxRow = Math.max(1, ...cl.rows.map((r) => r.length));
    const maxCol = Math.max(1, ...cl.cols.map((r) => r.length));
    // widest row clue, in squares: digits and the gaps between them at the clue font below
    const gutter = (rows) => Math.max(...rows.map((r) => String(r.join('')).length * 0.29 + Math.max(0, r.length - 1) * 0.24), 0.3);
    const touch = matchMedia('(pointer: coarse)').matches;
    const canZoom = touch && !off && N > 10 && (innerWidth - 17) / (N + gutter(cl.rows)) < ZOOM_UNDER;
    if (!canZoom) zoom = null;
    const span = SPAN(N);
    const inView = (i) => !zoom || (Math.floor(i / N) >= zoom.r && Math.floor(i / N) < zoom.r + span && i % N >= zoom.c && i % N < zoom.c + span);
    if (zoom && [...hl].some((i) => !inView(i))) zoom = null; // a hint points outside the part on screen
    const V = zoom ? span : N; // rows and columns on screen
    const seenLine = (k, from) => !zoom || (k >= from && k < from + span);
    const px = Math.min(36, Math.floor(460 / (V + maxRow * 0.62)));
    const S = `min(${px}px,calc((100vw - 17px) / ${(V + gutter(cl.rows.filter((_, r) => seenLine(r, zoom?.r)))).toFixed(2)}))`;
    const cells = [...Array(N * N)]
      .map((_, i) => {
        const r = Math.floor(i / N);
        const c = i % N;
        const v = state.cells[i];
        const fresh = prev && prev.cells[i] !== v && v !== '0';
        const wrong = v === '2' && prev && prev.cells[i] === '0' && state.mistakes > prev.mistakes;
        const quiet = v === '0' && (lineDone('row', r) || lineDone('col', c));
        const what = v === '1' ? 'filled' : v === '2' ? 'crossed out' : 'empty';
        const label = `Row ${r + 1}, column ${c + 1}, ${what}`;
        const edge = `${c % 5 === 4 && c < N - 1 ? 'er' : ''} ${r % 5 === 4 && r < N - 1 ? 'eb' : ''}`;
        return `<button type="button" class="px-cell v${v} ${fresh ? 'pop' : ''} ${wrong ? 'bad' : ''} ${quiet ? 'quiet' : ''} ${hl.has(i) && !off ? 'hint' : ''} ${edge} ${inView(i) ? '' : 'out'}" data-i="${i}" aria-label="${label}"></button>`;
      })
      .join('');
    const colHead = cl.cols
      .map((runs, c) => `<div class="px-ch ${lineDone('col', c) ? 'done' : ''} ${seenLine(c, zoom?.c) ? '' : 'out'}" aria-hidden="true">${(runs.length ? runs : [0]).map((n) => `<span>${n}</span>`).join('')}</div>`)
      .join('');
    const rowHead = cl.rows
      .map((runs, r) => `<div class="px-rh ${lineDone('row', r) ? 'done' : ''} ${seenLine(r, zoom?.r) ? '' : 'out'}" aria-hidden="true">${(runs.length ? runs : [0]).map((n) => `<span>${n}</span>`).join('')}</div>`)
      .join('');
    const filled = count(state.cells, '1');
    const total = g.reduce((a, b) => a + b, 0);
    if (prev && filled > count(prev.cells, '1') && status === 'playing') announce?.(`${filled} of ${total} squares filled.`);
    const wiggle = prev && state.mistakes > prev.mistakes ? 'wiggle' : '';
    root.innerHTML = `<style>
      .px-info{display:flex;gap:8px;margin-bottom:12px;font-size:.95rem;flex-wrap:wrap;justify-content:center}
      .px-info span{background:var(--card);box-shadow:inset 0 0 0 1px var(--line);border-radius:999px;padding:4px 12px;color:var(--muted)}.px-info b{color:var(--fg)}
      .px-wrap{--S:${S};display:grid;grid-template-columns:auto auto;grid-template-rows:auto auto;margin-bottom:14px;touch-action:none;user-select:none;-webkit-user-select:none}
      .px-wrap.wiggle{animation:pf-wiggle .35s ease}
      .px-corner{grid-row:1;grid-column:1}
      .px-cols{grid-row:1;grid-column:2;display:grid;grid-template-columns:repeat(${V},var(--S));align-items:end}
      .px-rows{grid-row:2;grid-column:1;display:grid;grid-template-rows:repeat(${V},var(--S));padding-right:5px}
      .px-ch{display:flex;flex-direction:column;align-items:center;justify-content:end;gap:1px;padding-bottom:4px;font-size:calc(var(--S) * .46);font-weight:700;line-height:1.05;font-variant-numeric:tabular-nums;min-height:calc(${maxCol} * var(--S) * .5)}
      .px-rh{display:flex;align-items:center;justify-content:end;gap:calc(var(--S) * .24);font-size:calc(var(--S) * .46);font-weight:700;font-variant-numeric:tabular-nums}
      .px-ch.done,.px-rh.done{color:var(--muted);opacity:.5}
      .px-board{grid-row:2;grid-column:2;display:grid;grid-template-columns:repeat(${V},var(--S));border:2px solid var(--fg);background:var(--card)}
      .px-cell{width:var(--S);height:var(--S);border:0;border-radius:0;padding:0;background:var(--card);box-shadow:inset 0 0 0 .5px color-mix(in srgb,var(--fg) 25%,transparent);position:relative;font:inherit;color:var(--muted)}
      .px-cell.er{box-shadow:inset 0 0 0 .5px color-mix(in srgb,var(--fg) 25%,transparent),inset -1.5px 0 0 color-mix(in srgb,var(--fg) 55%,transparent)}
      .px-cell.eb{box-shadow:inset 0 0 0 .5px color-mix(in srgb,var(--fg) 25%,transparent),inset 0 -1.5px 0 color-mix(in srgb,var(--fg) 55%,transparent)}
      .px-cell.er.eb{box-shadow:inset 0 0 0 .5px color-mix(in srgb,var(--fg) 25%,transparent),inset -1.5px -1.5px 0 color-mix(in srgb,var(--fg) 55%,transparent)}
      .px-wrap .out{display:none}
      .px-cell.v1{background:var(--accent)}
      .px-cell.aim.v0,.px-cell.aim.v2{background:color-mix(in srgb,var(--accent) 22%,var(--card))}
      .px-ch.aim,.px-rh.aim{color:var(--accent);opacity:1}
      .px-zoom{display:flex;gap:8px;width:100%;max-width:360px;margin-top:8px}
      .px-zoom button{height:48px;min-width:48px;border-radius:12px;border:0;background:var(--card-2);font-weight:700;box-shadow:inset 0 0 0 1.5px var(--line);color:var(--fg)}
      .px-zoom button:first-child{flex:1}
      .px-zoom button[aria-pressed=true]{background:var(--fg);color:var(--bg, var(--card))}
      .px-cell.v2::after,.px-cell.quiet::after{content:'';position:absolute;inset:30%;background:
        linear-gradient(45deg,transparent 44%,currentColor 44% 56%,transparent 56%),linear-gradient(-45deg,transparent 44%,currentColor 44% 56%,transparent 56%)}
      .px-cell.quiet::after{inset:44%;border-radius:50%;background:currentColor;opacity:.35}
      .px-cell.bad{color:var(--bad)}
      .px-cell.pop{animation:pf-pop .18s ease}
      .px-cell:focus-visible{outline:3px solid var(--fg);outline-offset:-3px;z-index:2}
      .px-board .px-cell.hint{box-shadow:inset 0 0 0 3px var(--near)}
      .px-wrap.won .px-cell{box-shadow:none;transition:background .4s}
      .px-wrap.won .px-cell.v2::after{display:none}
      .px-wrap.won .px-board{border-color:transparent}
      .px-name{font-weight:700;margin:-4px 0 12px;text-align:center}
      .px-actions{display:flex;gap:8px;width:100%;max-width:360px}
      .px-actions button{flex:1;height:48px;border-radius:12px;border:0;background:var(--card-2);font-weight:700;box-shadow:inset 0 0 0 1.5px var(--line);color:var(--fg)}
      .px-actions button[aria-pressed=true]{background:var(--fg);color:var(--bg, var(--card))}
      .px-actions button:disabled{opacity:.5}
      @media (prefers-reduced-motion:reduce){.px-cell.pop,.px-wrap.wiggle{animation:none}}
    </style>
    <div class="px-info"><span>Filled <b>${filled}</b>/${total}</span><span>Mistakes <b>${state.mistakes}</b></span>${state.hints ? `<span>Hints <b>${state.hints}</b></span>` : ''}</div>
    <div class="px-wrap ${wiggle} ${won ? 'won' : ''}"><div class="px-corner"></div><div class="px-cols">${colHead}</div><div class="px-rows">${rowHead}</div>
      <div class="px-board" role="group" aria-label="Pixels grid, ${N} by ${N}. ${won ? `Solved: ${puzzle.name}.` : 'Tap to fill, or switch to cross.'}">${cells}</div></div>
    ${off ? '' : `<div class="px-actions"><button data-mode="fill" aria-pressed="${mode === 'fill'}">■ Fill</button><button data-mode="cross" aria-pressed="${mode === 'cross'}">✕ Cross</button><button data-act="undo">↶ Undo</button></div>${canZoom ? `<div class="px-zoom" role="group" aria-label="Zoom"><button data-zoom="${zoom ? 'out' : '0,0'}">${zoom ? '🔍 Zoom out' : '🔍 Zoom in for bigger squares'}</button>${zoom ? [[0, 0, '↖', 'Top left'], [0, 1, '↗', 'Top right'], [1, 0, '↙', 'Bottom left'], [1, 1, '↘', 'Bottom right']].map(([r, c, a, t]) => { const at = [r * (N - span), c * (N - span)]; return `<button data-zoom="${at}" aria-label="${t}" aria-pressed="${zoom.r === at[0] && zoom.c === at[1]}">${a}</button>`; }).join('') : ''}</div>` : ''}`}`;
    const board = root.querySelector('.px-board');
    // Row and column clues for screen readers, read with each cell's own label via aria-describedby would be heavy:
    // instead each cell's label carries its row and column clues.
    board.querySelectorAll('.px-cell').forEach((el) => {
      const i = Number(el.dataset.i);
      const r = Math.floor(i / N);
      const c = i % N;
      el.setAttribute('aria-label', `${el.getAttribute('aria-label')}. Row clue ${cl.rows[r].join(' ') || '0'}, column clue ${cl.cols[c].join(' ') || '0'}`);
    });
    const cellAt = (e) => {
      const b = board.getBoundingClientRect();
      const s = (b.width - 4) / V; // without the border
      const c = Math.floor((e.clientX - b.left - 2) / s);
      const r = Math.floor((e.clientY - b.top - 2) / s);
      return r < 0 || c < 0 || r >= V || c >= V ? -1 : (r + (zoom?.r || 0)) * N + c + (zoom?.c || 0);
    };
    /** A finger well outside the board (more than a square and a half) means "never mind". */
    const farOff = (e) => {
      const b = board.getBoundingClientRect();
      const m = (b.width / V) * 1.5;
      return e.clientX < b.left - m || e.clientX > b.right + m || e.clientY < b.top - m || e.clientY > b.bottom + m;
    };
    let stroke = null;
    const along = (a, b) => {
      // keep a drag on the row or column it started in
      const ar = Math.floor(a / N);
      const ac = a % N;
      const br = Math.floor(b / N);
      const bc = b % N;
      const out = [];
      if (Math.abs(br - ar) >= Math.abs(bc - ac)) for (let r = Math.min(ar, br); r <= Math.max(ar, br); r++) out.push(r * N + ac);
      else for (let c = Math.min(ac, bc); c <= Math.max(ac, bc); c++) out.push(ar * N + c);
      return a <= b ? out : out.reverse();
    };
    const preview = () => {
      root.querySelectorAll('.pre,.aim').forEach((x) => x.classList.remove('pre', 'aim'));
      if (!stroke || stroke.off) return;
      if (stroke.finger) {
        // the finger hides the square: light up its row, its column and their clues
        const last = along(stroke.start, stroke.end);
        const at = last[0] === stroke.start ? last.at(-1) : last[0];
        const [r, c] = [Math.floor(at / N), at % N];
        for (const i of [...lineIx(N, 'row', r), ...lineIx(N, 'col', c)]) board.children[i].classList.add('aim');
        root.querySelectorAll('.px-rh')[r].classList.add('aim');
        root.querySelectorAll('.px-ch')[c].classList.add('aim');
      }
      along(stroke.start, stroke.end).forEach((i) => board.children[i]?.classList.add('pre'));
    };
    board.onpointerdown = (e) => {
      if (off || e.button > 2) return;
      const i = cellAt(e);
      if (i < 0) return;
      e.preventDefault();
      const v = state.cells[i];
      const want = e.button === 2 || mode === 'cross' ? 'cross' : 'fill';
      // the first square decides the stroke: blank -> fill/cross, crossed -> clear crosses, filled -> nothing
      const type = v === '0' ? want : v === '2' ? 'clear' : null;
      if (!type) return;
      stroke = { type, start: i, end: i, finger: e.pointerType !== 'mouse' };
      board.setPointerCapture?.(e.pointerId);
      preview();
    };
    board.oncontextmenu = (e) => e.preventDefault();
    board.onpointermove = (e) => {
      if (!stroke) return;
      const i = cellAt(e);
      const gone = stroke.finger && farOff(e);
      if (gone !== !!stroke.off) (stroke.off = gone), preview();
      if (i >= 0 && i !== stroke.end) (stroke.end = i), preview();
    };
    board.onpointerup = () => {
      if (!stroke) return;
      const s = stroke;
      stroke = null;
      if (s.off) return preview();
      dispatch({ type: s.type, cells: along(s.start, s.end) });
    };
    board.onpointercancel = () => ((stroke = null), preview());
    root.onclick = (e) => {
      const m = e.target.closest('[data-mode]');
      if (m) {
        mode = m.dataset.mode;
        root.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
        return;
      }
      const z = e.target.closest('[data-zoom]');
      if (z) {
        const [r, c] = z.dataset.zoom.split(',').map(Number);
        zoom = z.dataset.zoom === 'out' ? null : { r, c };
        this.render(root, { state, puzzle, status, dispatch, date, grid, announce, hint });
        return root.querySelector(zoom ? `[data-zoom="${r},${c}"]` : '[data-zoom]')?.focus({ preventScroll: true });
      }
      const a = e.target.closest('[data-act]');
      if (a) dispatch({ type: a.dataset.act });
    };
    if (!root.querySelector('style.px-pre')) root.insertAdjacentHTML('afterbegin', '<style class="px-pre">.px-cell.pre{box-shadow:inset 0 0 0 2px var(--accent)}</style>');
    grid?.(root, { cols: N });
    root.onkeydown = (e) => {
      const el = e.target.closest?.('[data-i]');
      if (!el || off || e.ctrlKey || e.metaKey || e.altKey) return;
      const i = Number(el.dataset.i);
      const v = state.cells[i];
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (v === '0') dispatch({ type: mode === 'cross' ? 'cross' : 'fill', cells: [i] });
        else if (v === '2') dispatch({ type: 'clear', cells: [i] });
      } else if (e.key === 'x' || e.key === 'X') {
        e.preventDefault();
        dispatch({ type: v === '2' ? 'clear' : 'cross', cells: [i] });
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        if (v === '0') dispatch({ type: 'fill', cells: [i] });
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (v === '2') dispatch({ type: 'clear', cells: [i] });
      }
    };
  },

  onKey(e, { dispatch }) {
    if (e.key === 'z' || e.key === 'u') dispatch({ type: 'undo' });
  },
};

const winName = (name) => `It's ${name.replace(/&/g, '&amp;').replace(/</g, '&lt;')}!`;
