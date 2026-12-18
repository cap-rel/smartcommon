import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render, fireEvent } from "@testing-library/react";

import { EventCalendar } from "./index";
import { LONG_PRESS_MS } from "./useEventDrag";

// Wednesday 9 December 2026. The week view shows Mon 7 to Sun 13; the month
// view, Mon 30 November to Sun 3 January (5 weeks).
const DATE = "2026-12-09";

const events = [
  { id: "visit", calendarId: "alice", title: "Boiler service", start: "2026-12-09T10:00", end: "2026-12-09T11:00" },
  { id: "leave", calendarId: "alice", title: "Leave", allDay: true, start: "2026-12-11" },
  { id: "fair", calendarId: "alice", title: "Fair", allDay: true, start: "2026-12-08", end: "2026-12-10" },
  { id: "night", calendarId: "alice", title: "Night shift", start: "2026-12-11T16:00", end: "2026-12-12T08:00" },
  { id: "meeting", calendarId: "bob", title: "Team meeting", busy: true, start: "2026-12-10T14:00", end: "2026-12-10T15:00" },
  { id: "repair", calendarId: "bob", title: "Copier repair", editable: false, start: "2026-12-08T10:00", end: "2026-12-08T11:00" },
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

const eventEl = (container, id, nth = 0) => container.querySelectorAll(`[data-event-id="${id}"]`)[nth];
const cellsOf = (container) => [...container.querySelectorAll("[data-day-cell]")];
const previewsOf = (container) => [...container.querySelectorAll("[data-drag-preview]")];

// happy-dom draws nothing: the day cells are laid out here, 100 px square,
// 7 a row (the all-day row of a week, the 6 weeks of a month).
const elementFromPoint = document.elementFromPoint;
const layOutCells = (container) => {
  document.elementFromPoint = (x, y) => (x >= 0 && x < 700 && y >= 0
    ? cellsOf(container)[Math.floor(y / 100) * 7 + Math.floor(x / 100)] ?? null
    : null);
};

// Middle of a cell: its column (0 Monday) and its row (week of the month)
const cell = (column, row = 0) => ({ clientX: column * 100 + 50, clientY: row * 100 + 50 });
const down = (el, point, pointerType = "mouse") => fireEvent.pointerDown(el, { pointerId: 1, pointerType, button: 0, ...point });
const move = (point) => fireEvent.pointerMove(window, { pointerId: 1, ...point });
const up = (point) => fireEvent.pointerUp(window, { pointerId: 1, ...point });
const drag = (el, from, to, pointerType) => {
  down(el, from, pointerType);
  move(to);
  up(to);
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

describe("EventCalendar - drag by days in the all-day row", () => {
  it("moves an all-day event to another day, still of the whole day", () => {
    const onEventChange = vi.fn();
    const { container } = renderCalendar({ onEventChange });
    layOutCells(container);

    // Friday 11 (column 4) to Sunday 13 (column 6)
    drag(eventEl(container, "leave"), cell(4), cell(6));

    expect(change(onEventChange)).toEqual({ id: "leave", start: new Date(2026, 11, 13), end: new Date(2026, 11, 14) });
  });

  it("moves an event of several days by the days the pointer goes, whichever day it was taken by", () => {
    const onEventChange = vi.fn();
    const { container } = renderCalendar({ onEventChange });
    layOutCells(container);

    // The fair, Tuesday 8 and Wednesday 9, taken by Wednesday, put on Friday
    drag(eventEl(container, "fair", 1), cell(2), cell(4));

    expect(change(onEventChange)).toEqual({ id: "fair", start: new Date(2026, 11, 10), end: new Date(2026, 11, 12) });
  });

  it("previews the days it would cover, the event faded where it is", () => {
    const { container } = renderCalendar({ onEventChange: vi.fn() });
    layOutCells(container);

    // Taken by Tuesday 8, three days later: Friday 11 and Saturday 12
    down(eventEl(container, "fair"), cell(1));
    move(cell(4));

    const covered = previewsOf(container).map(preview => preview.closest("[data-day-cell]").getAttribute("data-date"));
    expect(covered).toEqual(["2026-12-11", "2026-12-12"]);
    expect(previewsOf(container)[0].textContent).toBe("Fair");
    expect(eventEl(container, "fair").getAttribute("data-dragging")).toBe("true");

    up(cell(4));
    expect(previewsOf(container)).toEqual([]);
  });

  it("leaves it where it was when dropped on its own day, or outside the cells", () => {
    const onEventChange = vi.fn();
    const { container } = renderCalendar({ onEventChange });
    layOutCells(container);

    drag(eventEl(container, "leave"), cell(4), { clientX: 420, clientY: 60 });
    drag(eventEl(container, "leave"), cell(4), { clientX: 450, clientY: -20 });

    expect(onEventChange).not.toHaveBeenCalled();
  });

  it("moves by a day with left / right; up / down go out of the week and do nothing", () => {
    const onEventChange = vi.fn();
    const { container } = renderCalendar({ onEventChange });
    const leave = eventEl(container, "leave");

    fireEvent.keyDown(leave, { key: "ArrowLeft" });
    fireEvent.keyDown(leave, { key: "ArrowDown" });

    expect(onEventChange).toHaveBeenCalledTimes(1);
    expect(change(onEventChange)).toEqual({ id: "leave", start: new Date(2026, 11, 10), end: new Date(2026, 11, 11) });
    expect(leave.getAttribute("aria-describedby")).toBe("event-calendar-move-day-hint");
    expect(container.querySelector("#event-calendar-move-day-hint").textContent).toBe("Left or right arrow: move by one day. Up or down arrow: by one week.");
  });
});

describe("EventCalendar - drag by days in the month grid", () => {
  const renderMonth = (props) => renderCalendar({ defaultView: "month", ...props });

  it("moves a timed event to another day at the same hours", () => {
    const onEventChange = vi.fn();
    const { container } = renderMonth({ onEventChange });
    layOutCells(container);

    // Wednesday 9 (row 1, column 2) to Wednesday 16 (row 2)
    drag(eventEl(container, "visit"), cell(2, 1), cell(2, 2));

    expect(change(onEventChange)).toEqual({ id: "visit", start: new Date(2026, 11, 16, 10, 0), end: new Date(2026, 11, 16, 11, 0) });
  });

  it("moves an event over midnight by the days the pointer goes", () => {
    const onEventChange = vi.fn();
    const { container } = renderMonth({ onEventChange });
    layOutCells(container);

    // The night shift, taken by its Saturday 12 line, put on Saturday 19
    drag(eventEl(container, "night", 1), cell(5, 1), cell(5, 2));

    expect(change(onEventChange)).toEqual({ id: "night", start: new Date(2026, 11, 18, 16, 0), end: new Date(2026, 11, 19, 8, 0) });
  });

  it("previews the line with its hours on the day it would land", () => {
    const { container } = renderMonth({ onEventChange: vi.fn() });
    layOutCells(container);

    down(eventEl(container, "visit"), cell(2, 1));
    move(cell(3, 2));

    const [preview] = previewsOf(container);
    expect(preview.closest("[data-day-cell]").getAttribute("data-date")).toBe("2026-12-17");
    expect(preview.textContent).toBe("10:00 AMBoiler service");
    up(cell(3, 2));
  });

  it("moves by a day with left / right, by a week with up / down, never out of the shown days", () => {
    const onEventChange = vi.fn();
    const { container } = renderMonth({ onEventChange });
    const visit = eventEl(container, "visit");

    fireEvent.keyDown(visit, { key: "ArrowRight" });
    fireEvent.keyDown(visit, { key: "ArrowUp" });
    expect(change(onEventChange, 0).start).toEqual(new Date(2026, 11, 10, 10, 0));
    expect(change(onEventChange, 1).start).toEqual(new Date(2026, 11, 2, 10, 0));

    // Sunday 3 January is the last day shown: a week after Wednesday 30 is not
    const late = { id: "late", calendarId: "alice", title: "Late", start: "2026-12-30T09:00", end: "2026-12-30T10:00" };
    const lateChange = vi.fn();
    const { container: other } = renderMonth({ events: [late], onEventChange: lateChange, id: "other" });
    fireEvent.keyDown(eventEl(other, "late"), { key: "ArrowDown" });
    expect(lateChange).not.toHaveBeenCalled();
  });

  it("drags after a long press of a finger, and then holds the page still", () => {
    vi.useFakeTimers();
    const onEventChange = vi.fn();
    const { container } = renderMonth({ onEventChange });
    layOutCells(container);
    const visit = eventEl(container, "visit");
    const touchMove = () => {
      const touch = new Event("touchmove", { bubbles: true, cancelable: true });
      visit.dispatchEvent(touch);
      return touch.defaultPrevented;
    };

    down(visit, cell(2, 1), "touch");
    expect(touchMove()).toBe(false);
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS));
    expect(touchMove()).toBe(true);
    move(cell(4, 1));
    up(cell(4, 1));

    expect(change(onEventChange)).toEqual({ id: "visit", start: new Date(2026, 11, 11, 10, 0), end: new Date(2026, 11, 11, 11, 0) });
  });

  it("never drags a busy line, nor an event that says it is not editable, nor without onEventChange", () => {
    const onEventChange = vi.fn();
    const { container } = renderMonth({ onEventChange });
    layOutCells(container);

    drag(eventEl(container, "meeting"), cell(3, 1), cell(5, 1));
    drag(eventEl(container, "repair"), cell(1, 1), cell(5, 1));
    expect(onEventChange).not.toHaveBeenCalled();
    expect(eventEl(container, "repair").getAttribute("aria-describedby")).toBeNull();

    const { container: readOnly } = renderMonth({ id: "read-only" });
    expect(eventEl(readOnly, "visit").tagName).toBe("DIV");
  });

  it("takes the click after a drop for a part of the drag, not a touch of the event", () => {
    const onEventClick = vi.fn();
    const { container } = renderMonth({ onEventChange: vi.fn(), onEventClick });
    layOutCells(container);
    const visit = eventEl(container, "visit");

    drag(visit, cell(2, 1), cell(4, 1));
    fireEvent.click(visit);
    expect(onEventClick).not.toHaveBeenCalled();
  });
});

describe("EventCalendar - drag by days, an event that does not move", () => {
  it("tells the app once, in the all-day row and in the month grid, with no preview", () => {
    const onEventChange = vi.fn();
    const onEventClick = vi.fn();
    const onEventMoveRefused = vi.fn();
    const fixedLeave = events.map(event => (event.id === "leave" ? { ...event, editable: false } : event));
    const { container } = renderCalendar({ events: fixedLeave, onEventChange, onEventClick, onEventMoveRefused });
    layOutCells(container);

    const leave = eventEl(container, "leave");
    drag(leave, cell(4), cell(6));
    expect(previewsOf(container)).toEqual([]);
    fireEvent.click(leave);

    const { container: month } = renderCalendar({ id: "month", defaultView: "month", onEventChange, onEventClick, onEventMoveRefused });
    layOutCells(month);
    const repair = eventEl(month, "repair");
    down(repair, cell(1, 1));
    move(cell(3, 1));
    move(cell(5, 1));
    up(cell(5, 1));
    fireEvent.click(repair);

    expect(onEventMoveRefused.mock.calls.map(([event]) => event.id)).toEqual(["leave", "repair"]);
    expect(onEventChange).not.toHaveBeenCalled();
    expect(onEventClick).not.toHaveBeenCalled();
  });
});

describe("EventCalendar - dragStep", () => {
  // The time grid of drag.test.jsx: columns 100 px wide, 600 px high for 08:00-18:00
  const columnsOf = (container) => [...container.querySelectorAll("[data-date]")].filter(el => el.parentElement?.style?.height);
  const layOutGrid = (container) => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () {
      const index = columnsOf(container).indexOf(this);
      return index === -1
        ? { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 }
        : { left: index * 100, right: index * 100 + 100, top: 0, bottom: 600, width: 100, height: 600, x: index * 100, y: 0 };
    });
    document.elementFromPoint = (x, y) => (y >= 0 && y < 600 ? columnsOf(container)[Math.floor(x / 100)] ?? null : null);
  };
  const at = (column, minute) => ({ clientX: column * 100 + 50, clientY: minute - 8 * 60 });

  it("snaps a drag on the time grid to its own step, the grid keeping its slots", () => {
    const onEventChange = vi.fn();
    const { container } = renderCalendar({ onEventChange, dragStep: 15 });
    layOutGrid(container);

    // 20 minutes later: 10:20, the nearest quarter is 10:15
    drag(eventEl(container, "visit"), at(2, 10 * 60 + 10), at(2, 10 * 60 + 30));
    expect(change(onEventChange)).toEqual({ id: "visit", start: new Date(2026, 11, 9, 10, 15), end: new Date(2026, 11, 9, 11, 15) });
    // The slots stay of 30 minutes
    expect(columnsOf(container)[0].querySelectorAll("[data-start]")).toHaveLength(20);
  });

  it("snaps to the lines of the grid without it", () => {
    const onEventChange = vi.fn();
    const { container } = renderCalendar({ onEventChange });
    layOutGrid(container);

    drag(eventEl(container, "visit"), at(2, 10 * 60 + 10), at(2, 10 * 60 + 30));
    expect(change(onEventChange)).toEqual({ id: "visit", start: new Date(2026, 11, 9, 10, 30), end: new Date(2026, 11, 9, 11, 30) });
  });
});
