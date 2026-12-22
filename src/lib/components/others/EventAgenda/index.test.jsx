import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, fireEvent } from "@testing-library/react";

import { EventAgenda } from "./index";

// Today is Wednesday 9 December 2026 for every test: the today button and the
// year of the title depend on it
const NOW = new Date(2026, 11, 9, 10, 0);

const calendars = [
  { id: "alice", label: "Alice", color: "#ef4444" },
  { id: "bruno", label: "Bruno", color: "#3b82f6" },
];

const events = [
  { id: "visit", calendarId: "alice", title: "Boiler service", start: "2026-12-09T10:00", end: "2026-12-09T11:00" },
  { id: "repair", calendarId: "bruno", title: "Copier repair", start: "2026-12-15T14:00", end: "2026-12-15T15:00" },
];

const renderAgenda = (props = {}) => render(
  <EventAgenda id="agenda" locale="en-US" events={events} calendars={calendars} {...props} />
);

const titleOf = (container) => container.querySelector("#agenda-title");
const todayOf = (container) => container.querySelector("#agenda-today");
const miniOf = (container) => container.querySelector("#agenda-mini");
const miniDayOf = (container, date) => miniOf(container).querySelector(`button[data-date="${date}"]`);
const calendarOf = (container) => container.querySelector('[data-component="EventCalendar"]');
const shownDay = (container) => calendarOf(container).querySelector("[data-date]")?.getAttribute("data-date");

const swipe = (el, x, toX) => {
  const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
  fireEvent.pointerDown(el, { pointerId: 1, pointerType: "touch", isPrimary: true, button: 0, clientX: x, clientY: 100 });
  fireEvent.pointerMove(el, { pointerId: 1, pointerType: "touch", clientX: (x + toX) / 2, clientY: 100 });
  fireEvent.pointerMove(el, { pointerId: 1, pointerType: "touch", clientX: toX, clientY: 100 });
  clock.mockReturnValue(1300);
  fireEvent.pointerUp(el, { pointerId: 1, pointerType: "touch", clientX: toX, clientY: 100 });
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("EventAgenda - bar", () => {
  it("shows the calendar on today, in the day view, without its own toolbar, the week number in its corner", () => {
    const { container } = renderAgenda();
    expect(calendarOf(container).getAttribute("data-view")).toBe("day");
    expect(shownDay(container)).toBe("2026-12-09");
    expect(container.querySelector('[data-component="EventAgenda"]').getAttribute("data-view")).toBe("day");
    expect(calendarOf(container).querySelector("[data-week-number]").getAttribute("data-week-number")).toBe("50");
    // The bar of the agenda is the only one: no "Today" button of the calendar
    expect([...container.querySelectorAll("button")].filter(b => b.textContent === "Today")).toHaveLength(0);
  });

  it("names the month of the days shown in its title, the year only when it is not this one", () => {
    const { container, rerender } = renderAgenda({ view: "week", date: "2026-12-30" });
    expect(titleOf(container).textContent).toBe("Dec 2026 – Jan 2027");
    rerender(<EventAgenda id="agenda" locale="en-US" view="threeDays" date="2026-12-09" />);
    expect(titleOf(container).textContent).toBe("December");
    expect(titleOf(container).getAttribute("aria-label")).toBe("December, choose a day");
  });

  it("draws today's number in the today button, named in full", () => {
    const { container } = renderAgenda();
    expect(todayOf(container).textContent).toBe("9");
    expect(todayOf(container).getAttribute("aria-label")).toBe("Today, Wednesday, December 9");
  });

  it("puts the nodes of the app at both ends of the bar, its notices between the bar and the calendar", () => {
    const { container, getByTestId } = renderAgenda({
      leading: <button data-testid="back">Back</button>,
      actions: <button data-testid="search">Search</button>,
      children: <p data-testid="offline">Offline</p>,
    });
    const bar = container.querySelector('[data-component="Navbar"]');
    expect(bar.contains(getByTestId("back"))).toBe(true);
    expect(bar.contains(getByTestId("search"))).toBe(true);
    expect(getByTestId("back").compareDocumentPosition(titleOf(container)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(getByTestId("search").compareDocumentPosition(todayOf(container)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(bar.contains(getByTestId("offline"))).toBe(false);
    expect(getByTestId("offline").compareDocumentPosition(calendarOf(container)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows a spinner instead of the calendar while the events are read", () => {
    const { container } = renderAgenda({ loading: true });
    expect(calendarOf(container)).toBeNull();
    expect(container.querySelector('[data-loading="true"]')).not.toBeNull();
    expect(titleOf(container)).not.toBeNull();
  });
});

describe("EventAgenda - month under the title", () => {
  it("unrolls the month under the title, the days shown tinted, the days with an event marked", () => {
    const { container } = renderAgenda({ defaultView: "threeDays" });
    expect(miniOf(container)).toBeNull();
    fireEvent.click(titleOf(container));
    expect(titleOf(container).getAttribute("aria-expanded")).toBe("true");
    expect(miniDayOf(container, "2026-12-09").getAttribute("data-in-range")).toBe("true");
    expect(miniDayOf(container, "2026-12-11").getAttribute("data-in-range")).toBe("true");
    expect(miniDayOf(container, "2026-12-12").hasAttribute("data-in-range")).toBe(false);
    expect(miniDayOf(container, "2026-12-09").getAttribute("data-marked")).toBe("true");
    expect(miniDayOf(container, "2026-12-15").getAttribute("data-marked")).toBe("true");
    expect(miniDayOf(container, "2026-12-10").hasAttribute("data-marked")).toBe(false);
    fireEvent.click(titleOf(container));
    expect(miniOf(container)).toBeNull();
  });

  it("marks nothing for an unchecked calendar", () => {
    const { container } = renderAgenda({ defaultHiddenCalendarIds: ["bruno"] });
    fireEvent.click(titleOf(container));
    expect(miniDayOf(container, "2026-12-09").getAttribute("data-marked")).toBe("true");
    expect(miniDayOf(container, "2026-12-15").hasAttribute("data-marked")).toBe(false);
  });

  it("takes the agenda to a day touched in the month and rolls it up", () => {
    const onDateChange = vi.fn();
    const { container } = renderAgenda({ onDateChange });
    fireEvent.click(titleOf(container));
    fireEvent.click(miniDayOf(container, "2026-12-15"));
    expect(onDateChange).toHaveBeenLastCalledWith(new Date(2026, 11, 15));
    expect(shownDay(container)).toBe("2026-12-15");
    expect(miniOf(container)).toBeNull();
  });

  it("comes back to today from the today button", () => {
    const { container } = renderAgenda({ defaultDate: "2027-03-02" });
    expect(titleOf(container).textContent).toBe("March 2027");
    fireEvent.click(todayOf(container));
    expect(shownDay(container)).toBe("2026-12-09");
    expect(titleOf(container).textContent).toBe("December");
  });
});

describe("EventAgenda - state", () => {
  it("follows a finger swiped across the calendar: the title says the new days", () => {
    const onDateChange = vi.fn();
    const { container } = renderAgenda({ defaultView: "month", onDateChange });
    expect(titleOf(container).textContent).toBe("December");
    swipe(calendarOf(container).querySelector("[data-swipeable]"), 300, 150);
    expect(onDateChange).toHaveBeenLastCalledWith(new Date(2027, 0, 9));
    expect(titleOf(container).textContent).toBe("January 2027");
  });

  it("leaves a controlled day to the app: told, not moved", () => {
    const onDateChange = vi.fn();
    const { container, rerender } = renderAgenda({ date: "2026-12-09", onDateChange });
    fireEvent.click(titleOf(container));
    fireEvent.click(miniDayOf(container, "2026-12-15"));
    expect(onDateChange).toHaveBeenLastCalledWith(new Date(2026, 11, 15));
    expect(shownDay(container)).toBe("2026-12-09");
    rerender(<EventAgenda id="agenda" locale="en-US" events={events} date="2026-12-15" onDateChange={onDateChange} />);
    expect(shownDay(container)).toBe("2026-12-15");
  });

  it("gives the calendar the props of the app, its own callbacks still called", () => {
    const onDateChange = vi.fn();
    const calendarOnDateChange = vi.fn();
    const { container } = renderAgenda({
      onDateChange,
      EventCalendar: { startHour: 8, onDateChange: calendarOnDateChange },
    });
    expect(calendarOf(container).querySelector('[data-start]')).not.toBeNull();
    swipe(calendarOf(container).querySelector("[data-swipeable]"), 300, 150);
    expect(onDateChange).toHaveBeenLastCalledWith(new Date(2026, 11, 10));
    expect(calendarOnDateChange).toHaveBeenLastCalledWith(new Date(2026, 11, 10));
  });

  it("takes the labels of the app", () => {
    const { container } = renderAgenda({ labels: { pickDay: "{title}, choisir un jour", todayOf: "Aujourd'hui, {day}" }, locale: "fr-FR" });
    expect(titleOf(container).getAttribute("aria-label")).toBe("Décembre, choisir un jour");
    expect(todayOf(container).getAttribute("aria-label")).toBe("Aujourd'hui, mercredi 9 décembre");
  });
});
