// Fruit Code: crack today's secret row of fruits in 6 tries.
// Puzzles can set len (4 or 5 fruits), colors (how many kinds, 6 or 7) and repeats (can a fruit appear twice?).
// Old puzzles have only `code`: 4 fruits, 6 kinds, repeats allowed.
// Pure logic first (used by the engine AND the test runner in Node), rendering last.

// What the board looked like at the last render, so only new tiles animate (browser only).
let seen = null;

const FRUITS = ['🍎', '🍋', '🍇', '🍊', '🍉', '🍒', '🥝'];
const NAMES = ['apple', 'lemon', 'grapes', 'orange', 'watermelon', 'cherries', 'kiwi'];
const SAYS = [', not in the code', ', in the code but in another spot', ', right spot'];
// legend swatch in How to play: the board's own colours and marks, so colour is never the only clue
const sw = (v, m, fg = '#fff') => `<span style="display:inline-grid;place-items:center;width:1.4em;height:1.4em;border-radius:5px;background:var(--${v});color:${fg};font-weight:800;font-size:.8em;vertical-align:-.2em;margin-right:6px">${m}</span>`;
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
  accent: '#c8466b',
  level: 'easy',
  tagline: 'Crack the secret row of fruits in six tries. Tougher codes later in the week.',
  maxAttempts: TRIES,
  boardNote: (p) => `${lenOf(p)} fruits from ${kindsOf(p)} kinds`,
  howToPlay: `
    <p>Guess the secret row of fruits in <b>6 tries</b>. Each guess colours the tiles:</p>
    <p>${sw('good', '✓')}right fruit, right spot<br>${sw('near', '↔')}right fruit, wrong spot<br>${sw('miss', '✕', 'var(--fg)')}not in the code, or no more of it</p>
    <details class="pf-more"><summary>Controls and daily rules</summary>
      <p>Tap fruits to fill a row, then <b>Enter</b>. Keyboard: number keys, Backspace, Enter.</p>
      <p>Codes have 4 or 5 fruits, and some days a fruit can repeat. Today's rules show above the board.</p>
    </details>`,
  seoTitle: "Fruit Code: Free Daily Code-Breaking Puzzle in 6 Tries",
  seoDescription: "Crack the secret row of fruits in six tries. A free daily logic puzzle with colour clues after every guess. No words, no signup, a new code every day.",
  // Shown under the game as plain page text (search engines read it); keep it spoiler-free.
  about: `
    <h3>A daily code-breaking game</h3>
    <p>Crack a secret row of fruits in six guesses, using the colour clues. No words to know, so it works in any language.</p>
    <h3>Harder through the week</h3>
    <p>4 fruits with no repeats on Monday and Tuesday. Repeats join midweek, codes grow to 5 fruits on Friday, and Sunday has both.</p>
    <h3>Tips</h3>
    <ul><li>Start with fruits you haven't tried, to rule out as many as you can.</li>
    <li>A yellow tile also tells you one place the fruit isn't.</li>
    <li>On repeat days, a fruit that scored once may be there twice.</li></ul>`,

  // Easy boards to learn on (engine.js "practice"): never a daily board, past or coming. Made with scripts/gen/practice.mjs.
  practice: [
    { code: [3, 2, 1, 5], len: 4, colors: 6, repeats: false, difficulty: 'easy' },
    { code: [4, 2, 1, 3], len: 4, colors: 6, repeats: false, difficulty: 'easy' },
    { code: [1, 0, 2, 5], len: 4, colors: 6, repeats: false, difficulty: 'easy' },
    { code: [4, 2, 0, 5], len: 4, colors: 6, repeats: false, difficulty: 'easy' },
    { code: [0, 5, 3, 4], len: 4, colors: 6, repeats: false, difficulty: 'easy' },
  ],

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
  // fruits can be typed (20 keys a second is past any typist), and each new guess needs a look at the clues
  minSeconds: (state, p) => 0.05 * (state.guesses.length * (lenOf(p) + 1) - 1) + 0.4 * (state.guesses.length - 1),

  /** Walkthrough: one guess per step, picked to narrow the codes that still fit every clue so far. */
  walk(state, puzzle) {
    const codes = allCodes(puzzle);
    const cands = codes.filter((c) => state.guesses.every((g, r) => score(g, c).join('') === state.feedback[r].join('')));
    const left = TRIES - state.guesses.length;
    const show = (c) => c.map((f) => FRUITS[f]).join('');
    const n = cands.length;
    // the most codes that could remain after a guess, over a sample when there are many (kept quick on phones)
    const thin = (a, k) => (a.length <= k ? a : a.filter((_, i) => i % Math.ceil(a.length / k) === 0));
    const worst = (g, list, stop = Infinity) => {
      const b = {};
      let w = 0;
      for (const c of list) {
        const k = score(g, c).join('');
        if ((b[k] = (b[k] || 0) + 1) > w) w = b[k];
        if (w >= stop) break;
      }
      return w;
    };
    let guess;
    if (left === 1 || n === 1) guess = puzzle.code;
    else if (!state.guesses.length) guess = lenOf(puzzle) === 5 ? (repeatsOf(puzzle) ? [0, 0, 1, 1, 2] : [0, 1, 2, 3, 4]) : repeatsOf(puzzle) ? [0, 0, 1, 2] : [0, 1, 2, 3];
    else if (n === 2) guess = cands[0];
    else {
      const list = thin(cands, 150);
      let best = Infinity;
      for (const g of [...thin(cands, 300), ...(n > 300 ? [] : thin(codes, 1500))]) {
        const w = worst(g, list, best);
        if (w < best) (best = w), (guess = g);
      }
    }
    // what the clues already settle
    const len = lenOf(puzzle);
    const facts = [];
    if (state.guesses.length && n > 1) {
      const spots = [...Array(len).keys()].filter((i) => cands.every((c) => c[i] === cands[0][i]));
      if (spots.length) facts.push(spots.map((i) => `spot ${i + 1} is ${FRUITS[cands[0][i]]}`).join(', '));
      const none = [...Array(kindsOf(puzzle)).keys()].filter((f) => cands.every((c) => !c.includes(f)));
      if (none.length) facts.push(`${none.map((f) => FRUITS[f]).join('')} can't be in it`);
    }
    const known = facts.length ? ` (${facts.join('; ')})` : '';
    const total = n.toLocaleString('en-US');
    let text;
    if (n === 1) text = `Only one code fits every clue so far: ${show(guess)}.`;
    else if (left === 1) text = `One try left and ${total} codes still fit the clues${known}. Your clues can't tell them apart, so here is the answer: ${show(guess)}.`;
    else {
      const w = worst(guess, cands);
      const fit = n <= 4 ? `Only ${total} codes still fit: ${cands.map(show).join(', ')}` : state.guesses.length ? `${total} codes still fit your clues${known}` : `There are ${total} possible codes`;
      const maybe = cands.some((c) => c.join() === guess.join());
      text = `${fit}. Try ${show(guess)}${maybe ? ": if it isn't right" : ", which can't be the answer itself but splits them best"}, its colours leave at most ${w} of them.`;
    }
    return { text, moves: [...state.current.map(() => ({ type: 'del' })), ...guess.map((f) => ({ type: 'add', fruit: f })), { type: 'submit' }] };
  },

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
        const label = `Row ${r + 1}, spot ${i + 1}: ${f !== undefined ? NAMES[f] + (fb ? SAYS[fb[i]] : '') : 'empty'}`;
        cells += `<div class="fc-cell ${cls}" style="${style}" role="img" aria-label="${label}">${f !== undefined ? FRUITS[f] : ''}</div>`;
      }
      rows.push(`<div class="fc-row ${winRow ? 'win' : ''}">${cells}</div>`);
    }
    const keys = KINDS.map((f, i) => {
      const cls = best[i] === undefined ? '' : ['miss', 'near', 'good'][best[i]];
      return `<button class="fc-key ${cls}" data-fruit="${i}" aria-label="${NAMES[i]}${cls ? SAYS[best[i]].replace(', right spot', ', found in the right spot') : ''}">${f}</button>`;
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
      .fc-cell,.fc-key{position:relative}
      .fc-cell.good::after,.fc-cell.near::after,.fc-cell.miss::after{position:absolute;top:3px;right:6px;font-size:.72rem;font-weight:800;line-height:1;color:#fff;font-family:system-ui,sans-serif}
      .fc-cell.good::after{content:'✓'}.fc-cell.near::after{content:'↔'}.fc-cell.miss::after{content:'✕';color:var(--fg);opacity:.55}
      .fc-keys{display:grid;grid-template-columns:repeat(${KINDS.length},minmax(0,1fr));gap:${KINDS.length > 6 ? 5 : 7}px;width:100%;max-width:400px}
      .fc-key{height:58px;padding:0;font-size:min(1.8rem,7.4vw);border:2px solid var(--line);border-radius:14px;background:var(--card);box-shadow:0 4px 0 var(--line)}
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
