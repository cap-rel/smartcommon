import { describe, it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, screen } from "@testing-library/react";

import { EventCalendar } from "./index";

// Wednesday 9 December 2026: the default week view shows Mon 7 to Sun 13.
const DATE = "2026-12-09";

const calendars = [
  { id: "alice", label: "Alice", color: "var(--color-secondary)" },
  { id: "bob", label: "Bob", color: "var(--color-success)" },
];

const events = [
  { id: "visit", calendarId: "alice", title: "Boiler service", start: "2026-12-09T10:00", end: "2026-12-09T11:00" },
  { id: "repair", calendarId: "bob", title: "Copier repair", start: "2026-12-09T10:30", end: "2026-12-09T12:00" },
  { id: "meeting", calendarId: "bob", title: "Team meeting", busy: true, start: "2026-12-10T14:00", end: "2026-12-10T15:00" },
  { id: "leave", calendarId: "alice", title: "Leave", allDay: true, start: "2026-12-11" },
];

const renderCalendar = (props = {}) => render(
  <EventCalendar
    defaultDate={DATE}
    locale="en-US"
    startHour={8}
    endHour={18}
    calendars={calendars}
    events={events}
    {...props}
  />
);

const eventEl = (container, id) => container.querySelector(`[data-event-id="${id}"]`);
const columnDates = (container) => [...container.querySelectorAll("[data-date]")]
  .filter(el => el.parentElement?.style?.height)
  .map(el => el.getAttribute("data-date"));

afterEach(() => {
  vi.useRealTimers();
});

describe("EventCalendar - grid", () => {
  it("shows the week of the date, Monday first, one column a day", () => {
    const { container } = renderCalendar();
    expect(container.querySelector('[data-component="EventCalendar"]').getAttribute("data-view")).toBe("week");
    expect(columnDates(container)).toEqual([
      "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13",
    ]);
  });

  it("places an event by its hours", () => {
    const { container } = renderCalendar({ events: [events[0]] });
    const el = eventEl(container, "visit");
    // 10:00 is 120 min into the 08:00-18:00 grid (600 min), the event lasts 60
    expect(el.style.top).toBe("20%");
    expect(el.style.height).toBe("10%");
    expect(el.closest('[data-date]').getAttribute("data-date")).toBe("2026-12-09");
  });

  it("lays overlapping events side by side", () => {
    const { container } = renderCalendar();
    expect([eventEl(container, "visit").style.left, eventEl(container, "visit").style.width]).toEqual(["0%", "50%"]);
    expect([eventEl(container, "repair").style.left, eventEl(container, "repair").style.width]).toEqual(["50%", "50%"]);
  });

  it("puts all-day events in the all-day row, not on the grid", () => {
    const { container } = renderCalendar();
    const leave = eventEl(container, "leave");
    expect(leave.getAttribute("data-all-day")).toBe("true");
    expect(leave.style.top).toBe("");
    expect(leave.closest('[data-date]').getAttribute("data-date")).toBe("2026-12-11");
    expect(screen.getByText("All day")).toBeTruthy();
  });

  it("draws an event in the colour of its calendar", () => {
    const { container } = renderCalendar();
    expect(eventEl(container, "visit").style.borderColor).toBe("var(--color-secondary)");
  });

  it("draws the current time line in today's column only", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 9, 13, 0));
    const { container } = renderCalendar();
    const lines = container.querySelectorAll("[data-now-line]");
    expect(lines).toHaveLength(1);
    expect(lines[0].closest("[data-date]").getAttribute("data-date")).toBe("2026-12-09");
    expect(lines[0].style.top).toBe("50%");
  });

  it("survives missing or broken data", () => {
    expect(() => render(<EventCalendar events={null} calendars={null} labels={null} />)).not.toThrow();
    const { container } = renderCalendar({ events: [{ id: "x", start: "not a date" }, null] });
    expect(container.querySelectorAll("[data-event-id]")).toHaveLength(0);
  });
});

describe("EventCalendar - state and subtitle", () => {
  const stated = [
    { id: "past", calendarId: "alice", title: "Past visit", done: true, late: true, subtitle: "Alpha", start: "2026-12-09T09:00", end: "2026-12-09T10:00" },
    { id: "late", calendarId: "alice", title: "Late visit", late: true, start: "2026-12-09T11:00", end: "2026-12-09T12:00" },
    { id: "plain", calendarId: "bob", title: "Next visit", subtitle: "Beta · Lyon", start: "2026-12-09T14:00", end: "2026-12-09T15:00" },
    { id: "taken", calendarId: "bob", title: "Taken", busy: true, done: true, late: true, subtitle: "Hidden", start: "2026-12-10T09:00", end: "2026-12-10T10:00" },
  ];

  it("fades a done event, strikes its title through and tells it, never late as well", () => {
    const { container } = renderCalendar({ events: stated });
    const past = eventEl(container, "past");
    expect(past.getAttribute("data-state")).toBe("done");
    expect(past.className).toContain("opacity-60");
    expect(past.querySelector(".line-through").textContent).toBe("Past visit, Done");
    expect(past.querySelector("[data-late-dot]")).toBeNull();
  });

  it("puts a red dot in the corner of a late event and tells it", () => {
    const { container } = renderCalendar({ events: stated });
    const late = eventEl(container, "late");
    expect(late.getAttribute("data-state")).toBe("late");
    expect(late.querySelector("[data-late-dot]").className).toContain("bg-error");
    expect(late.querySelector(".sr-only").textContent).toBe(", Late");
    expect(late.className).not.toContain("opacity-60");
  });

  it("writes the subtitle before the hours, which the grid already gives", () => {
    const { container } = renderCalendar({ events: stated });
    const plain = eventEl(container, "plain");
    expect(plain.getAttribute("data-state")).toBeNull();
    expect([...plain.children].map(el => el.textContent).slice(0, 3)).toEqual(["Next visit", "Beta · Lyon", "2:00 PM - 3:00 PM"]);
    expect(plain.querySelector(".sr-only")).toBeNull();
  });

  it("cuts the lines a short block has no room for, never squeezes them over each other", () => {
    const { container } = renderCalendar({ events: stated });
    const lines = [...eventEl(container, "plain").children].slice(0, 3);
    expect(lines.every(line => line.className.split(/\s+/).includes("shrink-0"))).toBe(true);
  });

  it("gives a busy block neither state nor subtitle", () => {
    const { container } = renderCalendar({ events: stated });
    const taken = eventEl(container, "taken");
    expect(taken.getAttribute("data-state")).toBeNull();
    expect(taken.textContent).not.toContain("Hidden");
    expect(taken.querySelector("[data-late-dot]")).toBeNull();
  });

  it("tells the state with the labels given", () => {
    const { container } = renderCalendar({ events: stated, labels: { done: "Réalisé", late: "En retard" } });
    expect(eventEl(container, "past").querySelector(".sr-only").textContent).toBe(", Réalisé");
    expect(eventEl(container, "late").querySelector(".sr-only").textContent).toBe(", En retard");
  });
});

describe("EventCalendar - calendars", () => {
  it("hides the events of an unchecked calendar", () => {
    const onHiddenCalendarIdsChange = vi.fn();
    const { container } = renderCalendar({ onHiddenCalendarIdsChange });
    fireEvent.click(screen.getByLabelText("Bob"));
    expect(onHiddenCalendarIdsChange).toHaveBeenCalledWith(["bob"]);
    expect(eventEl(container, "repair")).toBeNull();
    expect(eventEl(container, "meeting")).toBeNull();
    // Alone again, the visit takes the whole width
    expect(eventEl(container, "visit").style.width).toBe("100%");
  });

  it("starts with defaultHiddenCalendarIds unchecked", () => {
    const { container } = renderCalendar({ defaultHiddenCalendarIds: ["alice"] });
    expect(screen.getByLabelText("Alice").checked).toBe(false);
    expect(eventEl(container, "visit")).toBeNull();
    expect(eventEl(container, "repair")).not.toBeNull();
  });

  it("follows hiddenCalendarIds when controlled", () => {
    const onHiddenCalendarIdsChange = vi.fn();
    const { container } = renderCalendar({ hiddenCalendarIds: [], onHiddenCalendarIdsChange });
    fireEvent.click(screen.getByLabelText("Alice"));
    expect(onHiddenCalendarIdsChange).toHaveBeenCalledWith(["alice"]);
    expect(eventEl(container, "visit")).not.toBeNull();
  });
});

describe("EventCalendar - touches", () => {
  it("hands the touched event back", () => {
    const onEventClick = vi.fn();
    const { container } = renderCalendar({ onEventClick });
    fireEvent.click(eventEl(container, "visit"));
    expect(onEventClick).toHaveBeenCalledTimes(1);
    expect(onEventClick.mock.calls[0][0]).toBe(events[0]);
  });

  it("keeps busy events grey and read-only, with their own title", () => {
    const onEventClick = vi.fn();
    const onSlotClick = vi.fn();
    const { container } = renderCalendar({ onEventClick, onSlotClick });
    const meeting = eventEl(container, "meeting");
    expect(meeting.tagName).toBe("DIV");
    expect(meeting.getAttribute("aria-disabled")).toBe("true");
    expect(meeting.className).toContain("bg-strong-bg");
    expect(meeting.textContent).toContain("Team meeting");
    fireEvent.click(meeting);
    expect(onEventClick).not.toHaveBeenCalled();
    expect(onSlotClick).not.toHaveBeenCalled();
  });

  it("titles a busy event without title with labels.busy", () => {
    const { container } = renderCalendar({
      events: [{ id: "x", busy: true, start: "2026-12-09T09:00", end: "2026-12-09T10:00" }],
    });
    expect(eventEl(container, "x").textContent).toContain("Busy");
  });

  it("hands a touched free slot back with its start and end", () => {
    const onSlotClick = vi.fn();
    const { container } = renderCalendar({ onSlotClick });
    fireEvent.click(container.querySelector('[data-start="2026-12-09T09:30"]'));
    const [{ start, end, allDay }] = onSlotClick.mock.calls[0];
    expect(start).toEqual(new Date(2026, 11, 9, 9, 30));
    expect(end).toEqual(new Date(2026, 11, 9, 10, 0));
    expect(allDay).toBe(false);
  });

  it("ends the grid at midnight when the step would run past it", () => {
    const onSlotClick = vi.fn();
    const { container } = renderCalendar({
      onSlotClick,
      startHour: 23,
      step: 90,
      events: [{ id: "late", start: "2026-12-09T23:00", end: "2026-12-09T23:30" }],
    });
    const slots = container.querySelectorAll('[data-date="2026-12-09"] > [data-start]');
    expect([...slots].map(slot => slot.getAttribute("data-start"))).toEqual(["2026-12-09T23:00"]);

    fireEvent.click(slots[0]);
    expect(onSlotClick.mock.calls[0][0].end).toEqual(new Date(2026, 11, 10, 0, 0));
    // The grid is 23:00-24:00: the event fills it from the top, not above it
    expect(eventEl(container, "late").style.top).toBe("0%");
  });

  it("hands a touched all-day cell back as a whole day", () => {
    const onSlotClick = vi.fn();
    const { container } = renderCalendar({ onSlotClick });
    // A direct query: getByRole computes the name of every slot button of the
    // week and takes seconds on a loaded machine.
    const cell = container.querySelector('[data-date="2026-12-10"] > button[aria-label="All day, Thursday, December 10"]');
    fireEvent.click(cell);
    expect(onSlotClick.mock.calls[0][0]).toEqual({
      start: new Date(2026, 11, 10),
      end: new Date(2026, 11, 11),
      allDay: true,
    });
  });

  it("renders slots and events as plain blocks without callbacks", () => {
    const { container } = renderCalendar();
    expect(container.querySelector('[data-start="2026-12-09T09:30"]').tagName).toBe("DIV");
    expect(eventEl(container, "visit").tagName).toBe("DIV");
  });
});

describe("EventCalendar - navigation", () => {
  it("reports the shown range on mount and after next / previous / today", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 22, 9, 0));
    const onRangeChange = vi.fn();
    const onDateChange = vi.fn();
    renderCalendar({ onRangeChange, onDateChange });

    expect(onRangeChange).toHaveBeenLastCalledWith({ start: new Date(2026, 11, 7), end: new Date(2026, 11, 14), view: "week" });

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onDateChange).toHaveBeenLastCalledWith(new Date(2026, 11, 16));
    expect(onRangeChange).toHaveBeenLastCalledWith({ start: new Date(2026, 11, 14), end: new Date(2026, 11, 21), view: "week" });

    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(onRangeChange).toHaveBeenLastCalledWith({ start: new Date(2026, 10, 30), end: new Date(2026, 11, 7), view: "week" });

    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(onDateChange).toHaveBeenLastCalledWith(new Date(2026, 11, 22));
    expect(onRangeChange).toHaveBeenLastCalledWith({ start: new Date(2026, 11, 21), end: new Date(2026, 11, 28), view: "week" });
    expect(onRangeChange).toHaveBeenCalledTimes(5);
  });

  it("switches the view and steps by its number of days", () => {
    const onViewChange = vi.fn();
    const onRangeChange = vi.fn();
    const { container } = renderCalendar({ onViewChange, onRangeChange });

    fireEvent.click(screen.getByRole("button", { name: "3 days" }));
    expect(onViewChange).toHaveBeenCalledWith("threeDays");
    expect(columnDates(container)).toEqual(["2026-12-09", "2026-12-10", "2026-12-11"]);
    expect(screen.getByRole("button", { name: "3 days" }).getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(columnDates(container)).toEqual(["2026-12-12", "2026-12-13", "2026-12-14"]);

    fireEvent.click(screen.getByRole("button", { name: "Day" }));
    expect(columnDates(container)).toEqual(["2026-12-12"]);
    expect(onRangeChange).toHaveBeenLastCalledWith({ start: new Date(2026, 11, 12), end: new Date(2026, 11, 13), view: "day" });
  });

  it("follows view and date when controlled", () => {
    const onViewChange = vi.fn();
    const onDateChange = vi.fn();
    const { container, rerender } = render(
      <EventCalendar view="day" date={DATE} onViewChange={onViewChange} onDateChange={onDateChange} />
    );
    fireEvent.click(screen.getByRole("button", { name: "Week" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onViewChange).toHaveBeenCalledWith("week");
    expect(onDateChange).toHaveBeenCalledWith(new Date(2026, 11, 10));
    expect(columnDates(container)).toEqual(["2026-12-09"]);

    rerender(<EventCalendar view="threeDays" date="2026-12-10" />);
    expect(columnDates(container)).toEqual(["2026-12-10", "2026-12-11", "2026-12-12"]);
  });

  it("offers only the given views, and no switch for a single one", () => {
    const { rerender } = renderCalendar({ views: ["day", "threeDays"] });
    expect(screen.queryByRole("button", { name: "Week" })).toBeNull();
    expect(screen.getByRole("button", { name: "3 days" })).toBeTruthy();
    rerender(<EventCalendar defaultDate={DATE} views={["week"]} />);
    expect(screen.queryByRole("button", { name: "Week" })).toBeNull();
  });
});

describe("EventCalendar - locale", () => {
  it("falls back on the browser's locale for a malformed one, and says so once", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { container, rerender } = renderCalendar({ locale: "fr_FR" });
    rerender(<EventCalendar defaultDate={DATE} locale="fr_FR" startHour={8} endHour={18} events={events} view="day" />);

    expect(eventEl(container, "visit")).not.toBeNull();
    const reports = warn.mock.calls.filter(call => call.join(" ").includes('Locale "fr_FR"'));
    expect(reports).toHaveLength(1);
    warn.mockRestore();
  });

  it("widens the column of the hours for a clock with a day period, never cut at the left edge", () => {
    const widths = (container, hour) => {
      const classes = (el) => el.className.split(/\s+/);
      const gutter = screen.getByText(hour).parentElement;
      const allDay = screen.getByText("All day");
      const header = container.querySelector("[data-component='EventCalendar'] .sticky > .flex > div");
      return [gutter, allDay, header].map(el => classes(el).find(name => /^w-\d+$/.test(name)));
    };

    const { container, unmount } = renderCalendar({ view: "day" });
    expect(widths(container, "8:00 AM")).toEqual(["w-14", "w-14", "w-14"]);
    unmount();

    const french = renderCalendar({ view: "day", locale: "fr-FR" });
    expect(widths(french.container, "8:00")).toEqual(["w-10", "w-10", "w-10"]);
  });
});

describe("EventCalendar - labels", () => {
  it("speaks English by default and takes the labels given", () => {
    const { rerender } = renderCalendar();
    expect(screen.getByRole("button", { name: "Today" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Calendars" })).toBeTruthy();

    rerender(
      <EventCalendar
        defaultDate={DATE}
        calendars={calendars}
        labels={{ today: "Aujourd'hui", week: "Semaine", allDay: "Journée", calendars: "Agendas", previous: "Précédent" }}
      />
    );
    expect(screen.getByRole("button", { name: "Aujourd'hui" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Semaine" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Précédent" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Agendas" })).toBeTruthy();
    expect(screen.getByText("Journée")).toBeTruthy();
    // A label not given keeps its English default
    expect(screen.getByRole("button", { name: "Next" })).toBeTruthy();
  });

  it("titles the toolbar with the month, or the day in the day view", () => {
    const { container, rerender } = renderCalendar();
    expect(container.querySelector('[aria-live="polite"]').textContent).toBe("December 2026");
    rerender(<EventCalendar defaultDate={DATE} locale="en-US" view="day" />);
    expect(container.querySelector('[aria-live="polite"]').textContent).toBe("Wed, December 9, 2026");
  });
});
