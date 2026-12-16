// Puzzle Duet: a two-player daily. Fill a 3x3 square with 1-9 once each so every row and column hits its total.
// The catch: one player sees only the ROW totals, the other only the COLUMN totals. Solve it together over chat.
// Each player fills the square on their own phone; you both win when it checks out.

const SIZE = 3;
const CHECKS = 3;
const idx = (r, c) => r * SIZE + c;
let seen = null; // last render, so only changed cells animate (browser only)

export function sums(sol) {
  const d = sol.split('').map(Number);
  const rows = [0, 1, 2].map((r) => d[idx(r, 0)] + d[idx(r, 1)] + d[idx(r, 2)]);
  const cols = [0, 1, 2].map((c) => d[idx(0, c)] + d[idx(1, c)] + d[idx(2, c)]);
  return { rows, cols };
}

/** All fillings consistent with BOTH halves of the totals and the givens (stops after `limit`). */
export function fillings(p, limit = 2) {
  const { rows, cols } = sums(p.solution);
  const cells = Array(9).fill(0);
  for (const g of p.givens) cells[g] = Number(p.solution[g]);
  const used = new Set(p.givens.map((g) => Number(p.solution[g])));
  const out = [];
  (function go(i) {
    if (out.length >= limit) return;
    if (i === 9) return void out.push(cells.join(''));
    const r = Math.floor(i / SIZE);
    const c = i % SIZE;
    const fixed = p.givens.includes(i);
    for (let d = fixed ? cells[i] : 1; d <= (fixed ? cells[i] : 9); d++) {
      if (!fixed && used.has(d)) continue;
      cells[i] = d;
      const rowOk = c < 2 ? cells[idx(r, 0)] + (c ? cells[idx(r, 1)] : 0) < rows[r] : cells[idx(r, 0)] + cells[idx(r, 1)] + d === rows[r];
      const colOk = r < 2 || cells[idx(0, c)] + cells[idx(1, c)] + d === cols[c];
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
const ROLE = { rows: { name: 'Rows', icon: '➡️', other: 'cols' }, cols: { name: 'Columns', icon: '⬇️', other: 'rows' } };

export default {
  id: 'duet',
  title: 'Puzzle Duet',
  icon: '🤝',
  accent: '#7c5cff',
  together: true,
  tagline: 'Two players, one puzzle. You each see half the clues. A new duet every day.',
  maxAttempts: CHECKS,
  statsTitle: 'Checks used',
  showTimer: true,
  howToPlay: `
    <p>A puzzle for <b>two</b>. Fill the square with <b>1 to 9</b>, each used once.</p>
    <p>One of you sees the <b>row</b> totals ➡️, the other sees the <b>column</b> totals ⬇️. Neither of you can solve it alone.</p>
    <p>Pick a side, send your partner the other half, and talk it through on WhatsApp. Then each fill in your square and press <b>Check</b>. You have <b>${CHECKS} checks</b>.</p>`,
  seoTitle: "Puzzle Duet: Free Daily Two-Player Puzzle",
  seoDescription: "A free daily puzzle for two. One of you sees the row totals, the other the column totals. Talk it through over chat and solve it together.",
  // Shown under the game as plain page text (search engines read it); keep it spoiler-free.
  about: `
    <h3>A co-op puzzle for two players</h3>
    <p>Puzzle Duet is a daily number puzzle you solve together. You both fill the same 3x3 square with 1 to 9, but one of you can
    only see the row totals and the other only the column totals. Neither half is enough on its own, so you have to talk it through,
    over WhatsApp, text or at the same table.</p>
    <h3>How to play with a friend</h3>
    <p>Pick a side, send your partner the link, and share what you know. Each of you fills in your own square and gets three
    checks. It's a good one to play with a partner, a parent or a friend in another city.</p>`,

  validatePuzzle(p) {
    if (typeof p.solution !== 'string' || !/^[1-9]{9}$/.test(p.solution) || new Set(p.solution).size !== 9) return 'solution must use 1-9 once each';
    if (!Array.isArray(p.givens) || p.givens.some((g) => !(g >= 0 && g < 9))) return 'givens must be cell indexes 0-8';
    const f = fillings(p);
    if (f.length !== 1) return `has ${f.length} solutions, needs exactly 1`;
    return null;
  },

  init(p) {
    const cells = Array(9).fill(null);
    for (const g of p.givens) cells[g] = Number(p.solution[g]);
    return { role: null, cells, checks: [], marks: Array(9).fill(null), sel: cells.findIndex((x) => x === null) };
  },

  // Moves: {type:'role', role:'rows'|'cols'} | {type:'select', i} | {type:'put', d} | {type:'clear'} | {type:'check'}
  applyMove(state, move, p) {
    const s = { role: state.role, cells: [...state.cells], checks: [...state.checks], marks: [...state.marks], sel: state.sel };
    const given = (i) => p.givens.includes(i);
    if (move.type === 'role') {
      if (!ROLE[move.role]) return { error: 'bad role' };
      s.role = move.role;
      return { state: s };
    }
    if (!s.role) return { error: 'pick a side', message: 'Pick Rows or Columns first' };
    if (move.type === 'select') {
      if (!(move.i >= 0 && move.i < 9)) return { error: 'bad cell' };
      s.sel = move.i;
    } else if (move.type === 'put') {
      if (s.sel < 0 || given(s.sel)) return { error: 'given', message: false };
      if (!(move.d >= 1 && move.d <= 9)) return { error: 'bad digit' };
      const other = s.cells.indexOf(move.d);
      if (other >= 0 && given(other)) return { error: 'used', message: `${move.d} is a given` };
      if (other >= 0) (s.cells[other] = null), (s.marks[other] = null);
      s.cells[s.sel] = move.d;
      s.marks[s.sel] = null;
      const next = [...Array(9).keys()].map((k) => (s.sel + 1 + k) % 9).find((k) => s.cells[k] === null);
      if (next !== undefined) s.sel = next;
    } else if (move.type === 'clear') {
      if (s.sel < 0 || given(s.sel) || s.cells[s.sel] === null) return { error: 'empty', message: false };
      s.cells[s.sel] = null;
      s.marks[s.sel] = null;
    } else if (move.type === 'check') {
      if (s.cells.includes(null)) return { error: 'incomplete', message: 'Fill every cell first' };
      const fb = s.cells.map((d, i) => (String(d) === p.solution[i] ? 2 : 0));
      s.checks.push(fb);
      s.marks = fb.map((x, i) => (given(i) ? null : x));
      const left = CHECKS - s.checks.length;
      if (!wonCheck(fb) && left > 0) return { state: s, message: `${fb.filter((x) => x === 2).length}/9 right · ${left} check${left > 1 ? 's' : ''} left` };
    } else return { error: 'unknown move' };
    return { state: s };
  },

  status(state) {
    if (wonCheck(state.checks[state.checks.length - 1])) return 'won';
    return state.checks.length >= CHECKS ? 'lost' : 'playing';
  },
  attempts: (state) => state.checks.length,
  scoreInfo: (state) => ({ skill: (CHECKS - state.checks.length) / (CHECKS - 1), targetSec: 240 }),
  shareSummary(state, p, x) {
    const won = this.status(state) === 'won';
    return `${won ? state.checks.length : 'X'}/${CHECKS}${state.role ? ` as ${ROLE[state.role].name}` : ''}${won && x?.time ? ` · ⏱️${x.time}` : ''}`;
  },
  shareRows: (state) => state.checks.map((fb) => fb.map((v) => (v === 2 ? '🟩' : '⬛')).join('')),
  winMessage: (state) => ['Perfect teamwork!', 'Great duet!', 'Got there together!'][state.checks.length - 1],
  loseMessage: (state, p) => `The square was ${p.solution.slice(0, 3)} / ${p.solution.slice(3, 6)} / ${p.solution.slice(6)}`,

  solve(p) {
    const f = fillings(p);
    if (f.length !== 1) return { solved: false, moves: [] };
    const moves = [{ type: 'role', role: 'rows' }];
    for (let i = 0; i < 9; i++) if (!p.givens.includes(i)) moves.push({ type: 'select', i }, { type: 'put', d: Number(f[0][i]) });
    moves.push({ type: 'check' });
    return { solved: true, tries: 1, moves };
  },

  render(root, { state, puzzle, status, dispatch, date, toast, grid: gridKeys }) {
    const style = `<style>
      .du-pick{text-align:center}.du-pick p{color:var(--muted);line-height:1.5}
      .du-roles{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:14px 0}
      .du-role{border:0;border-radius:18px;padding:18px 10px;background:var(--card);box-shadow:inset 0 0 0 2px var(--line),0 5px 0 var(--line);font-weight:700;font-size:1.1rem}
      .du-role span{display:block;font-size:2rem}.du-role small{display:block;color:var(--muted);font-weight:500;font-size:.8rem;margin-top:4px}
      .du-role.sug{box-shadow:inset 0 0 0 3px var(--accent),0 5px 0 var(--line)}
      .du-bar{display:flex;gap:8px;align-items:center;justify-content:center;flex-wrap:wrap;margin:0 0 10px;font-size:.92rem;color:var(--muted)}
      .du-bar b{color:var(--fg)}
      .du-invite{border:0;border-radius:999px;padding:7px 14px;background:var(--accent);color:#fff;font-weight:700;box-shadow:0 3px 0 color-mix(in srgb,var(--accent) 60%,#000)}
      .ss-grid{display:grid;grid-template-columns:repeat(3,74px) 44px;gap:8px;align-items:center;justify-items:center;margin:6px 0 18px;perspective:600px}
      .ss-cell{width:74px;height:74px;border-radius:18px;border:2px solid var(--line);background:var(--card);font-size:2.1rem;font-weight:700;box-shadow:0 4px 0 var(--line)}
      .ss-cell.given{background:transparent;border-style:dashed;color:var(--muted);box-shadow:none}
      .ss-cell.sel{border-color:var(--accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 40%,transparent),0 4px 0 var(--line)}
      .ss-cell.good{background:var(--good);border-color:var(--good);color:#fff}
      .ss-cell.bad{border-color:var(--bad);color:var(--bad)}
      .ss-cell.pop{animation:pf-pop .2s ease}.ss-cell.flip{animation:pf-flip .45s ease both}
      .ss-sum{font-weight:700;color:var(--muted);font-size:1.2rem;min-width:40px;height:32px;display:grid;place-items:center;border-radius:10px}
      .ss-sum.mine{color:var(--fg);background:color-mix(in srgb,var(--accent) 20%,transparent)}
      .ss-sum.ok{color:#fff;background:var(--good)}.ss-sum.off{color:var(--bad)}
      .ss-sum.hidden{color:var(--muted);opacity:.6}
      .ss-pad{display:grid;grid-template-columns:repeat(9,1fr);gap:5px;width:100%;max-width:420px}
      .ss-key{height:54px;border-radius:12px;border:2px solid var(--line);background:var(--card);font-size:1.35rem;font-weight:700;box-shadow:0 4px 0 var(--line)}
      .ss-key.used{opacity:.4}
      .ss-actions{display:flex;gap:8px;width:100%;max-width:420px;margin-top:10px}
      .ss-actions button{flex:1;height:52px;border-radius:14px;border:0;background:var(--card-2);font-weight:700;font-size:1.05rem;box-shadow:inset 0 0 0 2px var(--line),0 4px 0 var(--line)}
      .ss-actions .check{background:var(--accent);color:#fff;box-shadow:0 4px 0 color-mix(in srgb,var(--accent) 60%,#000)}
      button:disabled{cursor:default}.ss-key:disabled,.ss-actions button:disabled{opacity:.45}
      @media (max-width:360px){.ss-grid{grid-template-columns:repeat(3,64px) 40px}.ss-cell{width:64px;height:64px}}
    </style>`;
    const invite = async (role) => {
      const url = `${location.origin}${location.pathname}?role=${role}`;
      const text = `Be my Puzzle Duet partner today 🤝 You get the ${ROLE[role].name.toLowerCase()} clues, I've got the rest. Let's solve it together 👉 ${url}`;
      if (matchMedia('(pointer: coarse)').matches && navigator.share) {
        try {
          return await navigator.share({ text });
        } catch (e) {
          if (e?.name === 'AbortError') return;
        }
      }
      try {
        await navigator.clipboard.writeText(text);
        toast('Invite copied! Send it to your partner');
      } catch {}
    };

    if (!state.role) {
      const sug = new URLSearchParams(location.search).get('role');
      const s = ROLE[sug] ? sug : null;
      root.innerHTML = `${style}<div class="du-pick">
        ${s ? `<p><b>Your partner invited you!</b> They took ${ROLE[ROLE[s].other].name.toLowerCase()}, so you're on <b>${ROLE[s].name}</b>.</p>` : `<p>Each of you sees <b>half</b> the clues. Pick your side, then send your partner the other half.</p>`}
        <div class="du-roles">${['rows', 'cols']
          .map((r) => `<button class="du-role ${s === r ? 'sug' : ''}" data-role="${r}"><span>${ROLE[r].icon}</span>${ROLE[r].name}<small>You see the ${ROLE[r].name.toLowerCase()} totals</small></button>`)
          .join('')}</div></div>`;
      root.onclick = (e) => {
        const b = e.target.closest('[data-role]');
        if (b) dispatch({ type: 'role', role: b.dataset.role });
      };
      return;
    }

    const { rows, cols } = sums(puzzle.solution);
    const off = status !== 'playing';
    const prev = seen && seen.date === date ? seen : null;
    const checked = prev && state.checks.length > prev.checks;
    seen = { date, cells: [...state.cells], checks: state.checks.length };
    const mineRows = state.role === 'rows';
    const cur = (list) => (list.includes(null) ? null : list.reduce((a, b) => a + b, 0));
    const sumCell = (target, now, mine) =>
      !mine && !off ? `<div class="ss-sum hidden">?</div>` : `<div class="ss-sum ${mine ? 'mine' : ''} ${now === null ? '' : now === target ? 'ok' : 'off'}">${target}</div>`;
    let grid = '';
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const i = idx(r, c);
        const g = puzzle.givens.includes(i);
        const m = state.marks[i];
        const anim = checked && !g ? 'flip' : prev && !checked && prev.cells[i] !== state.cells[i] && state.cells[i] !== null ? 'pop' : '';
        const cls = [g ? 'given' : '', i === state.sel && !off ? 'sel' : '', m === 2 ? 'good' : m === 0 ? 'bad' : '', anim].join(' ');
        grid += `<button class="ss-cell ${cls}" data-i="${i}" aria-label="Row ${r + 1}, column ${c + 1}: ${state.cells[i] ?? 'empty'}${g ? ', given' : ''}${m === 2 ? ', right' : m === 0 ? ', wrong' : ''}${i === state.sel ? ', selected' : ''}" ${off ? 'disabled' : ''}${anim === 'flip' ? ` style="animation-delay:${i * 80}ms"` : ''}>${state.cells[i] ?? ''}</button>`;
      }
      grid += sumCell(rows[r], cur([0, 1, 2].map((c) => state.cells[idx(r, c)])), mineRows);
    }
    for (let c = 0; c < SIZE; c++) grid += sumCell(cols[c], cur([0, 1, 2].map((r) => state.cells[idx(r, c)])), !mineRows);
    const pad = [1, 2, 3, 4, 5, 6, 7, 8, 9]
      .map((d) => `<button class="ss-key ${state.cells.includes(d) ? 'used' : ''}" data-d="${d}" ${off ? 'disabled' : ''}>${d}</button>`)
      .join('');
    const left = CHECKS - state.checks.length;
    root.innerHTML = `${style}
      <div class="du-bar">You're <b>${ROLE[state.role].icon} ${ROLE[state.role].name}</b>${off ? '' : ` · <button class="du-invite" data-invite>📨 Invite partner</button>`}</div>
      <div class="ss-grid">${grid}</div>
      <div class="ss-pad">${pad}</div>
      <div class="ss-actions"><button data-act="clear" ${off ? 'disabled' : ''}>⌫ Clear</button>
        <button class="check" data-act="check" ${off ? 'disabled' : ''}>Check (${left} left)</button></div>`;
    root.onclick = (e) => {
      if (e.target.closest('[data-invite]')) return invite(ROLE[state.role].other);
      const t = e.target.closest('[data-i],[data-d],[data-act]');
      if (!t) return;
      if (t.dataset.i) dispatch({ type: 'select', i: Number(t.dataset.i) });
      else if (t.dataset.d) dispatch({ type: 'put', d: Number(t.dataset.d) });
      else dispatch({ type: t.dataset.act });
    };
    gridKeys?.(root, { cols: 3 }); // keyboard: one Tab stop, arrows move between cells, focus stays after a press
  },

  onKey(e, { state, dispatch }) {
    if (!state.role) return;
    const moveSel = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[e.key];
    if (moveSel) {
      e.preventDefault();
      return dispatch({ type: 'select', i: (state.sel + moveSel + 9) % 9 });
    }
    if (e.key >= '1' && e.key <= '9') dispatch({ type: 'put', d: Number(e.key) });
    else if (e.key === 'Backspace' || e.key === 'Delete') dispatch({ type: 'clear' });
    else if (e.key === 'Enter') {
      e.preventDefault();
      dispatch({ type: 'check' });
    }
  },
};
