// The Daily Mystery: one 7-letter word per week (weeks start on Monday, local time). Written by us.
// Words are lightly scrambled (reversed, base64) so they don't sit in plain text in the page source.
// Used by the site (template/mystery.js) and the score server (to check answers for the solvers wall).
export const MYSTERY = [
  {"week":"2026-12-07","word":"V09CTklBUg==","clue":"Seven colours after the rain"},
  {"week":"2026-12-14","word":"TkVIQ1RJSw==","clue":"Where meals are made"},
  {"week":"2026-12-21","word":"TklIUExPRA==","clue":"A clever sea mammal that loves to play"},
  {"week":"2026-12-28","word":"U1NBUE1PQw==","clue":"It always points you north"},
];

const atobAny = (s) => (typeof atob === 'function' ? atob(s) : Buffer.from(s, 'base64').toString('latin1'));
export const mysteryWord = (m) => [...atobAny(m.word)].reverse().join('');
export const mysteryFor = (week) => MYSTERY.find((m) => m.week === week) || null;
