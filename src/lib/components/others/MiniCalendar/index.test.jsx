import { describe, it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, screen } from "@testing-library/react";

import { MiniCalendar } from "./index";

// Wednesday 9 December 2026: Monday first, the month shows Monday 30
// November to Sunday 3 January
const DATE = "2026-12-09";

const renderMini = (props = {}) => render(<MiniCalendar defaultDate={DATE} locale="en-US" {...props} />);

const dayOf = (container, date) => container.querySelector(`button[data-date="${date}"]`);
const shownDays = (container) => [...container.querySelectorAll("button[data-date]")].map(el => el.getAttribute("data-date"));
const titleOf = (container) => container.querySelector('[aria-live="polite"]').textContent;

const swipe = (el, x, toX, pointerType = "touch") => {
  vi.spyOn(performance, "now").mockReturnValue(1000);
  fireEvent.pointerDown(el, { pointerId: 1, pointerType, isPrimary: true, button: 0, clientX: x, clientY: 50 });
  fireEvent.pointerMove(el, { pointerId: 1, pointerType, clientX: (x + toX) / 2, clientY: 50 });
  fireEvent.pointerMove(el, { pointerId: 1, pointerType, clientX: toX, clientY: 50 });
  fireEvent.pointerUp(el, { pointerId: 1, pointerType, clientX: toX, clientY: 50 });
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("MiniCalendar - days", () => {
  it("shows the whole weeks of the month of its day, Monday first, the other months' days marked", () => {
    const { container } = renderMini();
    const days = shownDays(container);
    expect(days).toHaveLength(35);
    expect(days[0]).toBe("2026-11-30");
    expect(days[34]).toBe("2027-01-03");
    expect(titleOf(container)).toBe("December 2026");
    expect(dayOf(container, "2026-11-30").getAttribute("data-outside-month")).toBe("true");
    expect(dayOf(container, "2026-12-01").getAttribute("data-outside-month")).toBe("false");
  });

  it("starts the weeks on weekStartsOn", () => {
    const { container } = renderMini({ weekStartsOn: 0 });
    expect(shownDays(container)[0]).toBe("2026-11-29");
  });

  it("marks today and the chosen day", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 14, 9, 0));
    const { container } = renderMini();
    expect(dayOf(container, "2026-12-14").getAttribute("aria-current")).toBe("date");
    expect(dayOf(container, "2026-12-09").getAttribute("aria-current")).toBeNull();
    expect(dayOf(container, "2026-12-09").getAttribute("aria-pressed")).toBe("true");
    expect(dayOf(container, "2026-12-14").getAttribute("aria-pressed")).toBe("false");
  });

  it("dots the marked days, said to screen readers, whatever their hour or form", () => {
    const { container } = renderMini({
      markedDates: ["2026-12-10", new Date(2026, 11, 12, 15, 30), "2026-12-12T08:00", "not a date", null],
      labels: { marked: "with appointments" },
    });
    expect([...container.querySelectorAll("[data-marked]")].map(el => el.getAttribute("data-date"))).toEqual(["2026-12-10", "2026-12-12"]);
    expect(dayOf(container, "2026-12-10").getAttribute("aria-label")).toBe("Thursday, December 10, 2026, with appointments");
    expect(dayOf(container, "2026-12-11").getAttribute("aria-label")).toBe("Friday, December 11, 2026");
  });

  it("tints the days of the range, its end excluded", () => {
    const { container } = renderMini({ range: { start: new Date(2026, 11, 7), end: new Date(2026, 11, 14) } });
    expect([...container.querySelectorAll("[data-in-range]")].map(el => el.getAttribute("data-date")))
      .toEqual(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
  });

  it("hands a touched day back, and chooses it when uncontrolled", () => {
    const onDateChange = vi.fn();
    const { container } = renderMini({ onDateChange });
    fireEvent.click(dayOf(container, "2026-12-17"));
    expect(onDateChange).toHaveBeenCalledWith(new Date(2026, 11, 17), expect.anything());
    expect(dayOf(container, "2026-12-17").getAttribute("aria-pressed")).toBe("true");
  });

  it("keeps a controlled day until the app changes it", () => {
    const onDateChange = vi.fn();
    const { container } = renderMini({ date: DATE, onDateChange });
    fireEvent.click(dayOf(container, "2026-12-17"));
    expect(onDateChange).toHaveBeenCalledTimes(1);
    expect(dayOf(container, "2026-12-09").getAttribute("aria-pressed")).toBe("true");
  });
});

describe("MiniCalendar - months", () => {
  it("shows the other months by its arrows, the chosen day kept", () => {
    const onMonthChange = vi.fn();
    const onDateChange = vi.fn();
    const { container } = renderMini({ onMonthChange, onDateChange });
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(onMonthChange).toHaveBeenLastCalledWith(new Date(2027, 0, 1));
    expect(titleOf(container)).toBe("January 2027");
    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    expect(titleOf(container)).toBe("November 2026");
    expect(onDateChange).not.toHaveBeenCalled();
    expect(dayOf(container, "2026-12-09")?.getAttribute("aria-pressed")).toBeUndefined();
  });

  it("has no arrows with hideArrows", () => {
    renderMini({ hideArrows: true });
    expect(screen.queryByRole("button", { name: "Next month" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Previous month" })).toBeNull();
  });

  it("follows its chosen day to another month", () => {
    const { container, rerender } = renderMini({ date: DATE });
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(titleOf(container)).toBe("January 2027");
    rerender(<MiniCalendar date="2026-12-20" locale="en-US" />);
    expect(titleOf(container)).toBe("January 2027");
    rerender(<MiniCalendar date="2027-02-03" locale="en-US" />);
    expect(titleOf(container)).toBe("February 2027");
  });

  it("keeps a controlled month, whatever its chosen day", () => {
    const { container: february, unmount } = renderMini({ month: "2027-02-15" });
    expect(titleOf(february)).toBe("February 2027");
    expect(shownDays(february)[0]).toBe("2027-02-01");
    unmount();

    const onMonthChange = vi.fn();
    const { container } = renderMini({ month: "2026-12-01", onMonthChange });
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(onMonthChange).toHaveBeenCalledWith(new Date(2027, 0, 1));
    expect(titleOf(container)).toBe("December 2026");
  });

  it("shows the next month for a finger swiped to the left, the previous one to the right", () => {
    const onMonthChange = vi.fn();
    const { container } = renderMini({ swipeable: true, onMonthChange });
    const days = container.querySelector("[data-swipeable]");
    expect(days.className).toContain("touch-pan-y");
    swipe(days, 250, 100);
    expect(onMonthChange).toHaveBeenLastCalledWith(new Date(2027, 0, 1));
    swipe(days, 100, 250);
    swipe(days, 100, 250);
    expect(titleOf(container)).toBe("November 2026");
  });

  it("ignores a mouse, and a finger when not swipeable", () => {
    const onMonthChange = vi.fn();
    const { container } = renderMini({ swipeable: true, onMonthChange });
    swipe(container.querySelector("[data-swipeable]"), 250, 100, "mouse");
    expect(onMonthChange).not.toHaveBeenCalled();
    const { container: still } = renderMini({ onMonthChange });
    expect(still.querySelector("[data-swipeable]")).toBeNull();
    swipe(still.querySelector("button[data-date]").parentElement, 250, 100);
    expect(onMonthChange).not.toHaveBeenCalled();
  });
});
