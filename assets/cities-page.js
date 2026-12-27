// City vs City page: pick the city you play for, see today's (and yesterday's) city leaderboard.
import * as site from './site.js';
import { addDays } from './dates.js';
import { cities, cityBox, cityBoxHTML } from './city-picker.js';

const $ = (id) => document.getElementById(id);
const base = (site.CFG.siteUrl || location.origin).replace(/\/$/, '');

function toast(msg) {
  const t = $('pf-toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 1800);
}

function me() {
  const city = site.getCity();
  $('ct-me').innerHTML = `<h2>${city ? `You play for <span style="color:var(--accent)">${site.esc(city)}</span>` : 'Which city do you play for?'}</h2>
    <div class="ct-pick">
      <label class="lg-field" for="ct-city">${city ? 'Change city' : 'Your city'}</label>
      ${cityBoxHTML('ct-city', city)}
    </div>
    <div class="lg-actions"><button class="pf-btn" id="ct-save">${city ? 'Save' : '🏙️ Play for this city'}</button>${city ? `<button class="pf-btn ghost" id="ct-share">📣 Rally your city</button>` : ''}</div>
    <p class="lg-small">From your next finished puzzle, your points count for this city. Your town isn't listed? Pick the nearest one.</p>
    <p class="lg-small">City list: <a class="pf-link" href="https://www.geonames.org/" rel="noopener">GeoNames</a> (<a class="pf-link" href="https://creativecommons.org/licenses/by/4.0/" rel="noopener">CC BY 4.0</a>), shortened by us.</p>`;
  const lost = () => toast("Couldn't load the city list. Check your connection.");
  const box = cityBox('ct-city', { onEnter: () => $('ct-save').click(), onFail: lost });
  $('ct-save').onclick = async () => {
    let label;
    try {
      label = await box.value();
    } catch {
      return lost();
    }
    if (label === '') return site.setCity(''), me();
    if (!label) return toast('Pick a city from the list');
    site.track('city_pick', { k: site.getCity() ? 'changed' : 'first' });
    site.setCity(label);
    toast(`Playing for ${site.cityName()}! 🏙️`);
    me();
  };
  $('ct-share')?.addEventListener('click', async () => {
    site.track('share', { k: 'city' });
    const text = `I'm solving puzzles for ${site.cityName()} 🏙️ on Puzzlix. Every puzzle you finish scores for your city. Help us win today 👉 ${base}/cities/`;
    if (matchMedia('(pointer: coarse)').matches && navigator.share) return navigator.share({ text }).catch(() => {});
    await navigator.clipboard.writeText(text).catch(() => {});
    toast('Copied! Paste it in your group');
  });
}

const rank = (list) => [...list].sort((a, b) => b.avg - a.avg || b.players - a.players);

async function board() {
  try {
    const [t, y] = await Promise.all([site.api(`/cities?date=${site.today}`), site.api(`/cities?date=${addDays(site.today, -1)}`)]);
    $('ct-board').hidden = !t.cities.length && !y.cities.length; // no board until a city has scored
    site.setCrowd({ cities: $('ct-board').hidden ? false : site.today });
    const mine = site.getCity();
    const now = rank(t.cities);
    const yest = rank(y.cities);
    const head = now.length >= 2 ? `🔥 <b>${site.esc(now[0].city)}</b> is beating <b>${site.esc(now[1].city)}</b> today` : now.length ? `🏆 <b>${site.esc(now[0].city)}</b> leads today` : 'No city has scored yet today. Be the first!';
    $('ct-board').innerHTML = `
      ${yest.length >= 2 ? `<div class="lg-champ">Yesterday: ${site.esc(yest[0].city)} beat ${site.esc(yest[1].city)} 👑</div>` : ''}
      <p style="margin-top:12px">${head}</p>
      ${now.length ? `<table class="lg-table"><tr><th></th><th>Players</th><th>Avg</th></tr>
        ${now.slice(0, 30).map((c, i) => `<tr class="${c.city === mine ? 'you' : ''}"><td>${i === 0 ? '👑' : `${i + 1}.`} ${site.esc(c.city)}</td><td>${c.players}</td><td class="pts">${c.avg}</td></tr>`).join('')}
      </table>` : ''}
      ${mine && !now.some((c) => c.city === mine) ? `<p class="lg-small">${site.esc(mine)} hasn't scored yet today. <a class="pf-link" href="../">Play now →</a></p>` : ''}`;
  } catch (e) {
    site.loadError($('ct-board'), 'the city battle', e, board);
  }
}

site.setupTheme();
if (!site.online()) {
  $('ct-me').innerHTML = '<h2>City vs City is coming soon</h2><p>Every puzzle you finish will score for your city.</p>';
  $('ct-board').hidden = true;
} else {
  me();
  // Players who picked a city before the list went worldwide have a bare name saved ("Mumbai"): move them to its full label.
  cities()
    .then((m) => {
      const old = site.getCity();
      const now = m.cityLabel(old);
      if (now && now !== old) {
        site.setCity(now);
        me();
        board();
      }
    })
    .catch(() => {});
  board();
}
