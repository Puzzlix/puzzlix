// Sum Square: place the numbers once each in a square so every row and column hits its total.
// Most days: 3x3 with 1-9. Hard days: 4x4 with 1-16. Scored on checks used, time and difficulty.
// Puzzles: { solution: '123456789' (3x3, old style) or [n, ...] (any size), givens: [cell indexes], size?: 3|4 }

const CHECKS = 3;
let seen = null; // last rendered cells/checks, so only changed cells animate (browser only)
let typed = { d: 0, at: 0, cell: -1 }; // first digit of a two-digit number typed on a keyboard (4x4)

export const solOf = (p) => (Array.isArray(p.solution) ? p.solution.map(Number) : String(p.solution).split('').map(Number));
export const sizeOf = (p) => p.size || Math.round(Math.sqrt(solOf(p).length));

export function sums(p) {
  const d = solOf(p);
  const n = sizeOf(p);
  const rows = [...Array(n)].map((_, r) => d.slice(r * n, r * n + n).reduce((a, b) => a + b, 0));
  const cols = [...Array(n)].map((_, c) => [...Array(n)].reduce((a, _, r) => a + d[r * n + c], 0));
  return { rows, cols };
}

/** All fillings consistent with the totals and the given cells (stops after `limit`). */
export function fillings(p, limit = 2) {
  const n = sizeOf(p);
  const N = n * n;
  const sol = solOf(p);
  const { rows, cols } = sums(p);
  const giv = new Set(p.givens);
  const cells = Array(N).fill(0);
  const used = new Set();
  for (const g of p.givens) (cells[g] = sol[g]), used.add(sol[g]);
  const out = [];
  (function go(i) {
    if (out.length >= limit) return;
    if (i === N) return void out.push(cells.join(','));
    const r = Math.floor(i / n);
    const c = i % n;
    const fixed = giv.has(i);
    for (let d = fixed ? cells[i] : 1; d <= (fixed ? cells[i] : N); d++) {
      if (!fixed && used.has(d)) continue;
      cells[i] = d;
      let rs = 0;
      for (let k = 0; k <= c; k++) rs += cells[r * n + k];
      let cs = 0;
      for (let k = 0; k <= r; k++) cs += cells[k * n + c];
      const rowOk = c < n - 1 ? rs < rows[r] : rs === rows[r];
      const colOk = r < n - 1 ? cs < cols[c] : cs === cols[c];
      if (rowOk && colOk) {
        if (!fixed) used.add(d);
        go(i + 1);
        if (!fixed) used.delete(d);
      }
      if (!fixed) cells[i] = 0;
    }
  })(0);
  return out;
}

const wonCheck = (fb) => fb && fb.every((x) => x === 2);

export default {
  id: 'sum-square',
  title: 'Sum Square',
  icon: '➕',
  accent: '#22c3a6',
  level: 'easy',
  tagline: 'Place the numbers so every row and column adds up. Hard days go 4x4.',
  maxAttempts: CHECKS,
  statsTitle: 'Checks used',
  showTimer: true,
  howToPlay: `
    <p>Use each number <b>once</b> so every <b>row</b> and <b>column</b> adds up to its total. Dashed cells are given.</p>
    <p>Full? Press <b>Check</b>: 🟩 right, ⬛ wrong. You have <b>${CHECKS} checks</b>.</p>
    <details class="pf-more"><summary>Controls and grid sizes</summary>
      <p>Tap a cell, then a number. A number already placed moves to the new cell.</p>
      <p>Keyboard: arrows, digits (type two quickly for 10 to 16), Backspace, Enter.</p>
      <p>A 3x3 uses 1 to 9. A 4x4, on hard days, uses 1 to 16.</p>
    </details>`,
  seoTitle: "Sum Square: Free Daily Math Logic Puzzle",
  seoDescription: "Place each number once so every row and column adds up to its total. A free daily math logic puzzle: 3x3 most days, 4x4 on hard days. No signup needed.",
  // Shown under the game as plain page text (search engines read it); keep it spoiler-free.
  about: `
    <h3>A daily number puzzle with one answer</h3>
    <p>Place each number once so every row and column hits its total. There is one solution, and three checks to find it.</p>
    <h3>Harder through the week</h3>
    <p>3x3 with 1 to 9 from Monday to Thursday, 4x4 with 1 to 16 from Friday, and very few given numbers on Sunday.</p>
    <h3>Tips</h3>
    <ul><li>On a 3x3, the row totals always add up to 45.</li>
    <li>Start with the extremes: a row of 6 can only be 1, 2 and 3.</li>
    <li>Where a row and column cross, the number must suit both.</li></ul>`,

  validatePuzzle(p) {
    const sol = solOf(p);
    const n = sizeOf(p);
    if (![3, 4].includes(n) || sol.length !== n * n) return 'solution must be a 3x3 or 4x4 square';
    if (new Set(sol).size !== n * n || sol.some((d) => !(Number.isInteger(d) && d >= 1 && d <= n * n))) return `solution must use 1-${n * n} once each`;
    if (!Array.isArray(p.givens) || p.givens.some((g) => !(g >= 0 && g < n * n))) return `givens must be cell indexes 0-${n * n - 1}`;
    const f = fillings(p);
    if (f.length !== 1) return `has ${f.length} solutions, needs exactly 1`;
    return null;
  },

  init(p) {
    const sol = solOf(p);
    const cells = Array(sol.length).fill(null);
    for (const g of p.givens) cells[g] = sol[g];
    return { cells, checks: [], marks: Array(sol.length).fill(null), sel: cells.findIndex((x) => x === null) };
  },

  // Moves: {type:'select', i} | {type:'put', d} | {type:'clear'} | {type:'check'}
  applyMove(state, move, p) {
    const N = state.cells.length;
    const sol = solOf(p);
    const s = { cells: [...state.cells], checks: [...state.checks], marks: [...state.marks], sel: state.sel };
    const given = (i) => p.givens.includes(i);
    if (move.type === 'select') {
      if (!(Number.isInteger(move.i) && move.i >= 0 && move.i < N)) return { error: 'bad cell' };
      s.sel = move.i;
    } else if (move.type === 'put') {
      if (s.sel < 0 || given(s.sel)) return { error: 'given', message: false };
      if (!(Number.isInteger(move.d) && move.d >= 1 && move.d <= N)) return { error: 'bad digit' };
      const other = s.cells.indexOf(move.d);
      if (other >= 0 && given(other)) return { error: 'used', message: `${move.d} is a given` };
      if (other >= 0) (s.cells[other] = null), (s.marks[other] = null); // numbers are unique: move it here
      s.cells[s.sel] = move.d;
      s.marks[s.sel] = null;
      const next = [...Array(N).keys()].map((k) => (s.sel + 1 + k) % N).find((k) => s.cells[k] === null);
      if (next !== undefined) s.sel = next;
    } else if (move.type === 'clear') {
      if (s.sel < 0 || given(s.sel) || s.cells[s.sel] === null) return { error: 'empty', message: false };
      s.cells[s.sel] = null;
      s.marks[s.sel] = null;
    } else if (move.type === 'check') {
      if (s.cells.includes(null)) return { error: 'incomplete', message: 'Fill every cell first' };
      // nothing changed since the last check: don't spend one
      if (s.checks.length && s.marks.every((m, i) => given(i) || m !== null)) return { error: 'unchanged', message: 'Change a number first: this grid was already checked' };
      const fb = s.cells.map((d, i) => (d === sol[i] ? 2 : 0));
      s.checks.push(fb);
      s.marks = fb.map((x, i) => (given(i) ? null : x));
      const left = CHECKS - s.checks.length;
      if (!wonCheck(fb) && left > 0) return { state: s, message: `${fb.filter((x) => x === 2).length}/${N} right · ${left} check${left > 1 ? 's' : ''} left` };
    } else return { error: 'unknown move' };
    return { state: s };
  },

  status(state) {
    if (wonCheck(state.checks[state.checks.length - 1])) return 'won';
    return state.checks.length >= CHECKS ? 'lost' : 'playing';
  },
  attempts: (state) => state.checks.length,
  scoreInfo: (state, p) => ({ skill: (CHECKS - state.checks.length) / (CHECKS - 1), targetSec: sizeOf(p) === 4 ? 300 : 90 }),
  // numbers can be typed one after another (20 keys a second is past any typist), and each new check needs a look at the marks
  minSeconds: (state, p) => 0.05 * (state.cells.length - p.givens.length) + 0.4 * (state.checks.length - 1),
  shareSummary(state, p, x) {
    const won = this.status(state) === 'won';
    return `${won ? state.checks.length : 'X'}/${CHECKS}${won && x?.time ? ` · ⏱️${x.time}` : ''}`;
  },
  // 3x3: one square per cell. 4x4: one square per row of the grid (🟩 all right, 🟨 some, ⬛ none), to stay short.
  shareRows: (state) =>
    state.checks.map((fb) => {
      if (fb.length === 9) return fb.map((v) => (v === 2 ? '🟩' : '⬛')).join('');
      const n = Math.round(Math.sqrt(fb.length));
      return [...Array(n)].map((_, r) => {
        const row = fb.slice(r * n, r * n + n).filter((v) => v === 2).length;
        return row === n ? '🟩' : row ? '🟨' : '⬛';
      }).join('');
    }),
  winMessage: (state) => ['Flawless!', 'Nicely added!', 'Got there!'][state.checks.length - 1],
  loseMessage: (state, p) => {
    const sol = solOf(p);
    const n = sizeOf(p);
    return `The square was ${[...Array(n)].map((_, r) => sol.slice(r * n, r * n + n).join(n === 3 ? '' : ' ')).join(' / ')}`;
  },

  /** Walkthrough: clear what's wrong, then fill the square the totals pin down next, and check at the end. */
  walk(state, p) {
    const n = sizeOf(p);
    const N = n * n;
    const sol = solOf(p);
    const at = (i) => `Row ${Math.floor(i / n) + 1}, column ${(i % n) + 1}`;
    const cells = state.cells;
    const wrong = cells.findIndex((d, i) => d !== null && d !== sol[i]);
    if (wrong >= 0) return { cells: [wrong], text: `${at(wrong)} can't be ${cells[wrong]}: with it there, the totals can't all come out right. Clear it.`, moves: [{ type: 'select', i: wrong }, { type: 'clear' }] };
    const empty = cells.flatMap((d, i) => (d === null ? [i] : []));
    if (!empty.length) return { cells: [], text: 'Every row and column adds up. Press Check.', moves: [{ type: 'check' }] };
    const put = (i, text) => ({ cells: [i], text, moves: [{ type: 'select', i }, { type: 'put', d: sol[i] }] });
    const { rows, cols } = sums(p);
    const lines = [
      ...rows.map((sum, r) => ({ name: `row ${r + 1}`, sum, cells: [...Array(n)].map((_, c) => r * n + c) })),
      ...cols.map((sum, c) => ({ name: `column ${c + 1}`, sum, cells: [...Array(n)].map((_, r) => r * n + c) })),
    ];
    const cap = (s) => s[0].toUpperCase() + s.slice(1);
    const list = (a) => (a.length < 2 ? String(a[0]) : `${a.slice(0, -1).join(', ')} or ${a[a.length - 1]}`);
    for (const l of lines) {
      const gap = l.cells.filter((i) => cells[i] === null);
      if (gap.length !== 1) continue;
      const have = l.cells.reduce((a, i) => a + (cells[i] || 0), 0);
      return put(gap[0], `${cap(l.name)} adds up to ${l.sum} and already has ${have}, so its last number is ${l.sum} − ${have} = ${sol[gap[0]]}.`);
    }
    // what each empty square can hold: numbers not used yet, kept only if the rest of the line can still reach its total
    const unused = [...Array(N)].map((_, k) => k + 1).filter((d) => !cells.includes(d));
    const can = cells.map((d) => new Set(d === null ? unused : [d]));
    const fit = (l) => {
      const keep = l.cells.map(() => new Set());
      const pick = [];
      (function go(k, s) {
        if (k === n) return void (s === l.sum && pick.forEach((d, j) => keep[j].add(d)));
        for (const d of can[l.cells[k]]) if (!pick.includes(d) && s + d <= l.sum) pick.push(d), go(k + 1, s + d), pick.pop();
      })(0, 0);
      return keep;
    };
    for (let round = 0; round < 12; round++) {
      const by = new Map(empty.map((i) => [i, []]));
      let changed = false;
      const before = can.map((s) => s.size);
      const kept = lines.map((l) => [l, fit(l)]);
      for (const [l, keep] of kept)
        l.cells.forEach((i, j) => {
          if (cells[i] !== null) return;
          by.get(i).push([l, [...keep[j]].sort((a, b) => a - b)]);
          can[i] = new Set([...can[i]].filter((d) => keep[j].has(d)));
        });
      for (const i of empty) changed ||= can[i].size !== before[i];
      const one = empty.find((i) => can[i].size === 1);
      if (one !== undefined) {
        const said = by.get(one).map(([l, ds]) => `${l.name} (total ${l.sum}) ${ds.length > 6 ? `allows ${ds.length} numbers` : `allows ${list(ds)}`}`);
        return put(one, `${at(one)}: with the numbers still unused, ${said.join(', and ')}${round ? ', once the lines crossing them are counted' : ''}. Only ${sol[one]} fits both.`);
      }
      for (const d of unused) {
        const homes = empty.filter((i) => can[i].has(d));
        if (homes.length === 1) return put(homes[0], `${d} still has to go somewhere, and ${at(homes[0]).toLowerCase()} is the only square where both totals can work with it.`);
      }
      if (!changed) break;
    }
    const i = [...empty].sort((a, b) => can[a].size - can[b].size)[0];
    const no = [...can[i]].filter((d) => d !== sol[i]).sort((a, b) => a - b);
    return put(i, `${at(i)} is the tightest square: ${list([...can[i]].sort((a, b) => a - b))}. Try each one and follow the totals: ${no.length > 1 ? `${list(no).replace(' or ', ' and ')} all break` : `${no[0]} breaks`} a total before the square is full, so it's ${sol[i]}.`);
  },

  solve(p) {
    const f = fillings(p);
    if (f.length !== 1) return { solved: false, moves: [] };
    const ans = f[0].split(',').map(Number);
    const moves = [];
    for (let i = 0; i < ans.length; i++) if (!p.givens.includes(i)) moves.push({ type: 'select', i }, { type: 'put', d: ans[i] });
    moves.push({ type: 'check' });
    return { solved: true, tries: 1, moves };
  },

  render(root, { state, puzzle, status, dispatch, date, grid: gridKeys }) {
    const n = sizeOf(puzzle);
    const N = n * n;
    const { rows, cols } = sums(puzzle);
    const off = status !== 'playing';
    const prev = seen && seen.date === date ? seen : null;
    const checked = prev && state.checks.length > prev.checks;
    seen = { date, cells: [...state.cells], checks: state.checks.length };
    const cur = (list) => (list.includes(null) ? null : list.reduce((a, b) => a + b, 0));
    let grid = '';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const i = r * n + c;
        const g = puzzle.givens.includes(i);
        const m = state.marks[i];
        const anim = checked && !g ? 'flip' : prev && !checked && prev.cells[i] !== state.cells[i] && state.cells[i] !== null ? 'pop' : '';
        const cls = [g ? 'given' : '', i === state.sel && !off ? 'sel' : '', m === 2 ? 'good' : m === 0 ? 'bad' : '', anim].join(' ');
        const delay = anim === 'flip' ? ` style="animation-delay:${i * 60}ms"` : '';
        grid += `<button class="ss-cell ${cls}" data-i="${i}" aria-label="Row ${r + 1}, column ${c + 1}: ${state.cells[i] ?? 'empty'}${g ? ', given' : ''}${m === 2 ? ', right' : m === 0 ? ', wrong' : ''}${i === state.sel ? ', selected' : ''}" ${off ? 'disabled' : ''}${delay}>${state.cells[i] ?? ''}</button>`;
      }
      const now = cur([...Array(n)].map((_, c) => state.cells[r * n + c]));
      grid += `<div class="ss-sum ${now === null ? '' : now === rows[r] ? 'ok' : 'off'}">${rows[r]}</div>`;
    }
    for (let c = 0; c < n; c++) {
      const now = cur([...Array(n)].map((_, r) => state.cells[r * n + c]));
      grid += `<div class="ss-sum ${now === null ? '' : now === cols[c] ? 'ok' : 'off'}">${cols[c]}</div>`;
    }
    const pad = [...Array(N)]
      .map((_, k) => k + 1)
      .map((d) => `<button class="ss-key ${state.cells.includes(d) ? 'used' : ''}" data-d="${d}" aria-label="${d}${state.cells.includes(d) ? ', placed: tap to move it here' : ''}" ${off ? 'disabled' : ''}>${d}</button>`)
      .join('');
    const left = CHECKS - state.checks.length;
    const cell = n === 3 ? 'min(74px,19vw)' : 'min(62px,16vw)';
    root.innerHTML = `<style>
      .ss-grid{display:grid;grid-template-columns:repeat(${n},${cell}) 44px;gap:8px;align-items:center;justify-items:center;margin:6px 0 18px;perspective:600px}
      .ss-cell{width:${cell};height:${cell};border-radius:18px;border:2px solid var(--line);background:var(--card);font-size:${n === 3 ? '2.1rem' : '1.6rem'};font-weight:700;box-shadow:0 4px 0 var(--line)}
      .ss-cell.given{background:transparent;border-style:dashed;color:var(--muted);box-shadow:none}
      .ss-cell.sel{border-color:var(--accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 40%,transparent),0 4px 0 var(--line)}
      .ss-cell.good{background:var(--good);border-color:var(--good);color:#fff;box-shadow:0 4px 0 color-mix(in srgb,var(--good) 60%,#000)}
      .ss-cell.bad{border-color:var(--bad);color:var(--bad)}
      .ss-cell.pop{animation:pf-pop .2s ease}
      .ss-cell.flip{animation:pf-flip .45s ease both}
      .ss-sum{font-weight:700;color:var(--muted);font-size:1.2rem;min-width:40px;height:32px;display:grid;place-items:center;border-radius:10px;transition:all .2s}
      .ss-sum.ok{color:#fff;background:var(--good)}.ss-sum.off{color:var(--bad)}
      .ss-pad{display:grid;grid-template-columns:repeat(${n === 3 ? 9 : 8},1fr);gap:5px;width:100%;max-width:420px}
      .ss-key{height:${n === 3 ? 54 : 46}px;border-radius:12px;border:2px solid var(--line);background:var(--card);font-size:1.3rem;font-weight:700;box-shadow:0 4px 0 var(--line)}
      .ss-key:not(:disabled):active{transform:translateY(3px)!important;box-shadow:0 1px 0 var(--line)}
      .ss-key.used{background:transparent;border-style:dashed;box-shadow:none;color:var(--muted)}
      .ss-actions{display:flex;gap:8px;width:100%;max-width:420px;margin-top:10px}
      .ss-actions button{flex:1;height:52px;border-radius:14px;border:0;background:var(--card-2);font-weight:700;font-size:1.05rem;box-shadow:inset 0 0 0 2px var(--line),0 4px 0 var(--line)}
      .ss-actions .check{background:var(--accent);color:#fff;box-shadow:0 4px 0 color-mix(in srgb,var(--accent) 60%,#000)}
      .ss-actions button:not(:disabled):active{transform:translateY(3px)!important}
      button:disabled{cursor:default}
      .ss-key:disabled,.ss-actions button:disabled{opacity:.45}
    </style>
    <div class="ss-grid">${grid}</div>
    <div class="ss-pad">${pad}</div>
    <div class="ss-actions"><button data-act="clear" ${off ? 'disabled' : ''}>⌫ Clear</button>
      <button class="check" data-act="check" ${off ? 'disabled' : ''}>Check (${left} left)</button></div>`;
    root.onclick = (e) => {
      const t = e.target.closest('[data-i],[data-d],[data-act]');
      if (!t) return;
      if (t.dataset.i) dispatch({ type: 'select', i: Number(t.dataset.i) });
      else if (t.dataset.d) dispatch({ type: 'put', d: Number(t.dataset.d) });
      else dispatch({ type: t.dataset.act });
    };
    gridKeys?.(root, { cols: n }); // keyboard: one Tab stop, arrows move between cells, focus stays after a press
  },

  /** Make-your-own: shuffle up a square; the fewest givens that keep one answer are picked for you. Browser only. */
  maker(root, { submit }) {
    const make = () => {
      const d = [1, 2, 3, 4, 5, 6, 7, 8, 9];
      for (let i = d.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [d[i], d[j]] = [d[j], d[i]];
      }
      const p = { solution: d.join(''), givens: [] };
      const order = [0, 1, 2, 3, 4, 5, 6, 7, 8].sort(() => Math.random() - 0.5);
      while (fillings(p).length !== 1) p.givens.push(order[p.givens.length]);
      p.givens.sort((a, b) => a - b);
      return p;
    };
    let p = make();
    const draw = () => {
      const { rows, cols } = sums(p);
      let g = '';
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const i = r * 3 + c;
          g += `<div class="sm-c ${p.givens.includes(i) ? 'given' : ''}">${p.solution[i]}</div>`;
        }
        g += `<div class="sm-s">${rows[r]}</div>`;
      }
      g += cols.map((x) => `<div class="sm-s">${x}</div>`).join('');
      root.innerHTML = `<style>
        .sm-grid{display:grid;grid-template-columns:repeat(3,56px) 40px;gap:6px;justify-content:center;align-items:center;justify-items:center;margin:8px 0}
        .sm-c{width:56px;height:56px;border-radius:14px;display:grid;place-items:center;font-weight:700;font-size:1.5rem;background:var(--card-2);color:var(--muted)}
        .sm-c.given{background:var(--accent);color:#fff}.sm-s{font-weight:700;color:var(--muted)}
        .sm-info{text-align:center;color:var(--muted);font-size:.92rem}</style>
        <p class="sm-info">Your friend sees only the coloured cells and the totals.</p>
        <div class="sm-grid">${g}</div>
        <p style="text-align:center"><button class="pf-btn ghost" id="sm-new">🔀 Shuffle a new one</button></p>`;
      root.querySelector('#sm-new').onclick = () => ((p = make()), draw(), submit(p));
    };
    draw();
    submit(p);
  },

  onKey(e, { state, puzzle, dispatch }) {
    const n = sizeOf(puzzle);
    const N = n * n;
    const moveSel = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -n, ArrowDown: n }[e.key];
    if (moveSel) {
      e.preventDefault();
      return dispatch({ type: 'select', i: (state.sel + moveSel + N) % N });
    }
    if (e.key >= '0' && e.key <= '9') {
      const d = Number(e.key);
      // 4x4: "1" then a digit within a moment makes 10-16.
      if (n === 4 && typed.d === 1 && Date.now() - typed.at < 900 && 10 + d <= N) {
        const cell = typed.cell;
        typed = { d: 0, at: 0 };
        dispatch({ type: 'select', i: cell });
        return dispatch({ type: 'put', d: 10 + d }); // replaces the 1 typed a moment ago
      }
      typed = { d, at: Date.now(), cell: state.sel };
      if (d >= 1) dispatch({ type: 'put', d });
    } else if (e.key === 'Backspace' || e.key === 'Delete') dispatch({ type: 'clear' });
    else if (e.key === 'Enter') {
      e.preventDefault();
      dispatch({ type: 'check' });
    }
  },
};
