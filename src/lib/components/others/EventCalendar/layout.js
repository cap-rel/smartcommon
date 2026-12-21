// Date arithmetic and event placement of EventCalendar, kept free of React so
// the rules (which days a view shows, where an event sits, how overlapping
// events share a column) are tested on their own.
//
// Every computation is done in LOCAL wall-clock time: a 09:00 appointment
// must sit on the 09:00 line whatever the timezone, and a day is the span
// between two local midnights (23 or 25 hours on a DST change).

import { isDate, isNumber, isObject, isString } from "lodash";

import { createLogger, monthGridDays } from "lib/utils";

const logger = createLogger("EventCalendar");

// Each dropped event is reported once, not at every render of the calendar.
const reportedEvents = new WeakSet();
const reportDropped = (event) => {
  if (isObject(event)) {
    if (reportedEvents.has(event)) {
      return;
    }
    reportedEvents.add(event);
  }
  logger.warn("Event not shown: its start is not a date", event);
};

export const MINUTES_PER_DAY = 24 * 60;

// Epoch seconds (Dolibarr API) or epoch milliseconds: same threshold as the
// Datetime formatter, a value above it would otherwise be year ~33658.
const MS_THRESHOLD = 1e12;

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Date, ISO string or timestamp (seconds or milliseconds) to a Date, null
 * when the value is not a valid date.
 *
 * A date-only string ("2026-12-09") is read as a LOCAL midnight. The native
 * parser reads it as UTC midnight, which is the evening before west of
 * Greenwich: an all-day leave would land on the wrong day.
 */
export const toDate = (value) => {
  let date = null;

  if (isDate(value)) {
    date = new Date(value.getTime());
  } else if (isNumber(value)) {
    date = new Date(value < MS_THRESHOLD ? value * 1000 : value);
  } else if (isString(value)) {
    const dateOnly = DATE_ONLY.exec(value);
    date = dateOnly
      ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
      : new Date(value);
  }

  return date && !Number.isNaN(date.getTime()) ? date : null;
};

export const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

// Through the calendar fields, not by adding 24 h: across a DST change the
// result stays on local midnight.
export const addDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

// Same day of another month, clamped to its length: 31 January + 1 month is
// 28 February, where new Date() would roll over to 3 March and skip February.
export const addMonths = (date, months) => {
  const lastDay = new Date(date.getFullYear(), date.getMonth() + months + 1, 0).getDate();
  return new Date(date.getFullYear(), date.getMonth() + months, Math.min(date.getDate(), lastDay));
};

export const addMinutes = (date, minutes) => new Date(date.getTime() + minutes * 60000);

// Wall-clock minute of a day: 600 is 10:00 even on the day the clocks change,
// where adding 600 minutes to midnight would give 09:00 or 11:00.
export const atMinute = (day, minute) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minute);

export const minutesOfDay = (date) => date.getHours() * 60 + date.getMinutes();

export const isSameDay = (a, b) => a.getFullYear() === b.getFullYear()
  && a.getMonth() === b.getMonth()
  && a.getDate() === b.getDate();

// Number of days each view lays on the time grid, and the step of the
// previous / next buttons.
export const VIEW_DAYS = { day: 1, threeDays: 3, week: 7, list: 14 };

/**
 * Days shown by a view around an anchor date.
 *
 * `day` and `threeDays` start on the anchor (the "3 days" of a phone are
 * today and the next two, not a slice of the week); `week` starts on the
 * `weekStartsOn` day (0 = Sunday, 1 = Monday) of the anchor's week, and so
 * does `list`, two weeks long (as the list of the agenda of DoliCal); `month`
 * is the whole weeks that hold the anchor's month (monthGridDays, the grid
 * PlainCalendar draws).
 */
export const getVisibleDays = (view, anchor, weekStartsOn = 1) => {
  // Any integer counts modulo 7, anything else is Monday: the same first day
  // for the week and the month views, and a week that holds its anchor.
  const firstDay = Number.isInteger(weekStartsOn) ? ((weekStartsOn % 7) + 7) % 7 : 1;
  if (view === "month") {
    return monthGridDays(anchor.getFullYear(), anchor.getMonth(), firstDay);
  }

  const count = VIEW_DAYS[view] ?? VIEW_DAYS.week;
  let first = startOfDay(anchor);

  if (view === "list" || count === VIEW_DAYS.week) {
    const offset = (first.getDay() - firstDay + 7) % 7;
    first = addDays(first, -offset);
  }

  return Array.from({ length: count }, (_, index) => addDays(first, index));
};

/**
 * Events with their dates parsed, invalid ones dropped.
 *
 * A timed event without a usable end lasts one `step`; an all-day event
 * without a usable end covers the day it starts. `end` is exclusive, so both
 * conventions work for all-day events: a next-day midnight end (iCal) and an
 * end at 23:59:59 of the last day (Dolibarr).
 */
export const normalizeEvents = (events, step) => (events ?? []).flatMap((event) => {
  const start = toDate(event?.start);
  if (!start) {
    reportDropped(event);
    return [];
  }

  const allDay = !!event.allDay;
  let end = toDate(event.end);

  if (!end || end <= start) {
    end = allDay ? addDays(startOfDay(start), 1) : addMinutes(start, step);
  }

  return [{ event, start, end, allDay }];
});

const covers = (item, day) => item.start < addDays(day, 1) && item.end > day;

export const allDayEventsOf = (items, day) => items.filter((item) => item.allDay && covers(item, day));

/**
 * Events of one day of the month view, in their usual order: the
 * all-day ones first, then the timed ones by start, the longer first on a
 * tie. An event over several days is listed on each of them.
 */
export const dayEventsOf = (items, day) => items
  .filter((item) => covers(item, day))
  .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start - b.start || b.end - a.end);

export const isHighlighted = (item) => item?.event?.highlighted === true;

/**
 * What a month day of `rows` lines shows: all its events when they fit, else
 * one line less and the number of the others, written "+N" on the last line.
 * A busy day thus never makes its week taller than the others.
 *
 * A highlighted event is never one of the others: it takes the place of the
 * last line its day would show, the order of the day kept. When the day has
 * no line for it (rows 1), `hidesHighlighted` says the "+N" hides it.
 */
export const fitDayEvents = (dayItems, rows) => {
  const lines = Math.max(Math.floor(rows) || 1, 1);
  if (dayItems.length <= lines) {
    return { shown: dayItems, more: 0, hidesHighlighted: false };
  }

  const room = lines - 1;
  const highlighted = dayItems.filter(isHighlighted).slice(0, room);
  const others = dayItems.filter((item) => !isHighlighted(item)).slice(0, room - highlighted.length);
  const kept = new Set([...highlighted, ...others]);
  const shown = dayItems.filter((item) => kept.has(item));
  return {
    shown,
    more: dayItems.length - shown.length,
    hidesHighlighted: dayItems.some((item) => isHighlighted(item) && !kept.has(item)),
  };
};

/**
 * Timed events of one day, placed on a grid that shows the minutes
 * [firstMinute, lastMinute[ of the day.
 *
 * Each placed event gets `top` / `height` (percent of the grid height) and
 * `left` / `width` (percent of the day column):
 * - an event running over midnight is cut at the edges of the day, so a
 *   night shift shows on both days;
 * - an event out of the shown hours is pinned at the nearest edge, one
 *   `step` high, instead of vanishing: a 06:30 appointment on a 07:00-20:00
 *   grid stays visible, its own label still says 06:30;
 * - events that overlap ON SCREEN share the width side by side. Columns are
 *   filled greedily (first column free at the event's start) inside each
 *   group of events chained by overlaps, and every event of the group takes
 *   1 / (columns of the group) of the width.
 */
export const layoutDayEvents = (items, day, { firstMinute, lastMinute, step }) => {
  const total = lastMinute - firstMinute;
  const dayEnd = addDays(day, 1);

  const segments = items
    .filter((item) => !item.allDay && covers(item, day))
    .map((item) => {
      const from = item.start <= day ? 0 : minutesOfDay(item.start);
      const to = item.end >= dayEnd ? MINUTES_PER_DAY : minutesOfDay(item.end);
      const top = Math.min(Math.max(from, firstMinute), lastMinute - step);
      const bottom = Math.max(Math.min(to, lastMinute), top + step);
      return { ...item, top, bottom };
    })
    .sort((a, b) => a.top - b.top || b.bottom - a.bottom);

  const placed = [];
  let group = [];
  let columnEnds = [];
  let groupEnd = -1;

  const closeGroup = () => {
    group.forEach((segment) => placed.push({ ...segment, columns: columnEnds.length }));
    group = [];
    columnEnds = [];
  };

  segments.forEach((segment) => {
    if (segment.top >= groupEnd) {
      closeGroup();
    }

    let column = columnEnds.findIndex((end) => end <= segment.top);
    if (column === -1) {
      column = columnEnds.length;
    }
    columnEnds[column] = segment.bottom;
    groupEnd = Math.max(groupEnd, segment.bottom);
    group.push({ ...segment, column });
  });
  closeGroup();

  return placed.map((segment) => ({
    ...segment,
    top: ((segment.top - firstMinute) / total) * 100,
    height: ((segment.bottom - segment.top) / total) * 100,
    left: (segment.column / segment.columns) * 100,
    width: 100 / segment.columns,
  }));
};

/**
 * Whether an event can be dragged on the time grid: a timed event that ends
 * on the day it starts (its next midnight included). An event over midnight
 * shows as two pieces, and dragging one of them has no clear meaning.
 */
export const fitsOneDay = (item) => !item.allDay && item.end <= addDays(startOfDay(item.start), 1);

/**
 * Start and end of an event dragged by `deltaMinutes` on the time grid.
 *
 * - "move" keeps its length, lands on `day`, and snaps its start to a line
 *   of the grid (firstMinute + n * step), inside the shown hours;
 * - "resize" keeps its start and snaps its end, one step after the start at
 *   least, the end of the shown hours at most.
 *
 * A drag of less than half a step on the same day leaves the event as it
 * was: a hand that shakes must not move a 09:10 appointment to 09:00.
 * Wall-clock minutes, as the grid draws them (see atMinute).
 */
export const dragRange = (item, { mode, day, deltaMinutes }, { firstMinute, lastMinute, step }) => {
  const from = minutesOfDay(item.start);
  const to = isSameDay(item.start, item.end) ? minutesOfDay(item.end) : MINUTES_PER_DAY;
  const snap = (minute) => firstMinute + Math.round((minute - firstMinute) / step) * step;
  const sameDay = mode === "resize" || isSameDay(day, item.start);

  if (sameDay && Math.abs(deltaMinutes) < step / 2) {
    return { start: item.start, end: item.end };
  }

  if (mode === "resize") {
    const end = Math.max(Math.min(snap(to + deltaMinutes), lastMinute), from + step);
    return { start: item.start, end: atMinute(item.start, end) };
  }

  const length = to - from;
  const start = Math.max(Math.min(snap(from + deltaMinutes), lastMinute - length), firstMinute);
  return { start: atMinute(day, start), end: atMinute(day, start + length) };
};

/**
 * Whole days from one day to another (negative backwards), counted on the
 * calendar: a DST change between them is still one day.
 */
export const daysBetween = (from, to) => Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / 86400000);

/**
 * Week number of a day, ISO 8601: weeks run from Monday, and the first one of
 * a year holds its 4 January (its Thursday decides the year: 1 January 2027
 * is in week 53 of 2026). Whatever the first day the calendar draws.
 */
export const isoWeekOf = (date) => {
  const day = startOfDay(date);
  const thursday = addDays(day, 3 - ((day.getDay() + 6) % 7));
  const january4 = new Date(thursday.getFullYear(), 0, 4);
  const firstMonday = addDays(january4, -((january4.getDay() + 6) % 7));
  return 1 + Math.floor(daysBetween(firstMonday, thursday) / 7);
};

/**
 * Week numbers of the days shown, as written: "51", or "52–53" when they
 * cross a week (three days from a Sunday, a week from Sunday)
 */
export const weekNumbersOf = (days) => {
  if ((days?.length ?? 0) === 0) {
    return "";
  }
  const first = isoWeekOf(days[0]);
  const last = isoWeekOf(days[days.length - 1]);
  return first === last ? String(first) : `${first}–${last}`;
};

/**
 * Start and end of an event dragged by whole days (an all-day event, a line
 * of the month grid): the same hours on the wall clock, the same length in
 * days, all day or not as it was. Through the calendar fields: across a DST
 * change, a 09:00 appointment stays at 09:00.
 */
export const dayDragRange = (item, days) => {
  const shift = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days,
    date.getHours(), date.getMinutes(), date.getSeconds(), date.getMilliseconds());
  return { start: shift(item.start), end: shift(item.end) };
};
