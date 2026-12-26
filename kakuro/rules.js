// Kakuro: a cross-sum puzzle. Each white run across or down adds up to the number in the dark square at its start,
// and no digit repeats within a run. Digits 1 to 9. Every grid has one answer, reachable by logic alone.
// Can't lose: scored on mistakes (a digit that isn't the answer's) and time.
// Puzzles: { size, sol: string row by row ('#' dark square, digit = the answer), difficulty }

let seen = null;
let sel = null; // selected square (browser only)
let noteMode = false;

const FULL = 0x3fe;
const bitsOf = (m) => [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => m & (1 << d));
const popc = (m) => bitsOf(m).length;
const COMBOS = (() => {
  const t = [...Array(10)].map(() => [...Array(46)].map(() => []));
  for (let m = 0; m < 512; m++) {
    const ds = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => m & (1 << (d - 1)));
    t[ds.length][ds.reduce((a, b) => a + b, 0)].push(ds.reduce((a, d) => a | (1 << d), 0));
  }
  return t;
})();

/** Runs: [{ dir: 'a'|'d', clue, cells, sum }] from the answer string. */
export function runsOf(p) {
  const N = p.size;
  const s = p.sol;
  const white = (r, c) => r < N && c < N && s[r * N + c] !== '#';
  const out = [];
  for (let r = 0; r < N; r++)
    for (let c = 0; c < N; c++) {
      if (white(r, c)) continue;
      for (const [dir, dr, dc] of [['a', 0, 1], ['d', 1, 0]]) {
        if (!white(r + dr, c + dc)) continue;
        const cells = [];
        for (let y = r + dr, x = c + dc; white(y, x); y += dr, x += dc) cells.push(y * N + x);
        out.push({ dir, clue: r * N + c, cells, sum: cells.reduce((a, i) => a + Number(s[i]), 0) });
      }
    }
  return out;
}

/** One run's elimination. basic: combinations that still fit + placed digits + a needed digit with one home. deep: exact. */
function runStep(run, cand, level) {
  const L = run.cells.length;
  const cs = run.cells.map((i) => cand[i]);
  if (cs.some((m) => !m)) return null;
  const fixed = cs.reduce((a, m) => (popc(m) === 1 ? a | m : a), 0);
  if (level === 'basic') {
    const union = cs.reduce((a, m) => a | m, 0);
    const fits = (COMBOS[L]?.[run.sum] || []).filter((cm) => (cm & fixed) === fixed && (cm & union) === cm);
    if (!fits.length) return null;
    const allowed = fits.reduce((a, cm) => a | cm, 0);
    const out = cs.map((m) => (popc(m) === 1 ? m : m & allowed & ~fixed));
    const must = fits.reduce((a, cm) => a & cm, FULL);
    for (const d of bitsOf(must & ~fixed)) {
      const where = out.map((m, k) => (m & (1 << d) ? k : -1)).filter((k) => k >= 0);
      if (!where.length) return null;
      if (where.length === 1) out[where[0]] = 1 << d;
    }
    return out;
  }
  const can = new Array(L).fill(0);
  const pick = new Array(L);
  (function go(k, used, s) {
    if (k === L) {
      if (s === run.sum) for (let j = 0; j < L; j++) can[j] |= 1 << pick[j];
      return;
    }
    for (const d of bitsOf(cs[k])) if (!(used & (1 << d)) && s + d <= run.sum) (pick[k] = d), go(k + 1, used | (1 << d), s + d);
  })(0, 0, 0);
  return can.some((m) => !m) ? null : can;
}

/**
 * Logic only: basic rules on every run until nothing changes, then one exact pass on a single run, repeat.
 * start: candidate masks (0 for dark squares). Returns { solved, cand, deep, steps: [{ run, level, cells }] }.
 */
export function logicSolve(p, start = null, maxSteps = Infinity) {
  const runs = runsOf(p);
  let cand = start ? start.slice() : [...p.sol].map((ch) => (ch === '#' ? 0 : FULL));
  let deep = 0;
  const steps = [];
  const apply = (r, level) => {
    const res = runStep(runs[r], cand, level);
    if (!res) return 'broken';
    const cells = [];
    runs[r].cells.forEach((i, k) => {
      if (res[k] !== cand[i]) (cand[i] = res[k]), cells.push(i);
    });
    if (cells.length) steps.push({ run: r, level, cells });
    return cells.length > 0;
  };
  const done = () => runs.every((rn) => rn.cells.every((i) => popc(cand[i]) === 1));
  for (let guard = 0; guard < 5000 && steps.length < maxSteps && !done(); guard++) {
    let changed = false;
    for (let r = 0; r < runs.length && steps.length < maxSteps; r++) {
      const x = apply(r, 'basic');
      if (x === 'broken') return { solved: false, broken: true, cand, deep, steps };
      changed ||= x;
    }
    if (changed) continue;
    let d = false;
    for (let r = 0; r < runs.length && !d; r++) {
      const x = apply(r, 'deep');
      if (x === 'broken') return { solved: false, broken: true, cand, deep, steps };
      d = x;
    }
    if (!d) break;
    deep++;
  }
  const solved = done() && runs.every((rn) => rn.cells.every((i) => cand[i] === 1 << Number(p.sol[i])));
  return { solved, cand, deep, steps };
}

// Grid size (with its dark top row and left column) by tier, and how many exact run steps it may need.
export const TIER = {
  easy: { size: 6, deep: [0, 0] },
  medium: { size: 7, deep: [0, 3] },
  hard: { size: 8, deep: [1, 99] },
  // Sundays from EXPERT_FROM: 11x11 (10x10 to fill), at least 18 exact-run steps
  expert: { size: 11, deep: [18, 99] },
};
export const EXPERT_FROM = '2026-12-27';
const OLD_EXPERT = { size: 9, deep: [3, 99] };
// hints cost like mistakes: ⭐⭐⭐ needs a clean solve with no hints
const rating = (m, h = 0) => (m + h === 0 ? '⭐⭐⭐' : m + h <= 2 ? '⭐⭐' : '⭐');
const wrongSet = (p, vals) => new Set([...vals].map((v, i) => (v !== '0' && v !== p.sol[i] && p.sol[i] !== '#' ? i : -1)).filter((i) => i >= 0));

const demo = (steps) =>
  `<div class="pf-demo" aria-hidden="true"><div class="pf-demo-stage">${steps.map(([art, cap]) => `<figure class="pf-demo-step">${art}<figcaption>${cap}</figcaption></figure>`).join('')}</div><div class="pf-demo-dots"><i></i><i></i><i></i></div></div>`;
// 3x3 demo: across 4 = 1+3, across 3 = 2+1... a tiny real kakuro (sol rows: "###", "#13", "#21")
const DEMO = (() => {
  const box = (x, y, a, d) =>
    `<rect x="${x}" y="${y}" width="1" height="1" fill="#2b2b2b"/>${a || d ? `<line x1="${x}" y1="${y}" x2="${x + 1}" y2="${y + 1}" stroke="#888" stroke-width=".03"/>` : ''}${a ? `<text x="${x + 0.72}" y="${y + 0.4}" font-size=".3" fill="#fff" text-anchor="middle" font-weight="700">${a}</text>` : ''}${d ? `<text x="${x + 0.3}" y="${y + 0.85}" font-size=".3" fill="#fff" text-anchor="middle" font-weight="700">${d}</text>` : ''}`;
  const cell = (x, y, v, hi) => `<rect x="${x + 0.03}" y="${y + 0.03}" width=".94" height=".94" fill="${hi ? '#fde7c8' : '#fff'}" stroke="#bbb" stroke-width=".03"/>${v ? `<text x="${x + 0.5}" y="${y + 0.7}" font-size=".55" text-anchor="middle" font-weight="700" fill="#c0612b">${v}</text>` : ''}`;
  const art = (vals, hi = []) =>
    `<svg width="120" height="120" viewBox="0 0 3 3" style="border-radius:6px;background:#2b2b2b">${box(0, 0)}${box(1, 0, 0, 3)}${box(2, 0, 0, 4)}${box(0, 1, 4)}${box(0, 2, 3)}${cell(1, 1, vals[0], hi.includes(0))}${cell(2, 1, vals[1], hi.includes(1))}${cell(1, 2, vals[2], hi.includes(2))}${cell(2, 2, vals[3], hi.includes(3))}</svg>`;
  return demo([
    [art(['', '', '', ''], [0, 1]), 'Two digits that add up to <b>4</b>'],
    [art(['1', '3', '', ''], [0, 1]), 'Only <b>1 + 3</b>: no repeats'],
    [art(['1', '3', '2', '1']), 'Every run adds up: <b>solved</b>'],
  ]);
})();

// Image card once solved: the board as tiles in the game's colour, 🟥 where a mistake was made and 💡 where a hint
// pointed (no answers shown). state.slips = [[square, 'm' | 'h'], ...]
const slipMap = (N, slips = [], skip = () => false) => {
  const at = new Map(slips.map(([i, k]) => [i, k]));
  return [...Array(N)].map((_, r) => [...Array(N)].map((_, c) => { const i = r * N + c; return skip(i) ? '⬛' : at.get(i) === 'm' ? '🟥' : at.get(i) === 'h' ? '💡' : '🟦'; }).join(''));
};
/**
 * Text share: the grid's shape with how each square went, never a digit. 🟩 right first time, 🟥 a mistake there, 💡 a hint,
 * ⬛ dark. Sunday's 10x10 is drawn as 5x5, one tile for each 2x2, so it stays small in a chat.
 */
const shareMap = (p, slips = []) => {
  const N = p.size - 1; // without the clue row and column
  const step = N > 8 ? 2 : 1;
  const at = new Map();
  for (const [i, k] of slips) if (at.get(i) !== 'm') at.set(i, k); // a mistake stays a mistake, hint or not
  return [...Array(Math.ceil(N / step))].map((_, r) => [...Array(Math.ceil(N / step))].map((_, c) => {
    const kinds = [];
    for (let y = r * step; y < Math.min(N, (r + 1) * step); y++)
      for (let x = c * step; x < Math.min(N, (c + 1) * step); x++) {
        const i = (y + 1) * p.size + x + 1;
        if (p.sol[i] !== '#') kinds.push(at.get(i) || 'ok');
      }
    return kinds.includes('m') ? '🟥' : kinds.includes('h') ? '💡' : kinds.length ? '🟩' : '⬛';
  }).join(''));
};
const hintSlip = (state, move) => [...(state.slips || []), ...(Number.isInteger(move.cells?.[0]) ? [[move.cells[0], 'h']] : [])];

export default {
  id: 'kakuro',
  title: 'Kakuro',
  icon: '➕',
  accent: '#c0612b',
  level: 'hard',
  boardNote: (p) => `${p.size - 1}x${p.size - 1}`, // without the clue row and column
  tagline: 'Cross sums: every run adds up to its clue, with no digit twice. A new grid every day.',
  statsTitle: 'Stars',
  statsBuckets: ['⭐⭐⭐', '⭐⭐', '⭐'],
  showTimer: true,
  howToPlay: `${DEMO}
    <p>Fill the white squares with <b>1 to 9</b> so every run adds up to its clue.</p>
    <p>A clue above the diagonal is for the run <b>across</b>, below it for the run <b>down</b>. No digit <b>repeats</b> in a run.</p>
    <details class="pf-more"><summary>Controls and scoring</summary>
      <p>Tap a square, then a digit. ✏️ switches to notes.</p>
      <p>Keyboard: arrows move, 1-9 fill, Shift + digit for a note, Backspace clears.</p>
      <p>A wrong digit turns red and counts as a mistake, even if you undo it. A 💡 hint counts like one too. No mistakes ⭐⭐⭐, up to two ⭐⭐.</p>
    </details>`,
  seoTitle: 'Kakuro: Free Daily Cross Sums Number Logic Puzzle',
  seoDescription: 'A free daily Kakuro (cross sums) puzzle: fill the grid so every run adds up to its clue with no repeated digit. One answer, no guessing, harder through the week.',
  about: `
    <h3>A daily cross-sum puzzle</h3>
    <p>A crossword with numbers: every run of white squares adds up to its clue, with no digit twice. Every grid has one answer you can reach by logic alone.</p>
    <h3>Harder through the week</h3>
    <p>5x5 on Monday and Tuesday, 6x6 midweek, 7x7 on Friday and Saturday, 10x10 on Sunday.</p>
    <h3>Tips</h3>
    <ul><li>Learn the runs with one answer: 3 is 1+2, 4 is 1+3, 16 is 7+9, 17 is 8+9.</li>
    <li>Where two runs cross, only a digit both allow can go.</li>
    <li>Use notes for short runs, then cross off what the other run forbids.</li></ul>`,

  validatePuzzle(p) {
    const N = p.size;
    if (!(Number.isInteger(N) && N >= 4 && N <= 12)) return 'size must be 4 to 12';
    if (typeof p.sol !== 'string' || p.sol.length !== N * N || !/^[#1-9]+$/.test(p.sol)) return 'sol must be N*N of # or 1-9';
    for (let i = 0; i < N * N; i++) if ((i < N || i % N === 0) && p.sol[i] !== '#') return 'top row and left column must be dark';
    const runs = runsOf(p);
    const inA = new Set();
    const inD = new Set();
    for (const r of runs) {
      if (r.cells.length < 2 || r.cells.length > 9) return 'runs must be 2 to 9 long';
      if (new Set(r.cells.map((i) => p.sol[i])).size !== r.cells.length) return 'a digit repeats in a run';
      r.cells.forEach((i) => (r.dir === 'a' ? inA : inD).add(i));
    }
    for (let i = 0; i < N * N; i++) if (p.sol[i] !== '#' && !(inA.has(i) && inD.has(i))) return 'every white square must be in an across and a down run';
    const L = logicSolve(p);
    if (!L.solved) return 'not solvable by logic alone (or more than one answer)';
    const T = p.difficulty === 'expert' && p.date && p.date < EXPERT_FROM ? OLD_EXPERT : TIER[p.difficulty];
    if (T && (L.deep < T.deep[0] || L.deep > T.deep[1])) return `${p.difficulty} needs ${T.deep[0]}-${T.deep[1]} exact-run steps, this grid takes ${L.deep}`;
    return null;
  },

  init: (p) => ({ vals: [...p.sol].map(() => '0').join(''), notes: new Array(p.size * p.size).fill(0), mistakes: 0, hints: 0, history: [] }),

  // Moves: {type:'put', i, d} | {type:'note', i, d} (toggle) | {type:'erase', i} | {type:'undo'} | {type:'hint'}
  applyMove(state, move, p) {
    const N = p.size;
    if (move.type === 'hint') return { state: { ...state, hints: (state.hints || 0) + 1, slips: hintSlip(state, move) } };
    if (move.type === 'undo') {
      if (!state.history.length) return { error: 'nothing to undo', message: false };
      const [k, v, n] = state.history[state.history.length - 1];
      const vals = state.vals.slice(0, k) + v + state.vals.slice(k + 1);
      const notes = [...state.notes];
      notes[k] = n;
      return { state: { ...state, vals, notes, history: state.history.slice(0, -1) } };
    }
    const i = move.i;
    if (!(Number.isInteger(i) && i >= 0 && i < N * N) || p.sol[i] === '#') return { error: 'bad square', message: false };
    const notes = [...state.notes];
    const history = [...state.history, [i, state.vals[i], state.notes[i]]].slice(-200);
    const set = (v) => state.vals.slice(0, i) + v + state.vals.slice(i + 1);
    if (move.type === 'put' || move.type === 'note') {
      if (!(Number.isInteger(move.d) && move.d >= 1 && move.d <= 9)) return { error: 'bad digit' };
      if (move.type === 'note') {
        if (state.vals[i] !== '0') return { error: 'filled', message: false };
        notes[i] ^= 1 << move.d;
        return { state: { ...state, notes, history } };
      }
      if (state.vals[i] === String(move.d)) return { error: 'same', message: false };
      notes[i] = 0;
      // a placed digit clears that note from the rest of both its runs
      for (const r of runsOf(p)) if (r.cells.includes(i)) r.cells.forEach((j) => (notes[j] &= ~(1 << move.d)));
      const bad = String(move.d) !== p.sol[i];
      return { state: { ...state, vals: set(String(move.d)), notes, mistakes: state.mistakes + (bad ? 1 : 0), ...(bad ? { slips: [...(state.slips || []), [i, 'm']] } : {}), history } };
    }
    if (move.type === 'erase') {
      if (state.vals[i] === '0' && !notes[i]) return { error: 'empty', message: false };
      notes[i] = 0;
      return { state: { ...state, vals: set('0'), notes, history } };
    }
    return { error: 'unknown move' };
  },

  status: (state, p) => ([...p.sol].every((ch, i) => ch === '#' || state.vals[i] === ch) ? 'won' : 'playing'),
  progress: (state, p) => [...p.sol].filter((ch, i) => ch !== '#' && state.vals[i] === ch).length / [...p.sol].filter((ch) => ch !== '#').length,
  attempts: (state) => state.mistakes,
  statsBucket: (state) => rating(state.mistakes, state.hints || 0),
  scoreInfo: (state, p) => ({ skill: Math.max(0, 1 - state.mistakes * 0.15 - (state.hints || 0) * 0.1), targetSec: { 6: 180, 7: 300, 8: 480, 9: 720, 10: 960, 11: 1200 }[p.size] || 360 }),
  // each digit takes two presses: the square and the digit (or an arrow and the digit)
  minSeconds: (state, p, moves) => 0.15 * (new Set(moves.filter((m) => m.type === 'put').map((m) => m.i)).size - 1),
  shareSummary: (state, p, x) =>
    `${rating(state.mistakes, state.hints || 0)} ${state.mistakes ? `${state.mistakes} mistake${state.mistakes > 1 ? 's' : ''}` : 'no mistakes'}${state.hints ? ` · ${state.hints} hint${state.hints > 1 ? 's' : ''}` : ''} · ${p.size - 1}×${p.size - 1}${x?.time ? ` · ⏱️${x.time}` : ''}`,
  cardRows: (state, p) => slipMap(p.size, state.slips, (i) => p.sol[i] === '#'),
  shareRows: (state, p) => shareMap(p, state.slips),
  winMessage: (state) => (state.mistakes || state.hints ? 'Every sum adds up!' : 'Flawless sums!'),

  /** Next logical step from the board as it stands: { cells, text } or null. */
  hint(state, p) {
    const wrong = [...wrongSet(p, state.vals)];
    if (wrong.length) return { cells: [wrong[0]], text: "This digit doesn't belong here. Erase it first.", moves: [{ type: 'erase', i: wrong[0] }] };
    // what the player has placed is known; every other square starts open
    const start = [...p.sol].map((ch, i) => (ch === '#' ? 0 : state.vals[i] !== '0' ? 1 << Number(state.vals[i]) : FULL));
    const runs = runsOf(p);
    // step the logic one run at a time; the first open square it pins to one digit is the hint
    const cand2 = start.slice();
    for (let guard = 0; guard < 400; guard++) {
      const one = logicSolve(p, cand2, 1);
      const st = one.steps[0];
      if (!st) return null;
      st.cells.forEach((i) => (cand2[i] = one.cand[i]));
      const hit = st.cells.find((i) => state.vals[i] === '0' && popc(cand2[i]) === 1);
      if (hit !== undefined) {
        const d = bitsOf(cand2[hit])[0];
        const rn = runs[st.run];
        const dir = rn.dir === 'a' ? 'across' : 'down';
        // name both runs through the square when it takes the two of them together (lab: a reason citing one run
        // looked wrong, since "16 in 2" alone also allows 9)
        const name = (r) => `the ${r.dir === 'a' ? 'across' : 'down'} run of ${r.cells.length} adding to ${r.sum}`;
        const alone = (r) => {
          const out = runStep(r, start, 'basic');
          return out ? out[r.cells.indexOf(hit)] : FULL;
        };
        const or = (b) => (b.length > 1 ? `${b.slice(0, -1).join(', ')} or ${b.at(-1)}` : String(b[0]));
        const list = (m) => (popc(m) >= 6 ? `anything but ${or(bitsOf(FULL & ~m))}` : or(bitsOf(m)));
        const [ra, rd] = ['a', 'd'].map((dd) => runs.find((r) => r.dir === dd && r.cells.includes(hit)));
        const ma = ra ? alone(ra) : FULL;
        const md = rd ? alone(rd) : FULL;
        let why;
        if (popc(rn === ra ? ma : md) === 1) why = `${name(rn)} leaves only ${d} here`;
        else if (ra && rd && popc(ma & md) === 1) why = `${name(ra)} allows ${list(ma)} here and ${name(rd)} allows ${list(md)}: only ${d} fits both`;
        else why = `try each way ${name(rn)} can finish, with what its crossing runs already rule out: every one puts ${d} here`;
        void dir;
        return { cells: [hit], text: `This square must be ${d}: ${why}.`, moves: [{ type: 'put', i: hit, d }] };
      }
    }
    return null;
  },

  solve(p) {
    const L = logicSolve(p);
    if (!L.solved) return { solved: false, moves: [] };
    return { solved: true, tries: 0, moves: [...p.sol].flatMap((ch, i) => (ch === '#' ? [] : [{ type: 'put', i, d: Number(ch) }])) };
  },

  render(root, { state, puzzle: p, status, dispatch, date, grid, hint }) {
    const hl = new Set(hint?.cells || []); // the engine's 💡 Hint: outline the squares it points at
    const N = p.size;
    const off = status !== 'playing';
    const won = status === 'won';
    const prev = seen && seen.date === date ? seen.vals : null;
    seen = { date, vals: state.vals };
    if (sel === null || sel >= N * N || p.sol[sel] === '#') sel = [...p.sol].findIndex((ch) => ch !== '#');
    const runs = runsOf(p);
    const clue = new Map();
    for (const r of runs) {
      const c = clue.get(r.clue) || {};
      c[r.dir] = r.sum;
      clue.set(r.clue, c);
    }
    const bad = wrongSet(p, state.vals);
    const peers = new Set(runs.filter((r) => r.cells.includes(sel)).flatMap((r) => r.cells));
    const runOf = (i, dir) => runs.find((r) => r.dir === dir && r.cells.includes(i));
    const S = `min(${Math.min(54, Math.floor(470 / N))}px,calc((100vw - 20px) / ${N}))`;
    const cells = [...p.sol]
      .map((ch, i) => {
        const r = Math.floor(i / N);
        const c = i % N;
        if (ch === '#') {
          const k = clue.get(i);
          const label = k ? `Clue square, row ${r + 1}, column ${c + 1}:${k.a ? ` across adds to ${k.a}` : ''}${k.a && k.d ? ',' : ''}${k.d ? ` down adds to ${k.d}` : ''}` : `Dark square, row ${r + 1}, column ${c + 1}`;
          return `<div class="kk-cell dark ${k ? 'clue' : ''}" data-i="${i}" tabindex="-1" role="img" aria-label="${label}">${k?.a ? `<b class="kk-a">${k.a}</b>` : ''}${k?.d ? `<b class="kk-d">${k.d}</b>` : ''}</div>`;
        }
        const v = state.vals[i];
        const a = runOf(i, 'a');
        const d = runOf(i, 'd');
        const notes = v === '0' && state.notes[i] ? `<span class="kk-notes">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<i>${state.notes[i] & (1 << n) ? n : ''}</i>`).join('')}</span>` : '';
        const label = `Row ${r + 1}, column ${c + 1}, ${v !== '0' ? v + (bad.has(i) ? ', wrong' : '') : 'empty'}${v === '0' && state.notes[i] ? `, notes ${bitsOf(state.notes[i]).join(' ')}` : ''}. Across ${a.sum} in ${a.cells.length}, down ${d.sum} in ${d.cells.length}`;
        const cls = ['kk-cell', bad.has(i) && 'bad', i === sel && !off && 'sel', peers.has(i) && !off && i !== sel && 'peer', hl.has(i) && !off && 'hint', prev && prev[i] !== v && v !== '0' && 'pop', won && 'wave'].filter(Boolean).join(' ');
        return `<button type="button" class="${cls}" data-i="${i}" style="animation-delay:${won ? (r + c) * 40 : 0}ms" aria-label="${label}">${v !== '0' ? v : ''}${notes}</button>`;
      })
      .join('');
    // run helper: the selected square's two runs and the digit sets that can still make them
    const combos = (run) => {
      if (!run) return '';
      const placed = run.cells.map((i) => state.vals[i]).filter((v) => v !== '0' && !bad.has(run.cells.find((j) => state.vals[j] === v))).map(Number);
      const fit = (COMBOS[run.cells.length]?.[run.sum] || []).filter((cm) => placed.every((d) => cm & (1 << d)));
      const shown = fit.slice(0, 6).map((cm) => bitsOf(cm).join('+')).join(' · ') + (fit.length > 6 ? ' …' : '');
      return `<span><b>${run.sum}</b> in ${run.cells.length} ${run.dir === 'a' ? 'across' : 'down'}: ${shown || '—'}</span>`;
    };
    const help = !off && sel !== null ? `${combos(runOf(sel, 'a'))}${combos(runOf(sel, 'd'))}` : '';
    root.innerHTML = `<style>
      .kk-info{display:flex;gap:8px;margin-bottom:10px;font-size:.95rem;flex-wrap:wrap;justify-content:center}
      .kk-info span{background:var(--card);box-shadow:inset 0 0 0 1px var(--line);border-radius:999px;padding:4px 12px;color:var(--muted)}.kk-info b{color:var(--fg)}
      .kk-board{display:grid;grid-template-columns:repeat(${N},${S});border:2px solid var(--fg);background:var(--fg);gap:1px;margin-bottom:10px}
      .kk-cell{height:${S};border:0;border-radius:0;padding:0;background:var(--card);color:var(--accent);font:inherit;font-size:calc(${S} * .52);font-weight:700;position:relative;display:grid;place-items:center}
      .kk-cell.dark{background:color-mix(in srgb,var(--fg) 88%,var(--card));color:var(--card)}
      .kk-cell.clue{background:linear-gradient(to top right,transparent calc(50% - .5px),color-mix(in srgb,var(--card) 45%,transparent) 50%,transparent calc(50% + .5px)),color-mix(in srgb,var(--fg) 88%,var(--card))}
      .kk-a,.kk-d{position:absolute;font-size:calc(${S} * .27);line-height:1;font-weight:700;font-variant-numeric:tabular-nums}
      .kk-a{right:9%;top:10%}.kk-d{left:9%;bottom:10%}
      .kk-cell.peer{background:color-mix(in srgb,var(--accent) 10%,var(--card))}
      .kk-cell.sel{background:color-mix(in srgb,var(--accent) 28%,var(--card))}
      .kk-cell.bad{text-decoration:underline wavy;text-decoration-thickness:2px;text-underline-offset:3px;color:var(--bad);background:color-mix(in srgb,var(--bad) 14%,var(--card))}
      .kk-cell.pop{animation:pf-pop .2s ease}.kk-cell.wave{animation:pf-bounce .5s ease both}
      .kk-cell.hint{box-shadow:inset 0 0 0 3px var(--near)}
      .kk-cell:focus-visible{outline:3px solid var(--accent);outline-offset:-3px;z-index:2}
      .kk-notes{position:absolute;inset:2px;display:grid;grid-template-columns:repeat(3,1fr);font-size:calc(${S} * .19);color:var(--muted);font-weight:600;line-height:1}
      .kk-notes i{font-style:normal;display:grid;place-items:center}
      .kk-help{display:flex;flex-direction:column;gap:2px;min-height:2.6em;font-size:.85rem;color:var(--muted);margin-bottom:10px;text-align:center;font-variant-numeric:tabular-nums}
      .kk-help b{color:var(--fg)}
      .kk-pad{display:grid;grid-template-columns:repeat(9,1fr);gap:5px;width:100%;max-width:400px}
      .kk-key{height:50px;border-radius:10px;border:1px solid var(--line);background:var(--card);font-size:1.25rem;font-weight:700;color:var(--fg);padding:0}
      .kk-actions{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;width:100%;max-width:400px;margin-top:8px}
      .kk-actions button{height:46px;border-radius:10px;border:1px solid var(--line);background:var(--card-2);font-weight:700;color:var(--fg)}
      .kk-actions button.on{background:var(--fg);color:var(--card);border-color:var(--fg)}
      .kk-pad button:disabled,.kk-actions button:disabled{opacity:.45}
      @media (prefers-reduced-motion:reduce){.kk-cell.pop,.kk-cell.wave{animation:none}}
    </style>
    <div class="kk-info"><span>Mistakes <b>${state.mistakes}</b></span>${state.hints ? `<span>Hints <b>${state.hints}</b></span>` : ''}<span>Notes <b>${noteMode ? 'on' : 'off'}</b></span></div>
    <div class="kk-board" role="group" aria-label="Kakuro grid, ${N - 1} by ${N - 1}">${cells}</div>
    ${off ? '' : `<div class="kk-help" aria-live="off">${help}</div>
    <div class="kk-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => `<button class="kk-key" data-d="${d}" aria-label="${noteMode ? 'Note' : 'Put'} ${d}">${d}</button>`).join('')}</div>
    <div class="kk-actions"><button data-act="notes" class="${noteMode ? 'on' : ''}" aria-pressed="${noteMode}">✏️ Notes</button><button data-act="erase">⌫ Erase</button><button data-act="undo">↶ Undo</button></div>`}`;
    const redraw = () => this.render(root, { state, puzzle: p, status, dispatch, date, grid, hint });
    const put = (d, note) => sel !== null && dispatch({ type: note ? 'note' : 'put', i: sel, d });
    root.onclick = (e) => {
      if (off) return;
      const c = e.target.closest('[data-i]');
      if (c) {
        if (p.sol[Number(c.dataset.i)] === '#') return;
        sel = Number(c.dataset.i);
        redraw();
        // keep focus on the tapped square so typed digits land there (lab: keys did nothing after a click)
        return root.querySelector(`[data-i="${sel}"]`)?.focus({ preventScroll: true });
      }
      const k = e.target.closest('[data-d]');
      if (k) return put(Number(k.dataset.d), noteMode);
      const a = e.target.closest('[data-act]');
      if (!a) return;
      if (a.dataset.act === 'notes') return (noteMode = !noteMode), redraw();
      if (a.dataset.act === 'erase') return sel !== null && dispatch({ type: 'erase', i: sel });
      dispatch({ type: 'undo' });
    };
    grid?.(root, { cols: N, start: sel });
    root.onkeydown = (e) => {
      const c = e.target.closest?.('[data-i]');
      if (!c || off || e.ctrlKey || e.metaKey || e.altKey) return;
      const i = Number(c.dataset.i);
      if (p.sol[i] === '#') return;
      sel = i;
      const d = Number(e.code?.startsWith('Digit') ? e.code.slice(5) : e.code?.startsWith('Numpad') ? e.code.slice(6) : e.key);
      if (d >= 1 && d <= 9) {
        e.preventDefault();
        e.stopPropagation();
        return put(d, noteMode || e.shiftKey);
      }
      if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
        e.preventDefault();
        e.stopPropagation();
        dispatch({ type: 'erase', i });
      }
    };
    root.onfocusin = (e) => {
      const c = e.target.closest?.('[data-i]');
      if (c && p.sol[Number(c.dataset.i)] !== '#' && Number(c.dataset.i) !== sel) {
        sel = Number(c.dataset.i);
        redraw();
      }
    };
  },

  onKey(e, { dispatch }) {
    if (e.key === 'z' || e.key === 'u') dispatch({ type: 'undo' });
    if (e.key === 'n') (noteMode = !noteMode), document.querySelector('[data-act=notes]')?.classList.toggle('on', noteMode);
  },
};
