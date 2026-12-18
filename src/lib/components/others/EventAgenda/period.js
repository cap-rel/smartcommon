import { ISOFormat } from "lib/utils";

import { addDays, startOfDay, toDate } from "../EventCalendar/layout";

// An event over months marks at most this many days: the months shown, not
// a loop over a whole year
const MAX_MARKED_DAYS = 62;

const capitalized = (text) => `${text.charAt(0).toLocaleUpperCase()}${text.slice(1)}`;

/**
 * Title of the days an agenda shows, for its bar: the month, or the two
 * months a week runs over ("Nov. – Dec. 2026"); a day of the day view in
 * full when there is room. Short (a phone): the year only when it is not the
 * current one, or when the days run over two years.
 *
 * @param {object} p
 * @param {string} p.view     View of the calendar
 * @param {Date}   p.date     Day the calendar is on
 * @param {object} [p.range]  Days shown, { start, end } (end excluded); the month of `date` without it
 * @param {(date: Date, options: object) => string} p.format Date formatter (Intl, in the locale of the agenda)
 * @param {boolean} [p.short] Shorter title, for a phone
 * @param {Date}   [p.now]    Today, for the year
 * @returns {string}
 */
export const periodTitleOf = ({ view, date, range, format, short = false, now = new Date() }) => {
  if (!short && view === "day") {
    return capitalized(format(date, { day: "numeric", month: "long", year: "numeric" }));
  }
  const isMonth = view === "month" || !range?.start || !range?.end;
  const first = isMonth ? date : range.start;
  const last = isMonth ? date : addDays(range.end, -1);
  const sameYear = first.getFullYear() === last.getFullYear();
  const withYear = !short || !sameYear || first.getFullYear() !== now.getFullYear();
  if (sameYear && first.getMonth() === last.getMonth()) {
    return capitalized(format(first, withYear ? { month: "long", year: "numeric" } : { month: "long" }));
  }
  const firstMonth = format(first, sameYear || !withYear ? { month: "short" } : { month: "short", year: "numeric" });
  const lastMonth = format(last, withYear ? { month: "short", year: "numeric" } : { month: "short" });
  return capitalized(`${firstMonth} – ${lastMonth}`);
};

/**
 * Days that have an event ("YYYY-MM-DD"): the day it starts on and each day
 * it runs over, its end excluded (an event that ends at midnight does not
 * run over the next day). The events of the hidden calendars mark nothing:
 * the dots say what the agenda would show.
 *
 * @param {Array} events Events of the agenda (start and end as EventCalendar takes them)
 * @param {Array} [hiddenCalendarIds] Ids of the unchecked calendars
 * @returns {string[]}
 */
export const markedDaysOf = (events, hiddenCalendarIds = []) => {
  const hidden = new Set((hiddenCalendarIds ?? []).map(String));
  const days = new Set();
  for (const event of events ?? []) {
    if (event?.calendarId != null && hidden.has(String(event.calendarId))) {
      continue;
    }
    const start = toDate(event?.start);
    if (!start) {
      continue;
    }
    const end = toDate(event?.end);
    const last = end && end > start ? new Date(end.getTime() - 1) : start;
    for (let day = startOfDay(start), count = 0; day <= last && count < MAX_MARKED_DAYS; day = addDays(day, 1), count++) {
      days.add(ISOFormat(day, "date"));
    }
  }
  return [...days];
};
