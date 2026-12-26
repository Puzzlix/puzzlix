// Six: fill the 6x6 grid so every row, column and 2x3 box holds 1-6 once. Each weekday adds its own twist:
//   Mon classic · Tue even squares · Wed greater-than signs · Thu sum cages · Fri signs (fewer givens) ·
//   Sat cages (fewer givens) · Sun everything at once.
// Can't lose: scored on mistakes (each digit entered that is not the answer's digit for that square) and time.
// Puzzles: { solution: '36 digits', givens: '36 chars, 0 = empty', twist, even: [cells], signs: [[big, small]],
//            cages: [[sum, [cells]]], difficulty }

let seen = null; // last render (browser only): new digits pop
let sel = null; // selected square (browser only, not part of the saved game)
let noteMode = false;

// Board shapes: 6x6 with 2x3 boxes (every day but Sunday), 9x9 with 3x3 boxes (Sunday from 27 Dec 2026).
const GEO = {};
function geo(n = 6) {
  if (GEO[n]) return GEO[n];
  const bw = 3;
  const bh = n === 6 ? 2 : 3;
  const NN = n * n;
  const rowOf = (i) => Math.floor(i / n);
  const colOf = (i) => i % n;
  const boxOf = (i) => Math.floor(rowOf(i) / bh) * (n / bw) + Math.floor(colOf(i) / bw);
  const units = [];
  const unitName = [];
  for (let k = 0; k < n; k++) {
    units.push([...Array(n)].map((_, c) => k * n + c)), unitName.push(`row ${k + 1}`);
    units.push([...Array(n)].map((_, r) => r * n + k)), unitName.push(`column ${k + 1}`);
  }
  for (let b = 0; b < n; b++) units.push([...Array(NN).keys()].filter((i) => boxOf(i) === b)), unitName.push(`its box`);
  const peers = [...Array(NN)].map((_, i) => [...new Set(units.filter((u) => u.includes(i)).flat())].filter((j) => j !== i));
  let all = 0;
  let even = 0;
  for (let d = 1; d <= n; d++) (all |= 1 << d), d % 2 === 0 && (even |= 1 << d);
  return (GEO[n] = { n, NN, bw, bh, rowOf, colOf, boxOf, units, unitName, peers, all, even, digits: [...Array(n)].map((_, k) => k + 1) });
}
const sizeOf = (p) => p.size || 6;
// 6x6 helpers kept by name: the weekday boards and their generator use them unchanged
const N = 6;
const { rowOf, colOf, units: UNITS, peers: PEERS } = geo(6);
const ALL = 0b1111110; // bits 1..6
const bits = (m) => {
  const out = [];
  for (let d = 1; d <= 9; d++) if (m & (1 << d)) out.push(d);
  return out;
};
const count = (m) => bits(m).length;

export const TWISTS = {
  plain: { name: 'Classic', icon: '🔢', rule: 'Just the grid: 1-6 once in every row, column and box.' },
  even: { name: 'Even squares', icon: '⚪', rule: 'Shaded squares hold an even digit: 2, 4 or 6.' },
  signs: { name: 'Greater than', icon: '🔼', rule: 'A sign between two squares points to the smaller digit.' },
  cages: { name: 'Sum cages', icon: '➕', rule: 'Digits in a dashed cage add up to its number and never repeat.' },
  mix: { name: 'Everything', icon: '🌀', rule: 'Even squares, signs and cages, all at once.' },
  big: { name: 'Big Sunday', icon: '🌀', rule: '9x9, digits 1-9. Digits in a dashed cage add up to its number, no repeats. Digits along an arrow add up to the digit in its circle.' },
};
/** Twist by weekday (0 = Sunday). Sundays from BIG_FROM are 9x9 'big' grids. */
export const TWIST_BY_DAY = ['mix', 'plain', 'even', 'signs', 'cages', 'signs', 'cages'];
export const BIG_FROM = '2026-12-27';
const has = (p, k) => p.twist === k || (p.twist === 'mix' && k !== 'arrows') || (p.twist === 'big' && (k === 'cages' || k === 'arrows'));

/** Starting candidates from the givens and the twist (even squares). */
function startCands(p) {
  const G = geo(sizeOf(p));
  const c = new Array(G.NN).fill(G.all);
  for (const i of p.even || []) c[i] &= G.even;
  for (let i = 0; i < G.NN; i++) if (p.givens[i] !== '0') c[i] = 1 << Number(p.givens[i]);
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
/** Arrow options: the circle's digit is the sum of the digits along the arrow (they may repeat unless they share a row, column or box). */
function arrowFilter(cand, bulb, cells, G) {
  const keepB = 0;
  let kb = keepB;
  const keep = cells.map(() => 0);
  const pick = [];
  const clash = (k, d) => pick.some((e, j) => e === d && G.peers[cells[j]].includes(cells[k]));
  for (const t of bits(cand[bulb])) {
    let any = false;
    (function go(k, total) {
      if (k === cells.length) {
        if (total === t) (any = true), pick.forEach((d, j) => (keep[j] |= 1 << d));
        return;
      }
      for (const d of bits(cand[cells[k]])) {
        if (total + d + (cells.length - k - 1) > t || clash(k, d)) continue;
        pick.push(d);
        go(k + 1, total + d);
        pick.pop();
      }
    })(0, 0);
    if (any) kb |= 1 << t;
  }
  return [kb, keep];
}
/** Filters candidates by signs, cages and arrows. Returns true if anything changed, 'stuck' on a contradiction. */
function constrain(p, cand, why) {
  const G = geo(sizeOf(p));
  let changed = false;
  const set = (i, m, tag) => {
    if (m === cand[i]) return;
    cand[i] = m;
    changed = true;
    if (why) why.add(tag);
  };
  const tagOf = (kind, sum, cells) => (why ? JSON.stringify([kind, sum, cells]) : '');
  for (const [a, b] of p.signs || []) {
    const minB = Math.min(...bits(cand[b]));
    const maxA = Math.max(...bits(cand[a]));
    set(a, cand[a] & ~((1 << (minB + 1)) - 1), tagOf('sign', 0, [a, b]));
    set(b, cand[b] & ((1 << maxA) - 1), tagOf('sign', 0, [a, b]));
  }
  for (const [sum, cells] of p.cages || []) {
    const keep = cageFilter(cand, sum, cells);
    cells.forEach((i, j) => set(i, cand[i] & keep[j], tagOf('cage', sum, cells)));
  }
  for (const [bulb, cells] of p.arrows || []) {
    const [kb, keep] = arrowFilter(cand, bulb, cells, G);
    set(bulb, cand[bulb] & kb, tagOf('arrow', 0, [bulb, ...cells]));
    cells.forEach((i, j) => set(i, cand[i] & keep[j], tagOf('arrow', 0, [bulb, ...cells])));
  }
  return cand.some((m) => !m) ? 'stuck' : changed;
}

/**
 * Solves like a person, with no guessing: singles, hidden singles, the twist's own rules, then (counted as "deep")
 * naked pairs, and on 9x9 boards a digit locked to one row or column of a box. Returns { solved, deep }.
 */
export function logicSolve(p) {
  return run(p, startCands(p)).result;
}
function run(p, cand, onPlace) {
  const G = geo(sizeOf(p));
  const big = G.n === 9;
  let deep = 0;
  const why = new Set();
  const fixed = new Uint8Array(G.NN);
  for (let i = 0; i < G.NN; i++) if (count(cand[i]) === 1 && p.givens[i] !== '0') fixed[i] = 1;
  const placed = () => {
    if (!onPlace) return false;
    for (let i = 0; i < G.NN; i++) if (!fixed[i] && count(cand[i]) === 1) {
      fixed[i] = 1;
      if (onPlace(i, bits(cand[i])[0], why)) return true;
    }
    return false;
  };
  for (let guard = 0; guard < 2000; guard++) {
    let changed = false;
    // fixed squares clear their digit from their row, column and box
    for (let i = 0; i < G.NN; i++) {
      if (count(cand[i]) !== 1) continue;
      for (const j of G.peers[i]) if (cand[j] & cand[i]) (cand[j] &= ~cand[i]), (changed = true);
    }
    if (cand.some((m) => !m)) return { result: { solved: false, deep } };
    if (placed()) return { stopped: true };
    const c = constrain(p, cand, why);
    if (c === 'stuck') return { result: { solved: false, deep } };
    if (c || changed) continue;
    // hidden singles: a digit with one place left in a unit
    for (let u = 0; u < G.units.length; u++) {
      for (const d of G.digits) {
        const at = G.units[u].filter((i) => cand[i] & (1 << d));
        if (at.length === 0) return { result: { solved: false, deep } };
        if (at.length === 1 && cand[at[0]] !== 1 << d) {
          cand[at[0]] = 1 << d;
          changed = true;
          if (onPlace && !fixed[at[0]]) {
            fixed[at[0]] = 1;
            if (onPlace(at[0], d, why, `the only square in ${G.unitName[u]} that can hold a ${d}`)) return { stopped: true };
          }
        }
      }
    }
    if (changed) continue;
    if (cand.every((m) => count(m) === 1)) return { result: { solved: true, deep } };
    const snap = cand.slice(); // which squares a locked/pair step narrowed, for the hint's wording
    const narrowed = () => cand.flatMap((m, i) => (m !== snap[i] ? [i] : []));
    // 9x9: a digit confined to one row/column inside a box leaves the rest of that line (and the reverse)
    if (big) {
      for (let b = 2 * G.n; b < 3 * G.n && !changed; b++) {
        for (const d of G.digits) {
          const at = G.units[b].filter((i) => count(cand[i]) > 1 && cand[i] & (1 << d));
          if (at.length < 2 || G.units[b].some((i) => cand[i] === 1 << d)) continue;
          for (const [key, off] of [[G.rowOf, 0], [G.colOf, 1]]) {
            if (new Set(at.map(key)).size !== 1) continue;
            for (const j of G.units[2 * key(at[0]) + off]) if (!G.units[b].includes(j) && cand[j] & (1 << d)) (cand[j] &= ~(1 << d)), (changed = true);
          }
        }
      }
      for (let u = 0; u < 2 * G.n && !changed; u++) {
        for (const d of G.digits) {
          const at = G.units[u].filter((i) => cand[i] & (1 << d));
          if (at.length < 2 || at.some((i) => cand[i] === 1 << d)) continue;
          const bx = new Set(at.map(G.boxOf));
          if (bx.size !== 1) continue;
          for (const j of G.units[2 * G.n + [...bx][0]]) if (!G.units[u].includes(j) && cand[j] & (1 << d)) (cand[j] &= ~(1 << d)), (changed = true);
        }
      }
      if (changed) {
        why.add(JSON.stringify(['locked', 0, narrowed()]));
        deep++;
        continue;
      }
    }
    // naked pairs
    for (const u of G.units) {
      for (const i of u) {
        if (count(cand[i]) !== 2) continue;
        const twin = u.find((j) => j !== i && cand[j] === cand[i]);
        if (twin === undefined) continue;
        for (const j of u) if (j !== i && j !== twin && cand[j] & cand[i]) (cand[j] &= ~cand[i]), (changed = true);
      }
    }
    if (changed) {
      why.add(JSON.stringify(['pair', 0, narrowed()]));
      deep++;
      continue;
    }
    return { result: { solved: false, deep } };
  }
  return { result: { solved: false, deep } };
}

/**
 * The next step a person could take from the player's grid: a wrong digit first, else the next square logic fills.
 * Returns { cells, text } or null.
 */
export function nextStep(p, cells) {
  const G = geo(sizeOf(p));
  const wrongs = cells.flatMap((d, i) => (d && d !== Number(p.solution[i]) ? [i] : []));
  if (wrongs.length) return { cells: [wrongs[0]], text: `Row ${G.rowOf(wrongs[0]) + 1}, column ${G.colOf(wrongs[0]) + 1} holds a digit that doesn't belong there. Fix it first.` };
  const q = { ...p, givens: cells.map(String).join('') };
  let out = null;
  run(q, startCands(q), (i, d, why, hidden) => {
    if (cells[i]) return false;
    // name the rules that touch this square (or, failing that, its row, column or box)
    const tags = [...why].map((t) => JSON.parse(t));
    const rulesOnly = tags.filter(([k]) => k !== 'pair' && k !== 'locked');
    const near = (cs) => cs.includes(i);
    const nearish = (cs) => cs.some((j) => G.peers[i].includes(j));
    let used = rulesOnly.filter(([k, , cs]) => cs.length && near(cs));
    if (!used.length) used = rulesOnly.filter(([k, , cs]) => cs.length && nearish(cs));
    const say = ([k, sum, cs]) => (k === 'cage' ? `the cage of ${sum}` : k === 'arrow' ? `the arrow from row ${G.rowOf(cs[0]) + 1}, column ${G.colOf(cs[0]) + 1}` : `the sign between row ${G.rowOf(cs[0]) + 1}, column ${G.colOf(cs[0]) + 1} and its neighbour`);
    const names = [...new Set(used.map(say))].slice(0, 2);
    // pair / locked-candidate tips only when that step happened next to this square (lab: stock text on simple hints)
    const close = (k) => tags.some(([kk, , cs]) => kk === k && cs?.length && (near(cs) || nearish(cs)));
    const extra = close('pair') ? ' Look for two squares in one unit that share the same two options.' : close('locked') ? ' Look for a digit that is stuck in one row or column of a box.' : '';
    const via = names.length ? ` ${names.length > 1 ? 'Use ' + listOf(names) : 'Use ' + names[0]} to narrow it down.${extra}` : extra;
    out = {
      cells: [i],
      text: hidden
        ? `Row ${G.rowOf(i) + 1}, column ${G.colOf(i) + 1} is ${hidden}.${via}`
        : names.length
          ? `Row ${G.rowOf(i) + 1}, column ${G.colOf(i) + 1} has only one digit left once you put together what its row, column and box hold and what ${listOf(names)} allow${names.length > 1 ? '' : 's'}.${extra}`
          : `Row ${G.rowOf(i) + 1}, column ${G.colOf(i) + 1} has only one digit left once you rule out what its row, column and box already hold.${extra}`,
      d,
    };
    return true;
  });
  return out;
}
const listOf = (a) => (a.length < 2 ? String(a[0]) : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

/** Every filling that keeps every rule (stops after `limit`). */
export function solutions(p, limit = 2) {
  if (sizeOf(p) !== 6) return solutionsBig(p, limit);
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


/** 9x9 search: fewest options first, candidates filtered by every rule as it goes. */
function solutionsBig(p, limit = 2) {
  const G = geo(sizeOf(p));
  const out = [];
  (function go(cand) {
    if (out.length >= limit) return;
    const c = cand.slice();
    // propagate singles and the twist's rules
    for (let guard = 0; guard < 200; guard++) {
      let ch = false;
      for (let i = 0; i < G.NN; i++) {
        if (count(c[i]) !== 1) continue;
        for (const j of G.peers[i]) if (c[j] & c[i]) (c[j] &= ~c[i]), (ch = true);
      }
      if (c.some((m) => !m)) return;
      const k = constrain(p, c);
      if (k === 'stuck') return;
      if (!ch && !k) break;
    }
    let best = -1;
    for (let i = 0; i < G.NN; i++) if (count(c[i]) > 1 && (best < 0 || count(c[i]) < count(c[best]))) best = i;
    if (best < 0) {
      // full: check cages (distinct) and arrows exactly
      const g = c.map((m) => bits(m)[0]);
      for (const [sum, cs] of p.cages || []) if (cs.reduce((a, i) => a + g[i], 0) !== sum || new Set(cs.map((i) => g[i])).size !== cs.length) return;
      for (const [bl, cs] of p.arrows || []) if (cs.reduce((a, i) => a + g[i], 0) !== g[bl]) return;
      out.push(g.join(''));
      return;
    }
    for (const d of bits(c[best])) {
      const n = c.slice();
      n[best] = 1 << d;
      go(n);
      if (out.length >= limit) return;
    }
  })(startCands(p));
  return out;
}

/** Makes a 9x9 Sunday grid (cages + arrows), unique and solvable by logic alone. */
export const BIG_HARD_FROM = '2026-12-27';
export const BIG_MIN_DEEP = 14;
export function generateBig(tier, rnd, opts = {}) {
  const G = geo(9);
  const pick = (n) => Math.floor(rnd() * n);
  const shuffle = (a) => {
    for (let k = a.length - 1; k > 0; k--) {
      const j = pick(k + 1);
      [a[k], a[j]] = [a[j], a[k]];
    }
    return a;
  };
  const nb4 = (i) => [i - 9, i + 9, G.colOf(i) > 0 ? i - 1 : -1, G.colOf(i) < 8 ? i + 1 : -1].filter((j) => j >= 0 && j < 81);
  const nb8 = (i) => [-10, -9, -8, -1, 1, 8, 9, 10].map((o) => i + o).filter((j) => j >= 0 && j < 81 && Math.abs(G.colOf(j) - G.colOf(i)) <= 1);
  for (;;) {
    const g = new Array(81).fill(0);
    (function fill(i) {
      if (i === 81) return true;
      for (const d of shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9])) {
        if (G.peers[i].some((j) => g[j] === d)) continue;
        g[i] = d;
        if (fill(i + 1)) return true;
      }
      g[i] = 0;
      return false;
    })(0);
    const used = new Set();
    // arrows: a circle with a big digit, then a short path whose digits add up to it
    const arrows = [];
    for (const b of shuffle([...Array(81).keys()])) {
      if (arrows.length >= (opts.arrows || 5)) break;
      if (used.has(b) || g[b] < 4) continue;
      const path = [];
      let cur = b;
      let total = 0;
      const want = 2 + (rnd() < 0.4 ? 1 : 0);
      while (path.length < want) {
        const opts2 = shuffle(nb8(cur)).filter((j) => !used.has(j) && j !== b && !path.includes(j) && total + g[j] <= g[b] - (want - path.length - 1));
        if (!opts2.length) break;
        cur = opts2[0];
        path.push(cur);
        total += g[cur];
      }
      if (path.length < 2 || total !== g[b]) continue;
      [b, ...path].forEach((i) => used.add(i));
      arrows.push([b, path]);
    }
    if (arrows.length < (opts.arrows || 5)) continue;
    // cages: 2-4 squares, no repeated digit
    const cages = [];
    for (const s0 of shuffle([...Array(81).keys()])) {
      if (cages.length >= (opts.cages || 8) || used.has(s0)) continue;
      const cells = [s0];
      const want = 2 + pick(3);
      while (cells.length < want) {
        const nb = cells.flatMap(nb4).filter((j) => !used.has(j) && !cells.includes(j) && !cells.some((x) => g[x] === g[j]));
        if (!nb.length) break;
        cells.push(nb[pick(nb.length)]);
      }
      if (cells.length < 2) continue;
      cells.sort((a, b) => a - b);
      cells.forEach((i) => used.add(i));
      cages.push([cells.reduce((a, i) => a + g[i], 0), cells]);
    }
    cages.sort((a, b) => a[1][0] - b[1][0]);
    const p = { size: 9, solution: g.join(''), givens: '', twist: 'big', cages, arrows };
    const giv = g.map(String);
    const solvable = () => {
      p.givens = giv.join('');
      return logicSolve(p).solved;
    };
    if (!solvable()) continue;
    for (const i of shuffle([...Array(81).keys()])) {
      const was = giv[i];
      giv[i] = '0';
      if (!solvable()) giv[i] = was;
    }
    p.givens = giv.join('');
    const L = logicSolve(p);
    if (opts.minDeep && L.deep < opts.minDeep) continue;
    if (solutions(p).length !== 1) continue;
    return p;
  }
}
/** Squares holding a digit that is not the answer's: these show red, and entering one costs a mistake. */
const wrong = (p, cells) => new Set(cells.flatMap((d, i) => (d && d !== Number(p.solution[i]) ? [i] : [])));
const rating = (m) => (m === 0 ? '⭐⭐⭐' : m <= 2 ? '⭐⭐' : '⭐');
const slips = (state) => state.mistakes + (state.hints || 0);
const hintNote = (state) => (state.hints ? ` · 💡${state.hints}` : '');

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
    [pair, 'Each day adds a <b>twist</b>'],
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
  id: 'six',
  title: 'Six',
  icon: '🎲',
  accent: '#3b82f6',
  level: 'medium',
  boardFloor: 'medium', // even Monday's 6x6 has six rules to keep in mind: never labelled an easy board
  boardNote: (p) => (p.twist === 'big' ? 'a big 9x9 grid' : `with ${{ plain: 'no twist', even: 'even squares', signs: 'greater than signs', cages: 'sum cages', mix: 'every twist' }[p.twist]}`),
  tagline: 'A 6x6 number grid with a new twist each day of the week, and a big 9x9 grid on Sundays.',
  statsTitle: 'Stars',
  statsBuckets: ['⭐⭐⭐', '⭐⭐', '⭐'],
  showTimer: true,
  howToPlay: `${DEMO}
    <p>Fill every <b>row</b>, <b>column</b> and <b>box</b> with <b>1 to 6</b>, once each.</p>
    <p>Each day adds a <b>twist</b>, explained above the board. <b>Sunday</b> is a big 9x9 grid with 1 to 9.</p>
    <details class="pf-more"><summary>The week's twists</summary>
      <p><b>Mon</b> classic<br><b>Tue</b> shaded squares are even<br><b>Wed, Fri</b> a sign points to the smaller digit<br><b>Thu, Sat</b> a dashed cage adds up to its number, no repeats<br><b>Sun</b> cages, plus arrows whose digits add up to their circle</p>
    </details>
    <details class="pf-more"><summary>Controls and scoring</summary>
      <p>Tap a square, then a digit. ✏️ switches to notes.</p>
      <p>Keyboard: arrows move, digits fill, Shift + digit for a note, Backspace clears.</p>
      <p>A wrong digit turns red and counts as a mistake, even if you undo it. A 💡 hint counts like one too. No mistakes ⭐⭐⭐, up to two ⭐⭐.</p>
    </details>`,
  seoTitle: 'Six: Free Daily 6x6 Number Logic Puzzle With Twists',
  seoDescription: 'A daily 6x6 number placement puzzle. Each day adds a new twist: even squares, greater-than signs, sum cages, and all of them on Sunday.',
  about: `
    <h3>A small grid with a daily twist</h3>
    <p>Fill a 6x6 grid so every row, column and box holds 1 to 6 once. Each grid has one answer you can reach by logic alone.</p>
    <h3>A different twist every day</h3>
    <p>Monday is classic, Tuesday shades the even squares, Wednesday adds greater-than signs and Thursday sum cages. Friday and Saturday
    give fewer digits, and Sunday is a 9x9 grid with cages and arrows.</p>
    <h3>Tips</h3>
    <ul><li>Look for a digit that fits only one square of a row or box.</li>
    <li>Small cages have few options: 3 is 1 + 2, and 11 in two squares is 5 + 6.</li>
    <li>On Sunday, a two-square arrow's circle is always 3 or more.</li></ul>`,

  validatePuzzle(p) {
    const n = sizeOf(p);
    if (n !== 6 && n !== 9) return 'size must be 6 or 9';
    if (n === 9 && p.twist !== 'big') return '9x9 grids use the big twist';
    if (typeof p.solution !== 'string' || !new RegExp(`^[1-${n}]{${n * n}}$`).test(p.solution)) return `solution must be ${n * n} digits 1-${n}`;
    if (typeof p.givens !== 'string' || !new RegExp(`^[0-${n}]{${n * n}}$`).test(p.givens)) return `givens must be ${n * n} digits 0-${n}`;
    if (has(p, 'arrows') && !(p.arrows || []).length) return 'big grids need arrows';
    for (const [b, cs] of p.arrows || []) if (cs.reduce((a, i) => a + Number(p.solution[i]), 0) !== Number(p.solution[b])) return 'an arrow does not add up';
    if (!TWISTS[p.twist]) return 'unknown twist';
    if ([...p.givens].some((d, i) => d !== '0' && d !== p.solution[i])) return 'a given does not match the solution';
    if (has(p, 'even') && !(p.even || []).length) return 'even twist needs even squares';
    if (has(p, 'signs') && !(p.signs || []).length) return 'sign twist needs signs';
    if (has(p, 'cages') && !(p.cages || []).length) return 'cage twist needs cages';
    const L = logicSolve(p);
    if (!L.solved) return 'needs a guess: not solvable by logic alone';
    // Sunday 9x9 from BIG_HARD_FROM: at least BIG_MIN_DEEP box-line / pair steps (lab: singles and sums alone went far)
    if (n === 9 && p.date >= BIG_HARD_FROM && L.deep < BIG_MIN_DEEP) return `expert 9x9 needs ${BIG_MIN_DEEP}+ box-line or pair steps, this grid takes ${L.deep}`;
    const sols = solutions(p);
    if (sols.length !== 1) return sols.length ? 'more than one answer' : 'no answer';
    if (sols[0] !== p.solution) return 'solution does not match';
    return null;
  },

  init: (p) => ({ cells: [...p.givens].map(Number), notes: new Array(sizeOf(p) ** 2).fill(0), mistakes: 0, hints: 0, history: [] }),

  // Moves: {type:'put', i, d} | {type:'note', i, d} (toggle) | {type:'erase', i} | {type:'undo'} | {type:'hint'} (counts a hint)
  applyMove(state, move, p) {
    const G = geo(sizeOf(p));
    const i = move.i;
    if (move.type === 'hint') return { state: { ...state, hints: (state.hints || 0) + 1, slips: hintSlip(state, move) } };
    const given = (k) => p.givens[k] !== '0';
    if (move.type === 'undo') {
      if (!state.history.length) return { error: 'nothing to undo', message: false };
      const [k, v, n] = state.history[state.history.length - 1];
      const cells = [...state.cells];
      const notes = [...state.notes];
      cells[k] = v;
      notes[k] = n;
      return { state: { ...state, cells, notes, history: state.history.slice(0, -1) } };
    }
    if (!(Number.isInteger(i) && i >= 0 && i < G.NN)) return { error: 'bad square' };
    if (given(i)) return { error: 'given', message: false };
    const cells = [...state.cells];
    const notes = [...state.notes];
    const history = [...state.history, [i, state.cells[i], state.notes[i]]];
    if (move.type === 'put' || move.type === 'note') {
      if (!(Number.isInteger(move.d) && move.d >= 1 && move.d <= G.n)) return { error: 'bad digit' };
      if (move.type === 'note') {
        if (cells[i]) return { error: 'filled', message: false };
        notes[i] ^= 1 << move.d;
        return { state: { ...state, cells, notes, history } };
      }
      if (cells[i] === move.d) return { error: 'same', message: false };
      cells[i] = move.d;
      notes[i] = 0;
      // a digit that is not the answer's counts once, when entered; right digits never cost anything
      const bad = move.d !== Number(p.solution[i]);
      // a placed digit clears that note from its row, column and box
      for (const j of G.peers[i]) notes[j] &= ~(1 << move.d);
      return { state: { ...state, cells, notes, mistakes: state.mistakes + (bad ? 1 : 0), ...(bad ? { slips: [...(state.slips || []), [i, 'm']] } : {}), history } };
    }
    if (move.type === 'erase') {
      if (!cells[i] && !notes[i]) return { error: 'empty', message: false };
      cells[i] = 0;
      notes[i] = 0;
      return { state: { ...state, cells, notes, history } };
    }
    return { error: 'unknown move' };
  },

  status: (state, p) => (state.cells.join('') === p.solution ? 'won' : 'playing'),
  progress: (state, p) => state.cells.filter((d, i) => d && p.givens[i] === '0').length / [...p.givens].filter((d) => d === '0').length,
  attempts: (state) => state.mistakes,
  statsBucket: (state) => rating(slips(state)),
  scoreInfo: (state, p) => ({ skill: Math.max(0, 1 - slips(state) * 0.15), targetSec: { plain: 90, even: 100, signs: 140, cages: 150, mix: 200, big: 1080 }[p.twist] || 120 }),
  // each digit takes two presses: the square and the digit (or an arrow and the digit)
  minSeconds: (state, p, moves) => 0.15 * (new Set(moves.filter((m) => m.type === 'put').map((m) => m.i)).size - 1),
  shareSummary: (state, p, x) => `${TWISTS[p.twist].icon} ${rating(slips(state))} ${state.mistakes ? `${state.mistakes} mistake${state.mistakes > 1 ? 's' : ''}` : 'no mistakes'}${hintNote(state)}${x?.time ? ` · ⏱️${x.time}` : ''}`,
  cardRows: (state, p) => slipMap(sizeOf(p), state.slips, (i) => p.givens[i] !== '0'),
  shareRows: (state) => [state.mistakes || state.hints ? '🟥'.repeat(Math.min(state.mistakes, 8)) + '💡'.repeat(Math.min(state.hints || 0, 8 - Math.min(state.mistakes, 8))) : '✅'],
  winMessage: (state) => (slips(state) ? 'Grid complete!' : 'Flawless!'),
  hint: (state, p) => nextStep(p, state.cells),
  /** Walkthrough: the hint's step with the move that carries it out. */
  walk(state, p) {
    const st = nextStep(p, state.cells);
    if (!st) return null;
    const i = st.cells[0];
    return st.d ? { ...st, text: `${st.text} It's a ${st.d}.`, moves: [{ type: 'put', i, d: st.d }] } : { ...st, text: st.text.replace('Fix it first', 'Clear it first'), moves: [{ type: 'erase', i }] };
  },

  solve(p) {
    const s = solutions(p, 1)[0];
    if (!s) return { solved: false, moves: [] };
    return { solved: true, tries: 0, moves: [...s].flatMap((d, i) => (p.givens[i] === '0' ? [{ type: 'put', i, d: Number(d) }] : [])) };
  },

  render(root, { state, puzzle: p, status, dispatch, date, grid, hint }) {
    const G = geo(sizeOf(p));
    const n = G.n;
    const off = status !== 'playing';
    const prev = seen && seen.date === date ? seen.cells : null;
    seen = { date, cells: [...state.cells] };
    if (sel !== null && sel >= G.NN) sel = null;
    if (sel === null || p.givens[sel] !== '0') sel = sel ?? [...p.givens].findIndex((d) => d === '0');
    const bad = wrong(p, state.cells);
    const even = new Set(p.even || []);
    const hinted = new Set(hint?.cells || []);
    const signAt = new Map();
    for (const [a, b] of p.signs || []) {
      const [lo, hi] = a < b ? [a, b] : [b, a];
      // the arrow sits on the shared edge, pointing at the smaller digit
      const dir = hi - lo === 1 ? (a === lo ? '›' : '‹') : a === lo ? 'dn' : 'up';
      signAt.set(`${lo}:${hi - lo === 1 ? 'r' : 'b'}`, dir);
    }
    // what each square's signs and arrows say, for screen readers ("greater than the square to the right")
    const signText = [...Array(G.NN)].map(() => []);
    const side = (from, to) => (to === from + 1 ? 'to the right' : to === from - 1 ? 'to the left' : to > from ? 'below' : 'above');
    for (const [a, b] of p.signs || []) {
      signText[a].push(`greater than the square ${side(a, b)}`);
      signText[b].push(`less than the square ${side(b, a)}`);
    }
    const at = (i) => `row ${G.rowOf(i) + 1} column ${G.colOf(i) + 1}`;
    (p.arrows || []).forEach(([b, cs]) => {
      signText[b].push(`circle: equals the sum of ${cs.map(at).join(', ')}`);
      cs.forEach((i) => signText[i].push(`on the arrow from the circle at ${at(b)}`));
    });
    const cageOf = new Map();
    (p.cages || []).forEach(([sum, cs], k) => cs.forEach((i) => cageOf.set(i, k)));
    const won = status === 'won';
    const peers = sel !== null ? new Set(G.peers[sel]) : new Set();
    const selD = sel !== null ? state.cells[sel] : 0;
    const cells = state.cells
      .map((d, i) => {
        const r = G.rowOf(i);
        const c = G.colOf(i);
        const given = p.givens[i] !== '0';
        const k = cageOf.get(i);
        const cg = k !== undefined ? p.cages[k] : null;
        const edge = (j) => j < 0 || j >= G.NN || cageOf.get(j) !== k;
        const cageCss = cg ? `--ct:${edge(i - n) ? 1 : 0};--cr:${c === n - 1 || edge(i + 1) ? 1 : 0};--cb:${edge(i + n) ? 1 : 0};--cl:${c === 0 || edge(i - 1) ? 1 : 0}` : '';
        const label = [
          `Row ${r + 1}, column ${c + 1}`,
          d ? `${given ? 'given ' : ''}${d}` : 'empty',
          even.has(i) ? 'even square' : '',
          ...signText[i],
          cg ? `cage of ${cg[1].length} adding to ${cg[0]}` : '',
          !d && state.notes[i] ? `notes ${bits(state.notes[i]).join(' ')}` : '',
          bad.has(i) ? 'breaks a rule' : '',
          hinted.has(i) ? 'hint points here' : '',
        ].filter(Boolean).join(', ');
        const bx = (c + 1) % G.bw === 0 && c < n - 1;
        const by = (r + 1) % G.bh === 0 && r < n - 1;
        const cls = ['sx-cell', given && 'given', even.has(i) && 'even', bad.has(i) && 'bad', hinted.has(i) && !off && 'hint', i === sel && !off && 'sel', peers.has(i) && !off && 'peer', d && d === selD && !off && 'same', prev && prev[i] !== d && d && 'pop', won && 'wave', bx && 'bx', by && 'by', cg && 'cage']
          .filter(Boolean)
          .join(' ');
        const notes = !d && state.notes[i] ? `<span class="sx-notes">${G.digits.map((x) => `<i>${state.notes[i] & (1 << x) ? x : ''}</i>`).join('')}</span>` : '';
        return `<button type="button" class="${cls}" data-i="${i}" style="${cageCss};animation-delay:${won ? (r + c) * 45 : 0}ms" aria-label="${label}">${d || ''}${notes}${
          cg && cg[1][0] === i ? `<small class="sx-sum">${cg[0]}</small>` : ''}</button>`;
      })
      .join('');
    // signs live in their own layer over the grid, so no square can paint over them
    const signs = [...signAt]
      .map(([key, dir]) => {
        const [lo, sd] = key.split(':');
        const r = G.rowOf(Number(lo));
        const c = G.colOf(Number(lo));
        const pos = sd === 'r' ? `left:${((c + 1) * 100) / n}%;top:${((r + 0.5) * 100) / n}%` : `left:${((c + 0.5) * 100) / n}%;top:${((r + 1) * 100) / n}%`;
        return `<em class="sx-sign ${sd === 'b' ? dir : dir === '‹' ? 'lt' : ''}" style="${pos}">›</em>`;
      })
      .join('');
    // arrows: a ring round the circle square, a line through the arrow's squares and a head on the last one
    const ctr = (i) => [G.colOf(i) + 0.5, G.rowOf(i) + 0.5];
    const arrows = (p.arrows || [])
      .map(([b, cs]) => {
        const [bx0, by0] = ctr(b);
        const pts = cs.map(ctr);
        const [fx, fy] = pts[0];
        const len = Math.hypot(fx - bx0, fy - by0);
        const sx = bx0 + ((fx - bx0) / len) * 0.38;
        const sy = by0 + ((fy - by0) / len) * 0.38;
        const [ex, ey] = pts[pts.length - 1];
        const [px, py] = pts.length > 1 ? pts[pts.length - 2] : [bx0, by0];
        const ang = Math.atan2(ey - py, ex - px);
        const head = [ang + 2.5, ang - 2.5].map((t) => `${(ex + Math.cos(t) * 0.24).toFixed(3)},${(ey + Math.sin(t) * 0.24).toFixed(3)}`);
        return `<circle cx="${bx0}" cy="${by0}" r=".38"/><polyline points="${[[sx, sy], ...pts].map(([x, y]) => `${x.toFixed(3)},${y.toFixed(3)}`).join(' ')}"/><polyline points="${head[0]} ${ex},${ey} ${head[1]}"/>`;
      })
      .join('');
    const tw = TWISTS[p.twist];
    const S = `min(${n === 9 ? 44 : 56}px,calc((100vw - ${n === 9 ? 16 : 28}px) / ${n}))`;
    root.innerHTML = `<style>
      .sx-twist{display:flex;align-items:center;gap:8px;max-width:400px;margin:0 0 12px;padding:8px 12px;border-radius:14px;background:color-mix(in srgb,var(--accent) 12%,var(--card));font-size:.9rem;line-height:1.3}
      .sx-twist b{white-space:nowrap}.sx-twist span{font-size:1.3rem}
      .sx-board{position:relative;display:grid;grid-template-columns:repeat(${n},${S});border:3px solid var(--fg);border-radius:10px;overflow:visible;background:var(--card);margin-bottom:14px}
      .sx-cell{position:relative;isolation:isolate;height:${S};border:0;border-radius:0;padding:0;background:var(--card);color:var(--accent);font:inherit;font-size:calc(${S} * .52);font-weight:700;
        box-shadow:inset -.5px -.5px 0 color-mix(in srgb,var(--fg) 30%,transparent)}
      .sx-cell.bx{box-shadow:inset -2.5px -.5px 0 var(--fg)}.sx-cell.by{box-shadow:inset -.5px -2.5px 0 var(--fg)}.sx-cell.bx.by{box-shadow:inset -2.5px -2.5px 0 var(--fg)}
      .sx-cell.given{color:var(--fg)}
      .sx-cell.even::before{content:'';position:absolute;inset:16%;border-radius:50%;background:color-mix(in srgb,var(--fg) 13%,transparent);z-index:-1}
      .sx-cell.cage::after{content:'';position:absolute;inset:3px;pointer-events:none;border-style:dashed;border-color:color-mix(in srgb,var(--fg) 55%,transparent);
        border-width:calc(var(--ct) * 1.5px) calc(var(--cr) * 1.5px) calc(var(--cb) * 1.5px) calc(var(--cl) * 1.5px)}
      .sx-sum{position:absolute;left:${n === 9 ? 2 : 4}px;top:1px;font-size:calc(${S} * ${n === 9 ? 0.24 : 0.2});color:var(--fg);font-weight:700;z-index:1;line-height:1;background:var(--card);padding:0 1px}
      .sx-cell.peer{background:color-mix(in srgb,var(--accent) 7%,var(--card))}
      .sx-cell.same{background:color-mix(in srgb,var(--accent) 18%,var(--card))}
      .sx-cell.sel{background:color-mix(in srgb,var(--accent) 30%,var(--card))}
      .sx-cell.hint{outline:3px solid #f5b301;outline-offset:-3px;z-index:2}
      .sx-cell.bad{text-decoration:underline wavy;text-decoration-thickness:2px;text-underline-offset:3px;color:var(--bad);background:color-mix(in srgb,var(--bad) 16%,var(--card))}
      .sx-cell:focus-visible{outline:3px solid var(--fg);outline-offset:-4px;z-index:3}
      .sx-cell.pop{animation:pf-pop .22s ease}.sx-cell.wave{animation:pf-bounce .5s ease both}
      .sx-notes{position:absolute;inset:2px;display:grid;grid-template-columns:repeat(3,1fr);font-size:calc(${S} * ${n === 9 ? 0.22 : 0.2});color:var(--muted);font-weight:600;line-height:1}
      .sx-notes i{font-style:normal;display:grid;place-items:center}
      .sx-signs{position:absolute;inset:0;pointer-events:none;z-index:4}
      .sx-arrows{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;fill:none;stroke:color-mix(in srgb,var(--fg) 42%,transparent);stroke-width:.07;stroke-linecap:round;stroke-linejoin:round}
      .sx-sign{position:absolute;transform:translate(-50%,-50%);font-style:normal;font-weight:800;color:var(--card);background:var(--fg);font-size:max(14px,calc(${S} * .36));width:max(16px,calc(${S} * .38));height:max(16px,calc(${S} * .38));
        line-height:max(14px,calc(${S} * .34));text-align:center;pointer-events:none;border-radius:50%;box-shadow:0 0 0 2px var(--card)}
      .sx-sign.lt{transform:translate(-50%,-50%) rotate(180deg)}.sx-sign.dn{transform:translate(-50%,-50%) rotate(90deg)}.sx-sign.up{transform:translate(-50%,-50%) rotate(-90deg)}
      .sx-pad{display:grid;grid-template-columns:repeat(${n},1fr);gap:${n === 9 ? 4 : 6}px;width:100%;max-width:${n === 9 ? 400 : 360}px}
      .sx-key{height:54px;border-radius:12px;border:2px solid var(--line);background:var(--card);font-size:${n === 9 ? 1.25 : 1.4}rem;font-weight:700;box-shadow:0 4px 0 var(--line);color:var(--fg);padding:0}
      .sx-key.done{opacity:.35}
      .sx-actions{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;width:100%;max-width:360px;margin-top:10px}
      .sx-actions button{height:48px;border-radius:14px;border:0;background:var(--card-2);font-weight:700;box-shadow:inset 0 0 0 2px var(--line),0 4px 0 var(--line)}
      .sx-actions button.on{background:var(--accent);color:#fff;box-shadow:0 4px 0 color-mix(in srgb,var(--accent) 60%,#000)}
      .sx-pad button:disabled,.sx-actions button:disabled{opacity:.45}
      .sx-info{display:flex;gap:8px;margin-bottom:10px;font-size:.95rem}
      .sx-info span{background:var(--card);box-shadow:inset 0 0 0 1.5px var(--line);border-radius:999px;padding:4px 12px;color:var(--muted)}.sx-info b{color:var(--fg)}
    </style>
    <div class="sx-twist"><span aria-hidden="true">${tw.icon}</span><div><b>${tw.name}.</b> ${tw.rule}</div></div>
    <div class="sx-info"><span>Mistakes <b>${state.mistakes}</b></span>${state.hints ? `<span>Hints <b>${state.hints}</b></span>` : ''}<span>Notes <b>${noteMode ? 'on' : 'off'}</b></span></div>
    <div class="sx-board" role="group" aria-label="Six grid, ${n} by ${n}">${cells}${arrows ? `<svg class="sx-arrows" viewBox="0 0 ${n} ${n}" aria-hidden="true">${arrows}</svg>` : ''}<div class="sx-signs" aria-hidden="true">${signs}</div></div>
    <div class="sx-pad">${G.digits.map((d) => `<button class="sx-key ${state.cells.filter((x) => x === d).length >= n ? 'done' : ''}" data-d="${d}" ${off ? 'disabled' : ''} aria-label="${noteMode ? 'Note' : 'Put'} ${d}">${d}</button>`).join('')}</div>
    <div class="sx-actions"><button data-act="notes" class="${noteMode ? 'on' : ''}" ${off ? 'disabled' : ''}>✏️ Notes</button><button data-act="erase" ${off ? 'disabled' : ''}>⌫ Erase</button><button data-act="undo" ${off ? 'disabled' : ''}>↶ Undo</button></div>`;
    const redraw = () => this.render(root, { state, puzzle: p, status, dispatch, date, grid, hint });
    const put = (d, note) => sel !== null && dispatch({ type: note ? 'note' : 'put', i: sel, d });
    root.onclick = (e) => {
      if (off) return;
      let c = e.target.closest('[data-i]');
      const board = e.target.closest('.sx-board');
      if (!c && board) {
        // a tap on a sign or a grid line: take the square under the finger
        const r = board.getBoundingClientRect();
        const col = Math.floor(((e.clientX - r.left - board.clientLeft) / board.clientWidth) * n);
        const row = Math.floor(((e.clientY - r.top - board.clientTop) / board.clientHeight) * n);
        if (col >= 0 && col < n && row >= 0 && row < n) c = board.querySelector(`[data-i="${row * n + col}"]`);
      }
      if (c) {
        sel = Number(c.dataset.i);
        redraw();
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
    grid?.(root, { cols: n, start: sel });
    root.onkeydown = (e) => {
      const c = e.target.closest?.('[data-i]');
      if (!c || off || e.ctrlKey || e.metaKey || e.altKey) return;
      sel = Number(c.dataset.i);
      const d = Number(e.code?.startsWith('Digit') ? e.code.slice(5) : e.code?.startsWith('Numpad') ? e.code.slice(6) : e.key);
      if (d >= 1 && d <= n) {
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
