import { describe, it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, screen } from "@testing-library/react";

import { EventCalendar } from "./index";

// Wednesday 9 December 2026: the list, Monday first, shows Monday 7 to
// Sunday 20 December.
const DATE = "2026-12-09";

const calendars = [
  { id: "alice", label: "Alice", color: "var(--color-secondary)" },
  { id: "bob", label: "Bob", color: "var(--color-success)" },
];

const events = [
  { id: "visit", calendarId: "alice", title: "Boiler service", subtitle: "Dupont · Lyon", start: "2026-12-09T10:00", end: "2026-12-09T11:00" },
  { id: "early", calendarId: "bob", title: "Copier repair", start: "2026-12-09T08:30", end: "2026-12-09T09:30" },
  { id: "leave", calendarId: "alice", title: "Leave", allDay: true, start: "2026-12-09" },
  { id: "meeting", calendarId: "bob", title: "Team meeting", busy: true, subtitle: "Hidden", start: "2026-12-10T14:00", end: "2026-12-10T15:00" },
  { id: "night", calendarId: "alice", title: "Night shift", start: "2026-12-12T18:00", end: "2026-12-14T08:00" },
  { id: "late-night", calendarId: "bob", title: "Late call", start: "2026-12-15T22:00", end: "2026-12-16T00:00" },
  { id: "past", calendarId: "alice", title: "Past visit", done: true, start: "2026-12-08T09:00", end: "2026-12-08T10:00" },
  { id: "late", calendarId: "alice", title: "Late visit", late: true, start: "2026-12-08T14:00", end: "2026-12-08T15:00" },
  { id: "next", calendarId: "bob", title: "Next fortnight", start: "2026-12-21T09:00", end: "2026-12-21T10:00" },
];

const renderList = (props = {}) => render(
  <EventCalendar
    defaultDate={DATE}
    defaultView="list"
    views={["day", "week", "month", "list"]}
    locale="en-US"
    calendars={calendars}
    events={events}
    {...props}
  />
);

const listDays = (container) => [...container.querySelectorAll("[data-date]")].map(el => el.getAttribute("data-date"));
const listDay = (container, date) => container.querySelector(`[data-date="${date}"]`);
const eventIds = (day) => [...day.querySelectorAll("[data-event-id]")].map(el => el.getAttribute("data-event-id"));
const lineOf = (container, date, id) => listDay(container, date).querySelector(`[data-event-id="${id}"]`);

afterEach(() => {
  vi.useRealTimers();
});

describe("EventCalendar - list view", () => {
  it("lists the days of two weeks that have events, Monday first, and nothing of the grid", () => {
    const { container } = renderList();
    expect(container.querySelector('[data-component="EventCalendar"]').getAttribute("data-view")).toBe("list");
    expect(listDays(container)).toEqual([
      "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15",
    ]);
    expect(container.querySelector("[data-start]")).toBeNull();
    expect(container.querySelector("[data-outside-month]")).toBeNull();
  });

  it("puts the all-day events first, then the others by their start", () => {
    const { container } = renderList();
    expect(eventIds(listDay(container, "2026-12-09"))).toEqual(["leave", "early", "visit"]);
  });

  it("writes when each line is, the title and the subtitle", () => {
    const { container } = renderList();
    const visit = lineOf(container, "2026-12-09", "visit");
    expect([...visit.children].map(el => el.textContent)).toEqual(["10:00 AM - 11:00 AM", "", "Boiler serviceDupont · Lyon"]);
    expect(lineOf(container, "2026-12-09", "leave").textContent).toContain("All day");
    expect(visit.children[1].style.backgroundColor).toBe("var(--color-secondary)");
  });

  it("writes where an event over several days starts and ends, all day in between", () => {
    const { container } = renderList();
    expect(lineOf(container, "2026-12-12", "night").firstChild.textContent).toBe("6:00 PM →");
    expect(lineOf(container, "2026-12-13", "night").firstChild.textContent).toBe("All day");
    expect(lineOf(container, "2026-12-14", "night").firstChild.textContent).toBe("→ 8:00 AM");
    // Ends at midnight: on its own day only, with its two hours
    expect(lineOf(container, "2026-12-15", "late-night").firstChild.textContent).toBe("10:00 PM - 12:00 AM");
  });

  it("shows done and late events as the other views", () => {
    const { container } = renderList();
    const past = lineOf(container, "2026-12-08", "past");
    expect(past.getAttribute("data-state")).toBe("done");
    expect(past.className).toContain("opacity-60");
    expect(past.querySelector(".line-through").textContent).toBe("Past visit, Done");
    const late = lineOf(container, "2026-12-08", "late");
    expect(late.getAttribute("data-state")).toBe("late");
    expect(late.querySelector("[data-late-dot]")).not.toBeNull();
  });

  it("hands a touched line back, and keeps a busy one read-only without its subtitle", () => {
    const onEventClick = vi.fn();
    const { container } = renderList({ onEventClick });
    fireEvent.click(lineOf(container, "2026-12-09", "visit"));
    expect(onEventClick.mock.calls[0][0]).toBe(events[0]);
    const meeting = lineOf(container, "2026-12-10", "meeting");
    expect(meeting.tagName).toBe("DIV");
    expect(meeting.getAttribute("aria-disabled")).toBe("true");
    expect(meeting.textContent).not.toContain("Hidden");
    fireEvent.click(meeting);
    expect(onEventClick).toHaveBeenCalledTimes(1);
  });

  it("opens a touched date in the day view", () => {
    const onViewChange = vi.fn();
    const { container } = renderList({ onViewChange });
    fireEvent.click(screen.getByRole("button", { name: "Wednesday, December 9" }));
    expect(onViewChange).toHaveBeenCalledWith("day");
    expect(container.querySelector('[data-component="EventCalendar"]').getAttribute("data-view")).toBe("day");
  });

  it("marks today", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 10, 9, 0));
    const { container } = renderList();
    expect(container.querySelector('[aria-current="date"]').getAttribute("data-date")).toBe("2026-12-10");
  });

  it("steps by two weeks and reports them", () => {
    const onRangeChange = vi.fn();
    const { container } = renderList({ onRangeChange });
    expect(onRangeChange.mock.calls[0][0]).toEqual({ start: new Date(2026, 11, 7), end: new Date(2026, 11, 21), view: "list" });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onRangeChange.mock.calls[1][0].start).toEqual(new Date(2026, 11, 21));
    expect(listDays(container)).toEqual(["2026-12-21"]);
  });

  it("says when the two weeks have no event, with the label given", () => {
    const { container } = renderList({ events: [], labels: { noEvents: "Aucun événement" } });
    expect(container.querySelector("[data-empty]").textContent).toBe("Aucun événement");
  });

  it("counts only the checked calendars", () => {
    const { container } = renderList({ defaultHiddenCalendarIds: ["bob"] });
    expect(eventIds(listDay(container, "2026-12-09"))).toEqual(["leave", "visit"]);
    expect(listDay(container, "2026-12-10")).toBeNull();
  });

  it("is offered only when the app asks for it", () => {
    const { container } = render(<EventCalendar defaultDate={DATE} locale="en-US" events={events} />);
    expect(container.querySelector('[data-view="list"]')).toBeNull();
    expect(container.querySelector('button[data-view="month"]')).not.toBeNull();
  });
});
