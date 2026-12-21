import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

import { EventCalendar } from "./index";

// Wednesday 9 December 2026
const DATE = "2026-12-09";

const calendars = [
  { id: "alice", label: "Alice", color: "var(--color-secondary)" },
  { id: "bob", label: "Bob", color: "var(--color-success)" },
];

const events = [
  { id: "visit", calendarId: "alice", title: "Boiler service at the Grand Hotel", start: "2026-12-09T10:00", end: "2026-12-09T11:00" },
  { id: "repair", calendarId: "bob", title: "Copier repair", start: "2026-12-09T08:30", end: "2026-12-09T09:30" },
  { id: "leave", calendarId: "alice", title: "Leave", allDay: true, start: "2026-12-10" },
];

const renderCalendar = (props = {}) => render(
  <EventCalendar defaultDate={DATE} locale="en-US" calendars={calendars} events={events} {...props} />
);

describe("EventCalendar - without its toolbar", () => {
  it("has its toolbar by default", () => {
    const { container } = renderCalendar();
    for (const name of ["Previous", "Today", "Next"]) {
      expect(screen.getByRole("button", { name })).toBeTruthy();
    }
    expect(container.querySelector('button[data-view="week"]')).not.toBeNull();
  });

  it("draws neither its arrows, its today button, its title nor its views with hideToolbar", () => {
    const { container } = renderCalendar({ hideToolbar: true });
    for (const name of ["Previous", "Today", "Next"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(container.querySelector("button[data-view]")).toBeNull();
    expect(container.querySelector('[aria-live="polite"]')).toBeNull();
  });

  it("still follows its date and view, and still tells the shown days", () => {
    const onRangeChange = vi.fn();
    const { container, rerender } = renderCalendar({ hideToolbar: true, view: "day", date: DATE, onRangeChange });
    expect(container.querySelector('[data-event-id="visit"]')).not.toBeNull();
    rerender(
      <EventCalendar hideToolbar view="day" date="2026-12-10" locale="en-US" calendars={calendars} events={events} onRangeChange={onRangeChange} />
    );
    expect(container.querySelector('[data-event-id="visit"]')).toBeNull();
    expect(container.querySelector('[data-event-id="leave"]')).not.toBeNull();
    expect(onRangeChange).toHaveBeenLastCalledWith({ start: new Date(2026, 11, 10), end: new Date(2026, 11, 11), view: "day" });
  });
});

describe("EventCalendar - without its calendar list", () => {
  it("lists its calendars by default", () => {
    const { container } = renderCalendar();
    expect(container.querySelectorAll("label[data-calendar-id]")).toHaveLength(2);
  });

  it("lists none with hideCalendarList, its calendars still colouring and hiding their events", () => {
    const { container } = renderCalendar({ hideCalendarList: true, hiddenCalendarIds: ["bob"] });
    expect(container.querySelectorAll("label[data-calendar-id]")).toHaveLength(0);
    expect(container.querySelector('[role="group"][aria-label="Calendars"]')).toBeNull();
    expect(container.querySelector('[data-event-id="repair"]')).toBeNull();
    expect(container.querySelector('[data-event-id="leave"]').style.borderColor).toBe("var(--color-secondary)");
  });
});

describe("EventCalendar - titles over several lines in the month", () => {
  // The span of the title: the one that holds it, not the time beside it
  const titleOf = (container, id) => {
    const event = container.querySelector(`[data-event-id="${id}"]`);
    return [...event.querySelectorAll(":scope > span")].find((span) => span.textContent === event.title);
  };

  it("keeps a title on one line, its time before it, by default", () => {
    const { container } = renderCalendar({ defaultView: "month" });
    const visit = container.querySelector('[data-event-id="visit"]');
    expect(visit.textContent).toBe("10:00 AMBoiler service at the Grand Hotel");
    expect(titleOf(container, "visit").className).toContain("truncate");
    expect(titleOf(container, "visit").className).not.toContain("line-clamp");
  });

  it("wraps a title up to monthEventLines lines, its time left to screen readers", () => {
    const { container } = renderCalendar({ defaultView: "month", monthEventLines: 3 });
    const title = titleOf(container, "visit");
    expect(title.textContent).toBe("Boiler service at the Grand Hotel");
    expect(title.className).not.toContain("truncate");
    expect(title.className).toContain("line-clamp-3");
    const time = container.querySelector('[data-event-id="visit"] .sr-only');
    expect(time.textContent).toBe("10:00 AM ");
    expect(container.querySelector('[data-event-id="visit"] .text-medium-text')).toBeNull();
  });

  it("draws a wrapped event as a tinted label edged with its colour, without its dot", () => {
    const { container: oneLine } = renderCalendar({ defaultView: "month" });
    const dotted = oneLine.querySelector('[data-event-id="visit"]');
    expect(dotted.querySelector('span.rounded-full[aria-hidden="true"]')).not.toBeNull();
    expect(dotted.style.borderColor).toBe("");

    const { container } = renderCalendar({ defaultView: "month", monthEventLines: 3 });
    const visit = container.querySelector('[data-event-id="visit"]');
    expect(visit.querySelector('span.rounded-full[aria-hidden="true"]')).toBeNull();
    expect(visit.className).toContain("border-l-2");
    // Its tint (color-mix) is left out by jsdom: the colour of its edge says it
    expect(visit.style.borderColor).toBe("var(--color-secondary)");
  });

  it("wraps an all-day title too, and keeps the count between one and six", () => {
    const { container } = renderCalendar({ defaultView: "month", monthEventLines: 2 });
    expect(titleOf(container, "leave").className).toContain("line-clamp-2");
    const { container: none } = renderCalendar({ defaultView: "month", monthEventLines: 0 });
    expect(titleOf(none, "leave").className).toContain("truncate");
    const { container: many } = renderCalendar({ defaultView: "month", monthEventLines: 40 });
    expect(titleOf(many, "leave").className).toContain("line-clamp-6");
  });
});
