// The daily reminder: an event in the player's own calendar, repeated every day at a time they pick. Made in the browser,
// so it needs no server, no permission and no email. Pure. Times are "floating": 9:00 stays 9:00 when the clocks change.
const TITLE = "Today's puzzles on Puzzlix";
const compact = (date, time) => `${date.replaceAll('-', '')}T${time.replace(':', '')}00`;
const plus10 = (time) => {
  const [h, m] = time.split(':').map(Number);
  const t = Math.min(23 * 60 + 59, h * 60 + m + 10);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};
export const goodTime = (t) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(t || '') ? t : '09:00');

/** An .ics file (RFC 5545) that repeats daily from `date`. */
export function icsReminder({ date, time, url, uid, now = new Date() }) {
  time = goodTime(time);
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Puzzlix//Daily reminder//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}@puzzlix.app`,
    `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d+/g, '')}`,
    `DTSTART:${compact(date, time)}`,
    `DTEND:${compact(date, plus10(time))}`,
    'RRULE:FREQ=DAILY',
    `SUMMARY:${TITLE}`,
    `DESCRIPTION:${url}\\nTo stop it\\, delete this event.`,
    `URL:${url}`,
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${TITLE}`, 'TRIGGER:PT0M', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}

/** The same event as a link that opens Google Calendar with everything filled in. */
export function googleReminder({ date, time, url }) {
  time = goodTime(time);
  const q = new URLSearchParams({ action: 'TEMPLATE', text: TITLE, dates: `${compact(date, time)}/${compact(date, plus10(time))}`, recur: 'RRULE:FREQ=DAILY', details: `${url}\nTo stop it, delete this event.` });
  return `https://calendar.google.com/calendar/render?${q}`;
}
