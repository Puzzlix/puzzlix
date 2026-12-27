// The owner's stats page: how Puzzlix is used, from the score server's GET /stats (server/src/pulse.js adds the days up).
// What every number means is in METRICS.md.
import * as site from './site.js';
import { mountSignIn } from './account.js';

const $ = (id) => document.getElementById(id);
const { esc } = site;
const q = new URLSearchParams(location.search);
let days = [7, 28, 90].includes(Number(q.get('days'))) ? Number(q.get('days')) : 28;
const titleOf = (slug) => site.ALL_GAMES.find((g) => g.slug === slug)?.title || slug;
const num = (n) => (n >= 1e4 ? `${(n / 1000).toFixed(n >= 1e5 ? 0 : 1)}K` : Math.round(n).toLocaleString());
const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '–');
const clock = (s) => (s === null || !Number.isFinite(s) ? '–' : s < 60 ? `${s < 10 ? s.toFixed(1) : Math.round(s)}s` : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`);
const short = (d) => site.prettyDate(d, { month: 'short', day: 'numeric' });

/** Adds up day reports. get(section, a, b, c) sums matching rows ({n, u, t}); list(section, by) groups them. */
function sum(list) {
  const rows = list.flat();
  const bySec = new Map();
  for (const r of rows) (bySec.get(r[0]) || bySec.set(r[0], []).get(r[0])).push(r);
  const add = (acc, r) => ((acc.n += r[4] || 0), (acc.u += r[5] || 0), (acc.t += r[6] || 0), acc);
  const match = (s, w) => (bySec.get(s) || []).filter((r) => w.every((v, i) => v === undefined || String(r[i + 1]) === String(v)));
  return {
    get: (s, ...w) => match(s, w).reduce(add, { n: 0, u: 0, t: 0 }),
    list(s, by, ...w) {
      const m = new Map();
      for (const r of match(s, w)) add(m.get(String(r[by])) || m.set(String(r[by]), { k: String(r[by]), n: 0, u: 0, t: 0 }).get(String(r[by])), r);
      return [...m.values()];
    },
    /** The value `share` of the way up (0.5 = median), from the steps the server counted (each 25% above the last). */
    spread(share, ...w) {
      const steps = this.list('hist', 3, ...w).map((x) => [Number(x.k), x.n]).sort((a, b) => a[0] - b[0]);
      const all = steps.reduce((a, [, n]) => a + n, 0);
      let left = all * share;
      for (const [k, n] of steps) if ((left -= n) <= 0) return 1.25 ** k;
      return null;
    },
  };
}

// ---------- pieces ----------
function bars(list, { by = 'u', max = 8, name = (k) => k, note } = {}) {
  const all = list.filter((x) => x[by] > 0).sort((a, b) => b[by] - a[by]);
  if (!all.length) return '<p class="st-none">Nothing yet.</p>';
  const total = all.reduce((a, x) => a + x[by], 0);
  const top = all.slice(0, max);
  const rest = all.slice(max).reduce((a, x) => a + x[by], 0);
  const widest = Math.max(top[0][by], rest);
  const row = (label, n, extra = '') => `<li title="${esc(label)}: ${num(n)} (${pct(n, total)})"><span>${esc(label)}</span><span><i style="width:${(100 * n) / widest}%"></i></span><em>${num(n)}<small>${pct(n, total)}${extra}</small></em></li>`;
  return `<ul class="st-bars">${top.map((x) => row(name(x.k) || '(none)', x[by], note ? ` · ${note(x)}` : '')).join('')}${rest ? row(`${all.length - max} others`, rest) : ''}</ul>`;
}
const block = (h, body) => `<div><h3>${h}</h3>${body}</div>`;
const section = (h, sub, body) => `<section><h2>${h}</h2><p class="st-sub">${sub}</p>${body}</section>`;

/** One line over the days: hover or arrow keys read out each day. */
function dayLine(title, points) {
  const W = 520, H = 170, L = 38, R = 10, T = 12, B = 22;
  const top = Math.max(4, ...points.map((p) => p[1]));
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1e3, 2e3, 5e3, 1e4, 2e4, 5e4, 1e5].find((s) => top / s <= 4) || 1e6;
  const hi = Math.ceil(top / step) * step;
  const x = (i) => L + ((W - L - R) * i) / Math.max(1, points.length - 1);
  const y = (v) => T + ((H - T - B) * (hi - v)) / hi;
  const line = points.map((p, i) => `${x(i).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' ');
  const grid = [];
  for (let v = 0; v <= hi; v += step) grid.push(`<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${num(v)}</text>`);
  const last = points.length - 1;
  return `<div><h3>${title}</h3><svg viewBox="0 0 ${W} ${H}" role="img" tabindex="0" aria-label="${title}, ${short(points[0][0])} to ${short(points[last][0])}. Highest ${num(Math.max(...points.map((p) => p[1])))}." data-line='${JSON.stringify(points)}' data-geo="${L},${W - R},${W},${hi},${T},${H - B}">
    ${grid.join('')}<polygon class="area" points="${x(0)},${y(0)} ${line} ${x(last)},${y(0)}"/><polyline class="line" points="${line}"/>
    <g class="mark" hidden><line class="cross" y1="${T}" y2="${H - B}"/></g><circle class="dot" r="5" cx="${x(last)}" cy="${y(points[last][1])}"/>
    <text x="${L}" y="${H - 4}">${short(points[0][0])}</text><text x="${W - R}" y="${H - 4}" text-anchor="end">${short(points[last][0])}</text></svg></div>`;
}
function hourColumns(rows) {
  const W = 520, H = 150, B = 20, n = Array(24).fill(0);
  for (const r of rows) n[Number(r.k)] += r.n;
  const hi = Math.max(1, ...n);
  const w = W / 24;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Visits by hour of the day, in each player's own time. Busiest at ${n.indexOf(hi)}:00.">${n
    .map((v, i) => {
      const h = v ? Math.max(3, ((H - B - 8) * v) / hi) : 0;
      const [a, b, c, d] = [i * w + 1, H - B - h, w - 2, Math.min(4, h)];
      return `${h ? `<path class="col" d="M${a} ${H - B}v${-(h - d)}q0 ${-d} ${d} ${-d}h${c - 2 * d}q${d} 0 ${d} ${d}v${h - d}z"/>` : ''}<rect class="hit" data-tip="${i}:00, ${num(v)} visits" x="${i * w}" y="0" width="${w}" height="${H - B}"/>${i % 6 === 0 ? `<text x="${a}" y="${H - 4}">${i}:00</text>` : ''}`;
    })
    .join('')}<line class="grid" x1="0" x2="${W}" y1="${H - B}" y2="${H - B}"/></svg>`;
}

// ---------- the page ----------
const PAGE = { home: 'Home', game: 'Game pages', privacy: 'Privacy', 'not-found': 'Page not found', cities: 'City vs City', mystery: 'Daily Mystery', make: 'Make a puzzle', island: 'Your island', practice: 'Practice board' };
const pageName = (k) => PAGE[k] || k[0]?.toUpperCase() + k.slice(1);
/** Events by what they tell us about; the rest of the events have their own section above. */
const FEATURES = [
  ['Playing', { resume: 'Came back to a puzzle in progress', left_unfinished: 'Left with a puzzle unfinished', hint: 'Used a hint', walkthrough: 'Started a walkthrough', play_style: 'Switched Rated / Just for fun', reset: 'Reset a just-for-fun puzzle', replayed: 'Finished a puzzle again after a reset', demo: 'Used the How to play slide controls', target: 'Target time on or off', old_puzzle: 'Opened an archive or custom puzzle', help_open: 'Opened How to play', stats_open: 'Opened their stats', full_set: 'Finished the Full Set', badge: 'Earned a badge', streak_lost: 'Came back after losing a streak', reminder: 'Daily reminder: added or dismissed' }],
  ['Practice boards (first visits on hard days)', { practice_start: 'Started a practice board', practice_finish: 'Finished a practice board', practice_left: 'Left with a practice board unfinished', practice_resume: 'Came back to a practice board' }],
  ['With friends', { share: 'Pressed a share button', share_done: 'Shared it', share_cancel: 'Closed the share sheet', challenge_open: 'Opened a challenge link', challenge_result: 'Finished a challenge', ghost_race: 'Raced a ghost', play_friends: 'Pressed Play this with friends', league_create: 'Made a league', league_declined: 'Said not now to a league invite', league_invited: 'Opened a league invite', league_join: 'Joined a league', league_board: 'Looked at a league board', vault_open: 'Opened a League Vault', puzzle_made: 'Made a puzzle', city_pick: 'Picked a city', mystery_guess: 'Guessed the Mystery', embed_copy: 'Copied the embed code' }],
  ['Tips on the home page', { tip_shown: 'Was shown a tip', tip_follow: 'Pressed Show me', tip_open: 'Opened the feature from the tip', tip_closed: 'Closed a tip', tips_off: 'Turned tips off' }],
  ['Accounts', { signin_seen: 'Saw the sign-in box', email_sent: 'Was sent an email', signed_in: 'Signed in', username_set: 'Picked a username', signin_error: 'Sign-in went wrong', signed_out: 'Signed out' }],
];

function draw(d) {
  const all = Object.keys(d.byDay).sort();
  const today = site.today;
  const cur = all.filter((x) => x >= d.from);
  const now = sum(cur.map((x) => d.byDay[x]));
  const before = sum(all.filter((x) => x < d.from).map((x) => d.byDay[x]));
  const hasBefore = d.first && d.first <= d.start;
  const delta = (a, b, up = true) => {
    if (!hasBefore || !b) return '<small>no earlier period yet</small>';
    const p = Math.round((100 * (a - b)) / b);
    return `<small class="${p === 0 ? '' : p > 0 === up ? 'up' : 'down'}">${p > 0 ? '+' : ''}${p}% on the ${d.days} days before</small>`;
  };
  const tile = (label, value, note) => `<div class="st-tile"><span>${label}</span><b>${value}</b>${note}</div>`;

  // came back: new players of day X seen again exactly N days later, only days old enough to know
  const back = (n) => {
    let base = 0, got = 0;
    for (const [day, later, k] of d.people.back) {
      if (Date.parse(day) + (n + 1) * 864e5 > Date.parse(today)) continue;
      if (later === 0) base += k;
      if (later === n) got += k;
    }
    return { base, got };
  };
  const d1 = back(1);
  // the same by where each new player first came from; places past the first 12 are added up as Other
  const BACK = [1, 3, 7, 14, 30];
  const bySource = () => {
    const rows = new Map();
    for (const [day, name, later, n] of d.people.sources) {
      const r = rows.get(name) || rows.set(name, { name, all: 0, fin: 0, base: {}, got: {} }).get(name);
      if (later === -1) r.fin += n;
      if (later === 0) r.all += n;
      for (const k of BACK) {
        if (Date.parse(day) + (k + 1) * 864e5 > Date.parse(today)) continue;
        if (later === 0) r.base[k] = (r.base[k] || 0) + n;
        if (later === k) r.got[k] = (r.got[k] || 0) + n;
      }
    }
    const list = [...rows.values()].sort((a, b) => (a.name === 'Other') - (b.name === 'Other') || b.all - a.all);
    const other = list.slice(12).reduce((o, r) => {
      (o.all += r.all), (o.fin += r.fin);
      for (const k of BACK) (o.base[k] = (o.base[k] || 0) + (r.base[k] || 0)), (o.got[k] = (o.got[k] || 0) + (r.got[k] || 0));
      return o;
    }, { name: 'Other', all: 0, fin: 0, base: {}, got: {} });
    return other.all ? [...list.slice(0, 12), other] : list;
  };
  const share = (got, base) => (base ? `${pct(got, base)}<small class="st-of">${num(got)} of ${num(base)}</small>` : '–');
  const sourceTable = () => {
    if (!d.people.sources) return '<p class="st-none">These numbers need the newest version of the score server.</p>';
    const list = bySource();
    if (!list.length) return '<p class="st-none">No new players yet.</p>';
    return `<div class="st-scroll"><table class="st-sources"><tr><th>First came from</th><th>New players</th><th>Finished a puzzle</th>${BACK.map((n) => `<th>Back after ${n} day${n > 1 ? 's' : ''}</th>`).join('')}</tr>${list
      .map((r) => `<tr><td>${esc(r.name)}</td><td>${num(r.all)}</td><td>${share(r.fin, r.all)}</td>${BACK.map((n) => `<td>${share(r.got[n] || 0, r.base[n] || 0)}</td>`).join('')}</tr>`)
      .join('')}</table></div>`;
  };
  const starts = now.get('ev', 'start');
  const finishes = now.get('ev', 'finish');
  const pStarts = before.get('ev', 'start');
  const pFin = before.get('ev', 'finish');
  const visitors = now.get('total').u;
  const points = [];
  for (let x = d.first > d.from ? d.first : d.from; x <= today; x = new Date(Date.parse(x) + 864e5).toISOString().slice(0, 10)) points.push(x);
  // the lines stop at yesterday: a day still going would always look like a drop
  const full = points.length > 1 ? points.filter((x) => x < today) : points;
  const per = (f) => full.map((x) => [x, d.byDay[x] ? f(sum([d.byDay[x]])) : 0]);

  const week = full.filter((x) => x < today).slice(-7);
  const crowd = week.reduce((a, x) => a + (d.byDay[x] ? sum([d.byDay[x]]).get('who', 'finish').u : 0), 0) / Math.max(1, week.length);

  const funnel = [['Visited', visitors], ['Made a move', now.get('who', 'start').u], ['Finished a puzzle', now.get('who', 'finish').u], ['Pressed share', now.get('who', 'share').u]];

  const games = site.ALL_GAMES.map((g) => {
    const s = now.get('ev', 'start', g.slug);
    const f = now.get('ev', 'finish', g.slug);
    const won = now.get('ev', 'finish', g.slug, 'won').n;
    const lost = now.get('ev', 'finish', g.slug, 'lost').n;
    const avg = (m) => { const x = now.get('fin', g.slug, m); return x.n ? (x.t / x.n).toFixed(1) : '–'; };
    const felt = (k) => now.get('ev', 'feedback', g.slug, k).n;
    const v = now.get('page', 'game', g.slug);
    const visits = (k) => now.get('ev', 'game_visit', g.slug, k).n;
    return { g, v, s, f, won, lost, avg, easy: felt('easy'), right: felt('right'), hard: felt('hard'), share: now.get('ev', 'share', g.slug).n, walk: now.get('ev', 'finish', g.slug, 'walkthrough').n, next: visits('next day'), known: visits('next day') + visits('later') + visits('first time') };
  }).filter((x) => x.v.n).sort((a, b) => b.f.n - a.f.n || b.v.u - a.v.u);

  const puzzles = new Map();
  for (const x of cur) for (const [s, a, b, c, n] of d.byDay[x]) if (s === 'puz') { const p = puzzles.get(`${a} ${b}`) || puzzles.set(`${a} ${b}`, { a, b }).get(`${a} ${b}`); p[c] = (p[c] || 0) + n; }
  const done = (p) => (p.won || 0) + (p.lost || 0) + (p.walkthrough || 0);
  const tough = [...puzzles.values()].filter((p) => (p.start || 0) >= 5 && p.b < today).sort((p, r) => done(p) / p.start - done(r) / r.start).slice(0, 12);

  const errors = now.list('ev', 3, 'error').sort((a, b) => b.n - a.n).slice(0, 12);
  const vit = [['Main content shows', 'lcp', 2.5, clock], ['Reacts to a tap', 'inp', 0.2, (v) => `${Math.round(v * 1000)} ms`], ['Layout shift', 'cls', 0.1, (v) => v.toFixed(2)]];
  const devs = ['phone', 'tablet', 'computer'];

  $('st').innerHTML = `
  <div class="st-tiles">
    ${tile('Known players', num(d.people.now), delta(d.people.now, d.people.before))}
    ${tile('Visitors a day', num(visitors / Math.max(1, points.length)), delta(visitors, before.get('total').u))}
    ${tile('Puzzles finished', num(finishes.n), delta(finishes.n, pFin.n))}
    ${tile('Finished once started', pct(finishes.n, starts.n), delta(starts.n && finishes.n / starts.n, pStarts.n && pFin.n / pStarts.n))}
    ${tile('Back the next day', pct(d1.got, d1.base), `<small>of ${num(d1.base)} new players</small>`)}
  </div>
  <p class="st-sub" style="margin-top:10px">Known players leaves out Europe and embeds, where people are only counted a day at a time. Everything else includes them.</p>
  <div class="st-two">${dayLine('Visitors per day', per((x) => x.get('total').u))}${dayLine('Puzzles finished per day', per((x) => x.get('ev', 'finish').n))}</div>

  ${section('Do they come back?', 'New players of each day, seen again that many days later. Counted only where enough days have passed.', `<div class="st-two">
    ${block('New players who returned', `<table><tr><th>After</th><th>New players</th><th>Came back</th><th>Share</th></tr>${[1, 3, 7, 14, 30].map((n) => { const x = back(n); return `<tr><td>${n} day${n > 1 ? 's' : ''}</td><td>${num(x.base)}</td><td>${num(x.got)}</td><td>${pct(x.got, x.base)}</td></tr>`; }).join('')}</table>`)}
    ${block('Visitors by how long they have played', bars(now.list('age', 1)))}</div>`)}

  ${section('Which sources bring players who stay?', `New players since ${d.people.since ? short(d.people.since) : 'counting began'}, by the first place each one came from. A later visit from somewhere else doesn't move them. "Back after 7 days" means seen again exactly 7 days later, counted only for players whose 7 days have passed. Players in the EU, the EEA, the UK and Switzerland aren't here: we keep no id for them, so we can't know who returns.`, sourceTable())}

  ${section('Enough players for public rankings?', 'City vs City, the public leaderboard and the Mystery solvers\' wall are switched on and off in site.config.json ("show"). This one number says when they would look alive.', `<div class="st-tiles">${tile('Players finishing a puzzle, a day', num(crowd), `<small>average of the last ${week.length} full day${week.length === 1 ? '' : 's'}. Suggested: 100 or more</small>`)}</div>`)}

  ${section('How far do they get?', 'People per day who reached each step, added up over the period.', `<ul class="st-bars">${funnel.map(([k, u]) => `<li><span>${k}</span><span><i style="width:${visitors ? (100 * u) / visitors : 0}%"></i></span><em>${num(u)}<small>${pct(u, visitors)}</small></em></li>`).join('')}</ul>`)}

  ${section('Games', 'Times are the middle player (median). Refused moves are taps the game had to explain: a high number means the rules or controls confuse people.', games.length ? `<div class="st-scroll"><table><tr><th>Game</th><th>Visitors</th><th>Started</th><th>Finished</th><th>Won</th><th>Solve time</th><th>Before 1st move</th><th>Mistakes</th><th>Hints</th><th>Refused moves</th><th>Walk&shy;throughs</th><th>Shares</th><th>Back next day</th><th>Too easy</th><th>Just right</th><th>Too hard</th></tr>${games.map((x) => `<tr><td>${esc(x.g.title)}</td><td>${num(x.v.u)}</td><td>${num(x.s.n)}</td><td>${pct(x.f.n, x.s.n)}</td><td>${pct(x.won, x.won + x.lost)}</td><td>${clock(now.spread(0.5, 'finish', x.g.slug))}</td><td>${clock(now.spread(0.5, 'start', x.g.slug))}</td><td>${x.avg('mistakes')}</td><td>${x.avg('hints')}</td><td>${x.avg('bad')}</td><td>${num(x.walk)}</td><td>${num(x.share)}</td><td>${pct(x.next, x.known)}</td><td>${num(x.easy)}</td><td>${num(x.right)}</td><td>${num(x.hard)}</td></tr>`).join('')}</table></div>` : '<p class="st-none">No games played yet.</p>')}

  ${section('Puzzles people gave up on', 'The days with the fewest finishes, among puzzles at least 5 people started.', tough.length ? `<div class="st-scroll"><table><tr><th>Puzzle</th><th>Started</th><th>Finished</th><th>Walkthroughs</th><th>Too easy</th><th>Too hard</th></tr>${tough.map((p) => `<tr><td><a class="pf-link" href="../${esc(p.a)}/?date=${esc(p.b)}">${esc(titleOf(p.a))}, ${short(p.b)}</a></td><td>${p.start}</td><td>${pct(done(p), p.start)}</td><td>${p.walkthrough || 0}</td><td>${p['felt easy'] || 0}</td><td>${p['felt hard'] || 0}</td></tr>`).join('')}</table></div>` : '<p class="st-none">Not enough plays yet.</p>')}

  ${section('What they use', 'Open a row to see the breakdown. The number is how many times it happened.', FEATURES.map(([h, evs]) => `<h3 style="margin-top:22px">${h}</h3>${Object.entries(evs).map(([name, label]) => {
    const x = now.get('ev', name);
    const keys = now.list('ev', 3, name).filter((k) => k.k);
    const places = now.list('ev', 2, name);
    return x.n ? `<details><summary><b>${label}</b><em>${num(x.n)}</em></summary><div class="st-two">${keys.length ? block('By kind', bars(keys, { by: 'n' })) : ''}${places.length ? block('Where', bars(places, { by: 'n', name: (k) => (site.ALL_GAMES.some((g) => g.slug === k) ? titleOf(k) : pageName(k)) })) : ''}</div></details>` : '';
  }).join('') || '<p class="st-none">Nothing yet.</p>'}`).join(''))}

  ${section('Pages', 'Time is the average per view while the page is in front and in use.', `<div class="st-scroll"><table><tr><th>Page</th><th>Views</th><th>Visitors</th><th>Time</th></tr>${now.list('page', 1).sort((a, b) => b.n - a.n).map((p) => `<tr><td>${esc(pageName(p.k))}</td><td>${num(p.n)}</td><td>${num(p.u)}</td><td>${clock(p.n ? p.t / p.n : null)}</td></tr>`).join('')}</table></div>
    <div class="st-two">${block('Links they follow', bars(now.list('ev', 3, 'go'), { by: 'n', max: 12, name: plain }))}${block('Buttons they press', bars(now.list('ev', 3, 'click'), { by: 'n', max: 12, name: plain }))}</div>`)}

  ${section('Who they are', 'Visits, not people, so someone who comes back twice in a day counts twice.', `<div class="st-two">
    ${block('Where they came from', bars(now.list('src', 1), { by: 'n' }))}
    ${block('Country', bars(now.list('country', 1), { by: 'n', name: country }))}
    ${block('Hour of the day (their time)', hourColumns(now.list('hour', 1)))}
    ${block('Device', bars(now.list('device', 1), { by: 'n' }))}
    ${block('Language', bars(now.list('lang', 1), { by: 'n', name: language }))}
    ${block('Browser', bars(now.list('browser', 1), { by: 'n' }))}
    ${block('System', bars(now.list('os', 1), { by: 'n' }))}
    ${block('Light or dark', bars(now.list('theme', 1)))}</div>`)}

  ${section('Score server', 'Counted from the scores themselves, so it includes players who turned usage stats off.', `<table><tr><th></th><th>In all</th><th>New in this period</th></tr>
    ${[['Accounts', d.scores.accounts], ['Leagues', d.scores.leagues], ['League members', d.scores.members]].map(([k, x]) => `<tr><td>${k}</td><td>${num(x.n)}</td><td>${num(x.fresh || 0)}</td></tr>`).join('')}
    <tr><td>Daily results sent</td><td></td><td>${num(d.scores.results.n)} from ${num(d.scores.results.players)} players</td></tr></table>`)}

  ${section('Speed and errors', 'Three in four visits are at least this fast. Good is under 2.5s, 200 ms and 0.1.', `<div class="st-scroll"><table><tr><th></th>${devs.map((x) => `<th>${x[0].toUpperCase() + x.slice(1)}</th>`).join('')}</tr>${vit.map(([label, name, , f]) => `<tr><td>${label}</td>${devs.map((x) => { const v = now.spread(0.75, name, x); return `<td>${v === null ? '–' : f(v)}</td>`; }).join('')}</tr>`).join('')}</table></div>
    <div class="st-two">${block('Errors', errors.length ? `<table><tr><th>Message</th><th>Times</th></tr>${errors.map((e) => `<tr><td class="wrap">${esc(e.k)}</td><td>${num(e.n)}</td></tr>`).join('')}</table>` : '<p class="st-none">None.</p>')}
    ${block('Failed calls to the score server', bars(now.list('ev', 3, 'api_fail'), { by: 'n' }))}
    ${block('Moves the games refused', bars(now.list('ev', 3, 'refused'), { by: 'n', max: 12 }))}</div>`)}`;
  document.querySelectorAll('.st svg[data-line]').forEach(hover);
}

/** 'pfFelt:right' -> 'felt: right', 'hub-cards: stars' -> 'home games: stars' */
const plain = (k) => k.replace(/^pf-?/, '').replace(/^hub-cards/, 'home games').replace(/^hub-/, 'home ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/:\s*/, ': ').toLowerCase();
const names = (type) => { try { return new Intl.DisplayNames(['en'], { type }); } catch { return null; } };
const regions = names('region');
const langs = names('language');
const say = (n, k) => { try { return n?.of(k) || k; } catch { return k; } };
const country = (k) => (/^[A-Z]{2}$/.test(k) ? say(regions, k) : 'Unknown');
const language = (k) => (k ? say(langs, k) : 'Unknown');

// ---------- reading values off a chart ----------
const tip = $('st-tip');
function showTip(text, x, y) {
  tip.textContent = text;
  tip.hidden = false;
  const w = tip.offsetWidth;
  tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, x - w / 2))}px`;
  tip.style.top = `${Math.max(8, y - 42)}px`;
}
function hover(svg) {
  const pts = JSON.parse(svg.dataset.line);
  const [l, r, W, hi, T, bottom] = svg.dataset.geo.split(',').map(Number);
  let at = pts.length - 1;
  const show = (i) => {
    at = Math.max(0, Math.min(pts.length - 1, i));
    const box = svg.getBoundingClientRect();
    const x = l + ((r - l) * at) / Math.max(1, pts.length - 1);
    const y = T + ((bottom - T) * (hi - pts[at][1])) / hi;
    svg.querySelector('.mark').removeAttribute('hidden');
    svg.querySelector('.cross').setAttribute('x1', x), svg.querySelector('.cross').setAttribute('x2', x);
    svg.querySelector('.dot').setAttribute('cx', x), svg.querySelector('.dot').setAttribute('cy', y);
    showTip(`${short(pts[at][0])}: ${num(pts[at][1])}`, box.left + (x / W) * box.width, box.top + (y / W) * box.width);
  };
  const hide = () => ((tip.hidden = true), svg.querySelector('.mark').setAttribute('hidden', ''));
  svg.addEventListener('pointermove', (e) => {
    const box = svg.getBoundingClientRect();
    show(Math.round(((((e.clientX - box.left) / box.width) * W - l) / (r - l)) * (pts.length - 1)));
  });
  svg.addEventListener('pointerleave', hide);
  svg.addEventListener('blur', hide);
  svg.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') show(at - 1);
    else if (e.key === 'ArrowRight') show(at + 1);
    else return;
    e.preventDefault();
  });
}
document.addEventListener('pointerover', (e) => {
  const t = e.target.closest?.('[data-tip]');
  if (t) { const b = t.getBoundingClientRect(); showTip(t.dataset.tip, b.left + b.width / 2, b.top + 20); }
});
document.addEventListener('pointerout', (e) => e.target.closest?.('[data-tip]') && (tip.hidden = true));

// ---------- load ----------
let asked = 0;
async function load() {
  const mine = ++asked;
  $('st-range').innerHTML = [7, 28, 90].map((n) => `<button class="ar-tab ${n === days ? 'on' : ''}" data-n="${n}">Last ${n} days</button>`).join('');
  const note = $('st-note');
  note.hidden = false;
  note.textContent = 'Adding up the days…';
  try {
    let d;
    for (let go = 0; go < 20; go++) {
      d = await site.api(`/stats?days=${days}`);
      if (mine !== asked) return;
      if (!d.more) break;
    }
    $('st-sign').hidden = true;
    $('st-range').hidden = false;
    // only shown to the owner, once the server has let them in
    if (!$('st-review')) note.insertAdjacentHTML('afterend', '<p id="st-review"><a class="pf-link" href="../review/">Players to review →</a></p>');
    if (!d.ready) return (note.textContent = "Usage stats aren't switched on yet: the score server has no stats database (see server/wrangler.toml).");
    if (!d.first) return (note.textContent = 'Nothing counted yet. Numbers show up here within about ten minutes of the first visit.');
    note.textContent = d.first > d.from ? `Counting since ${short(d.first)}. Today's numbers are up to ten minutes old.` : "Today's numbers are up to ten minutes old.";
    draw(d);
  } catch (e) {
    if (mine !== asked) return;
    if (e.status === 401) {
      note.textContent = "Sign in with the site owner's account to see how Puzzlix is used.";
      $('st-sign').hidden = false;
      return mountSignIn($('st-sign'), (acc) => acc && load());
    }
    note.textContent = e.message + '.';
  }
}
$('st-range').onclick = (e) => {
  const b = e.target.closest('[data-n]');
  if (!b) return;
  days = Number(b.dataset.n);
  history.replaceState(null, '', `?days=${days}`);
  load();
};
site.setupTheme();
if (!site.online()) $('st-note').textContent = 'Stats need the score server.';
else load();
