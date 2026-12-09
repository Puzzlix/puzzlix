// Shuffle: coloured beads sit in a row. Each machine rearranges the row its own way (drawn as wires).
// Run machines to turn the row into the target in as few runs as you can. Can't lose: scored on runs vs par.
// Puzzles: { n, machines: [[from-slot for each slot], ...], target: [bead per slot], par, difficulty }

let seen = null;
let hovered = null; // machine under the mouse, so its preview survives a re-render
// Colour-blind safer beads (Okabe-Ito based), each with its own symbol so colour is never the only cue.
const BEADS = [
  { c: '#E69F00', name: 'orange', sym: '▲' },
  { c: '#56B4E9', name: 'sky blue', sym: '●' },
  { c: '#009E73', name: 'green', sym: '■' },
  { c: '#F0E442', name: 'yellow', sym: '★' },
  { c: '#0072B2', name: 'blue', sym: '◆' },
  { c: '#D55E00', name: 'red', sym: '✚' },
  { c: '#CC79A7', name: 'pink', sym: '♥' },
  { c: '#8A8F98', name: 'grey', sym: '✖' },
];
const LIGHT = new Set([0, 1, 3, 7]); // beads light enough for a dark symbol
const beadName = (b) => `${BEADS[b].name} ${{ '▲': 'triangle', '●': 'circle', '■': 'square', '★': 'star', '◆': 'diamond', '✚': 'cross', '♥': 'heart', '✖': 'x' }[BEADS[b].sym]}`;

const apply = (row, m) => m.map((from) => row[from]);
const key = (row) => row.join('');

/** Fewest runs from the start row to every reachable row (breadth-first). */
export function distances(p) {
  const start = [...Array(p.n).keys()];
  const dist = new Map([[key(start), 0]]);
  const back = new Map();
  let frontier = [start];
  while (frontier.length) {
    const next = [];
    for (const row of frontier)
      p.machines.forEach((m, mi) => {
        const r = apply(row, m);
        const k = key(r);
        if (!dist.has(k)) {
          dist.set(k, dist.get(key(row)) + 1);
          back.set(k, [key(row), mi]);
          next.push(r);
        }
      });
    frontier = next;
  }
  return { dist, back };
}

export function generate(n, machines, [lo, hi], rnd) {
  const pick = (k) => Math.floor(rnd() * k);
  for (;;) {
    const ms = [];
    while (ms.length < machines) {
      const m = [...Array(n).keys()];
      for (let k = n - 1; k > 0; k--) {
        const j = pick(k + 1);
        [m[k], m[j]] = [m[j], m[k]];
      }
      const moved = m.filter((x, i) => x !== i).length;
      if (moved < Math.ceil(n / 2) || moved > n - 1) continue; // every machine moves at least half the beads
      if (ms.some((o) => key(o) === key(m))) continue;
      ms.push(m);
    }
    const p = { n, machines: ms };
    const { dist } = distances(p);
    const far = [...dist].filter(([, d]) => d >= lo && d <= hi);
    if (!far.length) continue;
    const [k, d] = far[pick(far.length)];
    return { ...p, target: k.split('').map(Number), par: d };
  }
}

const demo = (steps) =>
  `<div class="pf-demo" aria-hidden="true"><div class="pf-demo-stage">${steps.map(([art, cap]) => `<figure class="pf-demo-step">${art}<figcaption>${cap}</figcaption></figure>`).join('')}</div><div class="pf-demo-dots"><i></i><i></i><i></i></div></div>`;
// Demo: three beads, one machine, preview, run, match the target.
const DEMO = (() => {
  const m = [1, 2, 0]; // slot k takes the bead from slot m[k]
  const row = (beads, small) => `<div style="display:flex;gap:6px">${beads.map((b) => `<i class="sh-demo-b ${LIGHT.has(b) ? 'lt' : ''}" style="--c:${BEADS[b].c};width:${small ? 22 : 30}px;height:${small ? 22 : 30}px;font-size:${small ? 12 : 15}px">${BEADS[b].sym}</i>`).join('')}</div>`;
  const machine = (beads, tap) =>
    `<span style="position:relative;display:block;width:116px;height:56px;border-radius:12px;border:2px solid var(--line);background:var(--card);padding:6px">
      <svg viewBox="0 0 100 46" width="100" height="40" preserveAspectRatio="none">${m.map((from, to) => `<path d="M${from * 33 + 17} 4 C ${from * 33 + 17} 23, ${to * 33 + 17} 23, ${to * 33 + 17} 42" fill="none" stroke-width="3" style="stroke:${BEADS[beads[from]].c}"/>`).join('')}</svg>${tap ? '<i class="pf-demo-tap" style="left:50%;top:50%"></i>' : ''}</span>`;
  const start = [0, 1, 2];
  const after = m.map((f) => start[f]);
  const style = '<style>.sh-demo-b{display:grid;place-items:center;border-radius:50%;background:var(--c);color:#fff;font-style:normal;font-weight:700}.sh-demo-b.lt{color:#1a1a1a}</style>';
  const scene = (top, mid, label) => `${style}<div style="display:flex;flex-direction:column;align-items:center;gap:6px"><div style="display:flex;gap:6px;align-items:center;font-weight:700">🎯 ${row(after, true)}</div>${top}${mid}${label || ''}</div>`;
  return demo([
    [scene(row(start), machine(start)), 'A <b>machine</b> moves each bead along its wire'],
    [scene(row(start), machine(start, true), `<div style="display:flex;gap:6px;align-items:center;font-size:.85rem;color:var(--muted);font-weight:700">would make: ${row(after, true)}</div>`), 'Hover or hold to <b>preview</b> it for free'],
    [scene(row(after), machine(after)), 'Run it to match the <b>🎯 target</b> in par runs'],
  ]);
})();
const stars = (runs, par) => (runs <= par + 1 ? '⭐⭐⭐' : runs <= par + 4 ? '⭐⭐' : '⭐');
const bead = (b, cls = '', label = '') =>
  `<i class="sh-b ${cls} ${LIGHT.has(b) ? 'lt' : ''}" style="--c:${BEADS[b].c}" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}><span>${BEADS[b].sym}</span></i>`;

export default {
  id: 'shuffle',
  title: 'Shuffle',
  icon: '🔀',
  accent: '#3b82f6',
  level: 'medium',
  tagline: 'Chain the machines to rearrange the beads into the target. A new set of machines every day.',
  statsTitle: 'Stars',
  statsBuckets: ['⭐⭐⭐', '⭐⭐', '⭐'],
  showTimer: true,
  howToPlay: `${DEMO}
    <p>Each <b>machine</b> rearranges the row of beads: follow its wires from the top to the bottom.</p>
    <p>Run machines until your row matches the <b>target</b>. Today's target takes <b>par</b> runs.</p>
    <p>⭐⭐⭐ within 1 of par · ⭐⭐ within 4 of par · ⭐ any finish</p>
    <p>Hover over a machine (or press and hold it) to <b>preview</b> what it would do, for free. Undo and Restart are free too, but every run counts.</p>`,
  seoTitle: 'Shuffle: Free Daily Rearranging Puzzle',
  seoDescription: 'Run machines that rearrange a row of beads and reach the target order in as few runs as you can. A free daily logic puzzle.',
  about: `
    <h3>A daily rearranging puzzle</h3>
    <p>Shuffle gives you a row of coloured beads and a few machines. Each machine always rearranges the row the same way, shown by
    its wires. Work out which machines to run, and in what order, to turn your row into the target in the fewest runs.</p>
    <h3>Harder through the week</h3>
    <p>Monday starts with 4 beads and 2 machines. Midweek adds a bead and a machine, Friday and Saturday use 6 beads, and Sunday has
    7 beads. Par is never more than 6 runs.</p>
    <h3>Tips</h3>
    <ul><li>Preview a machine before you run it: the preview is free.</li>
    <li>Running the same machine again and again eventually brings the row back: count how many runs that takes.</li>
    <li>Work backwards: which machine could have produced the target in its last step?</li>
    <li>Fix the beads that are hardest to move first.</li></ul>`,

  validatePuzzle(p) {
    if (!(p.n >= 3 && p.n <= 8)) return 'n must be 3 to 8';
    if (!p.machines?.length || p.machines.some((m) => m.length !== p.n || key([...m].sort()) !== key([...Array(p.n).keys()]))) return 'bad machine';
    const d = distances(p).dist.get(key(p.target));
    if (d === undefined) return 'target cannot be reached';
    if (d !== p.par) return `par is ${p.par} but the fewest runs is ${d}`;
    if (d === 0) return 'already solved';
    if (d > 6) return 'par must be 6 or less';
    if (p.n > BEADS.length) return 'too many beads';
    return null;
  },

  init: (p) => ({ row: [...Array(p.n).keys()], history: [], runs: 0 }),

  // Moves: {type:'run', m} | {type:'undo'} | {type:'restart'}
  applyMove(state, move, p) {
    if (move.type === 'run') {
      if (!(Number.isInteger(move.m) && move.m >= 0 && move.m < p.machines.length)) return { error: 'bad machine' };
      return { state: { row: apply(state.row, p.machines[move.m]), history: [...state.history, state.row], runs: state.runs + 1 } };
    }
    if (move.type === 'undo') {
      if (!state.history.length) return { error: 'nothing to undo', message: false };
      return { state: { row: state.history[state.history.length - 1], history: state.history.slice(0, -1), runs: state.runs } };
    }
    if (move.type === 'restart') {
      if (!state.history.length) return { error: 'nothing to restart', message: false };
      return { state: { row: [...Array(p.n).keys()], history: [], runs: state.runs } };
    }
    return { error: 'unknown move' };
  },

  status: (state, p) => (key(state.row) === key(p.target) ? 'won' : 'playing'),
  attempts: (state) => state.runs,
  statsBucket: (state, p) => stars(state.runs, p.par),
  scoreInfo: (state, p) => ({ skill: Math.max(0, 1 - (state.runs - p.par) / (2 * p.par)), targetSec: 30 + p.par * 10 }),
  shareSummary: (state, p, x) => `${stars(state.runs, p.par)} ${state.runs} runs (par ${p.par})${x?.time ? ` · ⏱️${x.time}` : ''}`,
  shareRows(state, p) {
    const sq = [...Array(state.runs)].map((_, i) => (i < p.par ? '🟦' : '🟥'));
    const rows = [];
    for (let i = 0; i < sq.length; i += 8) rows.push(sq.slice(i, i + 8).join(''));
    return rows.length > 6 ? [...rows.slice(0, 5), '🟥🟥➕'] : rows;
  },
  winMessage: (state, p) => (state.runs <= p.par ? 'Perfect, right on par!' : 'Sorted!'),

  solve(p) {
    const { dist, back } = distances(p);
    let k = key(p.target);
    if (!dist.has(k)) return { solved: false, moves: [] };
    const moves = [];
    while (back.has(k)) {
      const [prev, mi] = back.get(k);
      moves.unshift({ type: 'run', m: mi });
      k = prev;
    }
    return { solved: true, tries: moves.length, moves };
  },

  render(root, { state, puzzle, status, dispatch, date }) {
    const n = puzzle.n;
    const off = status !== 'playing' ? 'disabled' : '';
    const prev = seen && seen.date === date ? seen.row : null;
    seen = { date, row: [...state.row] };
    const moved = prev && key(prev) !== key(state.row);
    const won = status === 'won';
    const names = (row) => row.map(beadName).join(', ');
    const row = state.row
      .map((b, i) => bead(b, `${moved && prev[i] !== b ? 'move' : ''} ${b === puzzle.target[i] ? 'ok' : ''} ${won ? 'win' : ''}`, `Slot ${i + 1}: ${beadName(b)}${b === puzzle.target[i] ? ', matches the target' : ''}`))
      .join('');
    const target = puzzle.target.map((b) => bead(b, 'small')).join('');
    const W = 100;
    const x = (k) => ((k + 0.5) * W) / n;
    // each wire is tinted by the bead that's on it right now
    const wires = (m, mi) =>
      `<svg viewBox="0 0 ${W} 46" preserveAspectRatio="none" aria-hidden="true">${m
        .map((from, to) => `<path d="M${x(from)} 4 C ${x(from)} 23, ${x(to)} 23, ${x(to)} 42" style="stroke:${BEADS[state.row[from]].c}"/>`)
        .join('')}${m.map((_, k) => `<circle cx="${x(k)}" cy="4" r="2.6"/><circle cx="${x(k)}" cy="42" r="2.6"/>`).join('')}</svg><b aria-hidden="true">${'ABCD'[mi]}</b>`;
    const machines = puzzle.machines
      .map((m, mi) => `<button class="sh-m" data-m="${mi}" ${off} aria-label="Machine ${'ABCD'[mi]}. Running it makes: ${names(apply(state.row, m))}">${wires(m, mi)}</button>`)
      .join('');
    root.innerHTML = `<style>
      .sh-info{display:flex;gap:8px;margin-bottom:10px;font-size:.95rem}
      .sh-info span{background:var(--card);box-shadow:inset 0 0 0 1.5px var(--line);border-radius:999px;padding:4px 12px;color:var(--muted)}.sh-info b{color:var(--fg)}
      .sh-target{display:flex;align-items:center;gap:6px;margin-bottom:10px;color:var(--muted);font-weight:700}
      .sh-row{display:grid;grid-template-columns:repeat(${n},1fr);gap:6px;width:min(100%,${n * 52}px);padding:10px;border-radius:18px;background:color-mix(in srgb,var(--fg) 5%,transparent)}
      .sh-b{display:grid;place-items:center;aspect-ratio:1;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff6,transparent 45%),var(--c);box-shadow:0 3px 0 color-mix(in srgb,var(--c) 60%,#000);font-style:normal}
      .sh-b span{color:#fff;font-size:min(20px,4.6vw);line-height:1;font-weight:700;text-shadow:0 1px 0 #0005}
      .sh-b.lt span{color:#1a1a1a;text-shadow:none}
      .sh-b.small{width:24px;height:24px;box-shadow:none}.sh-b.small span{font-size:13px}
      .sh-b.ok{outline:3px solid var(--good);outline-offset:2px}
      .sh-b.move{animation:pf-pop .3s ease}.sh-b.win{animation:pf-bounce .5s ease both}
      .sh-peek{display:flex;align-items:center;gap:6px;min-height:34px;margin:6px 0 10px;color:var(--muted);font-weight:700;font-size:.9rem}
      .sh-peek .sh-b{width:24px;height:24px;box-shadow:none}.sh-peek .sh-b span{font-size:13px}
      .sh-peek .sh-b.ok{outline-width:2px}
      .sh-ms{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;width:100%;max-width:420px;margin-bottom:12px}
      .sh-m{position:relative;height:96px;border-radius:16px;border:2px solid var(--line);background:var(--card);padding:10px 10px 6px;box-shadow:0 4px 0 var(--line);-webkit-touch-callout:none;user-select:none;-webkit-user-select:none}
      .sh-m:not(:disabled):active{transform:translateY(3px);box-shadow:0 1px 0 var(--line)}
      .sh-m.peeking{border-color:var(--accent)}
      .sh-m svg{width:100%;height:100%}
      .sh-m path{fill:none;stroke-width:3.2;vector-effect:non-scaling-stroke}
      .sh-m circle{fill:var(--fg)}
      .sh-m b{position:absolute;top:4px;left:8px;font-size:.8rem;color:var(--muted)}
      .sh-m:disabled{opacity:.6}
      .sh-actions{display:flex;gap:8px;width:100%;max-width:420px}
      .sh-actions button{flex:1;height:50px;border-radius:14px;border:0;background:var(--card-2);font-weight:700;box-shadow:inset 0 0 0 2px var(--line),0 4px 0 var(--line)}
      .sh-actions button:disabled{opacity:.55}
    </style>
    <div class="sh-info"><span>Runs <b>${state.runs}</b></span><span>Par <b>${puzzle.par}</b></span></div>
    <div class="sh-target" role="img" aria-label="Target: ${names(puzzle.target)}">🎯 ${target}</div>
    <div class="sh-row" role="list" aria-label="Your row">${row}</div>
    <div class="sh-peek" aria-live="polite">${won ? '' : '👆 Hover or press and hold a machine to preview it'}</div>
    <div class="sh-ms">${machines}</div>
    <div class="sh-actions"><button data-act="undo" ${off}>↶ Undo</button><button data-act="restart" ${off}>⟲ Restart</button></div>`;
    root.querySelectorAll('.sh-row .sh-b').forEach((el) => el.setAttribute('role', 'listitem'));
    // Free preview: hover (mouse), focus (keyboard) or press-and-hold (touch) shows the row a machine would make.
    const peek = root.querySelector('.sh-peek');
    const idle = peek.innerHTML;
    const show = (mi) => {
      if (off) return;
      const res = apply(state.row, puzzle.machines[mi]);
      root.querySelectorAll('.sh-m').forEach((el) => el.classList.toggle('peeking', Number(el.dataset.m) === mi));
      peek.innerHTML = `${'ABCD'[mi]} would make: ${res.map((b, i) => bead(b, b === puzzle.target[i] ? 'ok' : '')).join('')}`;
    };
    const hide = () => {
      root.querySelectorAll('.sh-m.peeking').forEach((el) => el.classList.remove('peeking'));
      peek.innerHTML = idle;
    };
    let hold = null;
    let held = false;
    root.querySelectorAll('.sh-m').forEach((el) => {
      const mi = Number(el.dataset.m);
      el.onpointerenter = (e) => e.pointerType === 'mouse' && ((hovered = mi), show(mi));
      el.onpointerleave = (e) => e.pointerType === 'mouse' && ((hovered = null), hide());
      el.onfocus = () => el.matches(':focus-visible') && show(mi);
      el.onblur = hide;
      el.onpointerdown = (e) => {
        if (e.pointerType === 'mouse') return;
        held = false;
        clearTimeout(hold);
        hold = setTimeout(() => ((held = true), show(mi)), 350);
      };
      el.onpointerup = el.onpointercancel = (e) => {
        if (e.pointerType === 'mouse') return;
        clearTimeout(hold);
        if (held) setTimeout(hide, 900);
      };
      el.oncontextmenu = (e) => e.preventDefault();
    });
    if (hovered !== null && hovered < puzzle.machines.length) show(hovered);
    root.onclick = (e) => {
      const m = e.target.closest('[data-m]');
      if (m) {
        if (held) return void (held = false); // a long press was a preview, not a run
        return dispatch({ type: 'run', m: Number(m.dataset.m) });
      }
      const a = e.target.closest('[data-act]');
      if (a) dispatch({ type: a.dataset.act });
    };
  },

  onKey(e, { state, puzzle, dispatch }) {
    const k = 'abcd'.indexOf(e.key.toLowerCase());
    if (k >= 0 && k < puzzle.machines.length) dispatch({ type: 'run', m: k });
    else if (e.key === 'z' || e.key === 'u') dispatch({ type: 'undo' });
  },
};
