import { describe, it, expect } from "vitest";

import {
  addDays,
  allDayEventsOf,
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

  it("starts the day and 3 days views on the anchor", () => {
    expect(getVisibleDays("day", DAY).map(iso)).toEqual(["2026-12-09"]);
    expect(getVisibleDays("threeDays", DAY).map(iso)).toEqual(["2026-12-09", "2026-12-10", "2026-12-11"]);
  });
});

describe("normalizeEvents", () => {
  it("drops events without a valid start and gives a missing end one step", () => {
    const items = normalizeEvents([null, { id: 1 }, { id: 2, start: "2026-12-09T09:00" }], 30);
    expect(items).toHaveLength(1);
    expect(items[0].end.getHours() * 60 + items[0].end.getMinutes()).toBe(9 * 60 + 30);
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
