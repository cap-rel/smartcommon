import { useEffect, useState } from "react";
import { FaChevronLeft, FaChevronRight } from "react-icons/fa6";
import { isFunction, isNil, isString } from "lodash";

import { applyFunctionIfNotNil, datetimeFormat, ISOFormat } from "lib/utils";
import { useVariantMerger } from "lib/hooks";
import { Button } from "lib/components";

import { propTypes, defaultProps, DEFAULT_LABELS, VIEWS } from "./props";
import {
  VIEW_DAYS,
  addDays,
  allDayEventsOf,
  atMinute,
  getVisibleDays,
  isSameDay,
  layoutDayEvents,
  minutesOfDay,
  normalizeEvents,
  startOfDay,
  toDate,
} from "./layout";

// Colour of an event whose calendar gives none.
const DEFAULT_COLOR = "var(--color-primary)";

// Background of an event: its calendar colour mixed into the page background.
// The text stays text-strong-text, so it keeps the theme contrast in light and
// dark mode whatever colour the app picked (a white text on a light colour
// would not). Tailwind 4 draws its own `/50` opacity modifiers with color-mix.
const tint = (color) => `color-mix(in srgb, ${color} 22%, var(--color-soft-bg))`;

const TIME = { hour: "numeric", minute: "2-digit" };
const DAY_TITLE = { weekday: "short", day: "numeric", month: "long", year: "numeric" };
const MONTH_TITLE = { month: "long", year: "numeric" };
const SLOT_LABEL = { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" };
const DAY_LABEL = { weekday: "long", day: "numeric", month: "long" };

const GUTTER_CLASS_NAME = "w-14 shrink-0";

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

// Read when the button is touched, not at render: the page may stay open
// past midnight.
const today = () => startOfDay(new Date());

/**
 * Time grid of events, Google Calendar style: day, 3 days or week, one colour
 * per calendar, a checkable list of calendars, read-only "busy" blocks.
 *
 * Display only: the events come in through props, and every touch is handed
 * back through a callback (onEventClick, onSlotClick, onRangeChange to load
 * the shown days). See docs/event-calendar.md.
 */
export const EventCalendar = (props) => {
  const { variantProps, mergeProps } = useVariantMerger("EventCalendar", props);

  const {
    id = "event-calendar",
    events = [],
    calendars = [],
    view: viewProp,
    defaultView = "week",
    views = VIEWS,
    date: dateProp,
    defaultDate,
    hiddenCalendarIds: hiddenProp,
    defaultHiddenCalendarIds = [],
    startHour = 7,
    endHour = 20,
    step = 30,
    hourHeight = 48,
    weekStartsOn = 1,
    locale = "default",
    onEventClick,
    onSlotClick,
    onViewChange,
    onDateChange,
    onRangeChange,
    onHiddenCalendarIdsChange,
    labels,
  } = variantProps;

  const mergedLabels = { ...DEFAULT_LABELS, ...(labels ?? {}) };

  // View, date and hidden calendars are each controlled when their prop is
  // given, else kept here (same rule as DesktopSidebar's `collapsed`).
  const [ownView, setOwnView] = useState(defaultView);
  const [ownDate, setOwnDate] = useState(() => toDate(defaultDate) ?? new Date());
  const [ownHidden, setOwnHidden] = useState(defaultHiddenCalendarIds ?? []);

  // Moves the current-time line and the "today" mark. One tick a minute is
  // the resolution of the line anyway.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  const requestedView = viewProp === undefined ? ownView : viewProp;
  const view = VIEWS.includes(requestedView) ? requestedView : "week";
  const anchor = startOfDay((dateProp === undefined ? ownDate : toDate(dateProp)) ?? now);
  const hidden = (hiddenProp === undefined ? ownHidden : hiddenProp) ?? [];
  const calendarList = (calendars ?? []).filter((calendar) => !isNil(calendar?.id));
  const viewChoices = (views ?? []).filter((choice) => VIEWS.includes(choice));

  // A grid of at least one slot, inside the day, whatever the props say.
  const slotMinutes = step > 0 ? step : 30;
  const firstMinute = clamp(Math.floor(startHour) || 0, 0, 23) * 60;
  const lastMinute = Math.max(clamp(Math.ceil(endHour) || 24, 1, 24) * 60, firstMinute + slotMinutes);
  const totalMinutes = lastMinute - firstMinute;
  const grid = { firstMinute, lastMinute, step: slotMinutes };

  const days = getVisibleDays(view, anchor, weekStartsOn);
  const rangeStart = days[0];
  const rangeEnd = addDays(days[days.length - 1], 1);

  // Keyed on the shown days, not on the Date objects rebuilt at each render:
  // the app loads its data here and must not be called again for nothing.
  const rangeKey = `${view}|${ISOFormat(rangeStart, "date")}`;
  useEffect(() => {
    applyFunctionIfNotNil(onRangeChange, { start: rangeStart, end: rangeEnd, view });
  }, [rangeKey]);

  const items = normalizeEvents(events, slotMinutes)
    .filter((item) => !hidden.includes(item.event?.calendarId));

  const colorOf = (calendarId) => calendarList.find((calendar) => calendar.id === calendarId)?.color ?? DEFAULT_COLOR;

  // Intl throws on a malformed locale: fall back on the browser's one rather
  // than break the whole page.
  const format = (date, options) => {
    try {
      return datetimeFormat(date, options, locale);
    } catch {
      return datetimeFormat(date, options);
    }
  };

  const firstMonth = format(rangeStart, MONTH_TITLE);
  const lastMonth = format(days[days.length - 1], MONTH_TITLE);
  const title = view === "day"
    ? format(anchor, DAY_TITLE)
    : (firstMonth === lastMonth ? firstMonth : `${firstMonth} - ${lastMonth}`);

  const changeView = (nextView) => {
    if (viewProp === undefined) {
      setOwnView(nextView);
    }
    applyFunctionIfNotNil(onViewChange, nextView);
  };

  const changeDate = (nextDate) => {
    if (dateProp === undefined) {
      setOwnDate(nextDate);
    }
    applyFunctionIfNotNil(onDateChange, nextDate);
  };

  const toggleCalendar = (calendarId) => {
    const nextHidden = hidden.includes(calendarId)
      ? hidden.filter((hiddenId) => hiddenId !== calendarId)
      : [...hidden, calendarId];
    if (hiddenProp === undefined) {
      setOwnHidden(nextHidden);
    }
    applyFunctionIfNotNil(onHiddenCalendarIdsChange, nextHidden);
  };

  const slotClickable = isFunction(onSlotClick);
  const nowMinute = minutesOfDay(now);
  const nowShown = nowMinute >= firstMinute && nowMinute < lastMinute;

  const hourMarks = [];
  for (let minute = Math.ceil(firstMinute / 60) * 60; minute < lastMinute; minute += 60) {
    hourMarks.push(minute);
  }

  const slotStarts = [];
  for (let minute = firstMinute; minute < lastMinute; minute += slotMinutes) {
    slotStarts.push(minute);
  }

  const toolbarButton = (key, defaults, onClick) => (
    <Button { ...mergeProps(key, p => ({
      size: "sm",
      ...defaults,
      ...p,
      onClick: e => {
        onClick();
        applyFunctionIfNotNil(p.onClick, e);
      },
      buttonProps: {
        ...defaults.buttonProps,
        ...p.buttonProps,
        className: `px-app-xs py-app-xs rounded-app-md bg-transparent text-strong-text not-disabled:hover:bg-medium-bg ${defaults.buttonProps?.className ?? ""}`,
      },
    }))} />
  );

  const renderEvent = (item, placement) => {
    const { event, start, end, allDay } = item;
    const busy = !!event.busy;
    const clickable = !busy && isFunction(onEventClick);
    const color = colorOf(event.calendarId);
    const Tag = clickable ? "button" : "div";
    const time = allDay ? null : `${format(start, TIME)} - ${format(end, TIME)}`;
    const position = placement
      ? { top: `${placement.top}%`, height: `${placement.height}%`, left: `${placement.left}%`, width: `${placement.width}%` }
      : {};

    return (
      <Tag key={event.id} { ...mergeProps("event", p => ({
        ...p,
        type: clickable ? "button" : undefined,
        title: isString(event.title) ? event.title : undefined,
        "data-event-id": event.id,
        "data-calendar-id": event.calendarId,
        "data-busy": busy ? "true" : "false",
        "data-all-day": allDay ? "true" : "false",
        "aria-disabled": busy ? "true" : undefined,
        onClick: e => {
          if (clickable) {
            onEventClick(event, e);
          }
          applyFunctionIfNotNil(p.onClick, e);
        },
        style: busy ? position : { ...position, backgroundColor: tint(color), borderColor: color },
        className: `${placement ? "absolute" : "relative"} pointer-events-auto flex min-w-0 flex-col overflow-hidden
          rounded-app-md border-l-4 px-app-xxs text-left text-app-xs leading-tight
          ${busy ? "border-soft-text bg-strong-bg text-medium-text" : "text-strong-text"}
          ${clickable ? "cursor-pointer active:brightness-soft" : "cursor-default"}`,
      }))}>
        <span className="truncate font-app-semibold">{event.title ?? (busy ? mergedLabels.busy : "")}</span>
        {time && <span className="truncate">{time}</span>}
      </Tag>
    );
  };

  return (
    <div { ...mergeProps("container", p => ({
      ...p,
      id,
      "data-component": "EventCalendar",
      "data-view": view,
      className: "flex h-full min-h-0 flex-col bg-soft-bg text-strong-text",
    }))}>

      <div { ...mergeProps("toolbar", p => ({
        ...p,
        className: "flex flex-wrap items-center gap-app-xs p-app-xs",
      }))}>
        <div className="flex items-center gap-app-xxs">
          {toolbarButton("PreviousButton", {
            id: `${id}-previous`,
            icon: FaChevronLeft,
            buttonProps: { "aria-label": mergedLabels.previous },
          }, () => changeDate(addDays(anchor, -VIEW_DAYS[view])))}
          {toolbarButton("TodayButton", {
            id: `${id}-today`,
            label: mergedLabels.today,
            buttonProps: { className: "border border-border px-app-sm" },
          }, () => changeDate(today()))}
          {toolbarButton("NextButton", {
            id: `${id}-next`,
            icon: FaChevronRight,
            buttonProps: { "aria-label": mergedLabels.next },
          }, () => changeDate(addDays(anchor, VIEW_DAYS[view])))}
        </div>

        <div { ...mergeProps("title", p => ({
          ...p,
          title,
          "aria-live": "polite",
          className: "min-w-0 grow truncate text-app-base font-app-semibold",
        }))}>
          {title}
        </div>

        {viewChoices.length > 1 &&
          <div { ...mergeProps("viewSwitch", p => ({
            ...p,
            role: "group",
            className: "flex gap-app-xxs rounded-app-md bg-medium-bg p-app-xxs",
          }))}>
            {viewChoices.map(choice =>
              <Button key={choice} { ...mergeProps("ViewButton", p => ({
                id: `${id}-view-${choice}`,
                label: mergedLabels[choice],
                size: "sm",
                ...p,
                onClick: e => {
                  changeView(choice);
                  applyFunctionIfNotNil(p.onClick, e);
                },
                buttonProps: {
                  ...p.buttonProps,
                  "aria-pressed": choice === view,
                  "data-view": choice,
                  className: `px-app-sm py-app-xxs rounded-app-md font-app-medium
                    ${choice === view ? "bg-soft-bg text-strong-text shadow-sm" : "bg-transparent text-soft-text"}`,
                },
              }))} />
            )}
          </div>
        }
      </div>

      {calendarList.length > 0 &&
        <div { ...mergeProps("calendarList", p => ({
          ...p,
          role: "group",
          "aria-label": mergedLabels.calendars,
          className: "flex gap-app-xs overflow-x-auto px-app-xs pb-app-xs",
        }))}>
          {calendarList.map(calendar => {
            const checked = !hidden.includes(calendar.id);
            return (
              <label key={calendar.id} { ...mergeProps("calendarItem", p => ({
                ...p,
                "data-calendar-id": calendar.id,
                className: `flex shrink-0 cursor-pointer select-none items-center gap-app-xs rounded-app-xl border border-border
                  px-app-sm py-app-xxs text-app-sm ${checked ? "text-strong-text" : "text-soft-text"}`,
              }))}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleCalendar(calendar.id)}
                  style={{ accentColor: calendar.color ?? DEFAULT_COLOR }}
                  className="size-4 cursor-pointer"
                />
                <span className="whitespace-nowrap">{calendar.label ?? calendar.id}</span>
              </label>
            );
          })}
        </div>
      }

      <div { ...mergeProps("body", p => ({
        ...p,
        className: "relative min-h-0 flex-1 overflow-y-auto",
      }))}>

        <div { ...mergeProps("header", p => ({
          ...p,
          className: "sticky top-0 z-20 flex flex-col border-b border-border bg-soft-bg",
        }))}>
          <div className="flex">
            <div className={GUTTER_CLASS_NAME} />
            {days.map(day => {
              const isToday = isSameDay(day, now);
              return (
                <div key={day.getTime()} { ...mergeProps("dayHeader", p => ({
                  ...p,
                  "data-date": ISOFormat(day, "date"),
                  "aria-current": isToday ? "date" : undefined,
                  "aria-label": format(day, DAY_LABEL),
                  className: "flex min-w-0 flex-1 flex-col items-center py-app-xxs",
                }))}>
                  <span className="text-app-xs uppercase text-soft-text">{format(day, { weekday: "short" })}</span>
                  <span className={`flex size-8 items-center justify-center rounded-full text-app-md
                    ${isToday ? "bg-primary font-app-semibold text-white" : ""}`}>
                    {day.getDate()}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="flex">
            <div className={`${GUTTER_CLASS_NAME} flex items-center justify-end pr-app-xxs text-right text-app-xxs leading-tight text-soft-text`}>
              {mergedLabels.allDay}
            </div>
            {days.map(day =>
              <div key={day.getTime()} { ...mergeProps("allDayCell", p => ({
                ...p,
                "data-date": ISOFormat(day, "date"),
                className: "relative flex min-h-8 min-w-0 flex-1 flex-col gap-app-xxs border-l border-border p-app-xxs",
              }))}>
                {slotClickable &&
                  <button
                    type="button"
                    aria-label={`${mergedLabels.allDay}, ${format(day, DAY_LABEL)}`}
                    onClick={e => onSlotClick({ start: day, end: addDays(day, 1), allDay: true }, e)}
                    className="absolute inset-0 cursor-pointer hover:bg-medium-bg"
                  />
                }
                {allDayEventsOf(items, day).map(item => renderEvent(item))}
              </div>
            )}
          </div>
        </div>

        <div className="flex" style={{ height: (totalMinutes / 60) * hourHeight }}>
          <div { ...mergeProps("gutter", p => ({
            ...p,
            className: `${GUTTER_CLASS_NAME} relative`,
          }))}>
            {hourMarks.map(minute =>
              <span
                key={minute}
                style={{ top: `${((minute - firstMinute) / totalMinutes) * 100}%` }}
                className="absolute right-app-xxs pt-app-xxs text-app-xxs leading-none text-soft-text"
              >
                {format(atMinute(now, minute), TIME)}
              </span>
            )}
          </div>

          {days.map(day =>
            <div key={day.getTime()} { ...mergeProps("dayColumn", p => ({
              ...p,
              "data-date": ISOFormat(day, "date"),
              className: "relative flex min-w-0 flex-1 flex-col border-l border-border",
            }))}>
              {slotStarts.map(minute => {
                const endMinute = Math.min(minute + slotMinutes, lastMinute);
                const start = atMinute(day, minute);
                const end = atMinute(day, endMinute);
                const Tag = slotClickable ? "button" : "div";
                return (
                  <Tag key={minute} { ...mergeProps("slot", p => ({
                    ...p,
                    type: slotClickable ? "button" : undefined,
                    "data-start": ISOFormat(start),
                    "aria-label": slotClickable ? format(start, SLOT_LABEL) : undefined,
                    onClick: e => {
                      if (slotClickable) {
                        onSlotClick({ start, end, allDay: false }, e);
                      }
                      applyFunctionIfNotNil(p.onClick, e);
                    },
                    style: { height: ((endMinute - minute) / 60) * hourHeight },
                    className: `block w-full shrink-0 border-t
                      ${minute % 60 === 0 ? "border-border" : "border-dashed border-border/50"}
                      ${slotClickable ? "cursor-pointer hover:bg-medium-bg active:bg-strong-bg" : ""}`,
                  }))} />
                );
              })}

              {/* Events leave a strip on the right free, so a slot stays
                  touchable beside a block that fills the hour. */}
              <div className="pointer-events-none absolute inset-y-0 left-0 right-app-xs">
                {layoutDayEvents(items, day, grid).map(placed => renderEvent(placed, placed))}
              </div>

              {nowShown && isSameDay(day, now) &&
                <div { ...mergeProps("nowLine", p => ({
                  ...p,
                  "data-now-line": "true",
                  "aria-hidden": "true",
                  style: { top: `${((nowMinute - firstMinute) / totalMinutes) * 100}%` },
                  className: `pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-primary
                    before:absolute before:-left-1 before:-top-1 before:size-2.5 before:rounded-full before:bg-primary`,
                }))} />
              }
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

EventCalendar.propTypes = propTypes;
EventCalendar.defaultProps = defaultProps;
