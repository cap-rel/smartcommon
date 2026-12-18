import { describe, it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, screen } from "@testing-library/react";

import { EventCalendar } from "./index";

// Wednesday 9 December 2026: the month view, Monday first, shows Monday
// 30 November to Sunday 3 January.
const DATE = "2026-12-09";

const calendars = [
  { id: "alice", label: "Alice", color: "var(--color-secondary)" },
  { id: "bob", label: "Bob", color: "var(--color-success)" },
];

// Five events on the 9th: two of them Bob's, one of these busy.
const events = [
  { id: "visit", calendarId: "alice", title: "Boiler service", start: "2026-12-09T10:00", end: "2026-12-09T11:00" },
  { id: "repair", calendarId: "bob", title: "Copier repair", start: "2026-12-09T08:30", end: "2026-12-09T09:30" },
  { id: "meeting", calendarId: "bob", title: "Team meeting", busy: true, start: "2026-12-09T14:00", end: "2026-12-09T15:00" },
  { id: "inspection", calendarId: "alice", title: "Inspection", start: "2026-12-09T16:00", end: "2026-12-09T17:00" },
  { id: "leave", calendarId: "alice", title: "Leave", allDay: true, start: "2026-12-09" },
  { id: "night", calendarId: "alice", title: "Night shift", start: "2026-12-12T18:00", end: "2026-12-13T08:00" },
  { id: "new-year", calendarId: "bob", title: "Call", start: "2027-01-02T09:00", end: "2027-01-02T10:00" },
];

const renderMonth = (props = {}) => render(
  <EventCalendar
    defaultDate={DATE}
    defaultView="month"
    locale="en-US"
    calendars={calendars}
    events={events}
    {...props}
  />
);

const monthDays = (container) => [...container.querySelectorAll("[data-outside-month]")];
const dayCell = (container, date) => container.querySelector(`[data-outside-month][data-date="${date}"]`);
const eventIds = (cell) => [...cell.querySelectorAll("[data-event-id]")].map(el => el.getAttribute("data-event-id"));
const moreOf = (cell) => cell.querySelector("[data-more]");
const title = (container) => container.querySelector('[aria-live="polite"]').textContent;

afterEach(() => {
  vi.useRealTimers();
});

describe("EventCalendar - month view grid", () => {
  it("shows the whole weeks of the month, Monday first, the other months' days marked", () => {
    const { container } = renderMonth();
    expect(container.querySelector('[data-component="EventCalendar"]').getAttribute("data-view")).toBe("month");
    const days = monthDays(container);
    expect(days).toHaveLength(35);
    expect([days[0].getAttribute("data-date"), days[34].getAttribute("data-date")]).toEqual(["2026-11-30", "2027-01-03"]);
    expect(days.filter(day => day.getAttribute("data-outside-month") === "true").map(day => day.getAttribute("data-date")))
      .toEqual(["2026-11-30", "2027-01-01", "2027-01-02", "2027-01-03"]);
    expect(screen.getByText("Mon")).toBeTruthy();
    // The time grid is not drawn
    expect(container.querySelector("[data-start]")).toBeNull();
  });

  it("starts the weeks on weekStartsOn", () => {
    const { container } = renderMonth({ weekStartsOn: 0 });
    expect(monthDays(container)[0].getAttribute("data-date")).toBe("2026-11-29");
    expect(container.querySelector("[data-outside-month]").parentElement.previousElementSibling.textContent.startsWith("Sun")).toBe(true);
  });

  it("titles the toolbar with the month, not the neighbouring ones", () => {
    const { container } = renderMonth();
    expect(title(container)).toBe("December 2026");
  });

  it("marks today", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 22, 9, 0));
    const { container } = renderMonth();
    expect(container.querySelector('[data-outside-month][aria-current="date"]').getAttribute("data-date")).toBe("2026-12-22");
  });

  it("writes a timed event with its start time and an all-day one as a bar of its calendar colour", () => {
    const { container } = renderMonth({ monthEventRows: 9 });
    const visit = container.querySelector('[data-event-id="visit"]');
    expect(visit.textContent).toBe("10:00 AMBoiler service");
    const leave = container.querySelector('[data-event-id="leave"]');
    expect(leave.textContent).toBe("Leave");
    expect(leave.style.borderColor).toBe("var(--color-secondary)");
  });

  it("lists an event over midnight on both days, its time on the first only", () => {
    const { container } = renderMonth();
    const first = dayCell(container, "2026-12-12").querySelector('[data-event-id="night"]');
    const second = dayCell(container, "2026-12-13").querySelector('[data-event-id="night"]');
    expect(first.textContent).toBe("6:00 PMNight shift");
    expect(second.textContent).toBe("Night shift");
  });

  it("shows the events of the other months' days too", () => {
    const { container } = renderMonth();
    expect(eventIds(dayCell(container, "2027-01-02"))).toEqual(["new-year"]);
  });
});

describe("EventCalendar - month view state", () => {
  it("fades and strikes a done event, dots a late one, without the subtitle", () => {
    const { container } = renderMonth({
      monthEventRows: 9,
      events: [
        { id: "past", calendarId: "alice", title: "Past visit", done: true, subtitle: "Alpha", start: "2026-12-09T09:00", end: "2026-12-09T10:00" },
        { id: "late", calendarId: "alice", title: "Late visit", late: true, start: "2026-12-09T11:00", end: "2026-12-09T12:00" },
      ],
    });
    const past = container.querySelector('[data-event-id="past"]');
    expect(past.getAttribute("data-state")).toBe("done");
    expect(past.className).toContain("opacity-60");
    expect(past.querySelector(".line-through").textContent).toBe("Past visit, Done");
    expect(past.textContent).not.toContain("Alpha");
    const late = container.querySelector('[data-event-id="late"]');
    expect(late.getAttribute("data-state")).toBe("late");
    expect(late.querySelector("[data-late-dot]")).not.toBeNull();
  });
});

describe("EventCalendar - month view overflow", () => {
  it("gives the last line of a full day to \"+N\", the all-day events first", () => {
    const { container } = renderMonth();
    const cell = dayCell(container, "2026-12-09");
    // 5 events on 3 lines: 2 events and "+3"
    expect(eventIds(cell)).toEqual(["leave", "repair"]);
    expect(moreOf(cell).textContent).toBe("+3");
    expect(moreOf(cell).getAttribute("aria-label")).toBe("3 more, Wednesday, December 9");
  });

  it("shows every event when monthEventRows lets them fit", () => {
    const { container } = renderMonth({ monthEventRows: 5 });
    const cell = dayCell(container, "2026-12-09");
    expect(eventIds(cell)).toEqual(["leave", "repair", "visit", "meeting", "inspection"]);
    expect(moreOf(cell)).toBeNull();
  });

  it("counts only the checked calendars", () => {
    const { container } = renderMonth();
    fireEvent.click(screen.getByLabelText("Bob"));
    const cell = dayCell(container, "2026-12-09");
    // Bob's repair and busy meeting gone: 3 events fit the 3 lines
    expect(eventIds(cell)).toEqual(["leave", "visit", "inspection"]);
    expect(moreOf(cell)).toBeNull();
    expect(container.querySelector('[data-calendar-id="bob"][data-event-id]')).toBeNull();
  });

  it("starts with defaultHiddenCalendarIds unchecked", () => {
    const { container } = renderMonth({ defaultHiddenCalendarIds: ["alice"], monthEventRows: 9 });
    expect(eventIds(dayCell(container, "2026-12-09"))).toEqual(["repair", "meeting"]);
  });
});

describe("EventCalendar - month view touches", () => {
  it("hands a touched event back and stays on the month", () => {
    const onEventClick = vi.fn();
    const onViewChange = vi.fn();
    const { container } = renderMonth({ onEventClick, onViewChange, monthEventRows: 9 });
    fireEvent.click(container.querySelector('[data-event-id="visit"]'));
    expect(onEventClick).toHaveBeenCalledTimes(1);
    expect(onEventClick.mock.calls[0][0]).toBe(events[0]);
    expect(onViewChange).not.toHaveBeenCalled();
  });

  it("keeps a busy event grey and read-only", () => {
    const onEventClick = vi.fn();
    const { container } = renderMonth({ onEventClick, monthEventRows: 9 });
    const meeting = container.querySelector('[data-event-id="meeting"]');
    expect(meeting.tagName).toBe("DIV");
    expect(meeting.getAttribute("aria-disabled")).toBe("true");
    expect(meeting.className).toContain("text-medium-text");
    // The touch goes through to the day under it
    expect(meeting.className).toContain("pointer-events-none");
    fireEvent.click(meeting);
    expect(onEventClick).not.toHaveBeenCalled();
  });

  it("titles a busy event without title with labels.busy", () => {
    const { container } = renderMonth({
      events: [{ id: "x", busy: true, start: "2026-12-10T09:00", end: "2026-12-10T10:00" }],
    });
    expect(container.querySelector('[data-event-id="x"]').textContent).toContain("Busy");
  });

  it("opens a touched day in the day view", () => {
    const onViewChange = vi.fn();
    const onDateChange = vi.fn();
    const onDayClick = vi.fn();
    const { container } = renderMonth({ onViewChange, onDateChange, onDayClick });
    fireEvent.click(screen.getByRole("button", { name: "Thursday, December 17" }));
    expect(onDateChange).toHaveBeenCalledWith(new Date(2026, 11, 17));
    expect(onViewChange).toHaveBeenCalledWith("day");
    expect(onDayClick).not.toHaveBeenCalled();
    expect(container.querySelector('[data-component="EventCalendar"]').getAttribute("data-view")).toBe("day");
    expect(title(container)).toBe("Thu, December 17, 2026");
  });

  it("opens the day of a touched \"+N\" in the day view, with all its events", () => {
    const { container } = renderMonth();
    fireEvent.click(moreOf(dayCell(container, "2026-12-09")));
    expect(title(container)).toBe("Wed, December 9, 2026");
    expect(container.querySelectorAll("[data-event-id]")).toHaveLength(5);
  });

  it("opens a day of the next month in the day view too", () => {
    const { container } = renderMonth();
    fireEvent.click(screen.getByRole("button", { name: "Saturday, January 2" }));
    expect(title(container)).toBe("Sat, January 2, 2027");
  });

  it("hands a touched day or \"+N\" to onDayClick when the day view is not offered", () => {
    const onDayClick = vi.fn();
    const onViewChange = vi.fn();
    const { container } = renderMonth({ views: ["week", "month"], onDayClick, onViewChange });
    fireEvent.click(screen.getByRole("button", { name: "Thursday, December 17" }));
    expect(onDayClick).toHaveBeenCalledTimes(1);
    expect(onDayClick.mock.calls[0][0]).toEqual(new Date(2026, 11, 17));
    fireEvent.click(moreOf(dayCell(container, "2026-12-09")));
    expect(onDayClick.mock.calls[1][0]).toEqual(new Date(2026, 11, 9));
    expect(onViewChange).not.toHaveBeenCalled();
    expect(container.querySelector('[data-component="EventCalendar"]').getAttribute("data-view")).toBe("month");
  });

  it("renders days and \"+N\" as plain blocks with neither the day view nor onDayClick", () => {
    const { container } = renderMonth({ views: ["week", "month"] });
    expect(screen.queryByRole("button", { name: "Thursday, December 17" })).toBeNull();
    expect(moreOf(dayCell(container, "2026-12-09")).tagName).toBe("SPAN");
  });
});

describe("EventCalendar - month view navigation", () => {
  it("reports the shown weeks on mount and steps by month", () => {
    const onRangeChange = vi.fn();
    const onDateChange = vi.fn();
    const { container } = renderMonth({ onRangeChange, onDateChange });

    expect(onRangeChange).toHaveBeenLastCalledWith({ start: new Date(2026, 10, 30), end: new Date(2027, 0, 4), view: "month" });

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onDateChange).toHaveBeenLastCalledWith(new Date(2027, 0, 9));
    expect(title(container)).toBe("January 2027");
    expect(onRangeChange).toHaveBeenLastCalledWith({ start: new Date(2026, 11, 28), end: new Date(2027, 1, 1), view: "month" });

    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(title(container)).toBe("November 2026");
    expect(onRangeChange).toHaveBeenLastCalledWith({ start: new Date(2026, 9, 26), end: new Date(2026, 11, 7), view: "month" });
    expect(onRangeChange).toHaveBeenCalledTimes(4);
  });

  it("keeps the day of the month, clamped to the shorter month", () => {
    const onDateChange = vi.fn();
    renderMonth({ defaultDate: "2027-01-31", onDateChange });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onDateChange).toHaveBeenLastCalledWith(new Date(2027, 1, 28));
  });

  it("follows view and date when controlled", () => {
    const { container, rerender } = render(<EventCalendar view="month" date="2026-12-09" />);
    expect(monthDays(container)[0].getAttribute("data-date")).toBe("2026-11-30");
    rerender(<EventCalendar view="month" date="2027-02-14" />);
    expect(monthDays(container).map(day => day.getAttribute("data-date"))[0]).toBe("2027-02-01");
    expect(monthDays(container)).toHaveLength(28);
  });

  it("offers the month in the view switch, and leaves it out when views does", () => {
    const { rerender } = render(<EventCalendar defaultDate={DATE} />);
    expect(screen.getByRole("button", { name: "Month" })).toBeTruthy();
    rerender(<EventCalendar defaultDate={DATE} views={["day", "threeDays", "week"]} />);
    expect(screen.queryByRole("button", { name: "Month" })).toBeNull();
  });
});

describe("EventCalendar - month view labels and data", () => {
  it("takes the month and \"+N\" labels given", () => {
    const { container } = renderMonth({ labels: { month: "Mois", more: "{count} de plus" } });
    expect(screen.getByRole("button", { name: "Mois" })).toBeTruthy();
    expect(moreOf(dayCell(container, "2026-12-09")).getAttribute("aria-label")).toBe("3 de plus, Wednesday, December 9");
  });

  it("survives missing or broken data", () => {
    expect(() => render(<EventCalendar defaultView="month" events={null} calendars={null} labels={{ more: null }} monthEventRows={null} />)).not.toThrow();
    const { container } = renderMonth({ events: [{ id: "x", start: "not a date" }, null] });
    expect(container.querySelectorAll("[data-event-id]")).toHaveLength(0);
  });
});
