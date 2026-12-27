// Leaderboard: everyone ranked by Puzzlix rating (or one game's rating), globally or inside one of your leagues.
import * as site from './site.js';
import { glyph } from './glyphs.js';
import { tierOf, fmtRating } from './rating.js';
import { mountSignIn } from './account.js';

const $ = (id) => document.getElementById(id);
const mode = site.siteMode();
const q = new URLSearchParams(location.search);
let game = q.get('game') || 'all';
let scope = q.get('scope') || 'global';

function toast(msg) {
  const t = $('pf-toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 1800);
}

function tabs() {
  const games = [['all', 'Overall'], ...site.GAMES.map((g) => [g.slug, `${glyph(g, 'ar-glyph')} ${site.esc(g.title)}`])];
  if (!games.some(([k]) => k === game)) game = 'all';
  $('lb-game').innerHTML = games.map(([k, v]) => `<button class="ar-tab ${k === game ? 'on' : ''}" data-g="${k}">${v}</button>`).join('');
  const scopes = [['global', '🌍 Everyone']];
  for (const l of site.myLeagues(mode)) scopes.push([`league:${l.id}`, `👥 ${site.esc(l.name)}`]);
  if (!scopes.some(([k]) => k === scope)) scope = 'global';
  $('lb-scope').innerHTML = scopes.length > 1 ? scopes.map(([k, v]) => `<button class="ar-tab ${k === scope ? 'on' : ''}" data-s="${k}">${v}</button>`).join('') : '';
}

function youCard(you, total) {
  const t = you && tierOf(you.r);
  $('lb-you').innerHTML = `${
    you
      ? `<div class="lb-you"><div style="--tier:${t.color}"><small>Your rating</small><b class="tier">${fmtRating(you.r, you.provisional ? 999 : 0)}</b><small>${t.name}</small>${site.verifiedHTML(you.verified)}</div>
         <div><small>Your rank</small><b>${you.rank ? `#${you.rank.toLocaleString()}` : '–'}</b><small>${
           you.rank ? `of ${total.toLocaleString()}` : you.held ? 'Not ranked right now' : !you.listed ? 'Sign in to get ranked' : 'Ranked once your rating settles (about 15 games)'
         }</small></div></div>`
      : `<p>Finish today's puzzles to get your rating. Everyone starts at 1,000. <a class="pf-link" href="../">Play now →</a></p>`
  }
  `;
}

async function load() {
  tabs();
  history.replaceState(null, '', `?game=${game}&scope=${scope}`);
  const params = new URLSearchParams({ game, player: site.playerId(mode) });
  if (scope.startsWith('league:')) params.set('scope', 'league'), params.set('league', scope.slice(7));
  try {
    const lb = await site.api(`/leaderboard?${params}`);
    if (game === 'all' && lb.you) site.saveRating(lb.you, mode);
    youCard(lb.you, lb.total);
    // Nobody ranked anywhere yet: no empty table and no tabs to more of them. Your leagues' boards stay.
    const empty = game === 'all' && scope === 'global' && !lb.top.length;
    $('lb-board').hidden = $('lb-game').hidden = empty;
    $('lb-board').innerHTML = lb.top.length
      ? `<table class="lg-table lb-table"><tr><th></th><th></th><th>Games</th><th>Rating</th></tr>${lb.top
          .map((r) => `<tr class="${r.you ? 'you' : ''}"><td>${r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : r.rank}</td><td><a href="../profile/?u=${encodeURIComponent(r.nick)}">${site.esc(r.nick)}</a>${site.verifiedHTML(r.verified, { word: false })}</td><td>${r.games}</td><td class="pts" style="color:${tierOf(r.r).color}">${fmtRating(r.r)}</td></tr>`)
          .join('')}</table>`
      : `<p>Nobody is ranked here yet. Signed-in players appear once their rating settles (about 15 games).</p>`;
  } catch (e) {
    site.loadError($('lb-board'), 'the leaderboard', e, load);
  }
}

$('lb-game').onclick = (e) => {
  const b = e.target.closest('[data-g]');
  if (b) (game = b.dataset.g), site.track('board_game', { k: game }), load();
};
$('lb-scope').onclick = (e) => {
  const b = e.target.closest('[data-s]');
  if (b) (scope = b.dataset.s), site.track('board_scope', { k: scope.split(':')[0] }), load();
};
site.setupTheme();
if (!site.online()) $('lb-board').innerHTML = '<p>The leaderboard is coming soon.</p>';
else load(), mountSignIn($('ac-card'), load);
