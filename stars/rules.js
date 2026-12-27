// Stars: place one star in every row, every column and every coloured region. Stars never touch, not even corners.
// Can't lose: scored on mistakes (stars placed against the rules) and time.
// Puzzles: { size: 6..9, regions: 'row-by-row region digits', solution: [star column for each row], difficulty }
// Sundays from STARS2_FROM: { size: 10, stars: 2, regions, solution: [[two star columns] for each row] }: two stars in every
// row, column and region, still never touching.

let seen = null; // last rendered stars, so only new ones animate (browser only)

const sizeOf = (p) => p.size;
const K_ = (p) => p.stars || 1;
export const STARS2_FROM = '2026-12-27';
/** Star squares of the answer, as a sorted list of cell numbers. */
const answerCells = (p) => (K_(p) === 1 ? p.solution.map((c, r) => r * p.size + c) : p.solution.flatMap((cs, r) => cs.map((c) => r * p.size + c)));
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

// ---------- Two-star boards (Sunday 10x10): every row, column and region holds K stars ----------

/** Solutions for K-star boards (K >= 2), row by row with bitmasks. Returns arrays of star columns per row. */
export function solutionsK(p, limit = 2) {
  const N = p.size;
  const K = K_(p);
  const reg = [...p.regions].map(Number);
  // every row pattern: K columns, none touching
  const pats = [];
  for (let m = 0; m < 1 << N; m++) {
    let c = 0;
    for (let x = m; x; x &= x - 1) c++;
    if (c === K && !(m & (m >> 1))) pats.push(m);
  }
  const lastRow = Array(N).fill(0);
  for (let i = 0; i < N * N; i++) lastRow[reg[i]] = Math.floor(i / N);
  const colCnt = Array(N).fill(0);
  const regCnt = Array(N).fill(0);
  const rows = [];
  const out = [];
  (function go(r, prev) {
    if (out.length >= limit) return;
    if (r === N) return void out.push(rows.map((m) => [...Array(N).keys()].filter((c) => m & (1 << c))));
    const block = prev | (prev << 1) | (prev >> 1);
    const left = N - 1 - r; // rows after this one
    for (const m of pats) {
      if (m & block) continue;
      let ok = true;
      for (let c = 0; c < N && ok; c++) if (m & (1 << c)) {
        if (colCnt[c] >= K) ok = false;
        else if (regCnt[reg[r * N + c]] >= K) ok = false;
      }
      if (!ok) continue;
      for (let c = 0; c < N; c++) if (m & (1 << c)) (colCnt[c]++, regCnt[reg[r * N + c]]++);
      // prune: regions that end here must be full; columns must still be able to fill (stars in a column can't touch)
      let fine = true;
      for (let g = 0; g < N && fine; g++) if (lastRow[g] <= r && regCnt[g] < K) fine = false;
      for (let c = 0; c < N && fine; c++) if (K - colCnt[c] > Math.ceil(left / 2) + (m & (1 << c) ? 0 : left > 0 ? 0 : 0)) fine = false;
      if (fine) {
        rows.push(m);
        go(r + 1, m);
        rows.pop();
      }
      for (let c = 0; c < N; c++) if (m & (1 << c)) (colCnt[c]--, regCnt[reg[r * N + c]]--);
    }
  })(0, 0);
  return out;
}

/**
 * Human-style solver for K-star boards. Every step is one a person can make, no guessing:
 *  basic : a unit with exactly as many open squares as stars it still needs; stars cross out their neighbours and full units
 *  count : m regions that sit inside m rows (or columns) use up those rows' stars, and the reverse (m = 1 is "basic")
 *  fit   : a star (or a cross) here would leave a row, column, region or a pair of neighbouring rows/columns unable to fit
 *          the stars it still needs (stars can't touch, so a 2x2 block holds at most one)
 * Returns { solved, steps: [{ kind, cells, text }] }. `start` (optional) = known cells: 2 star, 1 cross.
 */
export function logicSolveK(p, opts = {}) {
  const N = p.size;
  const K = K_(p);
  const NN = N * N;
  const reg = [...p.regions].map(Number);
  const rowOf = (i) => Math.floor(i / N);
  const colOf = (i) => i % N;
  const units = [];
  const uname = [];
  for (let k = 0; k < N; k++) units.push([...Array(N)].map((_, c) => k * N + c)), uname.push(`row ${k + 1}`);
  for (let k = 0; k < N; k++) units.push([...Array(N)].map((_, r) => r * N + k)), uname.push(`column ${k + 1}`);
  for (let g = 0; g < N; g++) units.push([...Array(NN).keys()].filter((i) => reg[i] === g)), uname.push(`region ${g}`);
  const nameOf = opts.regionName || ((g) => `region ${g + 1}`);
  for (let g = 0; g < N; g++) uname[2 * N + g] = `the ${nameOf(g)} region`;
  // pairs of neighbouring rows / columns need 2K stars
  const pairs = [];
  for (let k = 0; k + 1 < N; k++) {
    pairs.push({ cells: [...units[k], ...units[k + 1]], need: 2 * K, name: `rows ${k + 1} and ${k + 2}` });
    pairs.push({ cells: [...units[N + k], ...units[N + k + 1]], need: 2 * K, name: `columns ${k + 1} and ${k + 2}` });
  }
  const st = new Uint8Array(NN); // 0 open, 1 cross, 2 star
  if (opts.start) for (let i = 0; i < NN; i++) st[i] = opts.start[i];
  const touch = (a, b) => a !== b && Math.abs(rowOf(a) - rowOf(b)) <= 1 && Math.abs(colOf(a) - colOf(b)) <= 1;
  const stars = (u) => u.reduce((n, i) => n + (st[i] === 2), 0);
  const open = (u) => u.filter((i) => st[i] === 0);
  /** Can `need` mutually non-touching squares be picked from `cells` (all open)? */
  const fits = (cells, need) => {
    if (need <= 0) return true;
    if (cells.length < need) return false;
    const pick = [];
    return (function go(s) {
      if (pick.length === need) return true;
      for (let k = s; k <= cells.length - (need - pick.length); k++) {
        if (pick.some((x) => touch(x, cells[k]))) continue;
        pick.push(cells[k]);
        if (go(k + 1)) return true;
        pick.pop();
      }
      return false;
    })(0);
  };
  const steps = [];
  const crossNb = () => {
    // automatic tidy-up after any star: neighbours and full units get crossed (a person marks these as they go)
    let ch = false;
    for (let i = 0; i < NN; i++) if (st[i] === 2) for (const j of NB8[i]) if (st[j] === 0) (st[j] = 1), (ch = true);
    for (const u of units) if (stars(u) >= K) for (const j of u) if (st[j] === 0) (st[j] = 1), (ch = true);
    return ch;
  };
  const NB8 = [...Array(NN)].map((_, i) => [...Array(NN).keys()].filter((j) => touch(i, j)));
  const unitsOf = [...Array(NN)].map(() => []);
  const broken = () => units.some((u) => stars(u) > K || !fits(open(u), K - stars(u))) || [...Array(NN).keys()].some((i) => st[i] === 2 && NB8[i].some((j) => st[j] === 2));
  const ALL = [...units.map((u, k) => ({ cells: u, need: K, name: uname[k] })), ...pairs];
  const allUnits = () => ALL;
  // one step; returns true if something changed
  const step = () => {
    if (crossNb()) return true;
    // basic: open squares == stars still needed (and they don't touch)
    for (let k = 0; k < units.length; k++) {
      const u = units[k];
      const need = K - stars(u);
      const o = open(u);
      if (need > 0 && o.length === need) {
        for (const i of o) st[i] = 2;
        steps.push({ kind: 'basic', cells: o, text: need === K && K === 1 ? `${cap(uname[k])} has only one square left for its star.` : `${cap(uname[k])} needs ${need} more star${need > 1 ? 's' : ''} and has only ${need === 1 ? 'one square' : `${need} squares`} left.` });
        return true;
      }
    }
    // count: m regions inside m rows / columns, or m rows / columns inside m regions
    // stars a set of units still needs: the claim only holds when both sides need the same number (a row that already has
    // one star from elsewhere leaves its region needing more than the row can give)
    const needs = (us) => us.reduce((n, u) => n + K - stars(u), 0);
    const openRegs = [...Array(N).keys()].filter((g) => stars(units[2 * N + g]) < K);
    for (const m of [1, 2, 3, 4]) {
      for (const [lineOff, word] of [[0, 'row'], [N, 'column']]) {
        const key = lineOff ? colOf : rowOf;
        for (const gs of combos(openRegs, m)) {
          const cells = gs.flatMap((g) => open(units[2 * N + g]));
          const ls = [...new Set(cells.map(key))];
          if (ls.length !== m || needs(gs.map((g) => units[2 * N + g])) !== needs(ls.map((v) => units[lineOff + v]))) continue;
          const kill = ls.flatMap((v) => open(units[lineOff + v])).filter((j) => !gs.includes(reg[j]));
          if (kill.length) {
            kill.forEach((j) => (st[j] = 1));
            steps.push({ kind: m === 1 ? 'basic' : 'count', m, cells: kill, focus: cells, text: `${gs.length === 1 ? cap(uname[2 * N + gs[0]]) + ' fits' : `${cap(listOf(gs.map((g) => uname[2 * N + g])))} fit`} inside ${word}${m > 1 ? 's' : ''} ${listOf(ls.map((v) => v + 1))}, so ${m > 1 ? 'those' : 'that'} ${word}${m > 1 ? "s'" : "'s"} stars all go there: cross out the rest of the ${word}${m > 1 ? 's' : ''}.` });
            return true;
          }
        }
        const openLines = [...Array(N).keys()].filter((v) => stars(units[lineOff + v]) < K);
        for (const vs of combos(openLines, m)) {
          const cells = vs.flatMap((v) => open(units[lineOff + v]));
          const gs = [...new Set(cells.map((i) => reg[i]))];
          if (gs.length !== m || needs(gs.map((g) => units[2 * N + g])) !== needs(vs.map((v) => units[lineOff + v]))) continue;
          const kill = gs.flatMap((g) => open(units[2 * N + g])).filter((j) => !vs.includes(key(j)));
          if (kill.length) {
            kill.forEach((j) => (st[j] = 1));
            steps.push({ kind: m === 1 ? 'basic' : 'count', m, cells: kill, focus: cells, text: `${cap(word)}${m > 1 ? 's' : ''} ${listOf(vs.map((v) => v + 1))} can only use ${listOf(gs.map((g) => uname[2 * N + g]))}, so ${m > 1 ? 'those regions' : 'that region'} get${m > 1 ? '' : 's'} all ${m > 1 ? 'their' : 'its'} stars there: cross out the rest of ${m > 1 ? 'them' : 'it'}.` });
            return true;
          }
        }
      }
      if (m === 1 && opts.maxCount === 1) break;
    }
    // fit: a star here (or a cross here) would leave some unit unable to hold its stars
    const us = allUnits();
    for (const u of us) u.set = u.set || new Set(u.cells);
    for (let i = 0; i < NN; i++) {
      if (st[i]) continue;
      const near = new Set([i, ...NB8[i]]);
      for (const [v, word] of [[2, 'star'], [1, 'cross']]) {
        const save = st.slice();
        st[i] = v;
        if (v === 2) crossNb();
        const bad = us.find((u) => (v === 1 ? u.set.has(i) : [...near].some((j) => u.set.has(j))) && (stars(u.cells) > u.need || !fits(open(u.cells), u.need - stars(u.cells))));
        st.set(save);
        if (!bad) continue;
        st[i] = v === 2 ? 1 : 2;
        const pair = bad.need > K;
        steps.push({ kind: pair ? 'pair' : 'fit', cells: [i], focus: bad.cells, text: v === 2
          ? `A star in row ${rowOf(i) + 1}, column ${colOf(i) + 1} would leave ${bad.name} no room for ${pair ? 'its' : 'its'} ${bad.need === 1 ? 'star' : `${bad.need} stars`} (stars can't touch${pair ? ', so each 2x2 block holds at most one' : ''}). Cross it out.`
          : `Without a star in row ${rowOf(i) + 1}, column ${colOf(i) + 1}, ${bad.name} couldn't fit ${bad.need === 1 ? 'its star' : `its ${bad.need} stars`}${pair ? ' (each 2x2 block holds at most one)' : ''}. It's a star.` });
        return true;
      }
    }
    return false;
  };
  for (let guard = 0; guard < 2000; guard++) {
    if (broken()) return { solved: false, broken: true, steps };
    if (st.reduce((n, v) => n + (v === 2), 0) === N * K) return { solved: true, steps, grid: st };
    if (opts.one && steps.length) return { solved: false, steps, grid: st };
    if (!step()) return { solved: false, steps, grid: st };
  }
  return { solved: false, steps };
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const listOf = (a) => (a.length < 2 ? String(a[0]) : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
function combos(arr, k, start = 0, acc = []) {
  if (acc.length === k) return [acc];
  const out = [];
  for (let x = start; x < arr.length; x++) out.push(...combos(arr, k, x + 1, [...acc, arr[x]]));
  return out;
}

/** Makes a K-star board with one answer that the solver above reaches. Hill-climbs region borders until unique. */
export function generateK(N, K, opts, rnd) {
  const pick = (n) => Math.floor(rnd() * n);
  const nb4 = (i) => [i - N, i + N, i % N ? i - 1 : -1, i % N < N - 1 ? i + 1 : -1].filter((j) => j >= 0 && j < N * N);
  for (let attempt = 0; ; attempt++) {
    // stars first, then regions grown from pairs of stars so the board has at least this answer
    const rows = [];
    const colCnt = Array(N).fill(0);
    const pats = [];
    for (let m = 0; m < 1 << N; m++) {
      let c = 0;
      for (let x = m; x; x &= x - 1) c++;
      if (c === K && !(m & (m >> 1))) pats.push(m);
    }
    let budget = 5000; // some random orders dead-end deep down: give up and start again
    const place = (r, prev) => {
      if (r === N) return true;
      if (--budget < 0) return false;
      const order = [...pats].sort(() => rnd() - 0.5);
      for (const m of order) {
        if (m & (prev | (prev << 1) | (prev >> 1))) continue;
        if ([...Array(N).keys()].some((c) => m & (1 << c) && colCnt[c] >= K)) continue;
        const left = N - 1 - r;
        [...Array(N).keys()].forEach((c) => m & (1 << c) && colCnt[c]++);
        if ([...Array(N).keys()].every((c) => K - colCnt[c] <= Math.ceil(left / 2)) && place(r + 1, (rows[r] = m))) return true;
        [...Array(N).keys()].forEach((c) => m & (1 << c) && colCnt[c]--);
      }
      return false;
    };
    if (!place(0, 0)) continue;
    const starCells = [];
    rows.forEach((m, r) => [...Array(N).keys()].forEach((c) => m & (1 << c) && starCells.push(r * N + c)));
    // pair stars into regions: nearest-neighbour matching, random order
    const free = new Set(starCells);
    const reg = Array(N * N).fill(-1);
    let g = 0;
    const dist = (a, b) => Math.abs(Math.floor(a / N) - Math.floor(b / N)) + Math.abs((a % N) - (b % N));
    for (const s of [...starCells].sort(() => rnd() - 0.5)) {
      if (!free.has(s)) continue;
      free.delete(s);
      const group = [s];
      for (let k = 1; k < K; k++) {
        const near = [...free].sort((a, b) => dist(s, a) - dist(s, b) + (rnd() - 0.5) * 2)[0];
        free.delete(near);
        group.push(near);
      }
      // connect the pair with a short path
      for (const t of group.slice(1)) {
        let cur = s;
        while (cur !== t) {
          const opts2 = nb4(cur).filter((j) => dist(j, t) < dist(cur, t));
          cur = opts2[pick(opts2.length)];
          if (reg[cur] === -1) reg[cur] = g;
        }
      }
      for (const x of group) reg[x] = g;
      g++;
    }
    // paths may have run through other regions' stars: if so, start over
    if (starCells.some((s) => reg[s] < 0)) continue;
    const cnt = Array(N).fill(0);
    starCells.forEach((s) => cnt[reg[s]]++);
    if (cnt.some((c) => c !== K)) continue;
    // grow regions to fill the board
    let left = reg.filter((x) => x < 0).length;
    for (let guard = 0; left && guard < 200000; guard++) {
      const i = pick(N * N);
      if (reg[i] >= 0) continue;
      const nb = nb4(i).filter((j) => reg[j] >= 0);
      if (!nb.length) continue;
      reg[i] = reg[nb[pick(nb.length)]];
      left--;
    }
    if (left) continue;
    // regions must be connected (paths can cut one in two)
    const connected = (rg, gg) => {
      const cells = [];
      for (let i = 0; i < N * N; i++) if (rg[i] === gg) cells.push(i);
      if (!cells.length) return false;
      const seen = new Set([cells[0]]);
      const q = [cells[0]];
      while (q.length) for (const j of nb4(q.pop())) if (rg[j] === gg && !seen.has(j)) (seen.add(j), q.push(j));
      return seen.size === cells.length;
    };
    if ([...Array(N).keys()].some((gg) => !connected(reg, gg))) continue;
    const isStar = new Set(starCells);
    const asP = (rg) => ({ size: N, stars: K, regions: rg.join('') });
    const count = (rg) => solutionsK(asP(rg), 40).length;
    let cur = count(reg);
    // hill-climb: move a non-star border square into a neighbouring region while the answer count doesn't grow
    for (let it = 0; it < 4000 && cur > 1; it++) {
      const i = pick(N * N);
      if (isStar.has(i)) continue;
      const others = [...new Set(nb4(i).map((j) => reg[j]))].filter((x) => x !== reg[i]);
      if (!others.length) continue;
      const was = reg[i];
      reg[i] = others[pick(others.length)];
      if (!connected(reg, was)) {
        reg[i] = was;
        continue;
      }
      const c = count(reg);
      if (c >= 1 && c <= cur) cur = c;
      else reg[i] = was;
    }
    if (cur !== 1) continue;
    // then keep moving borders (answer stays unique) towards a board the step-by-step solver can finish
    const progress = (rg) => {
      const L = logicSolveK(asP(rg));
      return L.solved ? 1e9 : L.grid ? L.grid.reduce((n, v) => n + (v > 0), 0) : -1;
    };
    let best = progress(reg);
    for (let it = 0; it < (opts?.climb || 800) && best < 1e9; it++) {
      const i = pick(N * N);
      if (isStar.has(i)) continue;
      const others = [...new Set(nb4(i).map((j) => reg[j]))].filter((x) => x !== reg[i]);
      if (!others.length) continue;
      const was = reg[i];
      reg[i] = others[pick(others.length)];
      if (!connected(reg, was) || count(reg) !== 1) {
        reg[i] = was;
        continue;
      }
      const s2 = progress(reg);
      if (s2 >= best) best = s2;
      else reg[i] = was;
    }
    if (globalThis.DBG) console.log('climbed', best, Date.now() - (globalThis.T0 || 0));
    if (best < 1e9) continue;
    if (logicSolveK(asP(reg)).steps.filter((x) => x.kind !== 'basic').length < 3) continue;
    const map = new Map();
    const regions = reg.map((x) => (map.has(x) ? map.get(x) : (map.set(x, map.size), map.size - 1))).join('');
    const p = { size: N, stars: K, regions };
    if (regions.length !== N * N || new Set(regions).size !== N) continue;
    if (Math.min(...regionSizes(p)) < (opts?.minRegion || 3)) continue;
    const L = logicSolveK(p);
    if (!L.solved) continue;
    const kinds = new Set(L.steps.map((s) => s.kind));
    if (opts?.need && !opts.need.every((k) => kinds.has(k))) continue;
    p.solution = solutionsK(p, 1)[0];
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

/** Stars that clash with a star at i: touching it, or (with i) overfilling its row, column or region. */
const conflicts = (p, stars, i) => {
  const N = sizeOf(p);
  const K = K_(p);
  const r = Math.floor(i / N);
  const c = i % N;
  const others = stars.filter((j) => j !== i);
  const touching = others.filter((j) => Math.abs(Math.floor(j / N) - r) <= 1 && Math.abs((j % N) - c) <= 1);
  const same = (f) => others.filter((j) => f(j));
  const over = [same((j) => Math.floor(j / N) === r), same((j) => j % N === c), same((j) => regionAt(p, j) === regionAt(p, i))].filter((g) => g.length >= K).flat();
  return [...new Set([...touching, ...over])];
};
const starsOf = (cells) => cells.flatMap((v, i) => (v === 2 ? [i] : []));
const rating = (m) => (m === 0 ? '⭐⭐⭐' : m <= 2 ? '⭐⭐' : '⭐');
const slips = (state) => state.mistakes + (state.hints || 0);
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
  { c: '#fdb462', name: 'orange' },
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
    // weekday boards keep the original nine colours; only the 10x10 Sunday board needs the tenth
    for (let c = 0; c < Math.min(PALETTE.length, Math.max(9, N)); c++) {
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
    [board((i) => ([0, 4, 5].includes(i) ? '✕' : ''), 5), 'Tap once: <b>✕</b>, no star here'],
    [board((i) => (i === 1 ? '★' : [0, 4, 5].includes(i) ? '✕' : ''), 1), 'Tap twice: <b>★</b>'],
    [board((i) => (sol[Math.floor(i / 4)] === i % 4 ? '★' : '')), 'One per row, column and colour'],
  ]);
})();


// Image card once solved: the board as tiles in the game's colour, 🟥 where a mistake was made and 💡 where a hint
// pointed (no answers shown). state.slips = [[square, 'm' | 'h'], ...]
const slipMap = (N, slips = [], skip = () => false) => {
  const at = new Map(slips.map(([i, k]) => [i, k]));
  return [...Array(N)].map((_, r) => [...Array(N)].map((_, c) => { const i = r * N + c; return skip(i) ? '⬛' : at.get(i) === 'm' ? '🟥' : at.get(i) === 'h' ? '💡' : '🟦'; }).join(''));
};
const hintSlip = (state, move) => [...(state.slips || []), ...(Number.isInteger(move.cells?.[0]) ? [[move.cells[0], 'h']] : [])];

export default {
  id: 'stars',
  title: 'Stars',
  icon: '⭐',
  accent: '#f5b301',
  level: 'hard',
  boardNote: (p) => `${p.size}x${p.size}${p.stars === 2 ? ', two stars in every row' : ''}`,
  tagline: 'One star in every row, column and colour. Stars never touch. Two stars each on the big Sunday board.',
  statsTitle: 'Stars',
  statsBuckets: ['⭐⭐⭐', '⭐⭐', '⭐'],
  showTimer: true,
  howToPlay: `${DEMO}
    <p>Place <b>one star</b> in every <b>row</b>, <b>column</b> and <b>colour</b>. On Sunday's big board, <b>two</b> in each.</p>
    <p>Stars <b>never touch</b>, not even at the corners.</p>
    <details class="pf-more"><summary>Controls and scoring</summary>
      <p>Tap once for ✕ (a note to yourself), twice for ⭐, three times to clear.</p>
      <p>Keyboard: arrows move, Space cycles.</p>
      <p>A wrong star turns red and counts as a mistake, even if you undo it. A 💡 hint counts like one too. No mistakes ⭐⭐⭐, up to two ⭐⭐.</p>
    </details>`,
  seoTitle: 'Stars: Free Daily Star Placement Logic Puzzle',
  seoDescription: 'Place one star in every row, column and coloured region, with no two stars touching. A free daily logic puzzle that gets harder through the week.',
  about: `
    <h3>A daily star placement puzzle</h3>
    <p>One star in every row, column and coloured region, and no two stars touching. Each board has one answer, and you never need to guess.</p>
    <h3>Harder through the week</h3>
    <p>6x6 on Monday and Tuesday, 7x7 midweek, 8x8 on Friday and Saturday, and a 10x10 two-star board on Sunday.</p>
    <h3>Tips</h3>
    <ul><li>Start with the smallest region.</li>
    <li>Mark ✕ all around every star.</li>
    <li>Two regions inside the same two rows? Cross out the rest of those rows.</li></ul>`,

  validatePuzzle(p) {
    const N = p.size;
    if (K_(p) === 2) {
      if (N !== 10) return 'two-star boards are 10x10';
      if (typeof p.regions !== 'string' || p.regions.length !== 100 || !/^[0-9]+$/.test(p.regions)) return 'regions must be 100 digits';
      if (new Set(p.regions).size !== 10) return 'need exactly 10 regions';
      if (Math.min(...regionSizes(p)) < 3) return 'two-star regions need at least 3 squares';
      const L = logicSolveK(p);
      if (!L.solved) return 'needs a guess: not solvable by logic alone';
      if (p.difficulty === 'expert' && L.steps.filter((x) => x.kind !== 'basic').length < 3) return 'expert needs 3 or more steps beyond the basics';
      const sols = solutionsK(p);
      if (sols.length !== 1) return sols.length ? 'more than one answer' : 'no answer';
      if (JSON.stringify(sols[0]) !== JSON.stringify(p.solution)) return 'solution does not match';
      return null;
    }
    if (p.stars && p.stars !== 1) return 'stars must be 1 or 2';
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

  init: (p) => ({ cells: Array(p.size * p.size).fill(0), mistakes: 0, hints: 0, history: [], last: null }),

  // Moves: {type:'tap', i} (✕ → ⭐ → empty) | {type:'set', i, v} | {type:'undo'} | {type:'clear'} | {type:'hint'} (counts a hint)
  applyMove(state, move, p) {
    const NN = p.size * p.size;
    if (move.type === 'hint') return { state: { ...state, hints: (state.hints || 0) + 1, slips: hintSlip(state, move), last: null } };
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
      return { state: { ...state, cells, mistakes: state.mistakes + (bad ? 1 : 0), ...(bad ? { slips: [...(state.slips || []), [move.i, 'm']] } : {}), history, last: move.type === 'tap' ? move.i : null } };
    }
    if (move.type === 'undo') {
      if (!state.history.length) return { error: 'nothing to undo', message: false };
      return { state: { ...state, cells: state.history[state.history.length - 1], history: state.history.slice(0, -1), last: null } };
    }
    if (move.type === 'clear') {
      if (!state.cells.some((v) => v)) return { error: 'empty', message: false };
      return { state: { ...state, cells: Array(NN).fill(0), history: [...state.history, state.cells], last: null } };
    }
    return { error: 'unknown move' };
  },

  status(state, p) {
    const s = starsOf(state.cells);
    const want = answerCells(p);
    return s.length === want.length && want.every((i) => state.cells[i] === 2) ? 'won' : 'playing';
  },
  attempts: (state) => state.mistakes,
  statsBucket: (state) => rating(slips(state)),
  scoreInfo: (state, p) => ({ skill: Math.max(0, 1 - slips(state) * 0.15), targetSec: K_(p) === 2 ? 720 : { 6: 60, 7: 100, 8: 160, 9: 240 }[p.size] || 120 }),
  // a star takes two taps (✕, then ⭐) or an arrow and a key
  minSeconds: (state) => 0.15 * (state.cells.filter((v) => v === 2).length - 1),
  shareSummary: (state, p, x) => `${rating(slips(state))} ${K_(p) === 2 ? `two-star ${p.size}×${p.size} · ` : ''}${state.mistakes ? `${state.mistakes} mistake${state.mistakes > 1 ? 's' : ''}` : 'no mistakes'}${state.hints ? ` · 💡${state.hints}` : ''}${x?.time ? ` · ⏱️${x.time}` : ''}`,
  cardRows: (state, p) => slipMap(p.size, state.slips),
  shareRows: (state) => [state.mistakes || state.hints ? '🟥'.repeat(Math.min(state.mistakes, 8)) + '💡'.repeat(Math.min(state.hints || 0, 8 - Math.min(state.mistakes, 8))) : '✅'],
  winMessage: (state) => (slips(state) ? 'All stars placed!' : 'Flawless!'),

  /** Next logical step from the player's board: a wrong mark first, else what a person can work out next. */
  hint(state, p) {
    const N = p.size;
    const want = new Set(answerCells(p));
    const where = (i) => `row ${Math.floor(i / N) + 1}, column ${(i % N) + 1}`;
    const badStar = state.cells.findIndex((v, i) => v === 2 && !want.has(i));
    if (badStar >= 0) return { fix: true, cells: [badStar], text: `The star in ${where(badStar)} can't be right. Take it off.` };
    const badX = state.cells.findIndex((v, i) => v === 1 && want.has(i));
    if (badX >= 0) return { fix: true, cells: [badX], text: `The ✕ in ${where(badX)} covers a square that needs a star.` };
    if (colourCache.key !== p.regions) colourCache = { key: p.regions, col: regionColours(p) };
    const col = colourCache.col;
    const L = logicSolveK(p, { start: state.cells, one: true, regionName: (g) => PALETTE[col[g]].name });
    const st = L.steps[0];
    if (!st) return null;
    return { cells: st.cells, text: st.text, v: L.grid?.[st.cells[0]] };
  },

  /** Walkthrough: tidy up around the stars already placed, then the hint's next step, each with its moves. */
  walk(state, p) {
    const N = p.size;
    const K = K_(p);
    const h = this.hint(state, p);
    if (h?.fix) return { cells: h.cells, text: h.text, moves: [{ type: 'set', i: h.cells[0], v: 0 }] };
    const stars = starsOf(state.cells);
    const line = (f) => new Set([...Array(N).keys()].filter((k) => stars.filter((i) => f(i) === k).length >= K));
    const [fullR, fullC, fullG] = [(i) => Math.floor(i / N), (i) => i % N, (i) => regionAt(p, i)].map(line);
    const touch = (i) => stars.some((s) => Math.abs(Math.floor(s / N) - Math.floor(i / N)) <= 1 && Math.abs((s % N) - (i % N)) <= 1);
    const out = state.cells.flatMap((v, i) => (v === 0 && (fullR.has(Math.floor(i / N)) || fullC.has(i % N) || fullG.has(regionAt(p, i)) || touch(i)) ? [i] : []));
    if (out.length) return { cells: out, text: `Stars can't touch, and a row, column or region with its ${K === 1 ? 'star' : `${K} stars`} is full. That rules out ${out.length === 1 ? 'this square' : `these ${out.length} squares`}: cross ${out.length === 1 ? 'it' : 'them'} out.`, moves: out.map((i) => ({ type: 'set', i, v: 1 })) };
    return h && { cells: h.cells, text: h.text, moves: h.cells.map((i) => ({ type: 'set', i, v: h.v })) };
  },

  solve(p) {
    if (K_(p) === 2) {
      const sol = solutionsK(p, 1)[0];
      if (!sol) return { solved: false, moves: [] };
      return { solved: true, tries: 0, moves: sol.flatMap((cs, r) => cs.map((c) => ({ type: 'set', i: r * p.size + c, v: 2 }))) };
    }
    const sol = solutions(p)[0];
    if (!sol) return { solved: false, moves: [] };
    return { solved: true, tries: 0, moves: sol.map((c, r) => ({ type: 'set', i: r * p.size + c, v: 2 })) };
  },

  render(root, { state, puzzle, status, dispatch, date, grid, hint }) {
    const N = puzzle.size;
    const K = K_(puzzle);
    const hinted = new Set(hint?.cells || []);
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
        const label = `Row ${r + 1}, column ${c + 1}, ${rc.name} region: ${['empty', 'crossed out', 'star'][v]}${bad.has(i) ? ', breaks a rule' : ''}${hinted.has(i) && !won ? ', hint points here' : ''}`;
        return `<button class="st-cell pt${patOf(reg)} ${bad.has(i) ? 'bad' : ''} ${hinted.has(i) && !won ? 'hint' : ''} ${anim} ${won && v === 2 ? 'wave' : ''}" data-i="${i}" ${off}${wave} aria-label="${label}">${v === 2 ? '★' : v === 1 ? '✕' : ''}</button>`;
      })
      .join('');
    root.innerHTML = `<style>
      .st-info{display:flex;gap:8px;margin-bottom:12px;font-size:.95rem}
      .st-two{max-width:400px;margin:0 0 10px;padding:8px 12px;border-radius:14px;background:color-mix(in srgb,var(--accent) 14%,var(--card));font-size:.9rem;line-height:1.3}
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
      .st-cell.pt9{background-image:radial-gradient(circle at 50% 50%,transparent 3px,var(--ink) 3.5px,transparent 4.5px);background-size:12px 12px}
      .st-cell.hint{box-shadow:inset 0 0 0 3px #1d4ed8;outline:2px solid #fff;outline-offset:-5px}
      .st-cell.bad{color:#a00000;box-shadow:inset 0 0 0 3px #d00000;background:repeating-linear-gradient(45deg,var(--rc) 0 6px,color-mix(in srgb,#d00000 25%,var(--rc)) 6px 12px)}
      .st-cell:focus-visible{outline:3px solid var(--fg);outline-offset:-5px;z-index:2;position:relative}
      .st-cell.pop{animation:pf-pop .25s ease}
      .st-cell.wave{animation:pf-bounce .5s ease both}
      .st-actions{display:flex;gap:8px;width:100%;max-width:340px}
      .st-actions button{flex:1;height:50px;border-radius:14px;border:0;background:var(--card-2);font-weight:700;box-shadow:inset 0 0 0 2px var(--line),0 4px 0 var(--line)}
      .st-actions button:disabled{opacity:.55}.st-actions button.sure{color:var(--bad);box-shadow:inset 0 0 0 2px var(--bad)}
    </style>
    ${K === 2 ? '<div class="st-two"><b>Two stars</b> in every row, column and region today. Still never touching.</div>' : ''}
    <div class="st-info"><span>Stars <b>${stars.length}</b>/${N * K}</span><span>Mistakes <b>${state.mistakes}</b></span>${state.hints ? `<span>Hints <b>${state.hints}</b></span>` : ''}</div>
    <div class="st-board" role="group" aria-label="Stars board, ${N} by ${N}${K === 2 ? ', two stars per row, column and region' : ''}">${cells}</div>
    <div class="st-actions"><button data-act="undo" ${off}>↶ Undo</button><button data-act="clear" ${off}>⟲ Clear</button></div>`;
    root.onclick = (e) => {
      const c = e.target.closest('[data-i]');
      if (c) return dispatch({ type: 'tap', i: Number(c.dataset.i) });
      const a = e.target.closest('[data-act]');
      if (!a) return;
      // Clear asks for a second tap (lab: one stray tap wiped the board; Undo brings it back, but it scared people)
      if (a.dataset.act === 'clear' && !a.classList.contains('sure')) {
        a.classList.add('sure');
        a.textContent = 'Clear all?';
        return setTimeout(() => a.isConnected && (a.classList.remove('sure'), (a.textContent = '⟲ Clear')), 3000);
      }
      dispatch({ type: a.dataset.act });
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
