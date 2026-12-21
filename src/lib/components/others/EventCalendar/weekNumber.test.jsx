import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";

import { EventCalendar } from "./index";
import { isoWeekOf, weekNumbersOf } from "./layout";

// Monday 14 December 2026: week 51
const DATE = "2026-12-14";

const calendars = [{ id: "alice", label: "Alice", color: "var(--color-secondary)" }];
const events = [
  { id: "visit", calendarId: "alice", title: "Visit", start: "2026-12-14T10:00", end: "2026-12-14T11:00" },
  { id: "leave", calendarId: "alice", title: "Leave", allDay: true, start: "2026-12-15" },
];

const renderCalendar = (props = {}) => render(
  <EventCalendar defaultDate={DATE} locale="en-US" calendars={calendars} events={events} hideToolbar {...props} />
);

const cornerOf = (container) => container.querySelector("[data-week-number]");

describe("EventCalendar - week number of a day (ISO 8601)", () => {
  it("counts the weeks from Monday, the first one holding 4 January", () => {
    expect(isoWeekOf(new Date(2026, 11, 14))).toBe(51);
    expect(isoWeekOf(new Date(2026, 11, 20))).toBe(51);
    expect(isoWeekOf(new Date(2026, 11, 21))).toBe(52);
    expect(isoWeekOf(new Date(2026, 0, 1))).toBe(1);
  });

  it("gives the days around New Year the week of their Thursday", () => {
    // 2026 starts on a Thursday: it has 53 weeks, the last one ends on Sunday 3 January 2027
    expect(isoWeekOf(new Date(2026, 11, 31))).toBe(53);
    expect(isoWeekOf(new Date(2027, 0, 1))).toBe(53);
    expect(isoWeekOf(new Date(2027, 0, 3))).toBe(53);
    expect(isoWeekOf(new Date(2027, 0, 4))).toBe(1);
    // Monday 30 December 2024: already week 1 of 2025
    expect(isoWeekOf(new Date(2024, 11, 30))).toBe(1);
    // Friday 1 January 2021: still week 53 of 2020
    expect(isoWeekOf(new Date(2021, 0, 1))).toBe(53);
  });

  it("ignores the hours and a change of daylight saving time", () => {
    expect(isoWeekOf(new Date(2026, 2, 29, 23, 30))).toBe(13);
    expect(isoWeekOf(new Date(2026, 2, 30, 0, 15))).toBe(14);
    expect(isoWeekOf(new Date(2026, 9, 25, 12))).toBe(43);
  });

  it("writes both weeks of days that cross one", () => {
    expect(weekNumbersOf([new Date(2026, 11, 14), new Date(2026, 11, 20)])).toBe("51");
    expect(weekNumbersOf([new Date(2026, 11, 20), new Date(2026, 11, 22)])).toBe("51–52");
    expect(weekNumbersOf([])).toBe("");
  });
});

describe("EventCalendar - weekNumbers", () => {
  it("keeps the all-day label in the corner by default", () => {
    const { container } = renderCalendar({ view: "week" });
    expect(cornerOf(container)).toBeNull();
    expect(container.textContent).toContain("All day");
  });

  it("writes the week number in place of the all-day label, named for screen readers", () => {
    const { container } = renderCalendar({ view: "week", weekNumbers: true, onSlotClick: vi.fn() });
    const corner = cornerOf(container);
    expect(corner.getAttribute("data-week-number")).toBe("51");
    expect(corner.querySelector("[aria-hidden]").textContent).toBe("W51");
    expect(corner.querySelector(".sr-only").textContent).toBe("Week 51");
    // The all-day cells keep their name
    expect(container.querySelector('[data-date="2026-12-15"] > button[aria-label="All day, Tuesday, December 15"]')).not.toBeNull();
  });

  it("follows the days shown, in the day and three days views too", () => {
    const { container, rerender } = renderCalendar({ view: "day", date: DATE, weekNumbers: true });
    expect(cornerOf(container).getAttribute("data-week-number")).toBe("51");
    rerender(
      <EventCalendar hideToolbar weekNumbers view="threeDays" date="2026-12-20" locale="en-US" calendars={calendars} events={events} />
    );
    expect(cornerOf(container).getAttribute("data-week-number")).toBe("51–52");
    rerender(
      <EventCalendar hideToolbar weekNumbers view="week" date="2027-01-01" locale="en-US" calendars={calendars} events={events} />
    );
    expect(cornerOf(container).getAttribute("data-week-number")).toBe("53");
  });

  it("counts ISO weeks when the week starts on Sunday", () => {
    const { container } = renderCalendar({ view: "week", weekStartsOn: 0, weekNumbers: true });
    // Sunday 13 to Saturday 19 December
    expect(cornerOf(container).getAttribute("data-week-number")).toBe("50–51");
  });

  it("takes the labels of the app", () => {
    const { container } = renderCalendar({ view: "week", weekNumbers: true, labels: { weekNumber: "S{number}", weekNumberName: "Semaine {number}" } });
    expect(cornerOf(container).querySelector("[aria-hidden]").textContent).toBe("S51");
    expect(cornerOf(container).querySelector(".sr-only").textContent).toBe("Semaine 51");
  });

  it("draws no corner in the month and list views", () => {
    for (const view of ["month", "list"]) {
      const { container, unmount } = renderCalendar({ view, weekNumbers: true, views: ["week", "month", "list"] });
      expect(cornerOf(container)).toBeNull();
      unmount();
    }
  });
});
