import { useState } from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render, fireEvent } from "@testing-library/react";

import { EventCalendar } from "./index";
import { DROP_CLICK_MS, LONG_PRESS_MS } from "./useEventDrag";

// Wednesday 9 December 2026: the week view shows Mon 7 (column 0) to Sun 13.
const DATE = "2026-12-09";

const events = [
  { id: "visit", calendarId: "alice", title: "Boiler service", start: "2026-12-09T10:00", end: "2026-12-09T11:00" },
  { id: "call", calendarId: "alice", title: "Phone call", start: "2026-12-09T08:10", end: "2026-12-09T08:40" },
  { id: "repair", calendarId: "bob", title: "Copier repair", editable: false, start: "2026-12-08T10:00", end: "2026-12-08T11:00" },
  { id: "meeting", calendarId: "bob", title: "Team meeting", busy: true, start: "2026-12-10T14:00", end: "2026-12-10T15:00" },
  { id: "leave", calendarId: "alice", title: "Leave", allDay: true, start: "2026-12-11" },
  { id: "night", calendarId: "alice", title: "Night shift", start: "2026-12-11T16:00", end: "2026-12-12T08:00" },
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

// The app of the docs: it takes every change into its events.
const App = (props) => {
  const [list, setList] = useState(events);
  return (
    <EventCalendar
      defaultDate={DATE}
      locale="en-US"
      startHour={8}
      endHour={18}
      events={list}
      editable
      onEventChange={({ event, start, end }) => setList(current => current.map(item => (item.id === event.id ? { ...item, start, end } : item)))}
      {...props}
    />
  );
};

const eventEl = (container, id) => container.querySelector(`[data-event-id="${id}"]`);
const handleOf = (container, id) => eventEl(container, id).querySelector("[data-resize-handle]");
const columnsOf = (container) => [...container.querySelectorAll("[data-date]")].filter(el => el.parentElement?.style?.height);
const previewOf = (container) => container.querySelector("[data-drag-preview]");

// happy-dom draws nothing: the day columns are laid out here, 100 px wide
// side by side and 600 px high for 08:00-18:00, so y is the minute after 08:00.
const elementFromPoint = document.elementFromPoint;
const layOut = (container) => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () {
    const index = columnsOf(container).indexOf(this);
    return index === -1
      ? { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 }
      : { left: index * 100, right: index * 100 + 100, top: 0, bottom: 600, width: 100, height: 600, x: index * 100, y: 0 };
  });
  document.elementFromPoint = (x, y) => (y >= 0 && y < 600 ? columnsOf(container)[Math.floor(x / 100)] ?? null : null);
};

// Point of a column at a minute of the day
const at = (column, minute) => ({ clientX: column * 100 + 50, clientY: minute - 8 * 60 });
const down = (el, point, pointerType = "mouse") => fireEvent.pointerDown(el, { pointerId: 1, pointerType, button: 0, ...point });
const move = (point) => fireEvent.pointerMove(window, { pointerId: 1, ...point });
const up = (point) => fireEvent.pointerUp(window, { pointerId: 1, ...point });
const touchMove = (el) => {
  const touch = new Event("touchmove", { bubbles: true, cancelable: true });
  el.dispatchEvent(touch);
  return touch.defaultPrevented;
};

const change = (mock, call = 0) => {
  const [{ event, start, end }] = mock.mock.calls[call];
  return { id: event.id, start, end };
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  document.elementFromPoint = elementFromPoint;
});

describe("EventCalendar - drag with a mouse", () => {
  it("moves an event to the nearest line of the grid and hands back its new hours", () => {
    const onEventChange = vi.fn();
    const { container } = renderCalendar({ onEventChange });
    layOut(container);

    const visit = eventEl(container, "visit");
    down(visit, at(2, 10 * 60 + 10));
    move(at(2, 10 * 60 + 40));
    // 47 minutes later: 10:47, the nearest line is 11:00
    move(at(2, 10 * 60 + 57));
    up(at(2, 10 * 60 + 57));

    expect(onEventChange).toHaveBeenCalledTimes(1);
    expect(onEventChange.mock.calls[0][0].event).toBe(events[0]);
    expect(change(onEventChange)).toEqual({ id: "visit", start: new Date(2026, 11, 9, 11, 0), end: new Date(2026, 11, 9, 12, 0) });
  });

  it("moves an event to another shown day, at the same hour", () => {
    const onEventChange = vi.fn();
    const { container } = renderCalendar({ onEventChange });
    layOut(container);

    down(eventEl(container, "visit"), at(2, 10 * 60 + 10));
    move(at(4, 10 * 60 + 10));
    up(at(4, 10 * 60 + 10));

    expect(change(onEventChange)).toEqual({ id: "visit", start: new Date(2026, 11, 11, 10, 0), end: new Date(2026, 11, 11, 11, 0) });
  });

  it("previews the new place and hours, the event faded where it is", () => {
    const { container } = renderCalendar({ onEventChange: vi.fn() });
    layOut(container);

    down(eventEl(container, "visit"), at(2, 10 * 60 + 10));
    move(at(3, 11 * 60 + 40));

    const preview = previewOf(container);
    expect(preview.closest("[data-date]").getAttribute("data-date")).toBe("2026-12-10");
    expect(preview.textContent).toBe("Boiler service11:30 AM - 12:30 PM");
    // 11:30 is 210 min into the 600 min grid
    expect(preview.style.top).toBe("35%");
    expect(eventEl(container, "visit").getAttribute("data-dragging")).toBe("true");
    expect(eventEl(container, "visit").className).toContain("opacity-50");

    up(at(3, 11 * 60 + 40));
    expect(previewOf(container)).toBeNull();
    expect(eventEl(container, "visit").getAttribute("data-dragging")).toBeNull();
  });

  it("stretches or shortens an event by its bottom edge, one step long at least", () => {
    const onEventChange = vi.fn();
    const { container } = renderCalendar({ onEventChange });
    layOut(container);

    down(handleOf(container, "visit"), at(2, 10 * 60 + 59));
    move(at(2, 11 * 60 + 40));
    expect(previewOf(container).getAttribute("data-drag-preview")).toBe("resize");
    up(at(2, 11 * 60 + 40));
    expect(change(onEventChange, 0)).toEqual({ id: "visit", start: new Date(2026, 11, 9, 10, 0), end: new Date(2026, 11, 9, 11, 30) });

    down(handleOf(container, "visit"), at(2, 10 * 60 + 59));
    move(at(2, 8 * 60 + 20));
    up(at(2, 8 * 60 + 20));
    expect(change(onEventChange, 1)).toEqual({ id: "visit", start: new Date(2026, 11, 9, 10, 0), end: new Date(2026, 11, 9, 10, 30) });
  });

  it("keeps a moved event inside the shown hours", () => {
    const onEventChange = vi.fn();
    const { container } = renderCalendar({ onEventChange });
    layOut(container);

    down(eventEl(container, "visit"), at(2, 10 * 60 + 10));
    move(at(2, 17 * 60 + 59));
    up(at(2, 17 * 60 + 59));

    expect(change(onEventChange)).toEqual({ id: "visit", start: new Date(2026, 11, 9, 17, 0), end: new Date(2026, 11, 9, 18, 0) });
  });

  it("leaves an event where it was after a drag of less than half a step", () => {
    const onEventChange = vi.fn();
    const onEventClick = vi.fn();
    const { container } = renderCalendar({ onEventChange, onEventClick });
    layOut(container);

    // 08:10 is off the lines of the grid: a shake must not snap it to 08:00
    const call = eventEl(container, "call");
    down(call, at(2, 8 * 60 + 20));
    move(at(2, 8 * 60 + 50));
    move(at(2, 8 * 60 + 30));
    up(at(2, 8 * 60 + 30));
    fireEvent.click(call);

    expect(onEventChange).not.toHaveBeenCalled();
    expect(onEventClick).not.toHaveBeenCalled();
  });

  it("cancels on Escape or when released out of the grid, and the click after it is no touch", () => {
    const onEventChange = vi.fn();
    const onEventClick = vi.fn();
    const { container } = renderCalendar({ onEventChange, onEventClick });
    layOut(container);
    const visit = eventEl(container, "visit");

    down(visit, at(2, 10 * 60 + 10));
    move(at(3, 11 * 60 + 40));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(previewOf(container)).toBeNull();
    move(at(4, 11 * 60 + 40));
    expect(previewOf(container)).toBeNull();
    up(at(4, 11 * 60 + 40));
    fireEvent.click(visit);

    down(visit, at(2, 10 * 60 + 10));
    move(at(3, 11 * 60 + 40));
    move({ clientX: 350, clientY: -40 });
    expect(previewOf(container)).toBeNull();
    up({ clientX: 350, clientY: -40 });

    expect(onEventChange).not.toHaveBeenCalled();
    expect(onEventClick).not.toHaveBeenCalled();
  });

  it("takes a touch of the event again once the drop is over, even with a frozen clock", async () => {
    // An app's end-to-end test may freeze Date: the click after a drop is
    // told apart by the events' own timeStamp.
    vi.useFakeTimers({ toFake: ["Date"] });
    const onEventClick = vi.fn();
    const { container } = renderCalendar({ onEventChange: vi.fn(), onEventClick });
    layOut(container);
    const visit = eventEl(container, "visit");

    down(visit, at(2, 10 * 60 + 10));
    move(at(3, 11 * 60 + 40));
    up(at(3, 11 * 60 + 40));
    fireEvent.click(visit);
    expect(onEventClick).not.toHaveBeenCalled();

    await new Promise(resolve => setTimeout(resolve, DROP_CLICK_MS + 50));
    fireEvent.click(visit);
    expect(onEventClick).toHaveBeenCalledTimes(1);
  });

  it("takes a new press right after a drop as a touch", () => {
    const onEventClick = vi.fn();
    const { container } = renderCalendar({ onEventChange: vi.fn(), onEventClick });
    layOut(container);
    const visit = eventEl(container, "visit");

    down(visit, at(2, 10 * 60 + 10));
    move(at(3, 11 * 60 + 40));
    up(at(3, 11 * 60 + 40));
    down(visit, at(2, 10 * 60 + 10));
    up(at(2, 10 * 60 + 10));
    fireEvent.click(visit);

    expect(onEventClick).toHaveBeenCalledTimes(1);
  });

  it("keeps a click that barely moves a click", () => {
    const onEventChange = vi.fn();
    const onEventClick = vi.fn();
    const { container } = renderCalendar({ onEventChange, onEventClick });
    layOut(container);
    const visit = eventEl(container, "visit");

    down(visit, at(2, 10 * 60 + 10));
    move({ clientX: 252, clientY: 132 });
    up({ clientX: 252, clientY: 132 });
    fireEvent.click(visit);

    expect(previewOf(container)).toBeNull();
    expect(onEventChange).not.toHaveBeenCalled();
    expect(onEventClick).toHaveBeenCalledTimes(1);
    expect(onEventClick.mock.calls[0][0]).toBe(events[0]);
  });
});

describe("EventCalendar - drag with a finger", () => {
  it("drags after a long press", () => {
    vi.useFakeTimers();
    const onEventChange = vi.fn();
    const { container } = renderCalendar({ onEventChange });
    layOut(container);

    down(eventEl(container, "visit"), at(2, 10 * 60 + 10), "touch");
    move(at(2, 10 * 60 + 13));
    expect(previewOf(container)).toBeNull();
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    expect(previewOf(container).textContent).toBe("Boiler service10:00 AM - 11:00 AM");

    move(at(4, 11 * 60 + 10));
    up(at(4, 11 * 60 + 10));
    expect(change(onEventChange)).toEqual({ id: "visit", start: new Date(2026, 11, 11, 11, 0), end: new Date(2026, 11, 11, 12, 0) });
  });

  it("lets the grid scroll until the long press, then holds it still", () => {
    vi.useFakeTimers();
    const { container } = renderCalendar({ onEventChange: vi.fn() });
    layOut(container);
    const visit = eventEl(container, "visit");

    down(visit, at(2, 10 * 60 + 10), "touch");
    expect(touchMove(visit)).toBe(false);
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    expect(touchMove(visit)).toBe(true);
    up(at(2, 10 * 60 + 10));
    expect(touchMove(visit)).toBe(false);
  });

  it("keeps a tap a tap, and a swipe a scroll", () => {
    vi.useFakeTimers();
    const onEventChange = vi.fn();
    const onEventClick = vi.fn();
    const { container } = renderCalendar({ onEventChange, onEventClick });
    layOut(container);
    const visit = eventEl(container, "visit");

    down(visit, at(2, 10 * 60 + 10), "touch");
    act(() => vi.advanceTimersByTime(120));
    up(at(2, 10 * 60 + 10));
    fireEvent.click(visit);
    expect(onEventClick).toHaveBeenCalledTimes(1);

    down(visit, at(2, 10 * 60 + 10), "touch");
    move(at(2, 10 * 60 + 40));
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    expect(previewOf(container)).toBeNull();
    expect(touchMove(visit)).toBe(false);
    up(at(2, 10 * 60 + 40));

    expect(onEventChange).not.toHaveBeenCalled();
  });
});

describe("EventCalendar - what can be dragged", () => {
  it("never drags a busy or an over-midnight event on the time grid, nor an all-day one into it", () => {
    const onEventChange = vi.fn();
    const { container } = renderCalendar({ onEventChange });
    layOut(container);

    // The all-day leave moves by days in its own row (dragDays.test.jsx), never onto the hours
    ["meeting", "leave", "night"].forEach(id => {
      expect(handleOf(container, id)).toBeNull();
      down(eventEl(container, id), at(3, 14 * 60 + 10));
      move(at(5, 15 * 60 + 10));
      up(at(5, 15 * 60 + 10));
    });
    expect(eventEl(container, "meeting").tagName).toBe("DIV");
    expect(previewOf(container)).toBeNull();
    expect(onEventChange).not.toHaveBeenCalled();
  });

  it("follows the event's editable over the calendar's", () => {
    const onEventChange = vi.fn();
    const { container, rerender } = renderCalendar({ onEventChange });
    layOut(container);

    // editable on the calendar, false on Bob's repair
    expect(handleOf(container, "repair")).toBeNull();
    down(eventEl(container, "repair"), at(1, 10 * 60 + 10));
    move(at(1, 12 * 60 + 10));
    up(at(1, 12 * 60 + 10));
    expect(onEventChange).not.toHaveBeenCalled();

    // not on the calendar, true on the visit alone ("my slots only")
    rerender(
      <EventCalendar
        defaultDate={DATE}
        locale="en-US"
        startHour={8}
        endHour={18}
        events={events.map(event => (event.id === "visit" ? { ...event, editable: true } : event))}
        onEventChange={onEventChange}
      />
    );
    expect(handleOf(container, "call")).toBeNull();
    expect(handleOf(container, "visit")).not.toBeNull();
    down(eventEl(container, "visit"), at(2, 10 * 60 + 10));
    move(at(2, 12 * 60 + 10));
    up(at(2, 12 * 60 + 10));
    expect(change(onEventChange)).toEqual({ id: "visit", start: new Date(2026, 11, 9, 12, 0), end: new Date(2026, 11, 9, 13, 0) });
  });

  it("drags nothing without editable, or without onEventChange", () => {
    const onEventChange = vi.fn();
    const { container, rerender } = renderCalendar({ editable: undefined, onEventChange });
    layOut(container);

    const check = () => {
      expect(container.querySelector("[data-resize-handle]")).toBeNull();
      expect(container.querySelector("[aria-describedby]")).toBeNull();
      expect(container.querySelector("[hidden]")).toBeNull();
      // Without onEventClick, still plain blocks
      expect(eventEl(container, "visit").tagName).toBe("DIV");
      down(eventEl(container, "visit"), at(2, 10 * 60 + 10));
      move(at(4, 12 * 60 + 10));
      expect(previewOf(container)).toBeNull();
      up(at(4, 12 * 60 + 10));
    };

    check();
    rerender(<EventCalendar defaultDate={DATE} locale="en-US" startHour={8} endHour={18} events={events} editable />);
    check();
    expect(onEventChange).not.toHaveBeenCalled();
  });
});

describe("EventCalendar - the browser's own drag", () => {
  it("never drags an event the calendar follows as selected text", () => {
    // A mouse drag over a block that does not move selects the text around
    // it: pressed inside that selection, the browser would drag the text
    // (pointercancel) instead of the calendar dragging the event.
    const { container, rerender } = renderCalendar({ onEventChange: vi.fn(), onEventMoveRefused: vi.fn() });

    expect(fireEvent.dragStart(eventEl(container, "visit"))).toBe(false);
    expect(fireEvent.dragStart(eventEl(container, "repair"))).toBe(false);

    // Not followed without onEventMoveRefused: the browser's as before
    rerender(<EventCalendar defaultDate={DATE} locale="en-US" startHour={8} endHour={18} events={events} editable onEventChange={vi.fn()} />);
    expect(fireEvent.dragStart(eventEl(container, "visit"))).toBe(false);
    expect(fireEvent.dragStart(eventEl(container, "repair"))).toBe(true);
  });
});

describe("EventCalendar - an event that does not move", () => {
  it("tells the app once when a mouse drags it, with no preview and no touch after", () => {
    const onEventChange = vi.fn();
    const onEventClick = vi.fn();
    const onEventMoveRefused = vi.fn();
    const { container } = renderCalendar({ onEventChange, onEventClick, onEventMoveRefused });
    layOut(container);

    // Bob's repair (editable: false), a busy meeting, a night over midnight
    [["repair", 1, 10], ["meeting", 3, 14], ["night", 4, 16]].forEach(([id, column, hour]) => {
      const fixed = eventEl(container, id);
      // One move: the one past the slop of a click tells the app
      down(fixed, at(column, hour * 60 + 10));
      move(at(column + 1, hour * 60 + 70));
      expect(previewOf(container)).toBeNull();
      up(at(column + 1, hour * 60 + 70));
      fireEvent.click(fixed);
    });

    expect(onEventMoveRefused.mock.calls.map(([event]) => event.id)).toEqual(["repair", "meeting", "night"]);
    expect(onEventMoveRefused.mock.calls[0][0]).toBe(events[2]);
    expect(onEventMoveRefused.mock.calls[0][1].type).toBe("pointermove");
    expect(onEventChange).not.toHaveBeenCalled();
    expect(onEventClick).not.toHaveBeenCalled();
  });

  it("keeps a click a click", () => {
    const onEventClick = vi.fn();
    const onEventMoveRefused = vi.fn();
    const { container } = renderCalendar({ onEventChange: vi.fn(), onEventClick, onEventMoveRefused });
    layOut(container);
    const repair = eventEl(container, "repair");

    down(repair, at(1, 10 * 60 + 10));
    move({ clientX: 152, clientY: 132 });
    up({ clientX: 152, clientY: 132 });
    fireEvent.click(repair);

    expect(onEventMoveRefused).not.toHaveBeenCalled();
    expect(onEventClick).toHaveBeenCalledTimes(1);
  });

  it("tells the app when a finger held on it moves, and keeps the browser's menu shut", () => {
    vi.useFakeTimers();
    const onEventClick = vi.fn();
    const onEventMoveRefused = vi.fn();
    const { container } = renderCalendar({ onEventChange: vi.fn(), onEventClick, onEventMoveRefused });
    layOut(container);
    const repair = eventEl(container, "repair");

    down(repair, at(1, 10 * 60 + 10), "touch");
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    // The long press of Android or of a simulated touch screen
    expect(fireEvent.contextMenu(repair)).toBe(false);
    expect(touchMove(repair)).toBe(true);
    expect(onEventMoveRefused).not.toHaveBeenCalled();
    move(at(1, 10 * 60 + 40));
    move(at(2, 11 * 60 + 10));
    up(at(2, 11 * 60 + 10));
    fireEvent.click(repair);

    expect(onEventMoveRefused).toHaveBeenCalledTimes(1);
    expect(onEventMoveRefused.mock.calls[0][0]).toBe(events[2]);
    expect(previewOf(container)).toBeNull();
    expect(onEventClick).not.toHaveBeenCalled();
  });

  it("keeps a tap a tap, a swipe a scroll, and a hold lifted without moving nothing", () => {
    vi.useFakeTimers();
    const onEventClick = vi.fn();
    const onEventMoveRefused = vi.fn();
    const { container } = renderCalendar({ onEventChange: vi.fn(), onEventClick, onEventMoveRefused });
    layOut(container);
    const repair = eventEl(container, "repair");

    down(repair, at(1, 10 * 60 + 10), "touch");
    act(() => vi.advanceTimersByTime(120));
    up(at(1, 10 * 60 + 10));
    fireEvent.click(repair);
    expect(onEventClick).toHaveBeenCalledTimes(1);

    down(repair, at(1, 10 * 60 + 10), "touch");
    move(at(1, 10 * 60 + 40));
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    expect(touchMove(repair)).toBe(false);
    up(at(1, 10 * 60 + 40));

    down(repair, at(1, 10 * 60 + 10), "touch");
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    up(at(1, 10 * 60 + 10));
    fireEvent.click(repair);

    expect(onEventMoveRefused).not.toHaveBeenCalled();
    expect(onEventClick).toHaveBeenCalledTimes(1);
  });

  it("tells the app on an arrow key, which then does not scroll the grid", () => {
    const onEventMoveRefused = vi.fn();
    const { container } = renderCalendar({ onEventChange: vi.fn(), onEventClick: vi.fn(), onEventMoveRefused });
    const repair = eventEl(container, "repair");

    expect(fireEvent.keyDown(repair, { key: "ArrowDown" })).toBe(false);
    expect(fireEvent.keyDown(repair, { key: "ArrowDown", ctrlKey: true })).toBe(true);
    expect(fireEvent.keyDown(repair, { key: "Enter" })).toBe(true);

    expect(onEventMoveRefused).toHaveBeenCalledTimes(1);
    expect(onEventMoveRefused.mock.calls[0][0]).toBe(events[2]);
  });

  it("lets the keyboard reach a busy slot or a fixed event, to tell the app on an arrow key", () => {
    const onEventMoveRefused = vi.fn();
    const { container } = renderCalendar({ onEventChange: vi.fn(), onEventMoveRefused });

    ["meeting", "repair"].forEach((id) => {
      const el = eventEl(container, id);
      expect(el.tagName).toBe("BUTTON");
      act(() => el.focus());
      expect(document.activeElement).toBe(el);
      fireEvent.keyDown(document.activeElement, { key: "ArrowUp" });
    });

    expect(onEventMoveRefused.mock.calls.map(([event]) => event.id)).toEqual(["meeting", "repair"]);
    expect(eventEl(container, "meeting").getAttribute("aria-disabled")).toBe("true");
  });

  it("changes nothing without onEventMoveRefused", () => {
    vi.useFakeTimers();
    const { container } = renderCalendar({ onEventChange: vi.fn() });
    layOut(container);
    const repair = eventEl(container, "repair");

    // The browser's menu of a long press, as before
    expect(repair.className).not.toContain("select-none");
    down(repair, at(1, 10 * 60 + 10), "touch");
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    expect(fireEvent.contextMenu(repair)).toBe(true);
    up(at(1, 10 * 60 + 10));
  });
});

// A phone: the body shows 300 px, under a 40 px sticky header of the days,
// of the 600 px grid (08:00-18:00), which it scrolls up to 340 px.
const layOutScrolled = (container) => {
  const columns = columnsOf(container);
  const grid = columns[0].parentElement;
  const area = grid.parentElement;
  const header = grid.previousElementSibling;
  let scrollTop = 0;
  Object.defineProperty(area, "scrollTop", {
    configurable: true,
    get: () => scrollTop,
    set: (value) => {
      scrollTop = Math.min(Math.max(value, 0), 340);
    },
  });
  Object.defineProperty(area, "scrollHeight", { configurable: true, value: 640 });
  Object.defineProperty(area, "clientHeight", { configurable: true, value: 300 });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () {
    const index = columns.indexOf(this);
    const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top });
    if (index !== -1) {
      return rect(index * 100, 40 - scrollTop, 100, 600);
    }
    if (this === area) {
      return rect(0, 0, 700, 300);
    }
    return this === header ? rect(0, 0, 700, 40) : rect(0, 0, 0, 0);
  });
  // Above 40 px, the header covers the columns
  document.elementFromPoint = (x, y) => (y >= 40 && y < 300 ? columns[Math.floor(x / 100)] ?? null : null);
  return area;
};

// Point on screen of a minute of the day, the grid not scrolled
const onScreen = (column, minute) => ({ clientX: column * 100 + 50, clientY: 40 + minute - 8 * 60 });

describe("EventCalendar - drag near an edge of a scrolled grid", () => {
  const fakeFrames = () => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame"] });

  it("scrolls down while the pointer stays near the bottom, to drop on hours not shown at first", () => {
    fakeFrames();
    const onEventChange = vi.fn();
    const { container } = renderCalendar({ onEventChange });
    const area = layOutScrolled(container);

    down(eventEl(container, "visit"), onScreen(2, 10 * 60 + 10));
    // The bottom edge of the body, held still
    move({ clientX: 250, clientY: 290 });
    act(() => vi.advanceTimersByTime(2000));
    expect(area.scrollTop).toBe(340);
    expect(previewOf(container)).not.toBeNull();
    up({ clientX: 250, clientY: 290 });

    // 590 px into the grid, past 17:40: the hour fits up to the 18:00 end
    expect(change(onEventChange)).toEqual({ id: "visit", start: new Date(2026, 11, 9, 17, 0), end: new Date(2026, 11, 9, 18, 0) });
  });

  it("scrolls up under the header of the days, and not at all from the middle", () => {
    fakeFrames();
    const { container } = renderCalendar({ onEventChange: vi.fn() });
    const area = layOutScrolled(container);
    area.scrollTop = 200;

    down(eventEl(container, "visit"), { clientX: 250, clientY: 170 });
    move({ clientX: 250, clientY: 160 });
    act(() => vi.advanceTimersByTime(500));
    expect(area.scrollTop).toBe(200);

    move({ clientX: 250, clientY: 50 });
    act(() => vi.advanceTimersByTime(2000));
    expect(area.scrollTop).toBe(0);
    up({ clientX: 250, clientY: 50 });
  });

  it("scrolls nothing while an event moves along the all-day row, which stays in the header", () => {
    fakeFrames();
    const onEventChange = vi.fn();
    const { container } = renderCalendar({ onEventChange });
    const area = layOutScrolled(container);
    area.scrollTop = 200;

    down(eventEl(container, "leave"), { clientX: 450, clientY: 20 });
    move({ clientX: 550, clientY: 20 });
    act(() => vi.advanceTimersByTime(2000));
    expect(area.scrollTop).toBe(200);
    up({ clientX: 550, clientY: 20 });
  });

  it("stops scrolling at the release and for a finger that scrolls instead of dragging", () => {
    fakeFrames();
    const { container } = renderCalendar({ onEventChange: vi.fn() });
    const area = layOutScrolled(container);

    down(eventEl(container, "visit"), onScreen(2, 10 * 60 + 10));
    move({ clientX: 250, clientY: 290 });
    act(() => vi.advanceTimersByTime(50));
    up({ clientX: 250, clientY: 290 });
    const released = area.scrollTop;
    expect(released).toBeGreaterThan(0);
    act(() => vi.advanceTimersByTime(2000));
    expect(area.scrollTop).toBe(released);

    // Moved before the long press: the browser scrolls, not the calendar
    area.scrollTop = 0;
    down(eventEl(container, "visit"), onScreen(2, 10 * 60 + 10), "touch");
    move({ clientX: 250, clientY: 290 });
    act(() => vi.advanceTimersByTime(2000));
    expect(area.scrollTop).toBe(0);
  });
});

describe("EventCalendar - drag, controlled", () => {
  it("puts the event back when the app keeps its events, where the app says when it changes them", () => {
    const { container, unmount } = renderCalendar({ onEventChange: vi.fn() });
    layOut(container);
    down(eventEl(container, "visit"), at(2, 10 * 60 + 10));
    move(at(4, 13 * 60 + 10));
    up(at(4, 13 * 60 + 10));
    expect(eventEl(container, "visit").closest("[data-date]").getAttribute("data-date")).toBe("2026-12-09");
    expect(eventEl(container, "visit").style.top).toBe("20%");
    unmount();
    vi.restoreAllMocks();

    const app = render(<App />);
    layOut(app.container);
    down(eventEl(app.container, "visit"), at(2, 10 * 60 + 10));
    move(at(4, 13 * 60 + 10));
    up(at(4, 13 * 60 + 10));
    expect(eventEl(app.container, "visit").closest("[data-date]").getAttribute("data-date")).toBe("2026-12-11");
    // 13:00 is 300 min into the 600 min grid
    expect(eventEl(app.container, "visit").style.top).toBe("50%");
  });
});

describe("EventCalendar - drag with the keyboard", () => {
  it("moves by one step with up / down, by a day with left / right, the end with Shift", () => {
    const onEventChange = vi.fn();
    const { container } = renderCalendar({ onEventChange });
    const visit = eventEl(container, "visit");

    expect(visit.tagName).toBe("BUTTON");
    expect(document.getElementById(visit.getAttribute("aria-describedby")).textContent).toContain("Arrow keys");

    fireEvent.keyDown(visit, { key: "ArrowDown" });
    fireEvent.keyDown(visit, { key: "ArrowDown", shiftKey: true });
    fireEvent.keyDown(visit, { key: "ArrowUp", shiftKey: true });
    fireEvent.keyDown(visit, { key: "ArrowRight" });
    expect([0, 1, 2, 3].map(call => change(onEventChange, call))).toEqual([
      { id: "visit", start: new Date(2026, 11, 9, 10, 30), end: new Date(2026, 11, 9, 11, 30) },
      { id: "visit", start: new Date(2026, 11, 9, 10, 0), end: new Date(2026, 11, 9, 11, 30) },
      { id: "visit", start: new Date(2026, 11, 9, 10, 0), end: new Date(2026, 11, 9, 10, 30) },
      { id: "visit", start: new Date(2026, 11, 10, 10, 0), end: new Date(2026, 11, 10, 11, 0) },
    ]);
  });

  it("does not move an event out of the shown days", () => {
    const onEventChange = vi.fn();
    const { container } = renderCalendar({ onEventChange, defaultView: "day" });
    fireEvent.keyDown(eventEl(container, "visit"), { key: "ArrowRight" });
    fireEvent.keyDown(eventEl(container, "visit"), { key: "ArrowLeft" });
    expect(onEventChange).not.toHaveBeenCalled();
  });

  it("keeps the focus on an event the app moves to another day", () => {
    const { container } = render(<App />);
    eventEl(container, "visit").focus();
    fireEvent.keyDown(eventEl(container, "visit"), { key: "ArrowRight" });
    const visit = eventEl(container, "visit");
    expect(visit.closest("[data-date]").getAttribute("data-date")).toBe("2026-12-10");
    expect(document.activeElement).toBe(visit);
  });

  it("does not take the focus back later when the app refused the move", () => {
    const { container, rerender } = renderCalendar({ onEventChange: vi.fn() });
    const visit = eventEl(container, "visit");
    visit.focus();
    fireEvent.keyDown(visit, { key: "ArrowDown" });

    // The user clicks beside the calendar, then the app reloads its events
    fireEvent.pointerDown(document.body);
    act(() => visit.blur());
    rerender(<EventCalendar defaultDate={DATE} locale="en-US" startHour={8} endHour={18} editable
      events={events.map(event => ({ ...event }))} onEventChange={vi.fn()} />);

    expect(document.activeElement).toBe(document.body);
  });

  it("leaves the focus where the user put it while the app was answering", () => {
    const { container, rerender } = renderCalendar({ onEventChange: vi.fn() });
    const visit = eventEl(container, "visit");
    visit.focus();
    fireEvent.keyDown(visit, { key: "ArrowDown" });

    eventEl(container, "call").focus();
    rerender(<EventCalendar defaultDate={DATE} locale="en-US" startHour={8} endHour={18} editable
      events={events.map(event => ({ ...event }))} onEventChange={vi.fn()} />);

    expect(document.activeElement).toBe(eventEl(container, "call"));
  });
});
