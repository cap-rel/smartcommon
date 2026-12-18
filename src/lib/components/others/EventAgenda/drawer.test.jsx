import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { FaCalendarPlus, FaListCheck } from "react-icons/fa6";

import { EventAgenda } from "./index";

// Today is Wednesday 9 December 2026 for every test
const NOW = new Date(2026, 11, 9, 10, 0);

const calendars = [
  { id: "alice", label: "Alice", color: "#ef4444" },
  { id: 7, label: "Bruno", color: "#3b82f6" },
];

const events = [
  { id: "visit", calendarId: "alice", title: "Boiler service", start: "2026-12-09T10:00", end: "2026-12-09T11:00" },
  { id: "repair", calendarId: 7, title: "Copier repair", start: "2026-12-09T14:00", end: "2026-12-09T15:00" },
];

const renderAgenda = (props = {}) => render(
  <EventAgenda id="agenda" locale="en-US" events={events} calendars={calendars} {...props} />
);

const menuOf = (container) => container.querySelector("#agenda-menu");
const drawerOf = () => document.querySelector('[data-component="Panel"]');
const isOpen = () => drawerOf()?.getAttribute("role") === "dialog";
const viewButtonOf = (view) => drawerOf().querySelector(`nav button[data-view="${view}"]`);
const checkboxOf = (calendarId) => drawerOf().querySelector(`input[data-calendar-id="${calendarId}"]`);
const shownEventIds = (container) => [...container.querySelectorAll('[data-component="EventCalendar"] [data-event-id]')]
  .map(el => el.getAttribute("data-event-id"));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("EventAgenda - menu", () => {
  it("opens the menu from the button after the nodes of the app, before the title", () => {
    const { container, getByTestId } = renderAgenda({ leading: <button data-testid="back">Back</button> });
    const bar = container.querySelector('[data-component="Navbar"]');
    const buttons = [...bar.querySelectorAll("button")];
    expect(buttons.indexOf(getByTestId("back"))).toBeLessThan(buttons.indexOf(menuOf(container)));
    expect(buttons.indexOf(menuOf(container))).toBeLessThan(buttons.indexOf(container.querySelector("#agenda-title")));
    expect(menuOf(container).getAttribute("aria-label")).toBe("Open the menu");
    expect(isOpen()).toBe(false);
    fireEvent.click(menuOf(container));
    expect(isOpen()).toBe(true);
  });

  it("lists the views by the names of the calendar, the current one marked; one touched is shown and the menu closes", () => {
    const onViewChange = vi.fn();
    const { container } = renderAgenda({ onViewChange });
    fireEvent.click(menuOf(container));
    expect([...drawerOf().querySelectorAll("nav button")].map(b => b.textContent)).toEqual(["Day", "3 days", "Week", "Month"]);
    expect(viewButtonOf("day").getAttribute("aria-current")).toBe("true");
    fireEvent.click(viewButtonOf("month"));
    expect(onViewChange).toHaveBeenLastCalledWith("month");
    expect(container.querySelector('[data-component="EventCalendar"]').getAttribute("data-view")).toBe("month");
    expect(isOpen()).toBe(false);
  });

  it("takes the names the app gives the calendar", () => {
    const { container } = renderAgenda({
      views: ["day", "month"],
      EventCalendar: { labels: { day: "Jour", month: "Mois", calendars: "Agendas" } },
    });
    fireEvent.click(menuOf(container));
    expect([...drawerOf().querySelectorAll("nav button")].map(b => b.textContent)).toEqual(["Jour", "Mois"]);
    expect(drawerOf().querySelector("legend").textContent).toBe("Agendas");
  });

  it("checks the calendars shown; one unchecked hides its events and the menu stays open", () => {
    const onHiddenCalendarIdsChange = vi.fn();
    const { container } = renderAgenda({ onHiddenCalendarIdsChange });
    expect(shownEventIds(container).sort()).toEqual(["repair", "visit"]);
    fireEvent.click(menuOf(container));
    expect(checkboxOf("alice").checked).toBe(true);
    fireEvent.click(checkboxOf(7));
    expect(onHiddenCalendarIdsChange).toHaveBeenLastCalledWith([7]);
    expect(shownEventIds(container)).toEqual(["visit"]);
    expect(checkboxOf(7).checked).toBe(false);
    expect(isOpen()).toBe(true);
    fireEvent.click(checkboxOf(7));
    expect(onHiddenCalendarIdsChange).toHaveBeenLastCalledWith([]);
    expect(shownEventIds(container).sort()).toEqual(["repair", "visit"]);
  });

  it("has no list of views for a single view, no list of calendars without calendars", () => {
    const { container } = renderAgenda({ views: ["day"], calendars: [] });
    fireEvent.click(menuOf(container));
    expect(drawerOf().querySelector("nav")).toBeNull();
    expect(drawerOf().querySelector("fieldset")).toBeNull();
  });

  it("has no menu with hideDrawer", () => {
    const { container } = renderAgenda({ hideDrawer: true });
    expect(menuOf(container)).toBeNull();
    expect(drawerOf()).toBeNull();
  });
});

describe("EventAgenda - add button", () => {

  it("has no add button when the app creates nothing", () => {
    const { container } = renderAgenda();
    expect(container.querySelector('[aria-label="New"]')).toBeNull();
  });

  it("calls onCreate from the add button", () => {
    const onCreate = vi.fn();
    const { getByLabelText } = renderAgenda({ onCreate });
    fireEvent.click(getByLabelText("New"));
    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  it("offers the choices of the app instead, onCreate not called", () => {
    const onCreate = vi.fn();
    const onEvent = vi.fn();
    const onTask = vi.fn();
    const { getByLabelText } = renderAgenda({
      onCreate,
      createActions: [
        { icon: FaCalendarPlus, label: "Appointment", onClick: onEvent },
        { icon: FaListCheck, label: "Task", onClick: onTask },
      ],
    });
    fireEvent.click(getByLabelText("New"));
    fireEvent.click(getByLabelText("Task"));
    expect(onTask).toHaveBeenCalledTimes(1);
    expect(onEvent).not.toHaveBeenCalled();
    expect(onCreate).not.toHaveBeenCalled();
  });
});
