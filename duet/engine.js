// Puzzlix engine: everything a daily puzzle needs except the puzzle itself.
// A game plugs in through rules.js (logic + rendering) and puzzles.js (a dated list).
// See CLAUDE.md for the rules contract.
import rules from './rules.js';
import puzzles from './puzzles.js';
import { localDateStr, addDays, diffDays, isDateStr } from '../assets/dates.js';
import * as site from '../assets/site.js';
import { difficultyOf, DIFFICULTY } from '../assets/scoring.js';
import { tierOf, fmtRating, fmtChange } from '../assets/rating.js';

const CFG = window.PF_CONFIG || {};
const $ = (id) => document.getElementById(id);

// ---------- which day are we playing? ----------
const today = localDateStr();
const params = new URLSearchParams(location.search);
let date = today;
const asked = params.get('date');
if (asked && isDateStr(asked) && (CFG.allowFuture || asked <= today)) date = asked;
// A player-made puzzle (?p=...) from the maker page: games opt in with rules.maker. Games played between two
// people by link (rules.linkGames, e.g. Crossfire) use the same kind of link, one saved game per link.
const custom = (() => {
  if (!(rules.maker || rules.linkGames) || !params.get('p')) return null;
  const c = site.decodeCustom(params.get('p'));
  if (!c) return { broken: true };
  const p = { ...c.p, date: today };
  const err = rules.validatePuzzle?.(p);
  return err ? { broken: true } : { author: c.a, puzzle: p, key: 'c' + site.hash(params.get('p')) };
})();
// Embedded on another site (?embed=1): compact page, links open Puzzlix in a new tab, no ads.
const embed = params.has('embed');
// live = today in production; archive = a past day in production (no streaks); preview = dev/playtest;
// custom = a puzzle a friend made (never touches stats).
const mode = custom ? 'custom' : CFG.dev ? 'preview' : date === today ? 'live' : 'archive';
const isPreview = mode !== 'live';
const sorted = [...puzzles].sort((a, b) => (a.date < b.date ? -1 : 1));
const firstDate = sorted.length ? sorted[0].date : today;
const puzzle = custom ? custom.puzzle || null : puzzles.find((p) => p.date === date) || null;
// Where this play is saved: the date, or a key made from a custom puzzle's link.
const rkey = custom?.key || date;
/** Stats, streaks, scores and the Trio only count real daily plays. */
const counts = mode === 'live' || mode === 'preview';
const number = diffDays(firstDate, date) + 1;
// A friend's challenge link (?vs=...): their result on this same puzzle. Ignored if it's our own link.
const vs = (() => {
  const c = params.get('vs') ? site.decodeChallenge(params.get('vs')) : null;
  return c && c.p !== site.playerId(CFG.dev ? 'preview' : 'live').slice(0, 6) ? c : null;
})();

// ---------- storage (preview/playtest never touches real stats) ----------
const KEY = site.storeKey(rules.id, mode);
function loadStore() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}
const store = Object.assign(
  { results: {}, stats: { played: 0, wins: 0, streak: 0, maxStreak: 0, lastWin: null, dist: {} }, seen: {} },
  loadStore()
);
function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    /* storage full or blocked: game still works for this visit */
  }
}

// ---------- analytics hook ----------
// Events: visit, return_next_day, start, finish, share, help_open, stats_open.
// Sends to GA4 (gtag) if configured, a beacon URL if configured, window.dataLayer always,
// and window.pfAnalytics(event, props) if a page wants its own handler.
function track(event, props = {}) {
  const payload = { game: rules.id, date, puzzle: number, preview: isPreview, mode, embed, ...props };
  try {
    (window.dataLayer = window.dataLayer || []).push({ event: `pf_${event}`, ...payload });
    if (!CFG.dev && typeof window.gtag === 'function') window.gtag('event', `pf_${event}`, payload);
    if (!CFG.dev && CFG.analytics?.beaconUrl && navigator.sendBeacon) {
      navigator.sendBeacon(CFG.analytics.beaconUrl, JSON.stringify({ event, ...payload }));
    }
    if (typeof window.pfAnalytics === 'function') window.pfAnalytics(event, payload);
    if (CFG.dev) console.debug('[pf]', event, payload);
  } catch {
    /* analytics must never break the game */
  }
}

function trackVisit() {
  const seen = store.seen;
  const first = seen.first || today;
  const last = seen.last || null;
  const props = { days_since_first: diffDays(first, today), days_since_last: last ? diffDays(last, today) : null, new_player: !seen.first };
  track('visit', props);
  if (last && last === addDays(today, -1)) track('return_next_day', props);
  if (last !== today) seen.days = (seen.days || 0) + 1;
  store.seen = { ...seen, first, last: today, days: seen.days || 1 };
  persist();
}

// ---------- game state ----------
// An archive visit to a day the player already played live shows that result.
const liveRec = mode === 'archive' ? site.readStore(rules.id, 'live').results?.[date] : null;
const saved = store.results[rkey] || liveRec;
let state = saved?.state ?? (puzzle ? rules.init(puzzle) : null);
let started = !!saved;
// Per-day extras the engine tracks for every game: active play time (paused while the tab is hidden).
const meta = saved?.meta || { elapsedMs: 0 };
if (!meta.moves) meta.moves = []; // every accepted move, so the score server can replay and check the result
if (!meta.times && !meta.moves.length) meta.times = []; // ms of play when each move was made (Ghost Race)

function fmtTime(ms) {
  const t = Math.round(ms / 1000);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const p = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(t % 60)}` : `${m}:${p(t % 60)}`;
}
/** Passed as the 3rd argument to every scoring hook (shareRows, shareSummary, statsBucket, win/loseMessage). */
function extra() {
  return { elapsedMs: meta.elapsedMs, time: fmtTime(meta.elapsedMs), date, number, preview: isPreview };
}
/** Which bar of the stats chart today's result lands in. */
function bucketOf(won) {
  if (rules.statsBucket) return String(rules.statsBucket(state, puzzle, extra()));
  if (!won) return 'X';
  return String(rules.attempts ? rules.attempts(state, puzzle) : 'win');
}
function bucketList() {
  if (rules.statsBuckets) return rules.statsBuckets.map(String);
  if (rules.maxAttempts) return [...Array(rules.maxAttempts)].map((_, i) => String(i + 1)).concat('X');
  return null;
}

function status() {
  return puzzle ? rules.status(state, puzzle) : 'none';
}

function dispatch(move) {
  if (!puzzle || status() !== 'playing') return { error: 'finished' };
  let res;
  try {
    res = rules.applyMove(state, move, puzzle) || {};
  } catch (e) {
    console.error(e);
    return { error: 'bad move' };
  }
  if (res.error) {
    if (res.message !== false) {
      toast(res.message || res.error);
      site.bump($('pf-game'), 'pf-shake');
      site.haptic([25, 40, 25]);
    }
    return res;
  }
  if (res.message) toast(res.message);
  site.haptic(8);
  state = res.state;
  meta.moves.push(move);
  const at = Math.round(playMs());
  if (meta.times) meta.times.push(at);
  if (!started) {
    started = true;
    track('start');
  }
  const st = status();
  if (st !== 'playing') {
    // stop the clock on the final move, so the result card, the share text and the ghost all show one time
    meta.elapsedMs = at;
    lastTick = Date.now();
  }
  store.results[rkey] = { state, done: st !== 'playing', meta };
  if (st !== 'playing') finish(st === 'won');
  persist();
  render();
  if (st !== 'playing') celebrate(st === 'won');
  return res;
}

function finish(won) {
  const s = store.stats;
  const attempts = rules.attempts ? rules.attempts(state, puzzle) : null;
  const bucket = bucketOf(won);
  meta.bucket = bucket;
  meta.finishedAt = Date.now();
  Object.assign(store.results[rkey], { won, summary: rules.shareSummary ? rules.shareSummary(state, puzzle, extra()) : '' });
  if (!counts) {
    // Past and custom puzzles are for fun: they never touch streaks or the stats chart.
    track('finish', { won, attempts, result: bucket, seconds: Math.round(meta.elapsedMs / 1000), archive: mode === 'archive', custom: mode === 'custom' });
    persist();
    return;
  }
  s.played++;
  if (won) {
    s.wins++;
    s.streak = s.lastWin === addDays(date, -1) ? s.streak + 1 : 1;
    s.lastWin = date;
    s.maxStreak = Math.max(s.maxStreak, s.streak);
  } else {
    s.streak = 0;
  }
  s.dist[bucket] = (s.dist[bucket] || 0) + 1;
  track('finish', { won, attempts, result: bucket, seconds: Math.round(meta.elapsedMs / 1000), streak: s.streak });
  persist();
  sendScore();
  // Daily Trio: every game finished on the same day.
  const site_ = site.readSite(mode);
  if (date === today && site.GAMES.length > 1 && site.doneOn(date, mode).length === site.GAMES.length && !site_.trio.includes(date) && site.GAMES.some((g) => g.slug === rules.id)) {
    site_.trio.push(date);
    site.writeSite(site_, mode);
    trioJustDone = true;
    track('trio', { trio_days: site_.trio.length });
  }
  newBadges = site.claimBadges(mode);
  // The result card shows first; stats open only from a button (header 📊 or the card's Stats button).
}

let trioJustDone = false;
let newBadges = [];
function celebrate(won) {
  const g = $('pf-game');
  if (won) {
    site.bump(g, 'pf-celebrate');
    site.haptic([20, 60, 20, 60, 40]);
    setTimeout(() => site.confetti(trioJustDone ? { count: 260, spread: 1.3 } : {}), 250);
  } else {
    site.bump(g, 'pf-shake');
    site.haptic([60, 50, 60]);
  }
  const msgs = [];
  if (trioJustDone) msgs.push(`🏆 ${site.TRIO_NAME} complete!`);
  for (const b of newBadges) msgs.push(`${b.icon} Badge unlocked: ${b.name}`);
  msgs.forEach((m, i) => setTimeout(() => toast(m, 2200), 900 + i * 2400));
}

/** Streak as the player sees it: broken if they skipped a day. */
function liveStreak() {
  const s = store.stats;
  if (!s.lastWin) return 0;
  return diffDays(s.lastWin, today) <= 1 ? s.streak : 0;
}

// ---------- share ----------
function shareText() {
  const rows = rules.shareRows(state, puzzle, extra());
  if (mode === 'custom' && rules.linkShare) return rules.linkShare(state, puzzle, { url: location.href, nick: site.getNick() });
  if (mode === 'custom') {
    const by = custom.author ? ` by ${custom.author}` : '';
    const sum = rules.shareSummary ? rules.shareSummary(state, puzzle, extra()) : '';
    return `${rules.title} 🛠️ custom puzzle${by} ${sum}\n\n${rows.join('\n')}\n\nTry it 👉 ${location.origin}${location.pathname}?p=${params.get('p')}\nMake your own 👉 ${siteRoot()}/make/`;
  }
  const summary = rules.shareSummary ? rules.shareSummary(state, puzzle, extra()) : '';
  const url = CFG.siteUrl ? `${CFG.siteUrl.replace(/\/$/, '')}/${rules.id}/` : location.origin + location.pathname;
  const streak = mode === 'live' && liveStreak() > 1 ? ` 🔥${liveStreak()}` : '';
  const trio = date === today && site.GAMES.length > 1 && site.doneOn(date, mode).length === site.GAMES.length ? `\n${site.TRIO_NAME} done 🏆` : '';
  // The link is a challenge: the friend gets this exact puzzle and a side-by-side result at the end.
  const won = status() === 'won';
  const vs = site.encodeChallenge({ n: site.getNick(), s: summary, b: bucketOf(won), r: rows.join('|'), p: site.playerId(mode).slice(0, 6), t: Math.round(meta.elapsedMs / 1000) });
  const gh = ghostCode();
  const hook = mode === 'archive' ? `From the archive 📚 Beat me 👉` : won ? `Race my ghost 👻 👉` : `Can you crack it? 👉`;
  return `${rules.title} #${number} ${summary}${streak}\n\n${rows.join('\n')}\n${trio}\n${hook} ${url}?date=${date}&vs=${vs}${gh ? `&gh=${gh}` : ''}`;
}

/**
 * Ghost Race: your timed solve rides along in the challenge link. A live result the score server already has is
 * fetched from there by player id (short link); otherwise (no server, archive, playtest, not sent yet) it's packed in.
 */
function ghostCode() {
  if (!meta.times || meta.times.length !== meta.moves.length || status() !== 'won' || mode === 'custom') return '';
  if (site.online() && mode === 'live' && store.results[rkey]?.sent) return '';
  const code = site.encodeGhost(meta);
  return code.length <= 2400 ? code : '';
}

const siteRoot = () => (CFG.siteUrl ? CFG.siteUrl.replace(/\/$/, '') : location.origin);

/** The result as a picture: looks far better than emoji text in WhatsApp. */
function cardImage() {
  const won = status() === 'won';
  return site.resultCard({
    title: rules.title,
    icon: rules.icon,
    accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
    number: mode === 'custom' ? null : number,
    date,
    summary: rules.shareSummary ? rules.shareSummary(state, puzzle, extra()) : '',
    message: won ? rules.winMessage?.(state, puzzle, extra()) || 'Solved!' : 'So close!',
    rows: rules.shareRows(state, puzzle, extra()),
    streak: mode === 'live' ? liveStreak() : 0,
    url: `${siteRoot().replace(/^https?:\/\//, '')}/${rules.id}`,
  });
}

async function shareImage() {
  track('share', { image: true });
  const blob = await cardImage();
  const file = new File([blob], `puzzlix-${rules.id}-${number}.png`, { type: 'image/png' });
  const text = shareText();
  if (navigator.canShare?.({ files: [file] })) {
    try {
      return await navigator.share({ files: [file], text });
    } catch (e) {
      if (e?.name === 'AbortError') return;
    }
  }
  // Desktop: show the card to save, and copy the text with its link.
  const url = URL.createObjectURL(blob);
  openModal(`<h2>🖼️ Your result card</h2><img class="pf-card-img" src="${url}" alt="${rules.title} result card">
    <p style="text-align:center;margin:14px 0 0"><a class="pf-btn" href="${url}" download="${file.name}">⬇️ Save image</a></p>
    <p class="pf-note">Then paste it in your chat. The link is copied too.</p>`);
  try {
    await navigator.clipboard.writeText(text);
  } catch {}
}

async function share() {
  const text = shareText();
  track('share');
  const mobile = matchMedia('(pointer: coarse)').matches;
  // Phones: share the picture card with the text and link (WhatsApp shows both).
  if (mobile && navigator.share) {
    try {
      const blob = await cardImage();
      const file = new File([blob], `puzzlix-${rules.id}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        track('share', { image: true });
        return await navigator.share({ files: [file], text });
      }
    } catch (e) {
      if (e?.name === 'AbortError') return;
    }
    try {
      await navigator.share({ text });
      return;
    } catch (e) {
      if (e?.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied! Paste it anywhere');
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    toast('Copied!');
  }
}

// ---------- UI ----------
let toastTimer;
function toast(msg, ms = 1600) {
  const t = $('pf-toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

/** Tells screen readers something that has no visible toast (e.g. "The computer took 7"). Hidden, polite. */
function announce(msg) {
  let el = $('pf-sr');
  if (!el) {
    el = document.createElement('div');
    el.id = 'pf-sr';
    el.setAttribute('aria-live', 'polite');
    el.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
    document.body.append(el);
  }
  // clear first so the same words twice in a row are read again
  el.textContent = '';
  setTimeout(() => (el.textContent = msg), 60);
}

function openModal(html) {
  $('pf-modal-body').innerHTML = html;
  $('pf-modal').hidden = false;
}
function closeModal() {
  $('pf-modal').hidden = true;
}

function showHelp() {
  track('help_open');
  openModal(`<h2>${rules.icon || ''} How to play</h2>${rules.howToPlay}<p class="pf-next">A new puzzle every day at local midnight. Play all ${site.GAMES.length || ''} games for the <b>${site.TRIO_NAME}</b> 🏆</p>
    ${!saved && status() === 'playing' ? `<p style="text-align:center;margin:16px 0 0"><button class="pf-btn" data-pf-close>Let's play!</button></p>` : ''}`);
}

function showStats(fromFinish = false) {
  if (!fromFinish) track('stats_open');
  // Archive plays never change stats, so the archive page shows the player's real (live) numbers.
  const s = mode === 'archive' ? Object.assign({ played: 0, wins: 0, maxStreak: 0, dist: {} }, site.readStore(rules.id, 'live').stats) : store.stats;
  const streakNow = mode === 'archive' ? liveStreakOf(s) : liveStreak();
  const winPct = s.played ? Math.round((100 * s.wins) / s.played) : 0;
  const keys = bucketList() || [];
  const max = Math.max(1, ...keys.map((k) => s.dist[k] || 0));
  const done = status() === 'won' || status() === 'lost';
  const mine = done && mode !== 'archive' ? meta.bucket ?? bucketOf(status() === 'won') : null;
  const dist = keys.length
    ? `<h3>${rules.statsTitle || 'Guess distribution'}</h3><div class="pf-dist">${keys
        .map((k, i) => {
          const n = s.dist[k] || 0;
          return `<span>${k}</span><div class="bar ${k === mine ? 'today' : ''}" style="width:${Math.max(8, (100 * n) / max)}%;animation-delay:${i * 50}ms">${n}</div>`;
        })
        .join('')}</div>`
    : '';
  const trio = site.GAMES.length > 1 && date === today ? `<h3>Today's ${site.TRIO_NAME}</h3>${site.trioHTML(date, mode, rules.id)}` : '';
  openModal(`<h2>📊 Statistics${CFG.dev ? ' <span class="pf-preview-tag">playtest</span>' : ''}</h2>
    <div class="pf-stats-row">
      <div><b>${s.played}</b><span>Played</span></div>
      <div><b>${winPct}</b><span>Win %</span></div>
      <div><b>${streakNow}${streakNow > 1 ? '🔥' : ''}</b><span>Streak</span></div>
      <div><b>${s.maxStreak}</b><span>Best</span></div>
    </div>
    ${mode === 'archive' ? `<p class="pf-note">Archive puzzles are just for fun: they don't change your stats or streak.</p>` : ''}
    ${dist}${trio}
    ${done ? `<p style="text-align:center;margin:20px 0 4px"><button class="pf-btn" data-pf-share>📤 Share</button></p>
      <p class="pf-next" style="text-align:center">Next puzzle in <b data-pf-countdown>${site.nextCountdown()}</b></p>` : ''}
    <h3>Badges</h3>${site.badgesHTML(mode === 'archive' ? 'live' : mode)}`);
}

// ---------- rating ----------
const difficulty = difficultyOf(puzzle);
const rated = () => counts && date === today && site.online() && !rules.together && !!rules.scoreInfo;
/** Your Puzzlix rating after this game. The score server works it out; until it answers we show a placeholder. */
let ratingGaveUp = false; // the score server didn't answer in time (or is unreachable)
const RATING_WAIT_MS = 3000;
function ratingHTML(rt) {
  if (!rated() || rt === false) return '';
  if (!rt && ratingGaveUp) return `<div class="pf-rating wait off"><span>Puzzlix rating</span><small>Rating unavailable right now</small></div>`;
  if (!rt) return `<div class="pf-rating wait"><span>Puzzlix rating</span><b>…</b></div>`;
  const t = tierOf(rt.r);
  const cls = rt.delta > 0 ? 'up' : rt.delta < 0 ? 'down' : '';
  return `<a class="pf-rating" href="../profile/" style="--tier:${t.color}"><span>${t.name} · Puzzlix rating</span>
    <b>${fmtRating(rt.r, rt.provisional ? 999 : 0)}</b><i class="${cls}">${rt.delta ? fmtChange(rt.delta) : '±0'}</i></a>`;
}

// ---------- score server ----------
let dist = null; // today's results from every player, when the score server is on
function showRating() {
  const pe = $('pf-rating');
  if (pe) pe.innerHTML = ratingHTML(store.results[rkey]?.rating);
}
/** Stop showing "…" if the server hasn't given a rating within RATING_WAIT_MS (or failed). */
function ratingTimeout(rec) {
  const give = () => {
    if (rec.rating) return;
    ratingGaveUp = true;
    showRating();
  };
  setTimeout(give, RATING_WAIT_MS);
  return give;
}
function sendScore() {
  const rec = store.results[rkey];
  if (!site.online() || !rec?.done || !counts || date !== today) return;
  const giveUp = ratingTimeout(rec);
  const won = rec.won ?? status() === 'won';
  const bucket = meta.bucket ?? bucketOf(won);
  const req = rec.sent
    ? site.api(`/dist?game=${rules.id}&date=${date}`)
    : site.api('/score', {
        player: site.playerId(mode),
        nick: site.getNick(),
        game: rules.id,
        date,
        moves: meta.moves,
        times: meta.times?.length === meta.moves.length ? meta.times : undefined,
        seconds: Math.round(meta.elapsedMs / 1000),
        city: site.getCity(),
      });
  req
    .then((d) => {
      dist = d;
      if (d.rating) (rec.rating = d.rating), site.saveRating(d.rating);
      else if (rec.sent && rec.rating === undefined && rated()) loadRating(rec);
      if (!rec.sent) (rec.sent = true), persist();
      const pe = $('pf-rating');
      if (pe) pe.innerHTML = ratingHTML(rec.rating);
      const el = $('pf-beat');
      if (el) el.innerHTML = site.beatLine(dist, bucket, bucketList(), won);
      loadLeagueLine();
    })
    .catch(() => {
      /* offline or server down: try again next visit */
      giveUp();
    });
}

// ---------- "You beat 5 of your 7 league friends today" ----------
let leagueBoard = null; // today's board of your first league, once the server has your result
function loadLeagueLine() {
  const lg = site.myLeagues(mode)[0];
  if (!lg || !counts || date !== today || leagueBoard) return;
  site
    .api(`/leagues/${encodeURIComponent(lg.id)}?date=${date}&player=${site.playerId(mode)}`)
    .then((b) => {
      if (!b.member) return;
      leagueBoard = b;
      const el = $('pf-league-line');
      if (el) el.innerHTML = leagueLineHTML();
    })
    .catch(() => {});
}
function leagueLineHTML() {
  if (!leagueBoard) return '';
  const won = status() === 'won';
  const me = leagueBoard.members.find((m) => m.you);
  const mine = me?.today[rules.id]?.points ?? site.pointsFor(meta.bucket ?? bucketOf(won), bucketList(), won);
  const mySec = Math.round(meta.elapsedMs / 1000);
  const others = leagueBoard.members.filter((m) => !m.you && m.today[rules.id]);
  const name = site.esc(leagueBoard.name);
  const link = (t) => `<a class="pf-link" href="../leagues/?id=${leagueBoard.id}">${t}</a>`;
  if (!others.length) return link(`👥 First in ${name} to finish today. Your friends have a target!`);
  const n = others.length;
  if (!won) return link(`👥 ${others.filter((m) => m.today[rules.id].points > 0).length} of ${n} in ${name} solved it today`);
  // same rule as a challenge: the better result wins; the same result, the faster time (whole seconds); else level
  const cmp = (m) => {
    const r = m.today[rules.id];
    if (r.points !== mine) return Math.sign(mine - r.points);
    return Number.isFinite(r.seconds) ? Math.sign(r.seconds - mySec) : 0;
  };
  if (n === 1) {
    const f = others[0];
    const r = f.today[rules.id];
    const nick = `<b>${site.esc(f.nick)}</b>`;
    const c = cmp(f);
    if (r.points !== mine) {
      const vs = `${site.esc(site.shortResult({ bucket: String(meta.bucket ?? bucketOf(won)), summary: store.results[rkey]?.summary || '' }))} vs ${site.esc(site.shortResult(r))}`;
      return link(c > 0 ? `👥 You beat ${nick} today (${vs})` : `👥 ${nick} beat you today (${vs})`);
    }
    if (!Number.isFinite(r.seconds)) return link(`👥 Level with ${nick} today`);
    const gap = fmtTime(Math.abs(r.seconds - mySec) * 1000);
    return link(c > 0 ? `👥 You were ${gap} faster than ${nick} today` : c < 0 ? `👥 ${nick} was ${gap} faster today` : `👥 Dead heat with ${nick} today`);
  }
  const beat = others.filter((m) => cmp(m) > 0).length;
  const tied = others.filter((m) => cmp(m) === 0).length;
  if (beat === n) return link(`👥 You beat all <b>${n}</b> league friends in ${name} today`);
  if (!beat && !tied) return link(`👥 All ${n} league friends in ${name} were ahead of you today`);
  if (!beat) return link(`👥 Level with ${tied} of your ${n} league friends in ${name} today`);
  return link(`👥 You beat <b>${beat}</b> of ${n} league friends in ${name} today${tied ? `, level with ${tied}` : ''}`);
}

/** A result sent earlier (or from another tab) without its rating: ask the server what it was. */
function loadRating(rec) {
  site
    .api(`/rating?player=${site.playerId(mode)}&game=${rules.id}&date=${date}`)
    .then((d) => {
      rec.rating = d.today ? { ...d.today, provisional: !!d.ratings?.all?.provisional } : false;
      if (d.ratings?.all) site.saveRating(d.ratings.all);
      persist();
      const pe = $('pf-rating');
      if (pe) pe.innerHTML = ratingHTML(rec.rating);
    })
    .catch(() => {
      ratingGaveUp = true;
      showRating();
    });
}

/** The friend's name: "Ben", or "Your friend" at the start of a sentence and "your friend" inside one. */
const friend = (start) => site.esc(vs?.n || (start ? 'Your friend' : 'your friend'));
/** Their finishing time in whole seconds, as their own result card showed it. */
const ghostSec = () => (vs?.t ?? Math.round(ghost.ms / 1000));

/**
 * One verdict for a challenge: the better result wins (the game's own result: guesses, stars with mistakes, moves);
 * with the same result, the faster time wins (whole seconds, as both result cards show them; equal = dead heat).
 */
function verdictOf(won) {
  const keys = bucketList() || [];
  const mine = keys.indexOf(String(meta.bucket ?? bucketOf(won)));
  const theirs = keys.indexOf(vs.b);
  if (mine >= 0 && theirs >= 0 && mine !== theirs) return { win: mine < theirs ? 1 : -1, by: 'result' };
  if (ghost && won && !ghost.won) return { win: 1, by: 'result' };
  if (ghost && won) {
    const gap = ghostSec() - Math.round(meta.elapsedMs / 1000);
    return { win: Math.sign(gap), by: 'time', gap: Math.abs(gap) };
  }
  return { win: 0, by: 'result' };
}

function vsHTML(done) {
  if (!vs) return '';
  if (!done && ghost) return raceHTML();
  if (!done) return `<div class="pf-vs">⚔️ <b>${friend(true)}</b> got <b>${site.esc(vs.s)}</b> on this puzzle. Can you beat it?</div>`;
  const won = status() === 'won';
  const v = verdictOf(won);
  const ghosted = ghost ? `${friend(false)}'s ghost` : friend(false);
  const Ghosted = ghost ? `${friend(true)}'s ghost` : friend(true);
  const verdict = v.by === 'time'
    ? (v.win > 0 ? `🏆 You beat ${ghosted} by ${fmtTime(v.gap * 1000)}!` : v.win < 0 ? `😅 ${Ghosted} was ${fmtTime(v.gap * 1000)} quicker` : `🤝 Dead heat with ${ghosted}!`)
    : ghost && won && !ghost.won ? `🏆 You solved it, ${ghosted} didn't!`
    : v.win > 0 ? `🏆 You beat ${friend(false)}!` : v.win < 0 ? `😅 ${friend(true)} wins this round` : `🤝 It's a tie!`;
  const col = (name, sum, rows) => `<div class="pf-vs-col"><b>${name}</b><small>${site.esc(sum)}</small><div class="pf-vs-grid">${rows.map(site.esc).join('\n')}</div></div>`;
  const myRows = rules.shareRows(state, puzzle, extra());
  const mySum = rules.shareSummary ? rules.shareSummary(state, puzzle, extra()) : '';
  // the clocks, and the rule when the result (not the clock) decided it
  const mine = Math.round(meta.elapsedMs / 1000);
  const race = ghost && won && ghost.won
    ? `<div class="pf-race-line">👻 You ${fmtTime(mine * 1000)} · ${friend(true)} ${fmtTime(ghostSec() * 1000)}${
      v.by === 'result' && v.win !== 0 && Math.sign(ghostSec() - mine) === -v.win ? `<br><small>A better result beats a faster time.</small>` : v.by === 'result' && v.win === 0 ? '' : v.by === 'time' ? '<br><small>Same result, so the clock decides.</small>' : ''}</div>`
    : '';
  return `<div class="pf-vs-result"><div class="pf-vs-verdict">${verdict}</div>${race}<div class="pf-vs-cols">${col('You', mySum, myRows)}${col(friend(true), vs.s, vs.r)}</div></div>`;
}

// ---------- Ghost Race ----------
// A friend's timed solve replays beside yours: a progress bar, their moves ticking in as faint marks, and (if you
// switch it on) a faint flash on the square they touched. Their clock and yours both start at the first move.
let ghost = null; // { moves, times, ms, won, states }
const ghostTapsKey = 'pf:ghost-taps';
const ghostTaps = () => {
  try {
    return localStorage.getItem(ghostTapsKey) === '1';
  } catch {
    return false;
  }
};
function setGhost(g) {
  if (!g || !puzzle || !Array.isArray(g.moves) || !Array.isArray(g.times) || g.moves.length !== g.times.length || !g.moves.length) return;
  // replay their moves through the real rules, keeping only the accepted ones (as the page did for them)
  let s = rules.init(puzzle);
  const moves = [];
  const times = [];
  const states = [];
  for (let k = 0; k < g.moves.length; k++) {
    let r;
    try {
      r = rules.applyMove(s, g.moves[k], puzzle);
    } catch {
      r = null;
    }
    if (!r || r.error) continue;
    s = r.state;
    moves.push(g.moves[k]);
    times.push(Number(g.times[k]) || 0);
    states.push(rules.progress ? rules.progress(s, puzzle) : null);
  }
  if (!moves.length) return;
  ghost = { moves, times, states, ms: times[times.length - 1], won: rules.status(s, puzzle) === 'won', shown: 0 };
  track('ghost_race', { moves: moves.length });
  render();
}
function loadGhost() {
  if (!vs || !puzzle || mode === 'custom') return;
  const gh = params.get('gh');
  if (gh) return setGhost(site.decodeGhost(gh));
  if (site.online() && vs.p)
    site.api(`/replay?game=${rules.id}&date=${date}&p=${encodeURIComponent(vs.p)}`).then(setGhost).catch(() => {
      /* no replay stored: the plain challenge still works */
    });
}
/** Play time right now, including the part of a second since the engine's last tick. */
function playMs() {
  return meta.elapsedMs + (started && !document.hidden ? Math.min(Date.now() - lastTick, 5000) : 0);
}
function raceHTML() {
  // compact, two rows (fits above the game on a short phone): name, bar, clock; the note rides inside their bar
  return `<div class="pf-race" id="pf-race" role="group" aria-label="Racing ${friend(false)}'s ghost" style="--n:${ghost.moves.length}">
    <b class="pf-race-who">👻 ${friend(true)}</b><div class="pf-race-bar ghost"><i></i><div class="pf-race-ticks"></div><span class="pf-race-note" data-g="note">${started ? '' : 'starts with your first move'}</span></div><small data-g="t">0:00</small>
    <label class="pf-race-taps" title="Flash the squares they touched"><input type="checkbox" id="pf-ghost-taps" ${ghostTaps() ? 'checked' : ''} aria-label="Show their taps"> 👆</label>
    <b class="pf-race-who">You</b><div class="pf-race-bar you"><i></i></div><small data-g="y">0:00</small><span></span></div>`;
}
/** Moves the ghost along. Called a few times a second while a race is on. */
function tickGhost() {
  const box = $('pf-race');
  if (!ghost || !box) return;
  const t = started ? playMs() : 0;
  let k = 0;
  while (k < ghost.moves.length && ghost.times[k] <= t) k++;
  const pct = (x) => `${Math.round(Math.max(0, Math.min(1, x)) * 100)}%`;
  const theirs = k === 0 ? 0 : ghost.states[k - 1] ?? k / ghost.moves.length;
  const mine = rules.progress ? rules.progress(state, puzzle) : Math.min(1, meta.moves.length / ghost.moves.length);
  box.querySelector('.ghost i').style.width = pct(k >= ghost.moves.length && ghost.won ? 1 : theirs);
  box.querySelector('.you i').style.width = pct(status() === 'won' ? 1 : mine);
  box.querySelector('[data-g=t]').textContent = k >= ghost.moves.length && ghost.won ? fmtTime(ghostSec() * 1000) : fmtTime(Math.min(t, ghost.ms));
  box.querySelector('[data-g=y]').textContent = fmtTime(t);
  const ticks = box.querySelector('.pf-race-ticks');
  // faint marks: one per ghost move made so far, placed along the bar by when it happened
  while (ghost.shown < k) {
    const m = ghost.moves[ghost.shown];
    const tick = document.createElement('b');
    tick.style.left = pct(ghost.times[ghost.shown] / Math.max(1, ghost.ms));
    ticks.append(tick);
    if (ghostTaps() && Number.isInteger(m?.i)) site.bump($('pf-game').querySelector(`[data-i="${m.i}"]`), 'pf-ghost-tap');
    ghost.shown++;
  }
  const note = box.querySelector('[data-g=note]');
  note.innerHTML = !started ? 'starts with your first move' : k >= ghost.moves.length ? (ghost.won ? '🏁 finished' : 'stopped here') : '';
}
function liveStreakOf(s) {
  if (!s.lastWin) return 0;
  return diffDays(s.lastWin, today) <= 1 ? s.streak : 0;
}

/** First game in the site's list the player hasn't finished on this day. */
function nextGame() {
  if (date !== today || !counts) return null;
  const done = new Set(site.doneOn(date, mode).map((g) => g.slug));
  return site.GAMES.find((g) => g.slug !== rules.id && !done.has(g.slug)) || null;
}

function renderResult() {
  const box = $('pf-result');
  const st = status();
  if (st !== 'won' && st !== 'lost') {
    box.hidden = true;
    return;
  }
  const rows = rules.shareRows(state, puzzle, extra()).join('\n');
  const msg = st === 'won' ? rules.winMessage?.(state, puzzle, extra()) || 'Solved!' : rules.loseMessage?.(state, puzzle, extra()) || 'Better luck tomorrow';
  const summary = rules.shareSummary ? `<div class="pf-sum">${rules.shareSummary(state, puzzle, extra())}</div>` : '';
  const streak = mode === 'live' && liveStreak() > 0 ? ` <span class="pf-chip hot">🔥 ${liveStreak()} day streak</span>` : '';
  const next = nextGame();
  const trio = counts && date === today && site.GAMES.length > 1 && site.GAMES.some((g) => g.slug === rules.id) ? site.trioHTML(date, mode, rules.id) : '';
  const upNext = mode === 'custom' && rules.linkGames
    ? `<div class="pf-up-next"><a class="pf-btn ghost" href="./">${rules.icon} Play today's board</a></div>`
    : mode === 'custom'
    ? `<div class="pf-up-next"><a class="pf-btn ghost" href="../make/?game=${rules.id}">🛠️ Make one for them</a></div>`
    : next
    ? `<div class="pf-up-next"><a class="pf-btn ghost" href="../${next.slug}/" style="--accent:${next.accent}">Up next: ${next.icon} ${next.title} →</a></div>`
    : mode === 'archive'
      ? `<div class="pf-up-next"><a class="pf-btn ghost" href="../archive/?game=${rules.id}">📚 More from the archive</a></div>`
      : '';
  const won = st === 'won';
  const beat = site.online() && counts ? `<div class="pf-beat" id="pf-beat">${dist ? site.beatLine(dist, meta.bucket ?? bucketOf(won), bucketList(), won) : ''}</div>` : '';
  const leagues = site.online() ? site.myLeagues(mode) : [];
  const league = leagues.length && leagueBoard
    ? ''
    : leagues.length
    ? `<div class="pf-next"><a class="pf-link" href="../leagues/?id=${leagues[0].id}">👥 See ${site.esc(leagues[0].name)}'s board →</a></div>`
    : site.online() && counts
      ? `<div class="pf-next"><a class="pf-link" href="../leagues/">👥 Start a league with friends →</a></div>`
      : '';
  const city = site.online() && counts
    ? `<div class="pf-next"><a class="pf-link" href="../cities/">${site.getCity() ? `🏙️ +${site.pointsFor(meta.bucket ?? bucketOf(won), bucketList(), won)} for ${site.esc(site.getCity())}. See the city battle →` : '🏙️ Play for your city →'}</a></div>`
    : '';
  const pts = rated() ? `<div id="pf-rating">${ratingHTML(store.results[rkey]?.rating)}</div>` : '';
  const html = `${vsHTML(true)}<h2>${st === 'won' ? '🎉 ' : ''}${msg}</h2>
    ${summary}${pts}${streak ? `<div style="margin-top:6px">${streak}</div>` : ''}${beat}${site.online() && counts ? `<div class="pf-league-line" id="pf-league-line">${leagueLineHTML()}</div>` : ''}<div class="pf-grid-preview" id="pf-grid">${rows}</div>
    <div class="pf-result-row"><button class="pf-btn" data-pf-share>${vs ? '⚔️ Challenge back' : '📤 Share result'}</button><button class="pf-btn ghost" data-pf-image aria-label="Share as image">🖼️</button><button class="pf-btn ghost" data-pf-showstats aria-label="Your stats">📊</button></div>
    ${trio}${upNext}${league}${city}
    <div class="pf-next">${mode === 'archive' ? 'Today\'s puzzle' : 'Next puzzle'} in <b data-pf-countdown>${site.nextCountdown()}</b></div>`;
  if (box.hidden || box.dataset.key !== html) box.innerHTML = html;
  box.dataset.key = html;
  box.hidden = false;
}

function render() {
  const sub = $('pf-subhead');
  const streak = mode === 'live' && liveStreak() > 0 ? `<span class="pf-chip hot">🔥 ${liveStreak()}</span>` : '';
  const tag = mode === 'custom' ? '' : CFG.dev ? '<span class="pf-preview-tag">playtest</span>' : mode === 'archive' ? '<span class="pf-archive-tag">📚 archive</span>' : '';
  const when = mode === 'custom' && rules.linkGames ? `<span class="pf-archive-tag">🔗 game with a friend</span>`
    : mode === 'custom' ? `<span class="pf-archive-tag">🛠️ made by ${site.esc(custom.author || 'a friend')}</span>` : `<span class="pf-chip">#${number}</span><span>${site.prettyDate(date)}</span>`;
  const diff = puzzle?.difficulty ? `<span class="pf-chip diff-${difficulty}">${DIFFICULTY[difficulty].icon} ${DIFFICULTY[difficulty].label}</span>` : '';
  sub.innerHTML = `${when}${diff}${tag}${streak}${
    rules.showTimer ? `<span class="pf-chip">⏱️ <span id="pf-timer">${fmtTime(meta.elapsedMs)}</span></span>` : ''
  }`;
  const root = $('pf-game');
  if (!puzzle) {
    root.innerHTML = custom?.broken
      ? `<div class="pf-empty">This puzzle link looks broken. Ask your friend to send it again, or <a class="pf-link" href="./">play today's puzzle</a>.</div>`
      : `<div class="pf-empty">No puzzle for ${date} yet. Check back soon!</div>`;
    $('pf-result').hidden = true;
    return;
  }
  const vsBox = $('pf-vs');
  if (vsBox && !(ghost && status() === 'playing' && $('pf-race'))) {
    vsBox.innerHTML = status() === 'playing' ? vsHTML(false) : '';
    if (ghost) ghost.shown = 0;
    tickGhost();
  }
  // Remember which grid cell had keyboard focus: render() replaces the board, grid() puts focus back.
  const act = document.activeElement;
  gridFocus.had = !!(act && root.contains(act) && act.dataset?.i !== undefined);
  if (gridFocus.had) gridFocus.i = Number(act.dataset.i);
  rules.render(root, { state, puzzle, status: status(), dispatch, toast, announce, date, grid, ...extra() });
  renderResult();
}

function setupAd() {
  const slot = $('pf-ad');
  const a = CFG.adsense || {};
  if (a.client && a.slot && !CFG.dev) {
    slot.innerHTML = `<ins class="adsbygoogle" style="display:block;width:100%;min-height:100px" data-ad-client="${a.client}" data-ad-slot="${a.slot}" data-ad-format="auto" data-full-width-responsive="true"></ins>`;
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      /* ad blockers */
    }
  } else if (CFG.dev) {
    slot.classList.add('pf-ad-dev');
    slot.textContent = 'Ad slot (below the game, never over it)';
  } else {
    slot.classList.add('pf-ad-empty');
  }
}

// ---------- keyboard grids ----------
const gridFocus = { i: null, had: false };
/**
 * Keyboard support for a game's board, called at the end of render: one Tab stop for the whole grid (roving
 * tabindex), arrow keys move between cells, and the focused cell keeps focus after the board re-renders.
 * `cells` = selector of the cells (each with data-i), `cols` = cells per row,
 * `onArrow(dir, i)` = optional: handle an arrow yourself (return true to stop the default move).
 */
function grid(root, { cells = '[data-i]', cols, onArrow, start } = {}) {
  const els = [...root.querySelectorAll(cells)];
  if (!els.length) return;
  const at = (i) => els.find((el) => Number(el.dataset.i) === i);
  if (!at(gridFocus.i)) gridFocus.i = at(start) ? start : Number(els[0].dataset.i);
  els.forEach((el) => (el.tabIndex = Number(el.dataset.i) === gridFocus.i ? 0 : -1));
  const go = (i) => {
    const el = at(i);
    if (!el) return;
    els.forEach((e) => (e.tabIndex = -1));
    el.tabIndex = 0;
    gridFocus.i = i;
    el.focus({ preventScroll: false });
  };
  if (gridFocus.had) at(gridFocus.i)?.focus({ preventScroll: true });
  const box = els[0].parentElement;
  box.addEventListener('focusin', (e) => {
    const el = e.target.closest?.('[data-i]');
    if (el && els.includes(el)) gridFocus.i = Number(el.dataset.i);
  });
  box.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (!d || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    e.stopPropagation();
    const i = gridFocus.i;
    if (onArrow && onArrow(d, i)) return;
    const r = Math.floor(i / cols) + d[0];
    const c = (i % cols) + d[1];
    if (c < 0 || c >= cols || r < 0) return;
    go(r * cols + c);
  });
  return { focus: go };
}

// ---------- boot ----------
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-pf-share]')) share();
  if (e.target.closest('[data-pf-image]')) shareImage();
  if (e.target.closest('[data-pf-showstats]')) showStats();
  if (e.target.closest('[data-pf-close]')) closeModal();
  const gt = e.target.closest('#pf-ghost-taps');
  if (gt) {
    try {
      localStorage.setItem(ghostTapsKey, gt.checked ? '1' : '0');
    } catch {}
  }
});
site.setupTheme();
if (embed) {
  document.body.classList.add('pf-embed');
  // Inside someone else's page every link leaves the frame for a full Puzzlix tab.
  document.querySelectorAll('a[href]').forEach((a) => (a.target = '_blank'));
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (a && !a.hasAttribute('download')) a.target = '_blank';
  }, true);
  $('pf-embed-bar').hidden = false;
}
$('pf-help').onclick = showHelp;
$('pf-stats').onclick = () => showStats();
$('pf-modal-close').onclick = closeModal;
$('pf-modal').addEventListener('click', (e) => {
  if (e.target.id === 'pf-modal') closeModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') return closeModal();
  if (!$('pf-modal').hidden || e.ctrlKey || e.metaKey || e.altKey) return;
  if (puzzle && rules.onKey && status() === 'playing') rules.onKey(e, { state, puzzle, dispatch });
});
let lastTick = Date.now();
setInterval(() => {
  const now = Date.now();
  if (started && puzzle && status() === 'playing' && !document.hidden) {
    meta.elapsedMs += Math.min(now - lastTick, 5000);
    const t = $('pf-timer');
    if (t) t.textContent = fmtTime(meta.elapsedMs);
    if (store.results[rkey]) store.results[rkey].meta = meta;
  }
  lastTick = now;
  document.querySelectorAll('[data-pf-countdown]').forEach((c) => (c.textContent = site.nextCountdown()));
}, 1000);
addEventListener('pagehide', persist);
// New day while the tab sits open: reload into the new puzzle.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !asked && localDateStr() !== today) location.reload();
});

render();
loadGhost();
setInterval(tickGhost, 250);
if (status() === 'won' || status() === 'lost') sendScore();
if (!embed) setupAd();
else $('pf-ad').classList.add('pf-ad-empty');
if (!isPreview) trackVisit();
if (!store.seen.helped) {
  store.seen.helped = true;
  persist();
  if (!saved && !params.has('nohelp')) showHelp();
}

// Hooks for the test runner and the preview pane.
window.PF = { rules, puzzle, date, number, mode, status, dispatch, shareText, cardImage, extra, getState: () => state, track };
