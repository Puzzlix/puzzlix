// Haul: load the van with the most valuable set of parcels without going over its weight or its space.
// 3 deliveries: each one tells you how close you came to the best load.
// Puzzles: { items: [[weight, space, value], ...], maxW, maxS, best: [indexes of the best load], difficulty }

const TRIES = 3;
let seen = null;

const total = (p, set, k) => set.reduce((a, i) => a + p.items[i][k], 0);

/** Best load by trying every subset (at most 2^12). Returns { value, sets: [every load with that value] }. */
export function bestLoads(p) {
  const n = p.items.length;
  let value = -1;
  let sets = [];
  for (let m = 0; m < 1 << n; m++) {
    let w = 0;
    let s = 0;
    let v = 0;
    for (let i = 0; i < n; i++)
      if (m & (1 << i)) {
        w += p.items[i][0];
        s += p.items[i][1];
        v += p.items[i][2];
      }
    if (w > p.maxW || s > p.maxS) continue;
    if (v > value) (value = v), (sets = [m]);
    else if (v === value) sets.push(m);
  }
  return { value, sets: sets.map((m) => [...Array(n).keys()].filter((i) => m & (1 << i))) };
}

/** What a quick "best value for its weight/space first" pick gets: hard days must beat it. */
function greedy(p, key) {
  const order = [...p.items.keys()].sort((a, b) => key(p.items[b]) - key(p.items[a]));
  const set = [];
  for (const i of order) if (total(p, [...set, i], 0) <= p.maxW && total(p, [...set, i], 1) <= p.maxS) set.push(i);
  return total(p, set, 2);
}

// Boards dated from here on are checked against greedy picks (earlier days may have been played).
const GRADED_FROM = '2026-12-16';
const greedyBest = (p) => Math.max(greedy(p, (x) => x[2] / x[0]), greedy(p, (x) => x[2] / x[1]), greedy(p, (x) => x[2] / (x[0] + x[1])), greedy(p, (x) => x[2]));

export function generate(n, tricky, rnd) {
  const pick = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  for (;;) {
    const items = [...Array(n)].map(() => {
      const w = pick(1, 9);
      const s = pick(1, 9);
      const v = Math.max(2, Math.round((w + s) * (0.6 + rnd() * 1.1)));
      return [w, s, v];
    });
    const W = items.reduce((a, x) => a + x[0], 0);
    const S = items.reduce((a, x) => a + x[1], 0);
    const p = { items, maxW: Math.round(W * (0.4 + rnd() * 0.15)), maxS: Math.round(S * (0.4 + rnd() * 0.15)) };
    const { value, sets } = bestLoads(p);
    if (sets.length !== 1) continue;
    const g = greedyBest(p);
    if (g >= value) continue; // picking the biggest values (or best value per weight/space) first must not find it
    if (tricky && g < value * 0.9) continue; // close, but not there: the trap should be tempting
    p.best = sets[0];
    return p;
  }
}

const demo = (steps) =>
  `<div class="pf-demo" aria-hidden="true"><div class="pf-demo-stage">${steps.map(([art, cap]) => `<figure class="pf-demo-step">${art}<figcaption>${cap}</figcaption></figure>`).join('')}</div><div class="pf-demo-dots"><i></i><i></i><i></i></div></div>`;
// Demo: load parcels, deliver, swap one for the best load.
const DEMO = (() => {
  const parcel = (v, w, s, inVan, tap) =>
    `<span style="position:relative;display:flex;flex-direction:column;align-items:center;padding:4px 6px;border-radius:10px;border:2px solid ${inVan ? 'var(--accent)' : 'var(--line)'};background:${inVan ? 'color-mix(in srgb,var(--accent) 16%,var(--card))' : 'var(--card)'};font-size:.8rem;font-weight:700;white-space:nowrap">📦<span>🪙${v}</span><span style="font-weight:600">⚖️${w} 📐${s}</span>${tap ? '<i class="pf-demo-tap" style="left:50%;top:40%"></i>' : ''}</span>`;
  const chip = (t, ok) => `<span style="border-radius:999px;padding:3px 12px;font-weight:800;${ok ? 'background:var(--good);color:#fff' : 'background:var(--card);box-shadow:inset 0 0 0 1.5px var(--line)'}">${t}</span>`;
  const shelf = (a, b, c, tap, below = '') => `<div style="display:flex;flex-direction:column;align-items:center;gap:8px"><div style="display:flex;gap:6px">${parcel(9, 5, 2, a, tap === 0)}${parcel(6, 3, 4, b, tap === 1)}${parcel(8, 4, 3, c, tap === 2)}</div>${below}</div>`;
  return demo([
    [shelf(true, true, false, 1), 'Tap parcels to <b>load</b> the van, within ⚖️ and 📐'],
    [shelf(true, true, false, undefined, chip('🚚 83%')), 'Press <b>Deliver</b>: see how close you came'],
    [shelf(true, false, true, 2, chip('🚚 100%', true)), 'Swap and deliver again. <b>3 tries</b>'],
  ]);
})();
const pct = (p, set, best) => Math.floor((100 * total(p, set, 2)) / best);
const bestValue = (p) => total(p, p.best, 2);
/** After a miss: which van limit the best load uses up, so the player knows whether weight or space is the squeeze. */
function limitHint(p) {
  const w = total(p, p.best, 0) === p.maxW;
  const s = total(p, p.best, 1) === p.maxS;
  return w && s ? 'The best load fills both ⚖️ and 📐' : w ? 'The best load uses all the ⚖️ weight' : s ? 'The best load uses all the 📐 space' : 'The best load leaves room in both';
}
/** Hints so far: one per missed delivery, each adding something new. */
function hints(p, deliveries) {
  const out = [];
  if (deliveries.length >= 1) out.push(limitHint(p));
  if (deliveries.length >= 2) {
    const last = deliveries[deliveries.length - 1];
    const k = last.filter((i) => p.best.includes(i)).length;
    const m = p.best.length;
    out.push(`Your last load had ${k} of the best load's ${m} parcels${k === m ? '' : k ? ', plus some that don’t belong' : ''}`);
  }
  return out;
}

export default {
  id: 'haul',
  title: 'Haul',
  icon: '🚚',
  accent: '#ef6c35',
  level: 'hard',
  tagline: 'Load the most valuable cargo without going over weight or space. A new load every day.',
  maxAttempts: TRIES,
  statsTitle: 'Deliveries',
  showTimer: true,
  howToPlay: `${DEMO}
    <p>Each parcel has a <b>weight</b> ⚖️, a <b>size</b> 📐 and a <b>value</b> 🪙.</p>
    <p>Load the van with the <b>most valuable</b> set of parcels without going over its weight or its space.</p>
    <p>Tap parcels to load or unload them, then press <b>Deliver</b>. You get <b>${TRIES} deliveries</b>: each shows how close you came to the best load.</p>
    <p>There is exactly one best load. After your first miss you're told whether it fills the weight, the space, or both; after the second, how many of its parcels you already had.</p>`,
  seoTitle: 'Haul: Free Daily Cargo Loading Puzzle',
  seoDescription: 'Load the van with the most valuable cargo without going over its weight or space limit. A free daily optimisation puzzle.',
  about: `
    <h3>A daily loading puzzle</h3>
    <p>Haul is a loading puzzle. Every parcel has a weight, a size and a value, and the van has a limit for both weight and space.
    Find the single most valuable load in three deliveries or fewer.</p>
    <h3>Harder through the week</h3>
    <p>Early in the week there are 6 parcels. Midweek there are 8, Friday and Saturday 10, and Sunday 12. On harder days, the
    obvious picks (the most valuable parcels, or the best value for their weight) fall just short.</p>
    <h3>Tips</h3>
    <ul><li>Check both gauges: a light parcel can still eat the space you need.</li>
    <li>A load with room to spare can usually be improved by swapping one parcel for a bigger one.</li>
    <li>After a delivery, the percentage tells you how far off you are: small gaps mean one swap.</li></ul>`,

  validatePuzzle(p) {
    if (p.difficulty && p.date >= GRADED_FROM && greedyBest(p) >= bestLoads(p).value) return 'a greedy pick finds the best load';
    if (!Array.isArray(p.items) || p.items.length < 4 || p.items.length > 12) return 'need 4 to 12 parcels';
    const { sets } = bestLoads(p);
    if (sets.length !== 1) return 'best load is not unique';
    if (sets[0].join() !== [...p.best].sort((a, b) => a - b).join()) return 'best does not match';
    return null;
  },

  init: () => ({ load: [], deliveries: [] }),

  // Moves: {type:'toggle', i} | {type:'deliver'}
  applyMove(state, move, p) {
    if (move.type === 'toggle') {
      if (!(Number.isInteger(move.i) && move.i >= 0 && move.i < p.items.length)) return { error: 'bad parcel' };
      if (state.load.includes(move.i)) return { state: { ...state, load: state.load.filter((x) => x !== move.i) } };
      const next = [...state.load, move.i];
      if (total(p, next, 0) > p.maxW) return { error: 'heavy', message: 'Too heavy ⚖️' };
      if (total(p, next, 1) > p.maxS) return { error: 'space', message: 'No room 📐' };
      return { state: { ...state, load: next.sort((a, b) => a - b) } };
    }
    if (move.type === 'deliver') {
      if (!state.load.length) return { error: 'empty', message: 'Load something first' };
      if (state.deliveries.some((d) => d.join() === state.load.join())) return { error: 'same', message: 'You already tried that load' };
      const deliveries = [...state.deliveries, [...state.load]];
      const s = { ...state, deliveries };
      const best = bestValue(p);
      const v = total(p, state.load, 2);
      if (v < best && deliveries.length < TRIES) return { state: s, message: `${pct(p, state.load, best)}% of the best load · ${TRIES - deliveries.length} left` };
      return { state: s };
    }
    return { error: 'unknown move' };
  },

  status(state, p) {
    const last = state.deliveries[state.deliveries.length - 1];
    if (last && total(p, last, 2) === bestValue(p)) return 'won';
    return state.deliveries.length >= TRIES ? 'lost' : 'playing';
  },
  attempts: (state) => state.deliveries.length,
  scoreInfo: (state, p) => ({ skill: (TRIES - state.deliveries.length) / (TRIES - 1), targetSec: 30 + p.items.length * 12 }),
  shareSummary(state, p, x) {
    const won = this.status(state, p) === 'won';
    return `${won ? state.deliveries.length : 'X'}/${TRIES}${won && x?.time ? ` · ⏱️${x.time}` : ''}`;
  },
  // One row per delivery: a 10-square bar of how close it was.
  shareRows: (state, p) =>
    state.deliveries.map((d) => {
      const v = pct(p, d, bestValue(p));
      if (v >= 100) return '🟩'.repeat(10);
      const n = Math.min(9, Math.floor(v / 10));
      return '🟨'.repeat(n) + '⬜'.repeat(10 - n);
    }),
  winMessage: (state) => ['Perfect load!', 'Fully loaded!', 'Delivered!'][state.deliveries.length - 1],
  loseMessage: (state, p) => `The best load was worth 🪙${bestValue(p)}`,

  solve(p) {
    const { sets } = bestLoads(p);
    if (sets.length !== 1) return { solved: false, moves: [] };
    return { solved: true, tries: 1, moves: [...sets[0].map((i) => ({ type: 'toggle', i })), { type: 'deliver' }] };
  },

  render(root, { state, puzzle, status, dispatch, date }) {
    const off = status !== 'playing';
    const prev = seen && seen.date === date ? seen.load : null;
    seen = { date, load: [...state.load] };
    const done = status !== 'playing';
    const show = done && status === 'lost' ? puzzle.best : state.load;
    const w = total(puzzle, show, 0);
    const s = total(puzzle, show, 1);
    const v = total(puzzle, show, 2);
    const bar = (used, max) => `<i style="width:${Math.min(100, (100 * used) / max)}%"></i>`;
    const parcels = puzzle.items
      .map(([pw, ps, pv], i) => {
        const inVan = show.includes(i);
        const anim = prev && prev.includes(i) !== state.load.includes(i) ? 'pop' : '';
        const big = 0.8 + (ps / 9) * 0.5;
        return `<button class="hl-p ${inVan ? 'in' : ''} ${anim}" data-i="${i}" ${off ? 'disabled' : ''} aria-pressed="${inVan}" aria-label="Parcel ${i + 1}: value ${pv}, weight ${pw}, size ${ps}${inVan ? ', in the van' : ''}">
          <span class="hl-box" style="transform:scale(${big.toFixed(2)})">📦</span>
          <span class="hl-v">🪙${pv}</span><span class="hl-ws" aria-hidden="true">⚖️${pw} · 📐${ps}</span></button>`;
      })
      .join('');
    const tries = state.deliveries
      .map((d) => {
        const n = pct(puzzle, d, bestValue(puzzle));
        return `<span class="${n >= 100 ? 'ok' : ''}">🚚 ${n}%</span>`;
      })
      .join('');
    root.innerHTML = `<style>
      .hl-van{width:100%;max-width:420px;background:var(--card);border-radius:18px;box-shadow:inset 0 0 0 2px var(--line);padding:12px 14px;margin-bottom:12px}
      .hl-row{display:flex;align-items:center;gap:10px;margin:4px 0;font-weight:700}
      .hl-row .lbl{width:96px;white-space:nowrap}
      .hl-bar{flex:1;height:14px;border-radius:99px;background:color-mix(in srgb,var(--fg) 10%,transparent);overflow:hidden}
      .hl-bar i{display:block;height:100%;background:var(--accent);border-radius:99px;transition:width .25s}
      .hl-val{font-size:1.3rem;text-align:center;margin-top:6px}
      .hl-grid{display:grid;grid-template-columns:repeat(${puzzle.items.length > 8 ? 4 : 3},1fr);gap:8px;width:100%;max-width:420px;margin-bottom:12px}
      .hl-p{border:2px solid var(--line);background:var(--card);border-radius:14px;padding:6px 2px;display:flex;flex-direction:column;align-items:center;gap:2px;box-shadow:0 3px 0 var(--line)}
      .hl-p.in{border-color:var(--accent);background:color-mix(in srgb,var(--accent) 16%,var(--card))}
      .hl-p.pop{animation:pf-pop .2s ease}
      .hl-p:disabled{opacity:1;cursor:default}
      .hl-box{font-size:1.5rem;line-height:1.4}
      .hl-v{font-weight:800;font-size:1.05rem}
      .hl-ws{font-size:max(13px,.82rem);font-weight:600;color:var(--fg);white-space:nowrap}
      .hl-tries{display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-bottom:10px}
      .hl-tries span{background:var(--card);box-shadow:inset 0 0 0 1.5px var(--line);border-radius:999px;padding:4px 12px;font-weight:700}
      .hl-tries span.ok{background:var(--good);color:#fff}
      .hl-go{width:100%;max-width:420px;height:54px;border-radius:14px;border:0;background:var(--accent);color:#fff;font-weight:800;font-size:1.1rem;box-shadow:0 4px 0 color-mix(in srgb,var(--accent) 60%,#000)}
      .hl-hint{font-weight:600;font-size:.95rem;margin:-2px 0 10px;text-align:center}
      .hl-done{font-weight:800;font-size:1.1rem;color:var(--good);padding:8px 0}
    </style>
    <div class="hl-van">
      <div class="hl-row"><span class="lbl">⚖️ ${w}/${puzzle.maxW}</span><span class="hl-bar">${bar(w, puzzle.maxW)}</span></div>
      <div class="hl-row"><span class="lbl">📐 ${s}/${puzzle.maxS}</span><span class="hl-bar">${bar(s, puzzle.maxS)}</span></div>
      <div class="hl-val">🚚 🪙<b>${v}</b></div>
    </div>
    <div class="hl-grid">${parcels}</div>
    ${tries ? `<div class="hl-tries">${tries}</div>` : ''}
    ${status === 'playing' ? hints(puzzle, state.deliveries).map((h) => `<div class="hl-hint">💡 ${h}</div>`).join('') : ''}
    ${status === 'won' ? '<div class="hl-done">✅ Delivered</div>' : status === 'lost' ? '' : `<button class="hl-go" data-act="deliver">Deliver (${TRIES - state.deliveries.length} left)</button>`}`;
    root.onclick = (e) => {
      const c = e.target.closest('[data-i]');
      if (c) return dispatch({ type: 'toggle', i: Number(c.dataset.i) });
      const a = e.target.closest('[data-act]');
      if (a) dispatch({ type: a.dataset.act });
    };
  },

  onKey(e, { dispatch }) {
    if (e.key === 'Enter') dispatch({ type: 'deliver' });
  },
};
