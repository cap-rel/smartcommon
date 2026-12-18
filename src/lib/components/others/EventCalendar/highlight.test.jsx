import { afterEach, describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";

import { EventCalendar } from "./index";

// Monday 14 December 2026
const DATE = "2026-12-14";
// Lifted by a shadow; the others recede behind it, under a veil of the
// background
const LIFTED = "shadow-lg";
const RECEDED = "after:bg-soft-bg/60";

const calendars = [{ id: "alice", label: "Alice", color: "var(--color-secondary)" }];
const eventsOf = (highlightedId) => [
  { id: "visit", calendarId: "alice", title: "Visit", start: "2026-12-14T17:00", end: "2026-12-14T18:00" },
  { id: "call", calendarId: "alice", title: "Call", start: "2026-12-14T09:00", end: "2026-12-14T09:30" },
  { id: "leave", calendarId: "alice", title: "Leave", allDay: true, start: "2026-12-15" },
].map((event) => (event.id === highlightedId ? { ...event, highlighted: true } : event));

const renderCalendar = (props = {}) => render(
  <EventCalendar
    defaultDate={DATE}
    locale="en-US"
    calendars={calendars}
    events={eventsOf("visit")}
    onEventClick={() => {}}
    bodyProps={{ "data-testid": "body" }}
    hideToolbar
    {...props}
  />
);

const eventOf = (container, id) => container.querySelector(`[data-event-id='${id}']`);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("EventCalendar - highlighted event", () => {
  it("lifts the highlighted event of the time grid and says it is the current one", () => {
    const { container } = renderCalendar({ view: "week" });
    const visit = eventOf(container, "visit");
    expect(visit.getAttribute("data-highlighted")).toBe("true");
    expect(visit.getAttribute("aria-current")).toBe("true");
    expect(visit.className).toContain(LIFTED);
    expect(visit.className).not.toContain(RECEDED);

    const call = eventOf(container, "call");
    expect(call.hasAttribute("data-highlighted")).toBe(false);
    expect(call.hasAttribute("aria-current")).toBe(false);
    expect(call.className).not.toContain(LIFTED);
    expect(call.className).toContain(RECEDED);
  });

  // Not see-through: the lines of the grid would cross their text, like the
  // line through a done event
  it("keeps the receding events opaque", () => {
    const { container } = renderCalendar({ view: "week" });
    expect(eventOf(container, "call").className).not.toMatch(/\bopacity-/);
  });

  it("leaves the other events as they are when no highlighted event shows", () => {
    const none = renderCalendar({ view: "week", events: eventsOf(null) });
    expect(eventOf(none.container, "call").className).not.toContain(RECEDED);
    none.unmount();

    // Highlighted, but on a day the calendar does not show
    const elsewhere = renderCalendar({ view: "day", events: eventsOf("leave") });
    expect(eventOf(elsewhere.container, "leave")).toBeNull();
    expect(eventOf(elsewhere.container, "call").className).not.toContain(RECEDED);
  });

  it("lets a done event recede without its own fading, and keeps a done highlighted one faded", () => {
    const events = eventsOf("visit").map((event) => ({ ...event, done: true }));
    const { container } = renderCalendar({ view: "week", events });
    const call = eventOf(container, "call").className;
    expect(call).toContain(RECEDED);
    expect(call).not.toContain("opacity-60");
    const visit = eventOf(container, "visit").className;
    expect(visit).toContain("opacity-60");
    expect(visit).not.toContain(RECEDED);
  });

  it("lifts it in the all-day row, the month and the list, the others receding", () => {
    const allDay = renderCalendar({ view: "week", events: eventsOf("leave") });
    expect(eventOf(allDay.container, "leave").className).toContain(LIFTED);
    expect(eventOf(allDay.container, "call").className).toContain(RECEDED);
    allDay.unmount();

    const month = renderCalendar({ view: "month" });
    expect(eventOf(month.container, "visit").getAttribute("data-highlighted")).toBe("true");
    expect(eventOf(month.container, "visit").className).toContain(LIFTED);
    expect(eventOf(month.container, "call").className).not.toContain(LIFTED);
    expect(eventOf(month.container, "call").className).toContain(RECEDED);
    month.unmount();

    const list = renderCalendar({ view: "list", views: ["week", "list"] });
    expect(eventOf(list.container, "visit").getAttribute("aria-current")).toBe("true");
    expect(eventOf(list.container, "visit").className).toContain(LIFTED);
    expect(eventOf(list.container, "call").className).toContain(RECEDED);
  });

  it("never hides it behind the \"+N\" of a month day", () => {
    const busyDay = [8, 9, 10, 11, 12].map((hour) => ({
      id: `meeting-${hour}`,
      calendarId: "alice",
      title: `Meeting ${hour}`,
      start: `2026-12-14T${String(hour).padStart(2, "0")}:00`,
      highlighted: hour === 12,
    }));
    const { container } = renderCalendar({ view: "month", events: busyDay, monthEventRows: 3 });
    expect(eventOf(container, "meeting-8")).not.toBeNull();
    expect(eventOf(container, "meeting-12")?.getAttribute("data-highlighted")).toBe("true");
    expect(eventOf(container, "meeting-9")).toBeNull();
    const more = container.querySelector("[data-more]");
    expect(more.getAttribute("data-more")).toBe("3");
    expect(more.hasAttribute("data-highlighted")).toBe(false);
  });

  it("lifts the \"+N\" of a day that has no line for it", () => {
    const { container } = renderCalendar({ view: "month", monthEventRows: 1 });
    const more = container.querySelector("[data-date='2026-12-14'] [data-more]");
    expect(more.getAttribute("data-more")).toBe("2");
    expect(more.getAttribute("data-highlighted")).toBe("true");
    expect(more.className).toContain(LIFTED);
  });
});

describe("EventCalendar - highlighted event scrolled into view", () => {
  // The body shows 300px; the highlighted event is 600px down its grid
  // (17:00), 48px high, unless `at` says where
  const layOut = (at = { top: 600, height: 48 }) => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () {
      if (this.getAttribute("data-testid") === "body") {
        return { top: 0, bottom: 300, height: 300, left: 0, right: 400, width: 400 };
      }
      if (this.getAttribute("data-highlighted") === "true") {
        const top = at.top - (document.querySelector("[data-testid='body']")?.scrollTop ?? 0);
        return { top, bottom: top + at.height, height: at.height, left: 0, right: 50, width: 50 };
      }
      return { top: 0, bottom: 0, height: 0, left: 0, right: 0, width: 0 };
    });
  };
  const bodyOf = (container) => container.querySelector("[data-testid='body']");

  it("brings it into the middle of the body", () => {
    layOut();
    const { container } = renderCalendar({ view: "week" });
    // 600 - (300 - 48) / 2
    expect(bodyOf(container).scrollTop).toBe(474);
  });

  it("does not scroll when it is already seen", () => {
    layOut({ top: 100, height: 48 });
    const { container } = renderCalendar({ view: "week" });
    expect(bodyOf(container).scrollTop).toBe(0);
  });

  it("does not scroll for an event of the all-day row, always seen", () => {
    layOut();
    const { container } = renderCalendar({ view: "week", events: eventsOf("leave") });
    expect(bodyOf(container).scrollTop).toBe(0);
  });

  it("scrolls once: not when the app gives its events anew, again when its days show again", () => {
    layOut();
    const { container, rerender } = renderCalendar({ view: "week", date: DATE });
    const body = bodyOf(container);
    expect(body.scrollTop).toBe(474);

    // The user scrolls away, the app reads its data again
    body.scrollTop = 0;
    rerender(
      <EventCalendar date={DATE} view="week" locale="en-US" calendars={calendars} events={eventsOf("visit")}
        onEventClick={() => {}} bodyProps={{ "data-testid": "body" }} hideToolbar />
    );
    expect(body.scrollTop).toBe(0);

    // Next week: not there; back to its week: brought into view again
    rerender(
      <EventCalendar date="2026-12-21" view="week" locale="en-US" calendars={calendars} events={eventsOf("visit")}
        onEventClick={() => {}} bodyProps={{ "data-testid": "body" }} hideToolbar />
    );
    expect(eventOf(container, "visit")).toBeNull();
    expect(body.scrollTop).toBe(0);
    rerender(
      <EventCalendar date={DATE} view="week" locale="en-US" calendars={calendars} events={eventsOf("visit")}
        onEventClick={() => {}} bodyProps={{ "data-testid": "body" }} hideToolbar />
    );
    expect(body.scrollTop).toBe(474);
  });

  it("scrolls when its events arrive after the calendar", () => {
    layOut();
    const { container, rerender } = renderCalendar({ view: "week", date: DATE, events: [] });
    const body = bodyOf(container);
    expect(body.scrollTop).toBe(0);
    rerender(
      <EventCalendar date={DATE} view="week" locale="en-US" calendars={calendars} events={eventsOf("visit")}
        onEventClick={() => {}} bodyProps={{ "data-testid": "body" }} hideToolbar />
    );
    expect(body.scrollTop).toBe(474);
  });
});
