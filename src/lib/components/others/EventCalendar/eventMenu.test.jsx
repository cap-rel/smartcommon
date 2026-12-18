import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render, fireEvent } from "@testing-library/react";

import { EventCalendar } from "./index";
import { LONG_PRESS_MS } from "./useEventDrag";

// Wednesday 9 December 2026: the week view shows Mon 7 (column 0) to Sun 13.
const DATE = "2026-12-09";

const events = [
  { id: "visit", calendarId: "alice", title: "Boiler service", start: "2026-12-09T10:00", end: "2026-12-09T11:00" },
  { id: "repair", calendarId: "bob", title: "Copier repair", editable: false, start: "2026-12-08T10:00", end: "2026-12-08T11:00" },
  { id: "meeting", calendarId: "bob", title: "Team meeting", busy: true, start: "2026-12-10T14:00", end: "2026-12-10T15:00" },
  { id: "leave", calendarId: "alice", title: "Leave", allDay: true, start: "2026-12-11" },
];

const renderCalendar = (props = {}) => render(
  <EventCalendar
    defaultDate={DATE}
    locale="en-US"
    startHour={8}
    endHour={18}
    events={events}
    editable
    {...props}
  />
);

const eventEl = (container, id) => container.querySelector(`[data-event-id="${id}"]`);
const contextMenu = (el) => {
  const menu = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 250, clientY: 120 });
  el.dispatchEvent(menu);
  return menu.defaultPrevented;
};

// The time grid of drag.test.jsx: columns 100 px wide, 600 px high for 08:00-18:00
const elementFromPoint = document.elementFromPoint;
const columnsOf = (container) => [...container.querySelectorAll("[data-date]")].filter(el => el.parentElement?.style?.height);
const layOut = (container) => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () {
    const index = columnsOf(container).indexOf(this);
    return index === -1
      ? { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 }
      : { left: index * 100, right: index * 100 + 100, top: 0, bottom: 600, width: 100, height: 600, x: index * 100, y: 0 };
  });
  document.elementFromPoint = (x, y) => (y >= 0 && y < 600 ? columnsOf(container)[Math.floor(x / 100)] ?? null : null);
};
const at = (column, minute) => ({ clientX: column * 100 + 50, clientY: minute - 8 * 60 });
const down = (el, point, pointerType) => fireEvent.pointerDown(el, { pointerId: 1, pointerType, button: 0, ...point });
const move = (point) => fireEvent.pointerMove(window, { pointerId: 1, ...point });
const up = (point) => fireEvent.pointerUp(window, { pointerId: 1, ...point });
// The touchend the browser sends after the pointerup of a finger: canceled,
// it sends neither the mousedown nor the click of a tap
const touchEnd = (el) => {
  const end = new Event("touchend", { bubbles: true, cancelable: true });
  el.dispatchEvent(end);
  return end.defaultPrevented;
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  document.elementFromPoint = elementFromPoint;
});

describe("EventCalendar - menu of an event", () => {
  it("hands a right click to onEventMenu, with where it was, instead of the menu of the browser", () => {
    const onEventMenu = vi.fn();
    const { container } = renderCalendar({ onEventMenu });

    expect(contextMenu(eventEl(container, "visit"))).toBe(true);
    expect(onEventMenu).toHaveBeenCalledTimes(1);
    const [event, domEvent] = onEventMenu.mock.calls[0];
    expect(event).toBe(events[0]);
    expect([domEvent.clientX, domEvent.clientY]).toEqual([250, 120]);

    // An event that does not drag, and one of the all-day row, too
    contextMenu(eventEl(container, "repair"));
    contextMenu(eventEl(container, "leave"));
    expect(onEventMenu.mock.calls.map(([called]) => called.id)).toEqual(["visit", "repair", "leave"]);
  });

  it("does it in the month and in the list too", () => {
    const onEventMenu = vi.fn();
    const { container: month } = renderCalendar({ onEventMenu, defaultView: "month", id: "month" });
    const { container: list } = renderCalendar({ onEventMenu, defaultView: "list", views: ["week", "list"], id: "list" });

    contextMenu(eventEl(month, "visit"));
    contextMenu(eventEl(list, "visit"));
    expect(onEventMenu).toHaveBeenCalledTimes(2);
  });

  it("never for a busy event, and leaves the menu of the browser without onEventMenu", () => {
    const onEventMenu = vi.fn();
    const { container } = renderCalendar({ onEventMenu });
    expect(contextMenu(eventEl(container, "meeting"))).toBe(false);
    expect(onEventMenu).not.toHaveBeenCalled();

    const { container: without } = renderCalendar({ id: "without" });
    expect(contextMenu(eventEl(without, "visit"))).toBe(false);
  });

  it("opens it when a finger holds an event that drags, then lifts it where it was, the click after it no touch", () => {
    vi.useFakeTimers();
    const onEventMenu = vi.fn();
    const onEventChange = vi.fn();
    const onEventClick = vi.fn();
    const { container } = renderCalendar({ onEventMenu, onEventChange, onEventClick });
    layOut(container);
    const visit = eventEl(container, "visit");

    down(visit, at(2, 10 * 60 + 10), "touch");
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    // Android sends its contextmenu while the finger is down: kept for the release
    expect(contextMenu(visit)).toBe(true);
    expect(onEventMenu).not.toHaveBeenCalled();
    // A finger that trembles a little still holds it
    move(at(2, 10 * 60 + 14));
    up(at(2, 10 * 60 + 14));
    // Not a tap: its mousedown would close the menu just opened
    expect(touchEnd(visit)).toBe(true);
    fireEvent.click(visit);

    expect(onEventMenu).toHaveBeenCalledTimes(1);
    expect(onEventMenu.mock.calls[0][0]).toBe(events[0]);
    expect(onEventChange).not.toHaveBeenCalled();
    expect(onEventClick).not.toHaveBeenCalled();
  });

  it("does not open it when the finger moves the event, nor for a tap, nor for a mouse that holds", () => {
    vi.useFakeTimers();
    const onEventMenu = vi.fn();
    const onEventChange = vi.fn();
    const { container } = renderCalendar({ onEventMenu, onEventChange });
    layOut(container);
    const visit = eventEl(container, "visit");

    // Moved, then back where it was: a drag that changes nothing
    down(visit, at(2, 10 * 60 + 10), "touch");
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    move(at(2, 11 * 60 + 10));
    move(at(2, 10 * 60 + 10));
    up(at(2, 10 * 60 + 10));

    down(visit, at(2, 10 * 60 + 10), "touch");
    act(() => vi.advanceTimersByTime(120));
    up(at(2, 10 * 60 + 10));
    // A tap stays a tap
    expect(touchEnd(visit)).toBe(false);

    down(visit, at(2, 10 * 60 + 10), "mouse");
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS * 2));
    up(at(2, 10 * 60 + 10));

    // A mouse that drags a few pixels and drops where it took: no menu either
    down(visit, at(2, 10 * 60 + 10), "mouse");
    move(at(2, 10 * 60 + 16));
    up(at(2, 10 * 60 + 16));

    expect(onEventMenu).not.toHaveBeenCalled();
    expect(onEventChange).not.toHaveBeenCalled();
  });
});

describe("EventCalendar - menu of an event that does not move, with onEventMoveRefused", () => {
  it("opens the menu when a finger held on it lifts where it was, refuses the move when it moves", () => {
    vi.useFakeTimers();
    const onEventMenu = vi.fn();
    const onEventMoveRefused = vi.fn();
    const onEventClick = vi.fn();
    const { container } = renderCalendar({ onEventChange: vi.fn(), onEventMenu, onEventMoveRefused, onEventClick });
    layOut(container);
    const repair = eventEl(container, "repair");

    // Held: the long press menu of the browser stays shut, no menu yet
    down(repair, at(1, 10 * 60 + 10), "touch");
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    expect(contextMenu(repair)).toBe(true);
    expect(onEventMenu).not.toHaveBeenCalled();
    up(at(1, 10 * 60 + 10));
    expect(touchEnd(repair)).toBe(true);
    fireEvent.click(repair);
    expect(onEventMenu).toHaveBeenCalledTimes(1);
    expect(onEventMenu.mock.calls[0][0]).toBe(events[1]);
    expect(onEventMoveRefused).not.toHaveBeenCalled();

    // Held, then moved: refused, no menu
    down(repair, at(1, 10 * 60 + 10), "touch");
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    move(at(2, 11 * 60 + 10));
    up(at(2, 11 * 60 + 10));
    expect(onEventMoveRefused).toHaveBeenCalledTimes(1);
    expect(onEventMenu).toHaveBeenCalledTimes(1);
    expect(onEventClick).not.toHaveBeenCalled();
  });

  it("never opens it for a busy event a finger holds", () => {
    vi.useFakeTimers();
    const onEventMenu = vi.fn();
    const { container } = renderCalendar({ onEventChange: vi.fn(), onEventMenu, onEventMoveRefused: vi.fn() });
    layOut(container);
    const meeting = eventEl(container, "meeting");

    down(meeting, at(3, 14 * 60 + 10), "touch");
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    up(at(3, 14 * 60 + 10));

    expect(onEventMenu).not.toHaveBeenCalled();
  });
});

describe("EventCalendar - key of the menu", () => {
  // The browser sends the contextmenu of the key to the element that has
  // the focus, without a position
  const menuKey = (focused = document.body) => {
    const menu = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    focused.dispatchEvent(menu);
    return menu.defaultPrevented;
  };
  const hover = (el, pointerType = "mouse") => fireEvent.pointerOver(el, { pointerType, clientX: 310, clientY: 90 });

  it("opens the menu of the event under the mouse, at the mouse, with the focus on the page", () => {
    const onEventMenu = vi.fn();
    const { container } = renderCalendar({ onEventMenu });

    hover(eventEl(container, "visit"));
    expect(menuKey()).toBe(true);
    expect(onEventMenu).toHaveBeenCalledTimes(1);
    const [event, domEvent] = onEventMenu.mock.calls[0];
    expect(event).toBe(events[0]);
    expect([domEvent.clientX, domEvent.clientY]).toEqual([310, 90]);

    // A right click on it: its menu, once
    contextMenu(eventEl(container, "visit"));
    expect(onEventMenu).toHaveBeenCalledTimes(2);
  });

  it("prefers it to the event that has the focus, which keeps the key once the mouse left", () => {
    const onEventMenu = vi.fn();
    const { container } = renderCalendar({ onEventMenu });

    hover(eventEl(container, "visit"));
    expect(menuKey(eventEl(container, "repair"))).toBe(true);
    fireEvent.pointerLeave(eventEl(container, "visit"), { pointerType: "mouse" });
    expect(menuKey(eventEl(container, "repair"))).toBe(true);
    expect(onEventMenu.mock.calls.map(([called]) => called.id)).toEqual(["visit", "repair"]);
  });

  it("leaves its own menu to a text field that has the focus, and follows no finger", () => {
    const onEventMenu = vi.fn();
    const { container } = renderCalendar({ onEventMenu });
    const search = document.createElement("input");
    document.body.appendChild(search);

    // With the focus on the page, Chromium sends the key to what is at the
    // top left of the page: a field nobody typed in
    hover(eventEl(container, "visit"));
    expect(menuKey(search)).toBe(true);
    expect(onEventMenu).toHaveBeenCalledTimes(1);

    search.focus();
    expect(menuKey(search)).toBe(false);
    search.blur();

    hover(eventEl(container, "visit"), "touch");
    expect(menuKey()).toBe(false);
    expect(onEventMenu).toHaveBeenCalledTimes(1);
    search.remove();
  });

  it("opens nothing for a busy event under the mouse, nor without onEventMenu", () => {
    const onEventMenu = vi.fn();
    const { container } = renderCalendar({ onEventMenu });
    hover(eventEl(container, "meeting"));
    expect(menuKey()).toBe(false);
    expect(onEventMenu).not.toHaveBeenCalled();

    const { container: without } = renderCalendar({ id: "without" });
    hover(eventEl(without, "visit"));
    expect(menuKey()).toBe(false);
  });
});
