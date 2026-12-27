// Puzzles for days that began after the site was last built. The built files hold every day up to CFG.daysTo and nothing later, so
// future answers can't be looked up; newer days come from the score server (GET /puzzles) once they have begun. A day's puzzles
// cover every game, so one request a day is enough, and the browser keeps the answer (cache-control) for reloads and other games.

const CFG = window.PF_CONFIG || {};
const WAIT = [5000, 8000]; // how long to wait for an answer, for each try
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** That day's puzzles aren't in the site's own files. */
export const isLater = (date) => !!CFG.daysTo && date > CFG.daysTo;

async function ask(date) {
  if (!CFG.scoresUrl) throw Object.assign(new Error('no server'), { status: 404 });
  let last;
  for (const [k, ms] of WAIT.entries()) {
    if (k) await pause(600);
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), ms);
    try {
      // a plain request, without our session header: the browser then sends one request instead of asking permission first
      const r = await fetch(`${CFG.scoresUrl.replace(/\/$/, '')}/puzzles?date=${date}`, { signal: stop.signal });
      if (r.ok) return await r.json();
      last = Object.assign(new Error(`puzzles ${r.status}`), { status: r.status });
      if (r.status === 404) break; // not out yet by the server's clock
    } catch (e) {
      last = Object.assign(new Error(e.name === 'AbortError' ? 'timeout' : 'offline'), { status: 0 });
    } finally {
      clearTimeout(timer);
    }
  }
  throw last;
}

const asked = new Map();
const mysteries = {};
/** { date, puzzles, next, mystery } for a later day; rejects with { status } (404 = not out yet, 0 = no connection). */
export function loadDay(date) {
  if (!asked.has(date)) {
    const day = ask(date).then((d) => {
      if (d.mystery) mysteries[d.mystery.week] = d.mystery;
      return d;
    });
    asked.set(date, day);
    day.catch(() => asked.delete(date)); // the next call tries again
  }
  return asked.get(date);
}
/** This week's Daily Mystery, when it came with a loaded day. */
export const lateMystery = (week) => mysteries[week] || null;
