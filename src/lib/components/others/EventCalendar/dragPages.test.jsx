import { useState } from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render, fireEvent } from "@testing-library/react";

import { EventCalendar } from "./index";
import { LONG_PRESS_MS, PAGE_BAR, PAGE_BAR_TOUCH } from "./useEventDrag";

// Wednesday 9 December 2026: the week view shows Mon 7 (column 0) to Sun 13.
const DATE = "2026-12-09";
const DELAY = 1500;

const events = [
  { id: "visit", calendarId: "alice", title: "Boiler service", start: "2026-12-09T10:00", end: "2026-12-09T11:00" },
  { id: "repair", calendarId: "bob", title: "Copier repair", editable: false, start: "2026-12-08T10:00", end: "2026-12-08T11:00" },
  { id: "leave", calendarId: "alice", title: "Leave", allDay: true, start: "2026-12-11" },
];

// The app of the docs: it takes every change into its events, and turns the
// pages of the calendar itself (uncontrolled date)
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
      dragPageDelay={DELAY}
      onEventChange={({ event, start, end }) => setList(current => current.map(item => (item.id === event.id ? { ...item, start, end } : item)))}
      {...props}
    />
  );
};

const eventEl = (container, id) => container.querySelector(`[data-event-id="${id}"]`);
const columnsOf = (container) => [...container.querySelectorAll("[data-date]")].filter(el => el.parentElement?.style?.height);
const previewOf = (container) => container.querySelector("[data-drag-preview]");
// The body that scrolls: the parent of the grid of the hours
const bodyOf = (container) => columnsOf(container)[0]?.parentElement?.parentElement;
const barOf = (container, side) => container.querySelector(`[data-page-bar="${side}"]`);

// happy-dom draws nothing: the calendar is laid out here. Its body is 740 px
// wide and 600 px high, 100 px under the top of the calendar (its toolbar):
// the column of the hours (40 px), then the day columns, 100 px each, the
// grid 600 px high for 08:00-18:00, so y - 100 is the minute after 08:00.
const elementFromPoint = document.elementFromPoint;
const layOut = (container) => {
  const root = container.querySelector("[data-component='EventCalendar']");
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () {
    const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top });
    const index = columnsOf(container).indexOf(this);
    if (index !== -1) {
      return rect(40 + index * 100, 100, 100, 600);
    }
    if (this === root) {
      return rect(0, 0, 740, 700);
    }
    if (this === bodyOf(container)) {
      return rect(0, 100, 740, 600);
    }
    // The column of the hours: the first child of the grid
    if (this === columnsOf(container)[0]?.parentElement?.firstElementChild) {
      return rect(0, 100, 40, 600);
    }
    return rect(0, 0, 0, 0);
  });
  document.elementFromPoint = (x, y) => (y >= 100 && y < 700 && x >= 40 ? columnsOf(container)[Math.floor((x - 40) / 100)] ?? null : null);
};

// Point of a column at a minute of the day
const at = (column, minute) => ({ clientX: 40 + column * 100 + 50, clientY: 100 + minute - 8 * 60 });
const down = (el, point, pointerType = "mouse") => fireEvent.pointerDown(el, { pointerId: 1, pointerType, button: 0, ...point });
const move = (point) => fireEvent.pointerMove(window, { pointerId: 1, ...point });
const up = (point) => fireEvent.pointerUp(window, { pointerId: 1, ...point });
const fakeTimers = () => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame"] });
const wait = (ms) => act(() => vi.advanceTimersByTime(ms));

const change = (mock, call = 0) => {
  const [{ event, start, end }] = mock.mock.calls[call];
  return { id: event.id, start, end };
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  document.elementFromPoint = elementFromPoint;
});

describe("EventCalendar - pages turned during a drag", () => {
  it("shows the next week when a moved event stays on the bar at the right, then drops it there", () => {
    fakeTimers();
    const onDateChange = vi.fn();
    const onEventChange = vi.fn();
    const { container } = render(<App onDateChange={onDateChange} onEventChange={onEventChange} />);
    layOut(container);

    down(eventEl(container, "visit"), at(2, 10 * 60 + 10));
    move(at(4, 10 * 60 + 10));
    // Both bars during the drag, none armed
    expect(barOf(container, "previous")).not.toBeNull();
    expect(barOf(container, "next").getAttribute("data-armed")).toBeNull();

    // The right edge of the body, over Sunday: the bar after, armed
    move({ clientX: 735, clientY: 100 + 2 * 60 + 10 });
    expect(barOf(container, "next").getAttribute("data-armed")).toBe("true");
    expect(barOf(container, "previous").getAttribute("data-armed")).toBeNull();
    expect(barOf(container, "next").textContent).toMatch(/^Next week · Dec 14\s*–\s*20$/);
    wait(DELAY - 1);
    expect(onDateChange).not.toHaveBeenCalled();
    wait(1);
    expect(onDateChange).toHaveBeenCalledTimes(1);
    expect(onDateChange.mock.calls[0][0]).toEqual(new Date(2026, 11, 16));

    // The pointer did not move: over the Sunday of the next week
    expect(columnsOf(container)[0].getAttribute("data-date")).toBe("2026-12-14");
    expect(previewOf(container).closest("[data-date]").getAttribute("data-date")).toBe("2026-12-20");
    move(at(3, 10 * 60 + 10));
    up(at(3, 10 * 60 + 10));

    expect(change(onEventChange)).toEqual({ id: "visit", start: new Date(2026, 11, 17, 10, 0), end: new Date(2026, 11, 17, 11, 0) });
    expect(barOf(container, "next")).toBeNull();
    expect(barOf(container, "previous")).toBeNull();
  });

  it("turns again while the pointer stays on its bar, never once it left it", () => {
    fakeTimers();
    const onDateChange = vi.fn();
    const { container } = render(<App onDateChange={onDateChange} />);
    layOut(container);

    down(eventEl(container, "visit"), at(2, 10 * 60 + 10));
    move({ clientX: 735, clientY: 300 });
    wait(DELAY);
    const fill = barOf(container, "next").querySelector("[data-page-bar-fill]");
    wait(DELAY);
    expect(onDateChange.mock.calls.map(([date]) => date)).toEqual([new Date(2026, 11, 16), new Date(2026, 11, 23)]);
    // The fill starts again at each page
    expect(barOf(container, "next").querySelector("[data-page-bar-fill]")).not.toBe(fill);

    // Left before the delay, back: the delay starts again
    move(at(3, 10 * 60 + 10));
    expect(barOf(container, "next").getAttribute("data-armed")).toBeNull();
    expect(barOf(container, "next").querySelector("[data-page-bar-fill]")).toBeNull();
    wait(5 * DELAY);
    expect(onDateChange).toHaveBeenCalledTimes(2);
    move({ clientX: 735, clientY: 300 });
    wait(DELAY - 100);
    move(at(3, 10 * 60 + 10));
    move({ clientX: 735, clientY: 300 });
    wait(DELAY - 100);
    expect(onDateChange).toHaveBeenCalledTimes(2);
    up(at(3, 10 * 60 + 10));
  });

  it("turns to the previous days from the column of the hours, which takes no drop", () => {
    fakeTimers();
    const onDateChange = vi.fn();
    const onEventChange = vi.fn();
    const { container } = render(<App onDateChange={onDateChange} onEventChange={onEventChange} defaultView="day" />);
    layOut(container);

    down(eventEl(container, "visit"), at(0, 10 * 60 + 10));
    move({ clientX: 20, clientY: 300 });
    expect(barOf(container, "previous").getAttribute("data-armed")).toBe("true");
    expect(barOf(container, "previous").style.width).toBe(`${PAGE_BAR}px`);
    expect(barOf(container, "previous").textContent).toBe("Previous day · Tue, Dec 8");
    wait(DELAY);
    expect(onDateChange.mock.calls[0][0]).toEqual(new Date(2026, 11, 8));
    expect(columnsOf(container)[0].getAttribute("data-date")).toBe("2026-12-08");
    move(at(0, 9 * 60));
    up(at(0, 9 * 60));
    expect(change(onEventChange)).toEqual({ id: "visit", start: new Date(2026, 11, 8, 9, 0), end: new Date(2026, 11, 8, 10, 0) });
  });

  it("names the pages of the three days and month views", () => {
    fakeTimers();
    const { container, rerender } = render(<App defaultView="threeDays" />);
    layOut(container);

    down(eventEl(container, "visit"), at(0, 10 * 60 + 10));
    move({ clientX: 20, clientY: 300 });
    expect(barOf(container, "previous").textContent).toMatch(/^Previous 3 days · Dec 6\s*–\s*8$/);
    expect(barOf(container, "next").textContent).toBe("Next 3 days");
    up({ clientX: 20, clientY: 300 });

    rerender(<App defaultView="threeDays" labels={{ previousDays: "{count} jours précédents" }} />);
    down(eventEl(container, "visit"), at(0, 10 * 60 + 10));
    move({ clientX: 20, clientY: 300 });
    expect(barOf(container, "previous").textContent).toMatch(/^3 jours précédents · /);
    up({ clientX: 20, clientY: 300 });
  });

  it("turns no page for an event stretched, refused or out of its bars, nor without dragPageDelay", () => {
    fakeTimers();
    const onDateChange = vi.fn();
    const { container, rerender } = render(<App onDateChange={onDateChange} onEventMoveRefused={vi.fn()} />);
    layOut(container);

    // Stretched by its bottom edge: it only scrolls
    down(eventEl(container, "visit").querySelector("[data-resize-handle]"), at(2, 10 * 60 + 55));
    move({ clientX: 735, clientY: 300 });
    expect(barOf(container, "next")).toBeNull();
    wait(3 * DELAY);
    up({ clientX: 735, clientY: 300 });

    // An event that does not move
    down(eventEl(container, "repair"), at(1, 10 * 60 + 10));
    move({ clientX: 735, clientY: 300 });
    expect(barOf(container, "next")).toBeNull();
    wait(3 * DELAY);
    up({ clientX: 735, clientY: 300 });

    // Outside of the body, beside the bar
    down(eventEl(container, "visit"), at(2, 10 * 60 + 10));
    move({ clientX: 735, clientY: 50 });
    expect(barOf(container, "next").getAttribute("data-armed")).toBeNull();
    wait(3 * DELAY);
    up({ clientX: 735, clientY: 50 });

    rerender(<App onDateChange={onDateChange} dragPageDelay={0} />);
    down(eventEl(container, "visit"), at(2, 10 * 60 + 10));
    move({ clientX: 735, clientY: 300 });
    expect(barOf(container, "next")).toBeNull();
    wait(3 * DELAY);
    up({ clientX: 735, clientY: 300 });

    expect(onDateChange).not.toHaveBeenCalled();
  });

  it("disarms the bars on Escape: no page turned, nothing moved", () => {
    fakeTimers();
    const onDateChange = vi.fn();
    const onEventChange = vi.fn();
    const { container } = render(<App onDateChange={onDateChange} onEventChange={onEventChange} />);
    layOut(container);

    down(eventEl(container, "visit"), at(2, 10 * 60 + 10));
    move({ clientX: 735, clientY: 300 });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(barOf(container, "next")).toBeNull();
    wait(3 * DELAY);
    up({ clientX: 735, clientY: 300 });
    expect(onDateChange).not.toHaveBeenCalled();
    expect(onEventChange).not.toHaveBeenCalled();
  });

  it("moves an all-day event to the next week by its bar", () => {
    fakeTimers();
    const onDateChange = vi.fn();
    const { container } = render(<App onDateChange={onDateChange} />);
    layOut(container);
    const cells = () => [...container.querySelectorAll("[data-day-cell]")];
    document.elementFromPoint = (x, y) => (y >= 0 && y < 100 && x >= 40 ? cells()[Math.floor((x - 40) / 100)] ?? null : null);

    down(eventEl(container, "leave"), { clientX: 40 + 4 * 100 + 50, clientY: 50 });
    move({ clientX: 735, clientY: 150 });
    expect(barOf(container, "next").getAttribute("data-armed")).toBe("true");
    wait(DELAY);
    expect(onDateChange).toHaveBeenCalledTimes(1);
    up({ clientX: 735, clientY: 150 });
  });
});

describe("EventCalendar - pages turned during a finger's drag", () => {
  it("draws narrower bars under a finger, the one before as wide as the hours", () => {
    fakeTimers();
    const { container } = render(<App />);
    layOut(container);

    down(eventEl(container, "visit"), at(2, 10 * 60 + 10), "touch");
    wait(LONG_PRESS_MS);
    move(at(2, 10 * 60 + 30));
    expect(barOf(container, "next").style.width).toBe(`${PAGE_BAR_TOUCH}px`);
    expect(barOf(container, "previous").style.width).toBe("40px");
    // Sunday, 30 px from the right edge: a drop, not the bar
    move({ clientX: 710, clientY: 300 });
    expect(barOf(container, "next").getAttribute("data-armed")).toBeNull();
    move({ clientX: 735, clientY: 300 });
    expect(barOf(container, "next").getAttribute("data-armed")).toBe("true");
    up({ clientX: 735, clientY: 300 });
  });

  it("keeps the element the finger holds in the page when its day goes, until it lifts", async () => {
    fakeTimers();
    const onDateChange = vi.fn();
    const onEventChange = vi.fn();
    const { container } = render(<App onDateChange={onDateChange} onEventChange={onEventChange} />);
    layOut(container);

    const visit = eventEl(container, "visit");
    down(visit, at(2, 10 * 60 + 10), "touch");
    wait(LONG_PRESS_MS);
    move({ clientX: 735, clientY: 300 });
    wait(DELAY);
    expect(onDateChange).toHaveBeenCalledTimes(1);
    // The mutation observer runs before the next touch
    await act(async () => {
      await Promise.resolve();
    });

    expect(container.contains(visit)).toBe(false);
    expect(visit.isConnected).toBe(true);
    expect(visit.parentElement).toBe(document.body);
    expect(visit.style.visibility).toBe("hidden");
    // Its touches no longer reach the grid: the document stops their scroll
    const touch = new Event("touchmove", { bubbles: true, cancelable: true });
    visit.dispatchEvent(touch);
    expect(touch.defaultPrevented).toBe(true);

    move(at(1, 10 * 60 + 10));
    up(at(1, 10 * 60 + 10));
    expect(change(onEventChange)).toEqual({ id: "visit", start: new Date(2026, 11, 15, 10, 0), end: new Date(2026, 11, 15, 11, 0) });
    expect(visit.isConnected).toBe(false);
    const after = new Event("touchmove", { bubbles: true, cancelable: true });
    document.body.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });
});

describe("EventCalendar - band of the scroll during a drag", () => {
  it("says the grid scrolls, only while it does", () => {
    fakeTimers();
    const { container } = render(<App />);
    layOut(container);
    const body = bodyOf(container);
    let scrollTop = 0;
    Object.defineProperty(body, "scrollTop", { configurable: true, get: () => scrollTop, set: (value) => { scrollTop = Math.min(Math.max(value, 0), 100); } });
    Object.defineProperty(body, "scrollHeight", { configurable: true, value: 700 });
    Object.defineProperty(body, "clientHeight", { configurable: true, value: 600 });

    down(eventEl(container, "visit"), at(2, 10 * 60 + 10));
    move({ clientX: 340, clientY: 690 });
    wait(16);
    expect(container.querySelector("[data-scroll-band]").getAttribute("data-scroll-band")).toBe("down");
    wait(2000);
    // At the bottom of the grid: no more scroll, no more band
    expect(scrollTop).toBe(100);
    expect(container.querySelector("[data-scroll-band]")).toBeNull();
    up({ clientX: 340, clientY: 690 });
  });
});
