// Fruit Code: crack today's secret row of fruits in 6 tries.
// Puzzles can set len (4 or 5 fruits), colors (how many kinds, 6 or 7) and repeats (can a fruit appear twice?).
// Old puzzles have only `code`: 4 fruits, 6 kinds, repeats allowed.
// Pure logic first (used by the engine AND the test runner in Node), rendering last.

// What the board looked like at the last render, so only new tiles animate (browser only).
let seen = null;

const FRUITS = ['🍎', '🍋', '🍇', '🍊', '🍉', '🍒', '🥝'];
const TRIES = 6;
const lenOf = (p) => p?.len || 4;
const kindsOf = (p) => p?.colors || 6;
const repeatsOf = (p) => p?.repeats !== false;
const SQUARE = ['⬛', '🟨', '🟩'];

/** 2 = right fruit right spot, 1 = in the code elsewhere, 0 = not (more) in the code. */
export function score(guess, code) {
  const res = Array(code.length).fill(0);
  const left = {};
  code.forEach((c, i) => {
    if (guess[i] === c) res[i] = 2;
    else left[c] = (left[c] || 0) + 1;
  });
  guess.forEach((g, i) => {
    if (res[i] !== 2 && left[g] > 0) {
      res[i] = 1;
      left[g]--;
    }
  });
  return res;
}

const solvedRow = (fb) => fb.every((x) => x === 2);

export function allCodes(p) {
  const out = [];
  const n = kindsOf(p);
  const len = lenOf(p);
  for (let i = 0; i < n ** len; i++) {
    const c = [];
    for (let k = 0, v = i; k < len; k++, v = Math.floor(v / n)) c.unshift(v % n);
    if (repeatsOf(p) || new Set(c).size === len) out.push(c);
  }
  return out;
}

export default {
  id: 'fruit-code',
  title: 'Fruit Code',
  icon: '🍉',
  accent: '#ff5c8a',
  level: 'medium',
  tagline: 'Crack the secret row of fruits in six tries. Tougher codes later in the week.',
  maxAttempts: TRIES,
  howToPlay: `
    <p>Guess the secret row of fruits in <b>6 tries</b>. Most days it's 4 fruits; on hard days it's 5, from 7 kinds.
    Today's rules (length, kinds, repeats) show above the board.</p>
    <p>After each guess every tile changes colour:</p>
    <p>🟩 right fruit, right spot<br>🟨 in the code, but a different spot<br>⬛ not in the code (or no more of it)</p>
    <p>Tap fruits to fill a row, then <b>Enter</b>. On a keyboard, use the number keys, Backspace and Enter.</p>`,
  seoTitle: "Fruit Code: Free Daily Code-Breaking Puzzle in 6 Tries",
  seoDescription: "Crack the secret row of fruits in six tries. A free daily logic puzzle with colour clues after every guess. No words, no signup, a new code every day.",
  // Shown under the game as plain page text (search engines read it); keep it spoiler-free.
  about: `
    <h3>A daily logic puzzle you can play in any language</h3>
    <p>Fruit Code is a code-breaking game with no words to know, just fruits and colour clues. Every guess tells you which fruits
    are in the right spot, which are in the code but somewhere else, and which aren't in it at all. Use those clues to narrow it down
    and crack the code before your six tries run out.</p>
    <h3>Easy on Monday, expert on Sunday</h3>
    <p>Monday and Tuesday codes are 4 fruits from 6 kinds with no repeats. Midweek, a fruit can appear twice. On Friday and Saturday
    the code grows to 5 fruits from 7 kinds, and Sunday's expert code allows repeats too.</p>
    <h3>Tips</h3>
    <ul><li>Start with fruits you haven't tried yet to rule out as many as you can.</li>
    <li>A 🟨 tells you the fruit is in the code, and also one place where it isn't.</li>
    <li>On days with repeats, don't rule a fruit out just because it already scored once.</li></ul>
    <p>Everyone gets the same code each day, so share your emoji grid (it never gives the answer away) and see who cracked it in fewer tries.</p>`,

  validatePuzzle(p) {
    if (![4, 5].includes(lenOf(p))) return 'len must be 4 or 5';
    if (![6, 7].includes(kindsOf(p))) return 'colors must be 6 or 7';
    if (!Array.isArray(p.code) || p.code.length !== lenOf(p)) return `code must be ${lenOf(p)} items`;
    if (!p.code.every((x) => Number.isInteger(x) && x >= 0 && x < kindsOf(p))) return `code items must be 0..${kindsOf(p) - 1}`;
    if (!repeatsOf(p) && new Set(p.code).size !== p.code.length) return 'code repeats a fruit on a no-repeats day';
    return null;
  },

  init() {
    return { guesses: [], feedback: [], current: [] };
  },

  // Moves: {type:'add', fruit:0..5} | {type:'del'} | {type:'submit'}
  applyMove(state, move, puzzle) {
    const s = { guesses: [...state.guesses], feedback: [...state.feedback], current: [...state.current] };
    if (move.type === 'add') {
      if (!(move.fruit >= 0 && move.fruit < kindsOf(puzzle))) return { error: 'bad fruit' };
      if (s.current.length >= lenOf(puzzle)) return { error: 'row full', message: false };
      s.current.push(move.fruit);
    } else if (move.type === 'del') {
      if (!s.current.length) return { error: 'row empty', message: false };
      s.current.pop();
    } else if (move.type === 'submit') {
      if (s.current.length < lenOf(puzzle)) return { error: 'short', message: `Pick ${lenOf(puzzle)} fruits` };
      s.guesses.push(s.current);
      s.feedback.push(score(s.current, puzzle.code));
      s.current = [];
    } else return { error: 'unknown move' };
    return { state: s };
  },

  status(state) {
    const last = state.feedback[state.feedback.length - 1];
    if (last && solvedRow(last)) return 'won';
    if (state.guesses.length >= TRIES) return 'lost';
    return 'playing';
  },

  attempts: (state) => state.guesses.length,
  shareSummary(state) {
    const won = this.status(state) === 'won';
    return `${won ? state.guesses.length : 'X'}/${TRIES}`;
  },
  shareRows: (state) => state.feedback.map((fb) => fb.map((x) => SQUARE[x]).join('')),
  winMessage: (state) => ['Genius!', 'Brilliant!', 'Splendid!', 'Great!', 'Nice!', 'Phew!'][state.guesses.length - 1],
  loseMessage: (state, puzzle) => `The code was ${puzzle.code.map((i) => FRUITS[i]).join('')}`,

  /**
   * Test hook: prove the puzzle can be cracked by logic alone within TRIES.
   * Minimax solver: each guess minimises the worst-case number of codes left.
   */
  scoreInfo: (state, p) => ({ skill: (TRIES - state.guesses.length) / (TRIES - 1), targetSec: lenOf(p) === 5 ? 150 : 90 }),

  solve(puzzle) {
    const codes = allCodes(puzzle);
    let cands = codes;
    const moves = [];
    for (let t = 0; t < TRIES; t++) {
      let guess;
      if (t === 0) guess = lenOf(puzzle) === 5 ? (repeatsOf(puzzle) ? [0, 0, 1, 1, 2] : [0, 1, 2, 3, 4]) : repeatsOf(puzzle) ? [0, 0, 1, 2] : [0, 1, 2, 3];
      else if (cands.length <= 2) guess = cands[0];
      else {
        let best = Infinity;
        const candSet = new Set(cands.map(String));
        for (const g of codes) {
          const buckets = {};
          let worst = 0;
          for (const c of cands) {
            const k = score(g, c).join('');
            buckets[k] = (buckets[k] || 0) + 1;
            if (buckets[k] > worst) worst = buckets[k];
            if (worst >= best) break;
          }
          if (worst < best || (worst === best && candSet.has(String(g)) && !candSet.has(String(guess)))) {
            best = worst;
            guess = g;
          }
        }
      }
      for (const f of guess) moves.push({ type: 'add', fruit: f });
      moves.push({ type: 'submit' });
      const fb = score(guess, puzzle.code);
      if (solvedRow(fb)) return { solved: true, tries: t + 1, moves };
      cands = cands.filter((c) => score(guess, c).join('') === fb.join(''));
    }
    return { solved: false, tries: TRIES, moves };
  },

  // ---------- rendering (browser only) ----------
  render(root, { state, puzzle, status, dispatch, date }) {
    const LEN = lenOf(puzzle);
    const KINDS = FRUITS.slice(0, kindsOf(puzzle));
    const fresh = !seen || seen.date !== date;
    const newRow = !fresh && state.guesses.length > seen.guesses ? state.guesses.length - 1 : -1;
    const popAt = !fresh && newRow < 0 && state.current.length > seen.current ? state.current.length - 1 : -1;
    seen = { date, guesses: state.guesses.length, current: state.current.length };
    const best = {};
    state.guesses.forEach((g, r) => g.forEach((f, i) => (best[f] = Math.max(best[f] ?? -1, state.feedback[r][i]))));
    const rows = [];
    for (let r = 0; r < TRIES; r++) {
      const g = state.guesses[r] || (r === state.guesses.length ? state.current : []);
      const fb = state.feedback[r];
      let cells = '';
      const winRow = r === newRow && fb && fb.every((x) => x === 2);
      for (let i = 0; i < LEN; i++) {
        const f = g[i];
        let cls = fb ? ['miss', 'near', 'good'][fb[i]] : f !== undefined ? 'filled' : '';
        let style = '';
        if (r === newRow) (cls += ' flip'), (style = winRow ? '' : `animation-delay:${i * 140}ms`);
        else if (r === state.guesses.length && i === popAt) cls += ' pop';
        cells += `<div class="fc-cell ${cls}" style="${style}">${f !== undefined ? FRUITS[f] : ''}</div>`;
      }
      rows.push(`<div class="fc-row ${winRow ? 'win' : ''}">${cells}</div>`);
    }
    const keys = KINDS.map((f, i) => {
      const cls = best[i] === undefined ? '' : ['miss', 'near', 'good'][best[i]];
      return `<button class="fc-key ${cls}" data-fruit="${i}" aria-label="fruit ${i + 1}">${f}</button>`;
    }).join('');
    const off = status !== 'playing' ? 'disabled' : '';
    root.innerHTML = `<style>
      .fc-rules{color:var(--muted);font-size:.85rem;margin:0 0 8px;font-weight:600}
      .fc-board{display:grid;gap:7px;margin:6px 0 18px;perspective:600px}
      .fc-row{display:grid;grid-template-columns:repeat(${LEN},min(62px,${LEN === 5 ? 15 : 17}vw));gap:7px}
      .fc-cell{height:min(62px,17vw);border:2px solid var(--line);border-radius:14px;display:flex;align-items:center;justify-content:center;font-size:2rem;background:var(--card)}
      .fc-cell.filled{border-color:var(--accent);background:color-mix(in srgb,var(--accent) 8%,var(--card))}
      .fc-cell.pop{animation:pf-pop .18s ease}
      .fc-cell.flip{animation:pf-flip .5s ease both}
      .fc-row.win .fc-cell{animation:pf-flip .5s ease both,pf-bounce .5s ease both}
      .fc-row.win .fc-cell:nth-child(1){animation-delay:0ms,700ms}.fc-row.win .fc-cell:nth-child(2){animation-delay:140ms,800ms}
      .fc-row.win .fc-cell:nth-child(3){animation-delay:280ms,900ms}.fc-row.win .fc-cell:nth-child(4){animation-delay:420ms,1000ms}
      .fc-cell.good,.fc-key.good{background:var(--good);border-color:var(--good)}
      .fc-cell.near,.fc-key.near{background:var(--near);border-color:var(--near)}
      .fc-cell.miss,.fc-key.miss{background:var(--miss);border-color:var(--miss)}
      .fc-key.miss{opacity:.6}
      .fc-keys{display:grid;grid-template-columns:repeat(${KINDS.length},1fr);gap:7px;width:100%;max-width:400px}
      .fc-key{height:58px;font-size:1.8rem;border:2px solid var(--line);border-radius:14px;background:var(--card);box-shadow:0 4px 0 var(--line)}
      .fc-key:not(:disabled):active{box-shadow:0 1px 0 var(--line);transform:translateY(3px)!important}
      .fc-actions{display:flex;gap:8px;width:100%;max-width:400px;margin-top:10px}
      .fc-actions button{flex:1;height:52px;border-radius:14px;border:0;background:var(--card-2);font-weight:700;font-size:1.05rem;box-shadow:inset 0 0 0 2px var(--line),0 4px 0 var(--line)}
      .fc-actions .enter{background:var(--accent);color:#fff;box-shadow:0 4px 0 color-mix(in srgb,var(--accent) 60%,#000)}
      .fc-actions button:not(:disabled):active{transform:translateY(3px)!important;box-shadow:0 1px 0 var(--line)}
      button:disabled{opacity:.4;cursor:default}
    </style>
    <div class="fc-rules">${LEN} fruits · ${KINDS.length} kinds · ${repeatsOf(puzzle) ? 'repeats allowed' : 'no repeats'}</div>
    <div class="fc-board">${rows.join('')}</div>
    <div class="fc-keys">${keys.replaceAll('<button ', `<button ${off} `)}</div>
    <div class="fc-actions"><button data-act="del" ${off}>⌫ Delete</button><button class="enter" data-act="submit" ${off}>Enter</button></div>`;
    root.onclick = (e) => {
      const k = e.target.closest('[data-fruit]');
      if (k) return dispatch({ type: 'add', fruit: Number(k.dataset.fruit) });
      const a = e.target.closest('[data-act]');
      if (a) dispatch({ type: a.dataset.act });
    };
  },

  /** Make-your-own: pick a secret row for a friend. Browser only. */
  maker(root, { submit }) {
    const LEN = 4;
    const code = [0, 1, 2, 3];
    const draw = () => {
      root.innerHTML = `<style>
        .fm-row{display:grid;grid-template-columns:repeat(${LEN},64px);gap:8px;justify-content:center;margin:8px 0 14px}
        .fm-slot{height:64px;border-radius:16px;border:2px solid var(--accent);background:var(--card);font-size:2.2rem}
        .fm-hint{text-align:center;color:var(--muted);font-size:.9rem}</style>
        <p class="fm-hint">Tap a slot to change its fruit. Fruits can repeat.</p>
        <div class="fm-row">${code.map((f, i) => `<button class="fm-slot" data-i="${i}">${FRUITS[f]}</button>`).join('')}</div>`;
      root.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => ((code[b.dataset.i] = (code[b.dataset.i] + 1) % 6), draw(), submit({ code: [...code] }))));
    };
    draw();
    submit({ code: [...code] });
  },

  onKey(e, { puzzle, dispatch }) {
    if (e.key >= '1' && e.key <= String(kindsOf(puzzle))) dispatch({ type: 'add', fruit: Number(e.key) - 1 });
    else if (e.key === 'Backspace') dispatch({ type: 'del' });
    else if (e.key === 'Enter') {
      e.preventDefault();
      dispatch({ type: 'submit' });
    }
  },
};
