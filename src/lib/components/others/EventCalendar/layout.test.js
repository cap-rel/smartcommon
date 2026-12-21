import { describe, it, expect, vi } from "vitest";

import {
  addDays,
  addMonths,
  allDayEventsOf,
  dayEventsOf,
  dragRange,
  fitDayEvents,
  fitsOneDay,
  getVisibleDays,
  layoutDayEvents,
  normalizeEvents,
  toDate,
} from "./layout";

const GRID = { firstMinute: 8 * 60, lastMinute: 18 * 60, step: 30 };
const DAY = new Date(2026, 11, 9);

const iso = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const place = (events) => layoutDayEvents(normalizeEvents(events, 30), DAY, GRID);

describe("toDate", () => {
  it("reads a date-only string as a local midnight", () => {
    const date = toDate("2026-12-09");
    expect([date.getFullYear(), date.getMonth(), date.getDate(), date.getHours()]).toEqual([2026, 11, 9, 0]);
  });

  it("reads epoch seconds and epoch milliseconds", () => {
    const ms = new Date(2026, 11, 9, 9, 30).getTime();
    expect(toDate(ms).getTime()).toBe(ms);
    expect(toDate(ms / 1000).getTime()).toBe(ms);
  });

  it("returns null for what is not a date", () => {
    expect(toDate(undefined)).toBeNull();
    expect(toDate("tomorrow")).toBeNull();
    expect(toDate({})).toBeNull();
  });
});

describe("getVisibleDays", () => {
  it("starts a week on weekStartsOn", () => {
    expect(getVisibleDays("week", DAY, 1).map(iso)).toEqual([
      "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13",
    ]);
    expect(iso(getVisibleDays("week", DAY, 0)[0])).toBe("2026-12-06");
  });

  it("starts the week and the month on the same day for any weekStartsOn, the anchor in its week", () => {
    const SUNDAY = new Date(2026, 11, 13);
    [[8, 1], [-6, 1], [7, 0], [null, 1], [1.5, 1], ["0", 1]].forEach(([weekStartsOn, firstDay]) => {
      const week = getVisibleDays("week", SUNDAY, weekStartsOn);
      expect(week[0].getDay(), String(weekStartsOn)).toBe(firstDay);
      expect(week.map(iso), String(weekStartsOn)).toContain("2026-12-13");
      expect(getVisibleDays("month", SUNDAY, weekStartsOn)[0].getDay(), String(weekStartsOn)).toBe(firstDay);
    });
  });

  it("starts the day and 3 days views on the anchor", () => {
    expect(getVisibleDays("day", DAY).map(iso)).toEqual(["2026-12-09"]);
    expect(getVisibleDays("threeDays", DAY).map(iso)).toEqual(["2026-12-09", "2026-12-10", "2026-12-11"]);
  });
  it("shows the whole weeks of the anchor's month in the month view", () => {
    // December 2026: Tuesday 1st to Thursday 31st
    const monday = getVisibleDays("month", DAY, 1).map(iso);
    expect(monday).toHaveLength(35);
    expect([monday[0], monday[34]]).toEqual(["2026-11-30", "2027-01-03"]);
    const sunday = getVisibleDays("month", DAY, 0).map(iso);
    expect([sunday[0], sunday[34]]).toEqual(["2026-11-29", "2027-01-02"]);
  });
});

describe("addMonths", () => {
  it("keeps the day, clamped to the length of the month", () => {
    expect(iso(addMonths(new Date(2027, 0, 31), 1))).toBe("2027-02-28");
    expect(iso(addMonths(new Date(2027, 2, 31), -1))).toBe("2027-02-28");
    expect(iso(addMonths(new Date(2026, 11, 9), 1))).toBe("2027-01-09");
    expect(iso(addMonths(new Date(2026, 0, 15), -1))).toBe("2025-12-15");
  });
});

describe("normalizeEvents", () => {
  it("drops events without a valid start and gives a missing end one step", () => {
    const items = normalizeEvents([null, { id: 1 }, { id: 2, start: "2026-12-09T09:00" }], 30);
    expect(items).toHaveLength(1);
    expect(items[0].end.getHours() * 60 + items[0].end.getMinutes()).toBe(9 * 60 + 30);
  });

  it("reports a dropped event once, however many times the calendar renders", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const broken = { id: "broken", start: "n/a" };
    normalizeEvents([broken], 30);
    normalizeEvents([broken], 30);
    const reports = warn.mock.calls.filter(call => call.some(arg => arg === broken));
    expect(reports).toHaveLength(1);
    expect(reports[0].join(" ")).toContain("EventCalendar");
    warn.mockRestore();
  });

  it("covers the start day with an all-day event without end, and every day of a longer one", () => {
    const items = normalizeEvents([
      { id: "leave", start: "2026-12-09", allDay: true },
      { id: "trip", start: "2026-12-10", end: "2026-12-11T23:59:59", allDay: true },
    ], 30);
    expect(allDayEventsOf(items, DAY).map(item => item.event.id)).toEqual(["leave"]);
    expect(allDayEventsOf(items, addDays(DAY, 1)).map(item => item.event.id)).toEqual(["trip"]);
    expect(allDayEventsOf(items, addDays(DAY, 2)).map(item => item.event.id)).toEqual(["trip"]);
    expect(allDayEventsOf(items, addDays(DAY, 3))).toEqual([]);
  });
});

describe("layoutDayEvents", () => {
  it("places an event by its hours on the shown range", () => {
    const [placed] = place([{ id: 1, start: "2026-12-09T10:00", end: "2026-12-09T11:00" }]);
    // 10:00 is 120 min after 08:00 on a 600 min grid
    expect(placed.top).toBe(20);
    expect(placed.height).toBe(10);
    expect([placed.left, placed.width]).toEqual([0, 100]);
  });

  it("lays overlapping events side by side, and only those", () => {
    const placed = place([
      { id: "a", start: "2026-12-09T10:00", end: "2026-12-09T11:00" },
      { id: "b", start: "2026-12-09T10:30", end: "2026-12-09T12:00" },
      { id: "c", start: "2026-12-09T14:00", end: "2026-12-09T15:00" },
    ]);
    const byId = Object.fromEntries(placed.map(item => [item.event.id, item]));
    expect([byId.a.left, byId.a.width]).toEqual([0, 50]);
    expect([byId.b.left, byId.b.width]).toEqual([50, 50]);
    expect([byId.c.left, byId.c.width]).toEqual([0, 100]);
  });

  it("reuses a freed column inside a chain of overlaps", () => {
    // a overlaps b, b overlaps c, a and c do not: two columns, c under a
    const placed = place([
      { id: "a", start: "2026-12-09T09:00", end: "2026-12-09T10:00" },
      { id: "b", start: "2026-12-09T09:30", end: "2026-12-09T11:00" },
      { id: "c", start: "2026-12-09T10:00", end: "2026-12-09T10:30" },
    ]);
    const byId = Object.fromEntries(placed.map(item => [item.event.id, item]));
    expect(byId.c.column).toBe(byId.a.column);
    expect(placed.every(item => item.width === 50)).toBe(true);
  });

  it("cuts an event running over midnight at the edges of the day", () => {
    const events = [{ id: "night", start: "2026-12-08T17:00", end: "2026-12-09T09:00" }];
    const [placed] = place(events);
    expect(placed.top).toBe(0);
    expect(placed.height).toBe(10);
  });

  it("pins an event outside the shown hours to the nearest edge, one step high", () => {
    const placed = place([
      { id: "early", start: "2026-12-09T06:30", end: "2026-12-09T07:00" },
      { id: "late", start: "2026-12-09T19:00", end: "2026-12-09T20:00" },
    ]);
    const byId = Object.fromEntries(placed.map(item => [item.event.id, item]));
    expect([byId.early.top, byId.early.height]).toEqual([0, 5]);
    expect([byId.late.top, byId.late.height]).toEqual([95, 5]);
  });

  it("leaves all-day events and other days out", () => {
    const placed = place([
      { id: "leave", start: "2026-12-09", allDay: true },
      { id: "tomorrow", start: "2026-12-10T10:00", end: "2026-12-10T11:00" },
    ]);
    expect(placed).toEqual([]);
  });
});

describe("dayEventsOf", () => {
  it("lists the all-day events first, then the timed ones by start", () => {
    const items = normalizeEvents([
      { id: "late", start: "2026-12-09T15:00", end: "2026-12-09T16:00" },
      { id: "early", start: "2026-12-09T08:00", end: "2026-12-09T09:00" },
      { id: "long", start: "2026-12-09T08:00", end: "2026-12-09T12:00" },
      { id: "leave", start: "2026-12-09", allDay: true },
      { id: "tomorrow", start: "2026-12-10T08:00", end: "2026-12-10T09:00" },
    ], 30);
    expect(dayEventsOf(items, DAY).map(item => item.event.id)).toEqual(["leave", "long", "early", "late"]);
  });

  it("lists an event over midnight on both of its days", () => {
    const items = normalizeEvents([{ id: "night", start: "2026-12-09T18:00", end: "2026-12-10T08:00" }], 30);
    expect(dayEventsOf(items, DAY)).toHaveLength(1);
    expect(dayEventsOf(items, addDays(DAY, 1))).toHaveLength(1);
    expect(dayEventsOf(items, addDays(DAY, 2))).toHaveLength(0);
  });
});

describe("fitDayEvents", () => {
  const list = (count) => Array.from({ length: count }, (_, index) => index);
  // Items as normalizeEvents gives them, the highlighted ones marked
  const items = (count, ...highlighted) => Array.from({ length: count }, (_, index) => ({
    event: { id: index, highlighted: highlighted.includes(index) },
  }));
  const idsOf = (fitted) => fitted.shown.map((item) => item.event.id);

  it("shows every event that fits the rows", () => {
    expect(fitDayEvents(list(3), 3)).toEqual({ shown: [0, 1, 2], more: 0, hidesHighlighted: false });
  });

  it("gives the last row to \"+N\" when the events do not fit", () => {
    expect(fitDayEvents(list(4), 3)).toEqual({ shown: [0, 1], more: 2, hidesHighlighted: false });
    expect(fitDayEvents(list(9), 1)).toEqual({ shown: [], more: 9, hidesHighlighted: false });
  });

  it("keeps at least one row whatever the number given", () => {
    expect(fitDayEvents(list(2), 0)).toEqual({ shown: [], more: 2, hidesHighlighted: false });
    expect(fitDayEvents(list(1), Number.NaN)).toEqual({ shown: [0], more: 0, hidesHighlighted: false });
  });

  it("never hides a highlighted event behind \"+N\": it takes the last line, the order kept", () => {
    const fitted = fitDayEvents(items(6, 4), 3);
    expect(idsOf(fitted)).toEqual([0, 4]);
    expect(fitted.more).toBe(4);
    expect(fitted.hidesHighlighted).toBe(false);
    // Already shown: nothing changes
    expect(idsOf(fitDayEvents(items(6, 1), 3))).toEqual([0, 1]);
    // Two of them on two lines, the earlier first
    expect(idsOf(fitDayEvents(items(6, 5, 3), 3))).toEqual([3, 5]);
  });

  it("says when the \"+N\" hides a highlighted event the day has no line for", () => {
    expect(fitDayEvents(items(3, 2), 1)).toEqual({ shown: [], more: 3, hidesHighlighted: true });
    // Three highlighted on two lines: the third is behind the "+N"
    const fitted = fitDayEvents(items(5, 1, 2, 3), 3);
    expect(idsOf(fitted)).toEqual([1, 2]);
    expect(fitted.hidesHighlighted).toBe(true);
  });
});

describe("fitsOneDay", () => {
  it("takes a timed event that ends on its day, its next midnight included", () => {
    const [visit, evening, night, leave] = normalizeEvents([
      { id: "visit", start: "2026-12-09T10:00", end: "2026-12-09T11:00" },
      { id: "evening", start: "2026-12-09T22:00", end: "2026-12-10T00:00" },
      { id: "night", start: "2026-12-09T22:00", end: "2026-12-10T06:00" },
      { id: "leave", start: "2026-12-09", allDay: true },
    ], 30);
    expect([visit, evening, night, leave].map(fitsOneDay)).toEqual([true, true, false, false]);
  });
});

describe("dragRange", () => {
  const [visit] = normalizeEvents([{ id: 1, start: "2026-12-09T10:00", end: "2026-12-09T11:00" }], 30);
  const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute);
  const range = (drag, item = visit) => {
    const { start, end } = dragRange(item, drag, GRID);
    return [start, end];
  };

  it("moves an event by whole steps, its length kept", () => {
    expect(range({ mode: "move", day: DAY, deltaMinutes: 47 })).toEqual([at(9, 11), at(9, 12)]);
    expect(range({ mode: "move", day: DAY, deltaMinutes: -44 })).toEqual([at(9, 9, 30), at(9, 10, 30)]);
  });

  it("moves an event to another day", () => {
    expect(range({ mode: "move", day: addDays(DAY, 2), deltaMinutes: 0 })).toEqual([at(11, 10), at(11, 11)]);
  });

  it("snaps an event off the lines of the grid to them once it moves", () => {
    const [call] = normalizeEvents([{ id: 2, start: "2026-12-09T09:10", end: "2026-12-09T09:40" }], 30);
    expect(range({ mode: "move", day: DAY, deltaMinutes: 10 }, call)).toEqual([call.start, call.end]);
    expect(range({ mode: "move", day: DAY, deltaMinutes: 20 }, call)).toEqual([at(9, 9, 30), at(9, 10)]);
  });

  it("keeps a moved event inside the shown hours", () => {
    expect(range({ mode: "move", day: DAY, deltaMinutes: 600 })).toEqual([at(9, 17), at(9, 18)]);
    expect(range({ mode: "move", day: DAY, deltaMinutes: -600 })).toEqual([at(9, 8), at(9, 9)]);
  });

  it("moves the end only when resizing, one step after the start at least", () => {
    expect(range({ mode: "resize", day: addDays(DAY, 3), deltaMinutes: 50 })).toEqual([at(9, 10), at(9, 12)]);
    expect(range({ mode: "resize", day: DAY, deltaMinutes: -300 })).toEqual([at(9, 10), at(9, 10, 30)]);
    expect(range({ mode: "resize", day: DAY, deltaMinutes: 900 })).toEqual([at(9, 10), at(9, 18)]);
  });

  it("leaves the event as it was for less than half a step", () => {
    const [start, end] = range({ mode: "resize", day: DAY, deltaMinutes: -14 });
    expect(start).toBe(visit.start);
    expect(end).toBe(visit.end);
  });
});
