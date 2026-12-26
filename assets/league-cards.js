// The Sunday finish and the winner card, for players in a league. They only need "sides" ({ name, points, perfect, you }), so
// two leagues can use them as they are: pass { you: 'Your league' }. The rules and the words are in league.js.
import { esc, prettyDate } from './site.js';
import { gapLine, timeLeft, weekEndsHere, winnerLine, ordinal } from './league.js';

/** A moment on the viewer's own clock: "Mon 5:30 pm" ("5:30 pm" when it's today). */
export function clockTime(at, now = Date.now()) {
  const d = new Date(at);
  const sameDay = d.toDateString() === new Date(now).toDateString();
  return d.toLocaleString(undefined, { ...(sameDay ? {} : { weekday: 'short' }), hour: 'numeric', minute: '2-digit' });
}

/** Time left to play, kept up to date by tickLeft(). */
export const leftHTML = (week) => `<span data-lg-ends="${weekEndsHere(week)}">${timeLeft(weekEndsHere(week) - Date.now())}</span>`;
let ticking = 0;
export function tickLeft(onOver) {
  clearInterval(ticking);
  ticking = setInterval(() => {
    let over = false;
    for (const el of document.querySelectorAll('[data-lg-ends]')) {
      const ms = el.dataset.lgEnds - Date.now();
      el.textContent = timeLeft(ms);
      over ||= ms <= 0;
    }
    if (over) clearInterval(ticking), onOver?.();
  }, 5000);
}

/** The last day of the week: how close it is and how long is left. */
export function finishHTML({ sides, week, finalAt, you }) {
  return `<div class="lg-card lg-finish" id="lg-finish"><h2>Final day</h2>
    <p class="lg-gap">${esc(gapLine(sides, { you }))}</p>
    <p class="lg-left">${leftHTML(week)}</p>
    <p class="lg-small">Your week ends at midnight on your clock.${finalAt ? ` The result is final ${esc(clockTime(finalAt))}, when Sunday is over everywhere.` : ''}</p></div>`;
}

const pts = (n) => `${n} pt${n === 1 ? '' : 's'}`;
export const weekName = (week) => `week of ${prettyDate(week, { month: 'short', day: 'numeric' })}`;

/** The winner card. `result`: league.js resultOf() plus { week, final, finalAt, size }. `actions`, `foot`: buttons. */
export function winnerHTML({ name, result, you, actions = '', foot = '' }) {
  const { top, more, week } = result;
  const alone = result.size === 1;
  const mine = result.you;
  const listed = mine && top.some((s) => s.you);
  const head = !result.final ? 'So far' : winnerLine(result, { you });
  const label = (s) => (s.you ? (you && you !== 'You' ? `${esc(s.name)} (yours)` : `${esc(s.name)} (you)`) : esc(s.name));
  const rows = alone ? '' : `<ol class="lg-podium">${top.map((s) => `<li class="${s.place === 1 ? 'first' : ''}${s.you ? ' you' : ''}"><i>${s.place}</i><b>${label(s)}</b><span>${pts(s.points)}</span></li>`).join('')}</ol>`;
  const notes = [
    more ? `And ${more} more level with them.` : '',
    top.length && result.byPerfect && !alone ? 'Level on points, decided on perfect solves.' : '',
    alone && mine ? `You finished with ${pts(mine.points)}. Invite someone and next week is a race.` : '',
    mine && !listed ? `You came ${ordinal(mine.place)} with ${pts(mine.points)}.` : '',
    !top.length ? 'No points were scored that week.' : '',
    result.final ? '' : `The result is final ${esc(clockTime(result.finalAt))}, when Sunday is over everywhere.`,
  ].filter(Boolean);
  return `<div class="lg-card lg-winner" id="lg-winner" role="region" aria-label="Result of the ${esc(weekName(week))}">
    <p class="lg-kicker">${esc(name)} · ${esc(weekName(week))}</p><h2>${esc(head)}</h2>
    ${rows}${notes.map((n) => `<p>${n}</p>`).join('')}${actions ? `<div class="lg-actions">${actions}</div>` : ''}${foot}</div>`;
}

/** The message the share button sends. Only the top places are named. */
export function winnerText({ name, result, url }) {
  const { top, week } = result;
  const lines = result.size === 1 ? [`${pts(top[0].points)} this week`] : top.map((s) => `${s.place}. ${s.name}, ${pts(s.points)}`);
  return `🏆 ${name}, ${weekName(week)}\n${lines.join('\n')}\nA new week is open.\n👉 ${url}`;
}
