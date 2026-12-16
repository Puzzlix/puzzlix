// Six: fill the 6x6 grid so every row, column and 2x3 box holds 1-6 once. Each weekday adds its own twist:
//   Mon classic · Tue even squares · Wed greater-than signs · Thu sum cages · Fri signs (fewer givens) ·
//   Sat cages (fewer givens) · Sun everything at once.
// Can't lose: scored on mistakes (each digit entered that is not the answer's digit for that square) and time.
// Puzzles: { solution: '36 digits', givens: '36 chars, 0 = empty', twist, even: [cells], signs: [[big, small]],
//            cages: [[sum, [cells]]], difficulty }

let seen = null; // last render (browser only): new digits pop
let sel = null; // selected square (browser only, not part of the saved game)
let noteMode = false;

const N = 6;
const ALL = 0b1111110; // bits 1..6
const rowOf = (i) => Math.floor(i / N);
const colOf = (i) => i % N;
const boxOf = (i) => Math.floor(rowOf(i) / 2) * 2 + Math.floor(colOf(i) / 3);
const UNITS = (() => {
  const u = [];
  for (let k = 0; k < N; k++) {
    u.push([...Array(N)].map((_, c) => k * N + c));
    u.push([...Array(N)].map((_, r) => r * N + k));
  }
  for (let b = 0; b < N; b++) u.push([...Array(36).keys()].filter((i) => boxOf(i) === b));
  return u;
})();
const PEERS = [...Array(36)].map((_, i) => [...new Set(UNITS.filter((u) => u.includes(i)).flat())].filter((j) => j !== i));
const bits = (m) => [1, 2, 3, 4, 5, 6].filter((d) => m & (1 << d));
const count = (m) => bits(m).length;

export const TWISTS = {
  plain: { name: 'Classic', icon: '🔢', rule: 'Just the grid: 1-6 once in every row, column and box.' },
  even: { name: 'Even squares', icon: '⚪', rule: 'Shaded squares hold an even digit: 2, 4 or 6.' },
  signs: { name: 'Greater than', icon: '🔼', rule: 'A sign between two squares points to the smaller digit.' },
  cages: { name: 'Sum cages', icon: '➕', rule: 'Digits in a dashed cage add up to its number and never repeat.' },
  mix: { name: 'Everything', icon: '🌀', rule: 'Even squares, signs and cages, all at once.' },
};
/** Twist by weekday (0 = Sunday). */
export const TWIST_BY_DAY = ['mix', 'plain', 'even', 'signs', 'cages', 'signs', 'cages'];
const has = (p, k) => p.twist === k || p.twist === 'mix';

/** Starting candidates from the givens and the twist (even squares). */
function startCands(p) {
  const c = new Array(36).fill(ALL);
  for (const i of p.even || []) c[i] &= 0b1010100;
  for (let i = 0; i < 36; i++) if (p.givens[i] !== '0') c[i] = 1 << Number(p.givens[i]);
  return c;
}
/** Cage options: each cell keeps only digits that appear in some distinct-digit filling that hits the sum. */
function cageFilter(cand, sum, cells) {
  const keep = cells.map(() => 0);
  const pick = [];
  (function go(k, total) {
    if (k === cells.length) {
      if (total === sum) pick.forEach((d, j) => (keep[j] |= 1 << d));
      return;
    }
    for (const d of bits(cand[cells[k]])) {
      if (pick.includes(d) || total + d > sum) continue;
      pick.push(d);
      go(k + 1, total + d);
      pick.pop();
    }
  })(0, 0);
  return keep;
}
/** Filters candidates by signs and cages. Returns true if anything changed, 'stuck' on a contradiction. */
function constrain(p, cand) {
  let changed = false;
  const set = (i, m) => {
    if (m === cand[i]) return;
    cand[i] = m;
    changed = true;
  };
  for (const [a, b] of p.signs || []) {
    const minB = Math.min(...bits(cand[b]));
    const maxA = Math.max(...bits(cand[a]));
    set(a, cand[a] & ~((1 << (minB + 1)) - 1));
    set(b, cand[b] & ((1 << maxA) - 1));
  }
  for (const [sum, cells] of p.cages || []) {
    const keep = cageFilter(cand, sum, cells);
    cells.forEach((i, j) => set(i, cand[i] & keep[j]));
  }
  return cand.some((m) => !m) ? 'stuck' : changed;
}

/**
 * Solves like a person, with no guessing: singles, hidden singles, the twist's own rules, then (counted as "deep")
 * naked pairs. Returns { solved, deep }.
 */
export function logicSolve(p) {
  const cand = startCands(p);
  let deep = 0;
  for (let guard = 0; guard < 500; guard++) {
    let changed = false;
    // fixed squares clear their digit from their row, column and box
    for (let i = 0; i < 36; i++) {
      if (count(cand[i]) !== 1) continue;
      for (const j of PEERS[i]) if (cand[j] & cand[i]) (cand[j] &= ~cand[i]), (changed = true);
    }
    if (cand.some((m) => !m)) return { solved: false, deep };
    const c = constrain(p, cand);
    if (c === 'stuck') return { solved: false, deep };
    if (c || changed) continue;
    // hidden singles: a digit with one place left in a unit
    for (const u of UNITS) {
      for (let d = 1; d <= 6; d++) {
        const at = u.filter((i) => cand[i] & (1 << d));
        if (at.length === 0) return { solved: false, deep };
        if (at.length === 1 && cand[at[0]] !== 1 << d) (cand[at[0]] = 1 << d), (changed = true);
      }
    }
    if (changed) continue;
    if (cand.every((m) => count(m) === 1)) return { solved: true, deep };
    // naked pairs
    for (const u of UNITS) {
      for (const i of u) {
        if (count(cand[i]) !== 2) continue;
        const twin = u.find((j) => j !== i && cand[j] === cand[i]);
        if (twin === undefined) continue;
        for (const j of u) if (j !== i && j !== twin && cand[j] & cand[i]) (cand[j] &= ~cand[i]), (changed = true);
      }
    }
    if (changed) {
      deep++;
      continue;
    }
    return { solved: false, deep };
  }
  return { solved: false, deep };
}

/** Every filling that keeps every rule (stops after `limit`). */
export function solutions(p, limit = 2) {
  const out = [];
  const grid = new Array(36).fill(0);
  const start = startCands(p);
  const signsOf = [...Array(36)].map(() => []);
  for (const [a, b] of p.signs || []) signsOf[a].push([a, b]), signsOf[b].push([a, b]);
  const cageOf = [...Array(36)].map(() => null);
  for (const cg of p.cages || []) for (const i of cg[1]) cageOf[i] = cg;
  const ok = (i, d) => {
    for (const j of PEERS[i]) if (grid[j] === d) return false;
    for (const [a, b] of signsOf[i]) {
      const va = a === i ? d : grid[a];
      const vb = b === i ? d : grid[b];
      if (va && vb && va <= vb) return false;
    }
    const cg = cageOf[i];
    if (cg) {
      let total = d;
      let open = 0;
      for (const j of cg[1]) {
        if (j === i) continue;
        if (grid[j] === d) return false;
        if (grid[j]) total += grid[j];
        else open++;
      }
      if (open === 0 ? total !== cg[0] : total + open > cg[0]) return false;
    }
    return true;
  };
  (function go(i) {
    if (out.length >= limit) return;
    if (i === 36) return void out.push(grid.join(''));
    for (const d of bits(start[i])) {
      if (!ok(i, d)) continue;
      grid[i] = d;
      go(i + 1);
      grid[i] = 0;
    }
  })(0);
  return out;
}

// extra = givens handed back after the minimum; signs / cages = how many; most = the cap on givens (so Fri and Sat
// always show fewer digits than Wed and Thu, as the rules say); least = the floor that keeps Wed/Thu gentler.
export const TIER = {
  easy: { extra: 4, signs: 14, cages: 7 },
  medium: { extra: 2, signs: 14, cages: 7, least: { signs: 8, cages: 6 } },
  hard: { extra: 0, signs: 12, cages: 6, most: { signs: 5, cages: 4 } },
  expert: { extra: 0, signs: 8, cages: 4 },
};

/** Makes a puzzle with exactly one answer, solvable by logic alone. `rnd` is a seeded 0..1 random function. */
export function generate(twist, tier, rnd) {
  const pick = (n) => Math.floor(rnd() * n);
  const shuffle = (a) => {
    for (let k = a.length - 1; k > 0; k--) {
      const j = pick(k + 1);
      [a[k], a[j]] = [a[j], a[k]];
    }
    return a;
  };
  for (;;) {
    // a random full grid
    const g = new Array(36).fill(0);
    (function fill(i) {
      if (i === 36) return true;
      for (const d of shuffle([1, 2, 3, 4, 5, 6])) {
        if (PEERS[i].some((j) => g[j] === d)) continue;
        g[i] = d;
        if (fill(i + 1)) return true;
      }
      g[i] = 0;
      return false;
    })(0);
    const p = { solution: g.join(''), givens: '', twist };
    if (has(p, 'even')) p.even = shuffle([...Array(36).keys()].filter((i) => g[i] % 2 === 0)).slice(0, twist === 'mix' ? 7 : 12).sort((a, b) => a - b);
    if (has(p, 'signs')) {
      const pairs = [];
      for (let i = 0; i < 36; i++) {
        if (colOf(i) < 5) pairs.push([i, i + 1]);
        if (rowOf(i) < 5) pairs.push([i, i + N]);
      }
      p.signs = shuffle(pairs)
        .slice(0, twist === 'mix' ? 8 : TIER[tier].signs)
        .map(([a, b]) => (g[a] > g[b] ? [a, b] : [b, a]))
        .sort((x, y) => Math.min(...x) - Math.min(...y));
    }
    if (has(p, 'cages')) {
      // grow small cages (2-3 squares) from random seeds, never repeating a digit inside one
      const used = new Set();
      p.cages = [];
      for (const s of shuffle([...Array(36).keys()])) {
        if (p.cages.length >= (twist === 'mix' ? 4 : TIER[tier].cages) || used.has(s)) continue;
        const cells = [s];
        const want = 2 + (rnd() < 0.45 ? 1 : 0);
        while (cells.length < want) {
          const nb = cells
            .flatMap((i) => [i - N, i + N, colOf(i) > 0 ? i - 1 : -1, colOf(i) < 5 ? i + 1 : -1])
            .filter((j) => j >= 0 && j < 36 && !used.has(j) && !cells.includes(j) && !cells.some((x) => g[x] === g[j]));
          if (!nb.length) break;
          cells.push(nb[pick(nb.length)]);
        }
        if (cells.length < 2) continue;
        cells.sort((a, b) => a - b);
        cells.forEach((i) => used.add(i));
        p.cages.push([cells.reduce((a, i) => a + g[i], 0), cells]);
      }
      p.cages.sort((a, b) => a[1][0] - b[1][0]);
    }
    // take givens away while the puzzle stays unique and solvable by logic
    const giv = g.map(String);
    const solvable = () => {
      p.givens = giv.join('');
      return logicSolve(p).solved;
    };
    if (!solvable()) continue;
    const order = shuffle([...Array(36).keys()]);
    for (const i of order) {
      const was = giv[i];
      giv[i] = '0';
      if (!solvable()) giv[i] = was;
    }
    // easier days get a few squares back
    let extra = TIER[tier]?.extra || 0;
    for (const i of order) if (extra > 0 && giv[i] === '0') (giv[i] = g[i]), extra--;
    p.givens = giv.join('');
    const shown = giv.filter((d) => d !== '0').length;
    if (shown > (TIER[tier].most?.[twist] ?? 36) || shown < (TIER[tier].least?.[twist] ?? 0)) continue;
    if (tier === 'expert' && !logicSolve(p).deep && rnd() < 0.7) continue; // Sunday usually needs a pair
    if (solutions(p).length !== 1) continue;
    return p;
  }
}

/** Squares holding a digit that is not the answer's: these show red, and entering one costs a mistake. */
const wrong = (p, cells) => new Set(cells.flatMap((d, i) => (d && d !== Number(p.solution[i]) ? [i] : [])));
const rating = (m) => (m === 0 ? '⭐⭐⭐' : m <= 2 ? '⭐⭐' : '⭐');

const demo = (steps) =>
  `<div class="pf-demo" aria-hidden="true"><div class="pf-demo-stage">${steps.map(([art, cap]) => `<figure class="pf-demo-step">${art}<figcaption>${cap}</figcaption></figure>`).join('')}</div><div class="pf-demo-dots"><i></i><i></i><i></i></div></div>`;
const DEMO = (() => {
  const row = (ds, hi) =>
    `<div style="display:grid;grid-template-columns:repeat(6,26px);border:2px solid #333;border-radius:6px;overflow:hidden;background:#fff">${ds
      .map((d, k) => `<span style="height:26px;display:grid;place-items:center;font-weight:700;color:${hi === k ? '#3b82f6' : '#222'};box-shadow:inset ${k === 2 ? '-2px' : '-.5px'} 0 0 #333">${d || ''}</span>`)
      .join('')}</div>`;
  // the three twists, drawn as on the board: a sign circle on the shared edge (points at the smaller digit),
  // a shaded even square, and a dashed sum cage
  const sq = (d, extra = '', col = '#222') => `<span style="width:30px;height:30px;border:2px solid #333;border-radius:6px;display:grid;place-items:center;background:#fff;color:${col};position:relative;${extra}">${d}</span>`;
  const sign = `<i style="position:absolute;left:31px;top:50%;transform:translate(-50%,-50%);width:13px;height:13px;border-radius:50%;background:#222;color:#fff;font-style:normal;font-size:11px;line-height:12px;text-align:center;box-shadow:0 0 0 2px #fff">›</i>`;
  const tw = (art, label) => `<div style="display:grid;justify-items:center;gap:3px">${art}<small style="font-size:.62rem;font-weight:700;color:var(--muted)">${label}</small></div>`;
  const pair = `<div style="display:flex;align-items:flex-start;gap:12px;font-weight:700;font-size:1.1rem">
    ${tw(`<div style="display:flex;gap:4px;position:relative">${sq(5)}${sq(2, '', '#3b82f6')}${sign}</div>`, '5 › 2')}
    ${tw(sq(4, 'background:radial-gradient(circle,#e4e4ea 58%,#fff 60%)', '#3b82f6'), 'even')}
    ${tw(`<div style="display:flex;gap:2px">${sq('4<small style="position:absolute;left:2px;top:-1px;font-size:.55rem;color:#222">9</small>', 'border-style:dashed')}${sq(5, 'border-style:dashed', '#3b82f6')}</div>`, 'adds to 9')}</div>`;
  return demo([
    [row([3, 1, '', 6, 2, 5]), 'Every <b>row</b>, <b>column</b> and <b>box</b> holds 1-6'],
    [row([3, 1, 4, 6, 2, 5], 2), 'Pick a square, tap a <b>digit</b>'],
    [pair, 'Each day adds a <b>twist</b>: a sign points to the <b>smaller</b> digit, shaded squares are <b>even</b>, a cage <b>adds up</b> to its number'],
  ]);
})();

export default {
  id: 'six',
  title: 'Six',
  icon: '🎲',
  accent: '#3b82f6',
  level: 'easy',
  tagline: 'A 6x6 number grid with a new twist each day of the week. A fresh grid every day.',
  statsTitle: 'Stars',
  statsBuckets: ['⭐⭐⭐', '⭐⭐', '⭐'],
  showTimer: true,
  howToPlay: `${DEMO}
    <p>Fill the grid so every <b>row</b>, every <b>column</b> and every <b>2x3 box</b> holds the digits <b>1 to 6</b> once each.</p>
    <p>Every day has its own twist: <b>Mon</b> classic · <b>Tue</b> shaded squares are even · <b>Wed</b> a sign between squares points to the smaller digit ·
    <b>Thu</b> digits in a dashed cage add up to its number, no repeats · <b>Fri</b> signs and <b>Sat</b> cages with fewer givens · <b>Sun</b> all of them.</p>
    <p>Tap a square, then a digit. ✏️ switches to notes. Keyboard: arrows move, 1-6 fill, Shift + digit for a note, Backspace clears.</p>
    <p>A digit that doesn't belong in its square turns red and counts as one mistake. ⭐⭐⭐ with no mistakes.</p>`,
  seoTitle: 'Six: Free Daily 6x6 Number Logic Puzzle With Twists',
  seoDescription: 'A daily 6x6 number placement puzzle. Each day adds a new twist: even squares, greater-than signs, sum cages, and all of them on Sunday.',
  about: `
    <h3>A small grid with a twist</h3>
    <p>Six is a daily number placement puzzle on a 6x6 grid split into six 2x3 boxes. Every row, column and box holds 1 to 6 exactly once.
    Each grid has one answer that you can reach by logic alone, with no guessing.</p>
    <h3>A different twist every day</h3>
    <p>Monday is the classic grid. Tuesday shades some squares that must hold even digits, Wednesday adds greater-than signs between neighbours,
    and Thursday brings sum cages. Friday and Saturday repeat the signs and the cages with fewer digits given, and Sunday mixes everything.</p>
    <h3>Tips</h3>
    <ul><li>Look for the digit a row or box can only place in one square.</li>
    <li>A sign chain like a › b › c means a is at least 3 and c at most 4.</li>
    <li>Small cage sums have few options: 3 is always 1 + 2, and 11 in two squares is always 5 + 6.</li></ul>`,

  validatePuzzle(p) {
    if (typeof p.solution !== 'string' || !/^[1-6]{36}$/.test(p.solution)) return 'solution must be 36 digits 1-6';
    if (typeof p.givens !== 'string' || !/^[0-6]{36}$/.test(p.givens)) return 'givens must be 36 digits 0-6';
    if (!TWISTS[p.twist]) return 'unknown twist';
    if ([...p.givens].some((d, i) => d !== '0' && d !== p.solution[i])) return 'a given does not match the solution';
    if (has(p, 'even') && !(p.even || []).length) return 'even twist needs even squares';
    if (has(p, 'signs') && !(p.signs || []).length) return 'sign twist needs signs';
    if (has(p, 'cages') && !(p.cages || []).length) return 'cage twist needs cages';
    if (!logicSolve(p).solved) return 'needs a guess: not solvable by logic alone';
    const sols = solutions(p);
    if (sols.length !== 1) return sols.length ? 'more than one answer' : 'no answer';
    if (sols[0] !== p.solution) return 'solution does not match';
    return null;
  },

  init: (p) => ({ cells: [...p.givens].map(Number), notes: new Array(36).fill(0), mistakes: 0, history: [] }),

  // Moves: {type:'put', i, d} | {type:'note', i, d} (toggle) | {type:'erase', i} | {type:'undo'}
  applyMove(state, move, p) {
    const i = move.i;
    const given = (k) => p.givens[k] !== '0';
    if (move.type === 'undo') {
      if (!state.history.length) return { error: 'nothing to undo', message: false };
      const [k, v, n] = state.history[state.history.length - 1];
      const cells = [...state.cells];
      const notes = [...state.notes];
      cells[k] = v;
      notes[k] = n;
      return { state: { cells, notes, mistakes: state.mistakes, history: state.history.slice(0, -1) } };
    }
    if (!(Number.isInteger(i) && i >= 0 && i < 36)) return { error: 'bad square' };
    if (given(i)) return { error: 'given', message: false };
    const cells = [...state.cells];
    const notes = [...state.notes];
    const history = [...state.history, [i, state.cells[i], state.notes[i]]];
    if (move.type === 'put' || move.type === 'note') {
      if (!(Number.isInteger(move.d) && move.d >= 1 && move.d <= 6)) return { error: 'bad digit' };
      if (move.type === 'note') {
        if (cells[i]) return { error: 'filled', message: false };
        notes[i] ^= 1 << move.d;
        return { state: { cells, notes, mistakes: state.mistakes, history } };
      }
      if (cells[i] === move.d) return { error: 'same', message: false };
      cells[i] = move.d;
      notes[i] = 0;
      // a digit that is not the answer's counts once, when entered; right digits never cost anything
      const bad = move.d !== Number(p.solution[i]);
      // a placed digit clears that note from its row, column and box
      for (const j of PEERS[i]) notes[j] &= ~(1 << move.d);
      return { state: { cells, notes, mistakes: state.mistakes + (bad ? 1 : 0), history } };
    }
    if (move.type === 'erase') {
      if (!cells[i] && !notes[i]) return { error: 'empty', message: false };
      cells[i] = 0;
      notes[i] = 0;
      return { state: { cells, notes, mistakes: state.mistakes, history } };
    }
    return { error: 'unknown move' };
  },

  status: (state, p) => (state.cells.join('') === p.solution ? 'won' : 'playing'),
  progress: (state, p) => state.cells.filter((d, i) => d && p.givens[i] === '0').length / [...p.givens].filter((d) => d === '0').length,
  attempts: (state) => state.mistakes,
  statsBucket: (state) => rating(state.mistakes),
  scoreInfo: (state, p) => ({ skill: Math.max(0, 1 - state.mistakes * 0.15), targetSec: { plain: 90, even: 100, signs: 140, cages: 150, mix: 200 }[p.twist] || 120 }),
  shareSummary: (state, p, x) => `${TWISTS[p.twist].icon} ${rating(state.mistakes)} ${state.mistakes ? `${state.mistakes} mistake${state.mistakes > 1 ? 's' : ''}` : 'no mistakes'}${x?.time ? ` · ⏱️${x.time}` : ''}`,
  shareRows: (state) => ['🟦'.repeat(6), state.mistakes ? '🟥'.repeat(Math.min(state.mistakes, 8)) : '✅'],
  winMessage: (state) => (state.mistakes ? 'Grid complete!' : 'Flawless!'),

  solve(p) {
    const s = solutions(p, 1)[0];
    if (!s) return { solved: false, moves: [] };
    return { solved: true, tries: 0, moves: [...s].flatMap((d, i) => (p.givens[i] === '0' ? [{ type: 'put', i, d: Number(d) }] : [])) };
  },

  render(root, { state, puzzle: p, status, dispatch, date, grid }) {
    const off = status !== 'playing';
    const prev = seen && seen.date === date ? seen.cells : null;
    seen = { date, cells: [...state.cells] };
    if (sel === null || p.givens[sel] !== '0') sel = sel ?? [...p.givens].findIndex((d) => d === '0');
    const bad = wrong(p, state.cells);
    const even = new Set(p.even || []);
    const signAt = new Map();
    for (const [a, b] of p.signs || []) {
      const [lo, hi] = a < b ? [a, b] : [b, a];
      // the arrow sits on the shared edge, pointing at the smaller digit
      const dir = hi - lo === 1 ? (a === lo ? '›' : '‹') : a === lo ? 'dn' : 'up';
      signAt.set(`${lo}:${hi - lo === 1 ? 'r' : 'b'}`, dir);
    }
    // what each square's signs say, for screen readers ("greater than the square to the right")
    const signText = [...Array(36)].map(() => []);
    const side = (from, to) => (to === from + 1 ? 'to the right' : to === from - 1 ? 'to the left' : to > from ? 'below' : 'above');
    for (const [a, b] of p.signs || []) {
      signText[a].push(`greater than the square ${side(a, b)}`);
      signText[b].push(`less than the square ${side(b, a)}`);
    }
    const cageOf = new Map();
    (p.cages || []).forEach(([sum, cs], k) => cs.forEach((i) => cageOf.set(i, k)));
    const won = status === 'won';
    const peers = sel !== null ? new Set(PEERS[sel]) : new Set();
    const selD = sel !== null ? state.cells[sel] : 0;
    const cells = state.cells
      .map((d, i) => {
        const r = rowOf(i);
        const c = colOf(i);
        const given = p.givens[i] !== '0';
        const k = cageOf.get(i);
        const cg = k !== undefined ? p.cages[k] : null;
        const edge = (j) => j < 0 || j >= 36 || cageOf.get(j) !== k;
        const cageCss = cg ? `--ct:${edge(i - N) ? 1 : 0};--cr:${c === 5 || edge(i + 1) ? 1 : 0};--cb:${edge(i + N) ? 1 : 0};--cl:${c === 0 || edge(i - 1) ? 1 : 0}` : '';
        const label = [
          `Row ${r + 1}, column ${c + 1}`,
          d ? `${given ? 'given ' : ''}${d}` : 'empty',
          even.has(i) ? 'even square' : '',
          ...signText[i],
          cg ? `cage of ${cg[1].length} adding to ${cg[0]}` : '',
          !d && state.notes[i] ? `notes ${bits(state.notes[i]).join(' ')}` : '',
          bad.has(i) ? 'breaks a rule' : '',
        ].filter(Boolean).join(', ');
        const cls = ['sx-cell', given && 'given', even.has(i) && 'even', bad.has(i) && 'bad', i === sel && !off && 'sel', peers.has(i) && !off && 'peer', d && d === selD && !off && 'same', prev && prev[i] !== d && d && 'pop', won && 'wave', c === 2 && 'bx', r % 2 === 1 && r < 5 && 'by', cg && 'cage']
          .filter(Boolean)
          .join(' ');
        const notes = !d && state.notes[i] ? `<span class="sx-notes">${[1, 2, 3, 4, 5, 6].map((n) => `<i>${state.notes[i] & (1 << n) ? n : ''}</i>`).join('')}</span>` : '';
        return `<button type="button" class="${cls}" data-i="${i}" style="${cageCss};animation-delay:${won ? (r + c) * 45 : 0}ms" aria-label="${label}">${d || ''}${notes}${
          cg && cg[1][0] === i ? `<small class="sx-sum">${cg[0]}</small>` : ''}</button>`;
      })
      .join('');
    // signs live in their own layer over the grid, so no square can paint over them
    const signs = [...signAt]
      .map(([key, dir]) => {
        const [lo, side] = key.split(':');
        const r = rowOf(Number(lo));
        const c = colOf(Number(lo));
        const at = side === 'r' ? `left:${((c + 1) * 100) / 6}%;top:${((r + 0.5) * 100) / 6}%` : `left:${((c + 0.5) * 100) / 6}%;top:${((r + 1) * 100) / 6}%`;
        return `<em class="sx-sign ${side === 'b' ? dir : dir === '‹' ? 'lt' : ''}" style="${at}">›</em>`;
      })
      .join('');
    const tw = TWISTS[p.twist];
    const S = 'min(56px,calc((100vw - 28px) / 6))';
    root.innerHTML = `<style>
      .sx-twist{display:flex;align-items:center;gap:8px;max-width:360px;margin:0 0 12px;padding:8px 12px;border-radius:14px;background:color-mix(in srgb,var(--accent) 12%,var(--card));font-size:.9rem;line-height:1.3}
      .sx-twist b{white-space:nowrap}.sx-twist span{font-size:1.3rem}
      .sx-board{position:relative;display:grid;grid-template-columns:repeat(6,${S});border:3px solid var(--fg);border-radius:10px;overflow:visible;background:var(--card);margin-bottom:14px}
      .sx-cell{position:relative;isolation:isolate;height:${S};border:0;border-radius:0;padding:0;background:var(--card);color:var(--accent);font:inherit;font-size:calc(${S} * .52);font-weight:700;
        box-shadow:inset -.5px -.5px 0 color-mix(in srgb,var(--fg) 30%,transparent)}
      .sx-cell.bx{box-shadow:inset -2.5px -.5px 0 var(--fg)}.sx-cell.by{box-shadow:inset -.5px -2.5px 0 var(--fg)}.sx-cell.bx.by{box-shadow:inset -2.5px -2.5px 0 var(--fg)}
      .sx-cell.given{color:var(--fg)}
      .sx-cell.even::before{content:'';position:absolute;inset:16%;border-radius:50%;background:color-mix(in srgb,var(--fg) 13%,transparent);z-index:-1}
      .sx-cell.cage::after{content:'';position:absolute;inset:3px;pointer-events:none;border-style:dashed;border-color:color-mix(in srgb,var(--fg) 55%,transparent);
        border-width:calc(var(--ct) * 1.5px) calc(var(--cr) * 1.5px) calc(var(--cb) * 1.5px) calc(var(--cl) * 1.5px)}
      .sx-sum{position:absolute;left:4px;top:2px;font-size:calc(${S} * .2);color:var(--fg);font-weight:700;z-index:1;line-height:1;background:var(--card);padding:0 1px}
      .sx-cell.peer{background:color-mix(in srgb,var(--accent) 7%,var(--card))}
      .sx-cell.same{background:color-mix(in srgb,var(--accent) 18%,var(--card))}
      .sx-cell.sel{background:color-mix(in srgb,var(--accent) 30%,var(--card))}
      .sx-cell.bad{color:var(--bad);background:color-mix(in srgb,var(--bad) 16%,var(--card))}
      .sx-cell:focus-visible{outline:3px solid var(--fg);outline-offset:-4px;z-index:3}
      .sx-cell.pop{animation:pf-pop .22s ease}.sx-cell.wave{animation:pf-bounce .5s ease both}
      .sx-notes{position:absolute;inset:2px;display:grid;grid-template-columns:repeat(3,1fr);font-size:calc(${S} * .2);color:var(--muted);font-weight:600;line-height:1}
      .sx-notes i{font-style:normal;display:grid;place-items:center}
      .sx-signs{position:absolute;inset:0;pointer-events:none;z-index:4}
      .sx-sign{position:absolute;transform:translate(-50%,-50%);font-style:normal;font-weight:800;color:var(--card);background:var(--fg);font-size:calc(${S} * .3);width:calc(${S} * .3);height:calc(${S} * .3);
        line-height:calc(${S} * .27);text-align:center;pointer-events:none;border-radius:50%;box-shadow:0 0 0 2px var(--card)}
      .sx-sign.lt{transform:translate(-50%,-50%) rotate(180deg)}.sx-sign.dn{transform:translate(-50%,-50%) rotate(90deg)}.sx-sign.up{transform:translate(-50%,-50%) rotate(-90deg)}
      .sx-pad{display:grid;grid-template-columns:repeat(6,1fr);gap:6px;width:100%;max-width:360px}
      .sx-key{height:54px;border-radius:12px;border:2px solid var(--line);background:var(--card);font-size:1.4rem;font-weight:700;box-shadow:0 4px 0 var(--line);color:var(--fg)}
      .sx-key.done{opacity:.35}
      .sx-actions{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;width:100%;max-width:360px;margin-top:10px}
      .sx-actions button{height:48px;border-radius:14px;border:0;background:var(--card-2);font-weight:700;box-shadow:inset 0 0 0 2px var(--line),0 4px 0 var(--line)}
      .sx-actions button.on{background:var(--accent);color:#fff;box-shadow:0 4px 0 color-mix(in srgb,var(--accent) 60%,#000)}
      .sx-pad button:disabled,.sx-actions button:disabled{opacity:.45}
      .sx-info{display:flex;gap:8px;margin-bottom:10px;font-size:.95rem}
      .sx-info span{background:var(--card);box-shadow:inset 0 0 0 1.5px var(--line);border-radius:999px;padding:4px 12px;color:var(--muted)}.sx-info b{color:var(--fg)}
    </style>
    <div class="sx-twist"><span aria-hidden="true">${tw.icon}</span><div><b>${tw.name}.</b> ${tw.rule}</div></div>
    <div class="sx-info"><span>Mistakes <b>${state.mistakes}</b></span><span>Notes <b>${noteMode ? 'on' : 'off'}</b></span></div>
    <div class="sx-board" role="group" aria-label="Six grid, 6 by 6">${cells}<div class="sx-signs" aria-hidden="true">${signs}</div></div>
    <div class="sx-pad">${[1, 2, 3, 4, 5, 6].map((d) => `<button class="sx-key ${state.cells.filter((x) => x === d).length >= 6 ? 'done' : ''}" data-d="${d}" ${off ? 'disabled' : ''} aria-label="${noteMode ? 'Note' : 'Put'} ${d}">${d}</button>`).join('')}</div>
    <div class="sx-actions"><button data-act="notes" class="${noteMode ? 'on' : ''}" ${off ? 'disabled' : ''}>✏️ Notes</button><button data-act="erase" ${off ? 'disabled' : ''}>⌫ Erase</button><button data-act="undo" ${off ? 'disabled' : ''}>↶ Undo</button></div>`;
    const redraw = () => this.render(root, { state, puzzle: p, status, dispatch, date, grid });
    const put = (d, note) => sel !== null && dispatch({ type: note ? 'note' : 'put', i: sel, d });
    root.onclick = (e) => {
      if (off) return;
      let c = e.target.closest('[data-i]');
      const board = e.target.closest('.sx-board');
      if (!c && board) {
        // a tap on a sign or a grid line: take the square under the finger
        const r = board.getBoundingClientRect();
        const col = Math.floor(((e.clientX - r.left - board.clientLeft) / board.clientWidth) * 6);
        const row = Math.floor(((e.clientY - r.top - board.clientTop) / board.clientHeight) * 6);
        if (col >= 0 && col < 6 && row >= 0 && row < 6) c = board.querySelector(`[data-i="${row * 6 + col}"]`);
      }
      if (c) {
        sel = Number(c.dataset.i);
        return redraw();
      }
      const k = e.target.closest('[data-d]');
      if (k) return put(Number(k.dataset.d), noteMode);
      const a = e.target.closest('[data-act]');
      if (!a) return;
      if (a.dataset.act === 'notes') return (noteMode = !noteMode), redraw();
      if (a.dataset.act === 'erase') return sel !== null && dispatch({ type: 'erase', i: sel });
      dispatch({ type: 'undo' });
    };
    grid?.(root, { cols: 6, start: sel });
    root.onkeydown = (e) => {
      const c = e.target.closest?.('[data-i]');
      if (!c || off || e.ctrlKey || e.metaKey || e.altKey) return;
      sel = Number(c.dataset.i);
      const d = Number(e.code?.startsWith('Digit') ? e.code.slice(5) : e.key);
      if (d >= 1 && d <= 6) {
        e.preventDefault();
        e.stopPropagation();
        return put(d, noteMode || e.shiftKey);
      }
      if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
        e.preventDefault();
        e.stopPropagation();
        dispatch({ type: 'erase', i: sel });
      }
    };
    root.onfocusin = (e) => {
      const c = e.target.closest?.('[data-i]');
      if (c && Number(c.dataset.i) !== sel) {
        sel = Number(c.dataset.i);
        root.querySelectorAll('.sx-cell.sel').forEach((x) => x.classList.remove('sel'));
        c.classList.add('sel');
      }
    };
  },

  onKey(e, { dispatch }) {
    if (e.key === 'z' || e.key === 'u') dispatch({ type: 'undo' });
    if (e.key === 'n') (noteMode = !noteMode), document.querySelector('[data-act=notes]')?.classList.toggle('on', noteMode);
  },
};
