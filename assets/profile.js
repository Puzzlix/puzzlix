// Your profile: Puzzlix rating, rating graph, per-game ratings and your hardest solve, then badges, island and puzzle personality.
// The last three come from this browser's own results, so they work without signing in and never show for someone else (?u=).
import * as site from './site.js';
import { glyph } from './glyphs.js';
import { tierOf, fmtRating } from './rating.js';
import { mountSignIn } from './account.js';
import { mountIsland } from './island.js';

const $ = (id) => document.getElementById(id);
const mode = site.siteMode();
const viewing = new URLSearchParams(location.search).get('u'); // someone's public profile
const gameOf = (slug) => site.ALL_GAMES.find((g) => g.slug === slug) || { title: slug, icon: '🧩' };

function graph(history) {
  if (history.length < 2) return `<h2>Rating history</h2><p>Your graph appears after a couple of rated games.</p>`;
  const W = 600;
  const H = 180;
  const pad = 30;
  const rs = history.map((h) => h.r);
  const lo = Math.floor((Math.min(...rs) - 20) / 50) * 50;
  const hi = Math.ceil((Math.max(...rs) + 20) / 50) * 50;
  const x = (i) => pad + ((W - pad - 8) * i) / (history.length - 1);
  const y = (r) => 8 + ((H - 28) * (hi - r)) / (hi - lo || 1);
  const pts = history.map((h, i) => `${x(i).toFixed(1)},${y(h.r).toFixed(1)}`).join(' ');
  const grid = [lo, Math.round((lo + hi) / 2), hi]
    .map((v) => `<line x1="${pad}" x2="${W - 8}" y1="${y(v)}" y2="${y(v)}" class="pr-grid"/><text x="${pad - 6}" y="${y(v) + 4}" text-anchor="end" class="pr-axis">${v}</text>`)
    .join('');
  const last = history[history.length - 1];
  return `<h2>Rating history</h2>
    <svg viewBox="0 0 ${W} ${H}" class="pr-svg" role="img" aria-label="Rating over your last ${history.length} games">
      ${grid}
      <polyline points="${pts}" fill="none" stroke="var(--tier)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="${x(history.length - 1)}" cy="${y(last.r)}" r="5" fill="var(--tier)"/>
      <text x="${pad}" y="${H - 4}" class="pr-axis">${site.prettyDate(history[0].date)}</text>
      <text x="${W - 8}" y="${H - 4}" text-anchor="end" class="pr-axis">${site.prettyDate(last.date)}</text>
    </svg>`;
}

/** Your own profile only: what the Verified mark takes, and a word if a result was taken out of your rating. */
function markHTML(p, all) {
  const m = p.mark;
  if (viewing || !m) return '';
  const tick = (ok, text) => `<li class="${ok ? 'ok' : ''}">${text}${ok ? ' <span class="streak-sr">(done)</span>' : ''}</li>`;
  return `${all.verified ? '' : `<details class="pr-mark"><summary>How to get the Verified mark</summary><ul>
      ${tick(m.games >= m.need, `${m.need} rated games in the last 60 days, played signed in and timed by our server (${m.games} so far)`)}
      ${tick(m.settled, 'A settled rating, without the <b>?</b>')}
      <li>Results with nothing left for us to check</li></ul></details>`}
    ${m.removed ? `<p class="lg-small">After a review, ${m.removed === 1 ? '1 result no longer counts' : `${m.removed} results no longer count`} for your rating.</p>` : ''}`;
}

async function load() {
  const nick = site.getNick();
  try {
    const p = await site.api(viewing ? `/profile?u=${encodeURIComponent(viewing)}` : `/profile?player=${site.playerId(mode)}`);
    if (viewing) document.title = `${p.nick} · Puzzlix`;
    const all = p.ratings.all;
    if (!all) {
      $('pr-main').innerHTML = `<h2>${site.esc(nick || 'You')}</h2><p>Finish today's puzzles to get your rating. Everyone starts at <b>1,000</b>.</p><p><a class="pf-btn" href="../">Play now</a></p>`;
      return;
    }
    if (!viewing) site.saveRating(all, mode);
    const t = tierOf(all.r);
    document.body.style.setProperty('--tier', t.color);
    const solveRate = p.games ? Math.round((100 * p.wins) / p.games) : 0;
    const hardest = p.hardest ? `${site.esc(gameOf(p.hardest.game).title)}, ${site.prettyDate(p.hardest.date)} (rated ${fmtRating(p.hardest.r)})` : '–';
    $('pr-main').innerHTML = `
      <div class="pr-head"><div><small>${site.esc(p.nick || nick || 'You')}</small><b class="tier">${fmtRating(all.r, all.provisional ? 999 : 0)}</b><span class="pr-tier">${t.name}</span></div>${site.verifiedHTML(all.verified)}</div>
      ${markHTML(p, all)}
      ${all.provisional ? `<p class="lg-small">The <b>?</b> means your rating is still settling. It moves a lot for your first games.</p>` : ''}
      <div class="pr-stats">
        ${site.shows('leaderboard') ? `<div><b>${p.rank ? `#${p.rank.toLocaleString()}` : '–'}</b><small>World rank</small></div>` : ''}
        <div><b>${fmtRating(all.peak)}</b><small>Peak</small></div>
        <div><b>${p.games}</b><small>Rated games</small></div>
        <div><b>${solveRate}%</b><small>Solved</small></div>
      </div>
      <p class="lg-small">Hardest solve: ${hardest}</p>`;
    $('pr-graph').innerHTML = graph(p.history);
    const per = site.GAMES.filter((g) => p.ratings[g.slug]);
    $('pr-games').innerHTML = `<h2>By game</h2>${
      per.length
        ? `<table class="lg-table lb-table">${per
            .map((g) => {
              const r = p.ratings[g.slug];
              return `<tr><td>${glyph(g, 'ar-glyph')}</td><td>${site.esc(g.title)}</td><td>${r.games} game${r.games === 1 ? '' : 's'}</td><td class="pts" style="color:${tierOf(r.r).color}">${fmtRating(r.r, r.provisional ? 999 : 0)}</td></tr>`;
            })
            .join('')}</table>`
        : '<p>No games yet.</p>'
    }`;
  } catch (e) {
    if (viewing && e.status === 404) $('pr-main').innerHTML = `<p>No player called ${site.esc(viewing)}.</p>`;
    else site.loadError($('pr-main'), viewing ? `${viewing}'s profile` : 'your profile', e, load);
  }
}

site.setupTheme();
if (viewing) $('pr-mine').hidden = $('pr-jump').hidden = true;
else {
  $('pr-badges').innerHTML = site.badgesHTML(mode);
  mountIsland();
  // the cards above are drawn by now, or arrive soon after: go to the part an address names once they have
  if (/^#(badges|island|personality)$/.test(location.hash)) addEventListener('load', () => setTimeout(() => document.querySelector(location.hash).scrollIntoView(), 300));
}
if (site.online() && site.shows('leaderboard')) $('pr-how').insertAdjacentHTML('afterend', '<p style="text-align:center"><a class="pf-link" href="../leaderboard/">🏆 Leaderboard →</a></p>');
if (!site.online()) for (const id of ['pr-main', 'ac-card', 'pr-graph', 'pr-games', 'pr-how']) $(id).hidden = true;
else {
  load();
  if (viewing) $('ac-card').hidden = true;
  else mountSignIn($('ac-card'), load);
}
