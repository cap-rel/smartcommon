import { describe, it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, act } from "@testing-library/react";

import { EventCalendar } from "./index";

// Wednesday 9 December 2026
const DATE = "2026-12-09";

const events = [
  { id: "visit", title: "Boiler service", start: "2026-12-09T10:00", end: "2026-12-09T11:00" },
];

const renderCalendar = (props = {}) => render(
  <EventCalendar defaultDate={DATE} defaultView="day" locale="en-US" events={events} swipeable {...props} />
);

const bodyOf = (container) => container.querySelector("[data-swipeable]");

// A finger from (x, 100) to (toX, toY), `ms` milliseconds between press and
// release; the clock of the page stays there until the end of the test
const swipe = (el, x, toX, { toY = 100, ms = 300, pointerType = "touch" } = {}) => {
  const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
  fireEvent.pointerDown(el, { pointerId: 1, pointerType, isPrimary: true, button: 0, clientX: x, clientY: 100 });
  fireEvent.pointerMove(el, { pointerId: 1, pointerType, clientX: (x + toX) / 2, clientY: (100 + toY) / 2 });
  fireEvent.pointerMove(el, { pointerId: 1, pointerType, clientX: toX, clientY: toY });
  clock.mockReturnValue(1000 + ms);
  fireEvent.pointerUp(el, { pointerId: 1, pointerType, clientX: toX, clientY: toY });
};

const shownDay = (container) => container.querySelector("[data-date]")?.getAttribute("data-date");

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("EventCalendar - swipe", () => {
  it("shows the next day for a finger swiped to the left, the previous one to the right", () => {
    const onDateChange = vi.fn();
    const { container } = renderCalendar({ onDateChange });
    swipe(bodyOf(container), 300, 150);
    expect(onDateChange).toHaveBeenLastCalledWith(new Date(2026, 11, 10));
    expect(shownDay(container)).toBe("2026-12-10");
    swipe(bodyOf(container), 100, 250);
    swipe(bodyOf(container), 100, 250);
    expect(shownDay(container)).toBe("2026-12-08");
  });

  it("turns by the days of the view, by a month in the month view", () => {
    const onDateChange = vi.fn();
    const { container, rerender } = renderCalendar({ view: "week", date: DATE, onDateChange });
    swipe(bodyOf(container), 300, 150);
    expect(onDateChange).toHaveBeenLastCalledWith(new Date(2026, 11, 16));
    rerender(<EventCalendar view="month" date={DATE} locale="en-US" events={events} swipeable onDateChange={onDateChange} />);
    swipe(bodyOf(container), 100, 250);
    expect(onDateChange).toHaveBeenLastCalledWith(new Date(2026, 10, 9));
  });

  it("brings the days back from a short and slow swipe, turns them on a flick", () => {
    const onDateChange = vi.fn();
    const { container } = renderCalendar({ onDateChange });
    swipe(bodyOf(container), 300, 270, { ms: 600 });
    expect(onDateChange).not.toHaveBeenCalled();
    expect(bodyOf(container).style.transform).toBe("");
    swipe(bodyOf(container), 300, 270, { ms: 40 });
    expect(onDateChange).toHaveBeenCalledTimes(1);
  });

  it("lets the days follow the finger, and gives them back their place", () => {
    const { container } = renderCalendar();
    const body = bodyOf(container);
    fireEvent.pointerDown(body, { pointerId: 1, pointerType: "touch", isPrimary: true, button: 0, clientX: 300, clientY: 100 });
    fireEvent.pointerMove(body, { pointerId: 1, pointerType: "touch", clientX: 240, clientY: 104 });
    expect(body.style.transform).toBe("translateX(-60px)");
    fireEvent.pointerCancel(body, { pointerId: 1, pointerType: "touch" });
    expect(body.style.transform).toBe("");
    expect(shownDay(container)).toBe("2026-12-09");
  });

  it("leaves a vertical gesture to the scroll", () => {
    const onDateChange = vi.fn();
    const { container } = renderCalendar({ onDateChange });
    swipe(bodyOf(container), 300, 260, { toY: 300 });
    expect(onDateChange).not.toHaveBeenCalled();
    expect(bodyOf(container).style.transform).toBe("");
  });

  it("ignores a mouse, and a calendar that is not swipeable", () => {
    const onDateChange = vi.fn();
    const { container } = renderCalendar({ onDateChange });
    swipe(bodyOf(container), 300, 100, { pointerType: "mouse" });
    expect(onDateChange).not.toHaveBeenCalled();

    const { container: still } = renderCalendar({ swipeable: false, onDateChange });
    expect(bodyOf(still)).toBeNull();
    const body = still.querySelector("[data-component='EventCalendar'] .overflow-y-auto");
    expect(body.className).not.toContain("touch-pan-y");
    swipe(body, 300, 100);
    expect(onDateChange).not.toHaveBeenCalled();
  });

  it("lets the browser scroll up and down only, the pinch kept", () => {
    const { container } = renderCalendar();
    expect(bodyOf(container).className).toContain("touch-pan-y");
    expect(bodyOf(container).className).toContain("touch-pinch-zoom");
  });

  it("does not touch what is under the finger after a swipe, and does after a tap", () => {
    const onEventClick = vi.fn();
    const { container } = renderCalendar({ onEventClick });
    const visit = container.querySelector('[data-event-id="visit"]');
    // Not far enough: the day stays, the event under the finger too
    swipe(visit, 300, 270, { ms: 600 });
    fireEvent.click(visit);
    expect(onEventClick).not.toHaveBeenCalled();
    fireEvent.pointerDown(visit, { pointerId: 2, pointerType: "touch", isPrimary: true, button: 0, clientX: 300, clientY: 100 });
    fireEvent.pointerUp(visit, { pointerId: 2, pointerType: "touch", clientX: 300, clientY: 100 });
    fireEvent.click(visit);
    expect(onEventClick).toHaveBeenCalledTimes(1);
  });

  it("never swipes an event held for a drag", () => {
    vi.useFakeTimers();
    const onDateChange = vi.fn();
    const { container } = renderCalendar({ onDateChange, editable: true, onEventChange: vi.fn() });
    const visit = container.querySelector('[data-event-id="visit"]');
    fireEvent.pointerDown(visit, { pointerId: 1, pointerType: "touch", isPrimary: true, button: 0, clientX: 300, clientY: 100 });
    act(() => vi.advanceTimersByTime(600));
    fireEvent.pointerMove(visit, { pointerId: 1, pointerType: "touch", clientX: 150, clientY: 100 });
    fireEvent.pointerUp(visit, { pointerId: 1, pointerType: "touch", clientX: 150, clientY: 100 });
    expect(onDateChange).not.toHaveBeenCalled();
    expect(bodyOf(container).style.transform).toBe("");
  });
});
