// One line glyph per game (24x24, drawn with currentColor), shared by the home page (at build time), the archive and
// the leaderboard. A game with no glyph here falls back to the first letters of its title.
const dot = (x, y, r = 1.15) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor" stroke="none"/>`;
export const GLYPHS = {
  'fruit-code': '<circle cx="12" cy="14.5" r="6"/><path d="M12 8.5c0-2.2 1-3.7 3.2-4.7M12 8.6c-2.1-2-4.7-2.1-6.3-1 1.6 2.1 4.3 2.4 6.3 1"/>',
  lanterns: '<path d="M9.5 3.5h5M10.5 3.5v2.2M13.5 3.5v2.2M12 5.7c-3 0-4.8 1.3-4.8 3v6.6c0 1.7 1.8 3 4.8 3s4.8-1.3 4.8-3V8.7c0-1.7-1.8-3-4.8-3zM7.2 12h9.6M10 18.3v2.2h4v-2.2"/>',
  'sum-square': '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M12 8.2v7.6M8.2 12h7.6"/>',
  balance: '<path d="M12 4v15.5M7 19.5h10M5 7.5h14"/><path d="M5 7.5 2.5 13h5zM19 7.5 16.5 13h5z"/>',
  haul: '<path d="M2.5 6.5h11v9.5h-11zM13.5 9.5h4.2l3.3 3.4V16h-7.5"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
  plots: '<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M4 11h9M13 4v16M13 15h7"/>',
  six: `<rect x="4" y="4" width="16" height="16" rx="3"/>${dot(9, 8.5)}${dot(15, 8.5)}${dot(9, 12)}${dot(15, 12)}${dot(9, 15.5)}${dot(15, 15.5)}`,
  stars: '<path d="m12 3.8 2.5 5.1 5.6.8-4.1 4 1 5.6-5-2.7-5 2.7 1-5.6-4.1-4 5.6-.8z"/>',
  trail: `<path d="M5.5 18.5v-8h6.5v5.5h6.5V5.5"/>${dot(5.5, 18.5, 1.7)}${dot(18.5, 5.5, 1.7)}`,
  crossfire: '<circle cx="12" cy="12" r="7"/><path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5"/>',
  duet: '<circle cx="9" cy="12" r="5.5"/><circle cx="15" cy="12" r="5.5"/>',
  pixels: '<rect x="4" y="4" width="16" height="16"/><path d="M4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16"/><path d="M9.3 4h5.4v5.3H9.3zM4 9.3h5.3v5.4H4zM14.7 9.3H20v5.4h-5.3zM9.3 14.7h5.4V20H9.3z" fill="currentColor" stroke="none" opacity=".85"/>',
  kakuro: '<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M4 4l7 7M11 4v16M4 11h16"/>',
  fence: `${[5, 12, 19].flatMap((y) => [5, 12, 19].map((x) => dot(x, y, 1))).join('')}<path d="M5 5h7v7h7v7H5z"/>`,
};
const short = (t) => {
  const w = String(t).split(/\s+/);
  return w.length > 1 ? w[0][0] + w[1][0].toLowerCase() : w[0].slice(0, 2);
};
/** Inline SVG for a game ({ slug, title }), or its two letters when it has no glyph. */
export const glyph = (g, cls = 'g-glyph') =>
  GLYPHS[g.slug]
    ? `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${GLYPHS[g.slug]}</svg>`
    : `<span class="${cls}" aria-hidden="true">${String(short(g.title)).replace(/[<&]/g, '')}</span>`;
