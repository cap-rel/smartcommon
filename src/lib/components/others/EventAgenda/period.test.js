import { describe, it, expect } from "vitest";

import { datetimeFormat } from "lib/utils";

import { markedDaysOf, periodTitleOf } from "./period";

const format = (date, options) => datetimeFormat(date, options, "en-US");
const day = (text) => new Date(`${text}T00:00:00`);
const NOW = day("2026-12-09");

describe("EventAgenda - periodTitleOf", () => {
  it("names the month of the days shown, without the current year on a phone", () => {
    const range = { start: day("2026-12-07"), end: day("2026-12-10") };
    expect(periodTitleOf({ view: "threeDays", date: day("2026-12-07"), range, format, short: true, now: NOW })).toBe("December");
    expect(periodTitleOf({ view: "threeDays", date: day("2026-12-07"), range, format, now: NOW })).toBe("December 2026");
  });

  it("names both months of days that run over two, the year once", () => {
    const range = { start: day("2026-11-30"), end: day("2026-12-07") };
    expect(periodTitleOf({ view: "week", date: day("2026-12-02"), range, format, short: true, now: NOW })).toBe("Nov – Dec");
    expect(periodTitleOf({ view: "week", date: day("2026-12-02"), range, format, now: NOW })).toBe("Nov – Dec 2026");
  });

  it("gives each year when the days run over two, even on a phone", () => {
    const range = { start: day("2026-12-28"), end: day("2027-01-04") };
    expect(periodTitleOf({ view: "week", date: day("2026-12-30"), range, format, short: true, now: NOW })).toBe("Dec 2026 – Jan 2027");
  });

  it("gives the year of a month that is not the current year's", () => {
    expect(periodTitleOf({ view: "month", date: day("2027-02-10"), format, short: true, now: NOW })).toBe("February 2027");
  });

  it("names the month of the day, not the weeks of its grid, in the month view", () => {
    // The grid of December starts on Monday 30 November: still "December"
    const range = { start: day("2026-11-30"), end: day("2027-01-04") };
    expect(periodTitleOf({ view: "month", date: day("2026-12-09"), range, format, short: true, now: NOW })).toBe("December");
  });

  it("writes the day in full in the day view when there is room", () => {
    const range = { start: day("2026-12-09"), end: day("2026-12-10") };
    expect(periodTitleOf({ view: "day", date: day("2026-12-09"), range, format, now: NOW })).toBe("December 9, 2026");
    expect(periodTitleOf({ view: "day", date: day("2026-12-09"), range, format, short: true, now: NOW })).toBe("December");
  });

  it("starts with a capital letter in a language that writes its months without", () => {
    const fr = (date, options) => datetimeFormat(date, options, "fr-FR");
    expect(periodTitleOf({ view: "month", date: day("2026-12-09"), format: fr, short: true, now: NOW })).toBe("Décembre");
  });
});

describe("EventAgenda - markedDaysOf", () => {
  it("marks the day an event starts on and each day it runs over, its end excluded", () => {
    const events = [
      { id: 1, start: "2026-12-09T09:00:00", end: "2026-12-09T10:00:00" },
      { id: 2, start: "2026-12-10T22:00:00", end: "2026-12-12T00:00:00" },
    ];
    expect(markedDaysOf(events).sort()).toEqual(["2026-12-09", "2026-12-10", "2026-12-11"]);
  });

  it("marks an all-day event of one day on that day only", () => {
    expect(markedDaysOf([{ id: 1, allDay: true, start: "2026-12-09" }])).toEqual(["2026-12-09"]);
  });

  it("marks nothing for the events of an unchecked calendar", () => {
    const events = [
      { id: 1, calendarId: "alice", start: "2026-12-09T09:00:00" },
      { id: 2, calendarId: 7, start: "2026-12-10T09:00:00" },
    ];
    expect(markedDaysOf(events, ["7"])).toEqual(["2026-12-09"]);
  });

  it("stops after two months for an event over a year", () => {
    const days = markedDaysOf([{ id: 1, start: "2026-01-01", end: "2027-01-01", allDay: true }]);
    expect(days).toHaveLength(62);
    expect(days[0]).toBe("2026-01-01");
  });

  it("skips what is not an event", () => {
    expect(markedDaysOf([null, { id: 1 }, { id: 2, start: "not a date" }])).toEqual([]);
    expect(markedDaysOf(undefined)).toEqual([]);
  });
});
