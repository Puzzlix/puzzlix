// League rules shared by the score server, the site and the preview's stand-in server: how a week is scored, who won it,
// when it ends, and the words for the gap. A "side" is anything with a score: a player, or a whole league.
import { addDays, isDateStr } from './dates.js';

/** Only this many games a day count, best first, once the rule has started (site.config.json leagues.best3From). */
export const BEST = 3;

/** Monday of the week that holds date d. */
export const weekStart = (d) => addDays(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7));
export const isMonday = (d) => isDateStr(d) && weekStart(d) === d;

/** Is "Best 3 count" on for this day? Decided by the day's week, so a week is never scored two ways. */
export const bestOn = (date, best3From) => isMonday(best3From) && weekStart(date) >= best3From;

/**
 * Points for each player from result rows ({ player, game, date, points }, in the order they came in):
 * Map player -> { points, perfect, days, daily: { date: points }, counted: Set("date game") }.
 * With the best 3 rule a day is worth its three highest results; of two equal ones, the first played counts.
 */
export function tally(rows, best3From = '') {
  const byDay = new Map();
  for (const r of rows) {
    const k = `${r.player} ${r.date}`;
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k).push(r);
  }
  const out = new Map();
  const rule = new Map(); // date -> does the best 3 rule hold: asked once per date, dates are slow
  for (const day of byDay.values()) {
    const { player, date } = day[0];
    if (!out.has(player)) out.set(player, { points: 0, perfect: 0, days: 0, daily: {}, counted: new Set() });
    const s = out.get(player);
    if (!rule.has(date)) rule.set(date, bestOn(date, best3From));
    const counts = rule.get(date) ? [...day].sort((a, b) => b.points - a.points).slice(0, BEST) : day;
    s.days++;
    s.daily[date] = 0;
    for (const r of counts) {
      s.points += r.points;
      s.daily[date] += r.points;
      if (r.points >= 10) s.perfect++;
      if (r.points > 0) s.counted.add(`${date} ${r.game}`);
    }
  }
  return out;
}

/** Most points first; level on points, more perfect solves (10-point results). 0 = still level. */
export const byScore = (a, b) => b.points - a.points || (b.perfect || 0) - (a.perfect || 0);
/** Sides in order with their place; level sides share one (1, 1, 3). */
export function ranked(sides) {
  const list = [...sides].sort(byScore);
  let place = 0;
  return list.map((s, i) => ({ ...s, place: i && !byScore(list[i - 1], s) ? place : (place = i + 1) }));
}

// ---------- when a week ends ----------
// Days are each player's own calendar days, so Sunday ends at a different moment for each of them. For you it's your own
// midnight; for the league it's when Sunday is over in the last time zone (UTC-12).
export function weekEndsHere(week) {
  const [y, m, d] = week.split('-').map(Number);
  return new Date(y, m - 1, d + 7).getTime();
}
export const weekOverEverywhere = (week) => Date.parse(`${addDays(week, 7)}T12:00:00Z`);
export const isFinalDay = (date) => addDays(weekStart(date), 6) === date;

/** "5 h 12 min left" */
export function timeLeft(ms) {
  const min = Math.floor(ms / 60000);
  if (ms <= 0) return 'This week is over';
  if (min < 1) return 'Less than a minute left';
  return `${min >= 60 ? `${Math.floor(min / 60)} h ` : ''}${min % 60 || min < 60 ? `${min % 60} min ` : ''}left`;
}

// ---------- words ----------
const pts = (n) => `${n} point${n === 1 ? '' : 's'}`;
/** "Ana", "Ana and Ben", "Ana, Ben and Cy", "Ana, Ben and 3 others". You come first. */
export function nameList(sides, you = 'You') {
  const n = [...sides].sort((a, b) => !!b.you - !!a.you).map((s) => (s.you ? you : s.name));
  if (n.length > 3) return `${n[0]}, ${n[1]} and ${n.length - 2} others`;
  return n.length < 2 ? n[0] || '' : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}

/**
 * One line on how close it is. `sides`: [{ name, points, perfect, you }]. For players you're "You"; for two leagues pass
 * { you: 'Your league' }. Never mentions a side without points, except to say nobody has any.
 */
export function gapLine(sides, { you = 'You' } = {}) {
  const person = you === 'You';
  const r = ranked(sides.filter((s) => s.points > 0));
  if (!r.length) return 'No points yet this week.';
  const me = r.find((s) => s.you);
  const top = r.filter((s) => s.place === 1);
  const lead = top[0];
  const has = me && person ? 'You have' : `${nameList([lead], you)} has`;
  if (sides.length === 1) return `${has} ${pts(lead.points)} this week.`;
  if (top.length > 1) {
    const line = `${nameList(top, you)} are level on ${pts(lead.points)}`;
    return me && me.place > 1 && me.points < lead.points ? `${line}, ${lead.points - me.points} ahead of ${person ? 'you' : you.toLowerCase()}.` : `${line}.`;
  }
  const leads = lead.you && person ? 'You lead' : `${nameList([lead], you)} leads`;
  if (r.length === 1) return `${leads} with ${pts(lead.points)}.`;
  const rival = me && !lead.you ? [me] : r.filter((s) => s.place === 2);
  const gap = lead.points - rival[0].points;
  if (!gap) return `${nameList([lead, ...rival], you)} are level on ${pts(lead.points)}. ${lead.you ? (person ? "You're" : `${you} is`) : `${lead.name} is`} ahead on perfect solves.`;
  if (me && !lead.you) return `${person ? "You're" : `${you} is`} ${pts(gap)} behind ${lead.name}.`;
  return `${leads} ${nameList(rival, you)} by ${pts(gap)}.`;
}

/**
 * How a finished week turned out, for a winner card: { top, more, byPerfect, you }. top = the first three places (level sides
 * share one, five names at most, `more` = how many didn't fit). Sides without points are left out and never named.
 */
export function resultOf(sides) {
  const r = ranked(sides.filter((s) => s.points > 0));
  const slim = ({ name, points, perfect, place, you }) => ({ name, points, perfect: perfect || 0, place, you: !!you });
  const podium = r.filter((s) => s.place <= 3);
  const me = r.find((s) => s.you);
  const next = r.find((s) => s.place > 1);
  return { top: podium.slice(0, 5).map(slim), more: Math.max(0, podium.length - 5), byPerfect: !!next && next.points === r[0].points, you: me ? slim(me) : null };
}

// ---------- the league average (worked out in server/src/league.js averageOf) ----------
/** One decimal place, only when shown: 15.625 -> "15.6". */
export const avg = (x) => x.toFixed(1);
/** `text` for the eye, `say` for screen readers. */
export const seenAndSaid = (text, say) => `<span aria-hidden="true">${text}</span><span class="lg-sr">${say}</span>`;
/** "This week: 14.2, up 2.1 on last week". On Monday, with no finished day yet, last week's; '' when there's neither. */
export function weekLine({ week, last }) {
  if (week === null) return last === null ? '' : `Last week: ${avg(last)}`;
  if (last === null) return `This week: ${avg(week)}`;
  const gap = avg(Math.abs(week - last));
  return `This week: ${avg(week)}, ${gap === '0.0' ? 'the same as' : `${week > last ? 'up' : 'down'} ${gap} on`} last week`;
}
/**
 * The result card's line, or '' when there's nothing to say. `league` is HTML-safe. `best`: how many games a day count for the
 * weekly crown (0 = all of them, before "Best 3 count" starts). It never says that someone lowered the average.
 */
export function playedLine(a, { league, points = 0, best = BEST }) {
  if (!a || a.alone) return '';
  if (a.played?.full) return `Your best ${BEST} are already in${points && !best ? '. This game still counts for the weekly crown' : ''}`;
  if (a.played?.up > 0 && avg(a.played.up) !== '0.0') return `You added <b>${avg(a.played.up)}</b> to ${league} today`;
  return a.today === null ? '' : seenAndSaid(`League average in ${league} today: <b>${avg(a.today)}</b> of ${BEST * 10}`, `League average in ${league} today, ${avg(a.today)} out of ${BEST * 10}`);
}

/** "Ana won the week", "You and Ben share the win"; `short` for after "Last week:" ("Ana won") */
export function winnerLine(result, { you = 'You', short = false } = {}) {
  const first = result.top.filter((s) => s.place === 1);
  if (!first.length) return 'No winner this time';
  if (result.size === 1) return first[0].you ? 'Your week' : `${first[0].name}'s week`;
  const who = nameList(first, you);
  if (first.length > 1) return `${who} ${short ? 'shared' : 'share'} the win`;
  return `${who} won${short ? '' : ' the week'}`;
}
export const ordinal = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
