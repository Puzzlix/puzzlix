// Your island (a world that grows with each day played) and your puzzle personality, on the profile page.
import * as site from './site.js';

const $ = (id) => document.getElementById(id);
const mode = site.siteMode();
const base = (site.CFG.siteUrl || location.origin).replace(/\/$/, '');

function renderIsland() {
  const days = site.islandDays(mode);
  const land = days.filter((d) => d.n).length;
  const landmarks = days.filter((d) => d.n >= Math.min(3, site.GAMES.length)).length;
  $('isl-card').innerHTML = days.length
    ? `<div class="isl-stats"><span>🟩 <b>${land}</b> land</span><span>🏰 <b>${landmarks}</b> landmarks</span><span>🌊 <b>${days.length - land}</b> sea</span></div>
       ${site.islandHTML(days)}
       <div class="lg-actions"><button class="pf-btn" id="isl-share">📤 Show off my island</button></div>`
    : `<p>Your island starts with your first puzzle. <a class="pf-link" href="../">Play today's →</a></p>${site.islandHTML([{ date: site.today, n: 0, item: '🏗️' }])}`;
  $('isl-share')?.addEventListener('click', async () => {
    const rows = [];
    const flat = days.slice(-35).map((d) => (d.n ? (d.n >= 3 ? '🟪' : d.n === 2 ? '🟩' : '🟨') : '🟦'));
    for (let i = 0; i < flat.length; i += 7) rows.push(flat.slice(i, i + 7).join(''));
    const text = `My Puzzlix island 🏝️ ${land} days of land, ${landmarks} landmarks\n\n${rows.join('\n')}\n\nGrow yours 👉 ${base}/`;
    share(text, { title: 'My island', icon: '🏝️', summary: `${land} days of land · ${landmarks} landmarks`, rows, kicker: 'It grows every day I play' });
  });
}

function bar(v) {
  const n = Math.round(v * 8);
  return '🟩'.repeat(n) + '⬜'.repeat(8 - n);
}

function renderPersonality() {
  const p = site.personality(mode);
  if (p.need) {
    $('pers-card').innerHTML = `<div class="pers-lock">🔒</div><h2 style="text-align:center">Unlocks in ${p.need} more day${p.need > 1 ? 's' : ''} of play</h2>
      <p style="text-align:center">Play on ${site.PERSONALITY_DAYS} different days and we'll tell you what kind of puzzler you are: The Speedrunner, The Careful Genius, The Night Owl…</p>
      <div class="hub-progress"><i style="width:${(100 * p.days) / site.PERSONALITY_DAYS}%"></i></div>`;
    return;
  }
  const traits = Object.entries(p.traits);
  $('pers-card').innerHTML = `<div class="pers-icon">${p.icon}</div><h2 style="text-align:center;font-size:1.6rem">${p.name}</h2><p style="text-align:center">${p.line}</p>
    <div class="pers-traits">${traits.map(([k, v]) => `<div><span>${k}</span><div class="pers-bar"><i style="width:${Math.round(v * 100)}%"></i></div></div>`).join('')}</div>
    <div class="lg-actions" style="justify-content:center"><button class="pf-btn" id="pers-share">📤 Share my type</button></div>`;
  $('pers-share').onclick = () => {
    const rows = traits.map(([, v]) => bar(v));
    const text = `I'm ${p.icon} ${p.name} on Puzzlix!\n${traits.map(([k, v]) => `${bar(v)} ${k}`).join('\n')}\n\nWhat are you? 👉 ${base}/`;
    share(text, { title: p.name, icon: p.icon, summary: traits.map(([k]) => k).join(' · '), rows, kicker: p.line });
  };
}

async function share(text, card) {
  site.track('share', { k: card.title === 'My island' ? 'island' : 'personality' });
  const blob = await site.resultCard({ ...card, accent: '#7c5cff', date: site.today, url: base.replace(/^https?:\/\//, '') });
  const file = new File([blob], 'puzzlix.png', { type: 'image/png' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      return await navigator.share({ files: [file], text });
    } catch (e) {
      if (e?.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(text);
  } catch {}
  const url = URL.createObjectURL(blob);
  $('pf-modal-body').innerHTML = `<h2>🖼️ Your card</h2><img class="pf-card-img" src="${url}" alt="">
    <p style="text-align:center;margin:14px 0 0"><a class="pf-btn" href="${url}" download="puzzlix.png">⬇️ Save image</a></p><p class="pf-note">The text is copied too.</p>`;
  $('pf-modal').hidden = false;
}
export function mountIsland() {
  $('pf-modal-close').onclick = () => ($('pf-modal').hidden = true);
  $('pf-modal').onclick = (e) => e.target.id === 'pf-modal' && ($('pf-modal').hidden = true);
  document.addEventListener('keydown', (e) => e.key === 'Escape' && ($('pf-modal').hidden = true));
  renderIsland();
  renderPersonality();
}
