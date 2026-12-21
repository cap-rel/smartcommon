import { useCallback, useEffect, useRef, useState } from "react";
import { FaChevronDown, FaChevronLeft, FaChevronRight, FaChevronUp, FaRegCalendar } from "react-icons/fa6";
import { chunk, isBoolean, isFunction, isNil, isString } from "lodash";

import { applyFunctionIfNotNil, createLogger, datetimeFormat, ISOFormat } from "lib/utils";
import { useVariantMerger } from "lib/hooks";
import { Button } from "lib/components";

import { propTypes, defaultProps, DEFAULT_LABELS, DEFAULT_VIEWS, VIEWS } from "./props";
import {
  MINUTES_PER_DAY,
  VIEW_DAYS,
  addDays,
  addMonths,
  allDayEventsOf,
  atMinute,
  dayEventsOf,
  fitDayEvents,
  fitsOneDay,
  getVisibleDays,
  isHighlighted,
  isSameDay,
  layoutDayEvents,
  minutesOfDay,
  normalizeEvents,
  weekNumbersOf,
  startOfDay,
  toDate,
} from "./layout";
import { useEventDrag } from "./useEventDrag";
import { useSwipe } from "./useSwipe";
import { useMenuKey } from "./useMenuKey";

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
const LIST_WEEKDAY = { weekday: "long" };
const LIST_MONTH = { month: "short", year: "numeric" };
// The days a bar that turns the page would show, short enough for its height
const PAGE_DAY = { weekday: "short", day: "numeric", month: "short" };
const PAGE_RANGE = { day: "numeric", month: "short" };
// The words of the bars, by view: before, after
const PAGE_WORDS = {
  day: ["previousDay", "nextDay"],
  threeDays: ["previousDays", "nextDays"],
  week: ["previousWeek", "nextWeek"],
  month: ["previousMonth", "nextMonth"],
};
// Pixels of the band that says the grid scrolls during a drag
const SCROLL_BAND = 40;

// Column of the hours: as wide as its labels in the smallest text and no
// more, every pixel left goes to the days on a phone. "10:00" takes 29 px,
// "12:00 AM" 48 px: a clock with a day period gets the wider column, or the
// overflow of the grid would cut its hours at the left edge. A longer
// all-day label breaks over two lines.
const GUTTER_CLASS_NAME = "w-10 shrink-0";
const DAY_PERIOD_GUTTER_CLASS_NAME = "w-14 shrink-0";

const logger = createLogger("EventCalendar");

// A malformed locale is reported once, not at every date of every render.
const reportedLocales = new Set();
const reportBadLocale = (locale, error) => {
  if (!reportedLocales.has(locale)) {
    reportedLocales.add(locale);
    logger.warn(`Locale "${locale}" refused by Intl, dates shown in the browser's locale`, error);
  }
};

// The hours of the locale end with a day period ("AM", "PM"), as the dates
// do: the browser's locale for a malformed one.
const hasDayPeriod = (locale) => {
  try {
    return new Intl.DateTimeFormat(locale, TIME).resolvedOptions().hour12 === true;
  } catch (error) {
    reportBadLocale(locale, error);
    return new Intl.DateTimeFormat(undefined, TIME).resolvedOptions().hour12 === true;
  }
};

// Height of a month day: its number, then one line per event row. Keeps the
// weeks of a month even, and scrolls the month rather than squash it on a
// short screen.
const monthWeekHeight = (rows) => `calc(2rem + ${rows} * 1.25rem)`;

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

// An event the app points at (`highlighted`) keeps its colours, lifted by a
// soft shadow, and the other events of the shown days recede while it is
// there. A ring around it looked stiff beside the rest of an app, and fits
// only the colours it is drawn in: a shadow and the receding of the others
// fit any theme and any calendar colour, light or dark.
const HIGHLIGHT_CLASS_NAME = "z-10 shadow-lg";
// Receding: a veil of the background of the calendar over the event, which
// stays opaque. An opacity would let the lines of the grid through, over its
// text, like the line through a done event. The veil stops at the border:
// its colour fades apart (recede).
const RECEDED_CLASS_NAME = "after:pointer-events-none after:absolute after:inset-0 after:bg-soft-bg/60";
const recede = (color) => `color-mix(in srgb, ${color} 40%, var(--color-soft-bg))`;

// Brings an element into the middle of what the body shows, unless it is
// already wholly seen there, under the sticky header of the time grid. An
// element of the header itself (the all-day row) is always seen.
const revealIn = (body, element, header) => {
  if (header?.contains(element)) {
    return;
  }
  const bodyBox = body.getBoundingClientRect();
  const top = bodyBox.top + (header?.offsetHeight ?? 0);
  const box = element.getBoundingClientRect();
  if (box.top >= top && box.bottom <= bodyBox.bottom) {
    return;
  }
  body.scrollTop += box.top - (top + bodyBox.bottom - box.height) / 2;
};

// Read when the button is touched, not at render: the page may stay open
// past midnight.
const today = () => startOfDay(new Date());

// Lines a title of the month grid may take (monthEventLines), each written
// whole for Tailwind to find it
const MAX_TITLE_LINES = 6;
const TITLE_LINE_CLAMPS = {
  2: "line-clamp-2",
  3: "line-clamp-3",
  4: "line-clamp-4",
  5: "line-clamp-5",
  6: "line-clamp-6",
};

/**
 * Time grid of events: day, 3 days or week, one colour
 * per calendar, a checkable list of calendars, read-only "busy" blocks; a
 * month grid, and a list of two weeks (as the agenda of DoliCal).
 *
 * Display only: the events come in through props, and every touch is handed
 * back through a callback (onEventClick, onSlotClick, onRangeChange to load
 * the shown days, onEventChange for an event dragged when `editable`: on the
 * time grid, or by whole days in the all-day row and the month grid,
 * onEventMenu on a right click or a finger that holds an event,
 * onEventMoveRefused when one that does not move is tried). See
 * docs/event-calendar.md.
 */
export const EventCalendar = (props) => {
  const { variantProps, mergeProps } = useVariantMerger("EventCalendar", props);

  const {
    id = "event-calendar",
    events = [],
    calendars = [],
    view: viewProp,
    defaultView = "week",
    views = DEFAULT_VIEWS,
    date: dateProp,
    defaultDate,
    hiddenCalendarIds: hiddenProp,
    defaultHiddenCalendarIds = [],
    startHour = 7,
    endHour = 20,
    step = 30,
    dragStep,
    hourHeight = 48,
    monthEventRows = 3,
    monthEventLines = 1,
    weekStartsOn = 1,
    locale = "default",
    editable = false,
    hideToolbar = false,
    hideCalendarList = false,
    swipeable = false,
    weekNumbers = false,
    dragPageDelay = 0,
    onEventClick,
    onEventChange,
    onEventMenu,
    onEventMoveRefused,
    onSlotClick,
    onDayClick,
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

  // A grid of at least one slot, inside the day, whatever the props say: a
  // step longer than what is left of the day shrinks to it, so no slot and no
  // dragged event ends on the next day.
  const requestedStep = step > 0 ? step : 30;
  const firstMinute = clamp(Math.floor(startHour) || 0, 0, 23) * 60;
  const lastMinute = Math.min(Math.max(clamp(Math.ceil(endHour) || 24, 1, 24) * 60, firstMinute + requestedStep), MINUTES_PER_DAY);
  const slotMinutes = Math.min(requestedStep, lastMinute - firstMinute);
  const totalMinutes = lastMinute - firstMinute;
  const grid = { firstMinute, lastMinute, step: slotMinutes };
  // A drag snaps to its own step when the app gives one (a quarter of an
  // hour on a grid of half hours), else to the lines of the grid
  const dragGrid = { ...grid, step: dragStep > 0 ? dragStep : slotMinutes };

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

  // Draggable: an event not busy, when the app takes the change
  // (onEventChange) and allows it: the event's own `editable` when it is a
  // boolean, else the calendar's. By whole days in a day cell (the all-day
  // row, the month grid); on the time grid, a timed event of one day.
  const changeable = (item) => isFunction(onEventChange)
    && !item.event.busy
    && (isBoolean(item.event.editable) ? item.event.editable : !!editable);
  const movable = (item) => changeable(item) && fitsOneDay(item);

  const anyMovable = items.some(changeable);
  // The app wants to say why an event does not move (not its slot, busy...):
  // the events that do not move follow the gesture too.
  const refusesMoves = isFunction(onEventMoveRefused);
  // The menu of an event held by a finger, when it lifts: never a busy one,
  // which a finger holds too when the app says why it does not move.
  const openMenu = (item, e) => {
    if (!item.event.busy) {
      onEventMenu(item.event, e);
    }
  };
  // An event moved to a side of the calendar, held there dragPageDelay,
  // shows the previous or next days, as the arrows of the toolbar
  const turnsPages = dragPageDelay > 0 && Number.isFinite(dragPageDelay);
  const { attachGrid, attachDays, scrollAreaRef, headerRef, dragPreview, dragEdges, startDrag, dragByKey, refuseByKey, preventDragMenu, stopNativeDrag, isDropClick, isDragging } = useEventDrag({
    enabled: anyMovable || refusesMoves,
    grid: dragGrid,
    days,
    events,
    onChange: (item, { start, end }, e) => onEventChange({ event: item.event, start, end }, e),
    onMenu: isFunction(onEventMenu) ? openMenu : null,
    onRefuse: refusesMoves ? (item, e) => onEventMoveRefused(item.event, e) : null,
    onTurn: turnsPages ? (direction) => changeDate(stepDate(direction)) : null,
    turnDelay: dragPageDelay,
  });

  // A highlighted event is scrolled into view once, when it shows: again
  // when the shown days, the view or the highlighted events change, never
  // when the app gives its events anew (a reading of its data), which would
  // take the user back from where he scrolled. The body and its sticky
  // header are the ones the drag scrolls (useEventDrag's refs).
  const revealedKey = useRef("");
  const highlightedIds = items.filter(isHighlighted).map((item) => String(item.event.id));
  // The others recede only while a highlighted event shows: one out of the
  // shown days leaves them as they are
  const recedes = items.some((item) => isHighlighted(item) && item.start < rangeEnd && item.end > rangeStart);
  // The fading of an event: being dragged, receding behind a highlighted
  // one, done; one at a time, or they would add up
  const recedesBehind = (highlighted, dragging) => recedes && !highlighted && !dragging;
  const fadeOf = (highlighted, dragging, state) => {
    if (dragging) {
      return "opacity-50";
    }
    if (recedesBehind(highlighted, dragging)) {
      return RECEDED_CLASS_NAME;
    }
    return state === "done" ? "opacity-60" : "";
  };
  const borderOf = (color, highlighted, dragging) => (recedesBehind(highlighted, dragging) ? recede(color) : color);
  const highlightKey = highlightedIds.length > 0 ? `${rangeKey}|${highlightedIds.join(",")}` : "";
  useEffect(() => {
    const body = scrollAreaRef.current;
    const element = highlightKey === "" ? null : body?.querySelector("[data-highlighted='true']");
    // Not among the shown days: brought into view when they show it again
    if (!element) {
      revealedKey.current = "";
      return;
    }
    if (highlightKey === revealedKey.current) {
      return;
    }
    revealedKey.current = highlightKey;
    revealIn(body, element, headerRef.current);
  }, [highlightKey]);

  const menuKey = useMenuKey(isFunction(onEventMenu));
  const moveHintId = `${id}-move-hint`;
  const moveDayHintId = `${id}-move-day-hint`;

  const colorOf = (calendarId) => calendarList.find((calendar) => calendar.id === calendarId)?.color ?? DEFAULT_COLOR;

  // Intl throws on a malformed locale: fall back on the browser's one rather
  // than break the whole page.
  const format = (date, options) => {
    try {
      return datetimeFormat(date, options, locale);
    } catch (error) {
      reportBadLocale(locale, error);
      return datetimeFormat(date, options);
    }
  };
  const gutterClassName = hasDayPeriod(locale) ? DAY_PERIOD_GUTTER_CLASS_NAME : GUTTER_CLASS_NAME;

  const firstMonth = format(rangeStart, MONTH_TITLE);
  const lastMonth = format(days[days.length - 1], MONTH_TITLE);
  // The month grid spills over the neighbouring months' days: its title is
  // the anchor's month alone.
  const titles = { day: format(anchor, DAY_TITLE), month: format(anchor, MONTH_TITLE) };
  const title = titles[view] ?? (firstMonth === lastMonth ? firstMonth : `${firstMonth} - ${lastMonth}`);

  // Previous / next: by calendar month in the month view, by the number of
  // days shown in the others (two weeks in the list).
  const stepDate = (direction) => (view === "month"
    ? addMonths(anchor, direction)
    : addDays(anchor, direction * VIEW_DAYS[view]));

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

  // A finger swiping across the days: the previous or next ones, as the
  // arrows (an app without the toolbar, on a phone)
  const swipeProps = useSwipe({
    enabled: swipeable,
    onSwipe: (direction) => changeDate(stepDate(direction)),
    isBlocked: isDragging,
  });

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

  // Done wins over late: a done event is over by definition. A busy block
  // is only taken time, it has no state of its own.
  const stateOf = (event) => {
    if (event.busy) {
      return null;
    }
    if (event.done) {
      return "done";
    }
    return event.late ? "late" : null;
  };

  // Read after the title: the fading and the dot are seen only
  const renderStateText = (state) => state &&
    <span className="sr-only">{`, ${mergedLabels[state]}`}</span>;

  // Late: a red dot in the corner of the block or of the month line, as the
  // agenda of DoliCal draws it
  const renderLateDot = (state) => state === "late" &&
    <span aria-hidden="true" data-late-dot="true" className="absolute right-0.5 top-0.5 size-1.5 rounded-full bg-error" />;

  // The handlers of a draggable event, its own (p) called after them; byDay
  // in a day cell (the keys move it by days and weeks)
  const dragProps = (item, p, byDay) => ({
    "aria-describedby": byDay ? moveDayHintId : moveHintId,
    "data-dragging": dragPreview?.item.event.id === item.event.id ? "true" : undefined,
    onPointerDown: e => {
      startDrag(item, e);
      applyFunctionIfNotNil(p.onPointerDown, e);
    },
    onKeyDown: e => {
      dragByKey(item, e);
      applyFunctionIfNotNil(p.onKeyDown, e);
    },
    onDragStart: e => {
      stopNativeDrag(e);
      applyFunctionIfNotNil(p.onDragStart, e);
    },
  });

  // The menu of an event (onEventMenu): a right click, the key of the menu
  // on the event under the mouse or else on the focused one (useMenuKey),
  // or the long press of a finger on an event that does not drag (the
  // browser sends it a contextmenu). During a drag, nothing: the menu of a
  // held event comes when the finger lifts (useEventDrag). Never on a busy
  // one; without onEventMenu, the menu of the browser.
  const menuProps = (event, p) => ({
    onContextMenu: e => {
      if (!preventDragMenu(e) && !event.busy && isFunction(onEventMenu)) {
        e.preventDefault();
        onEventMenu(event, e);
      }
      applyFunctionIfNotNil(p.onContextMenu, e);
    },
    onPointerOver: e => {
      menuKey.follow(e);
      applyFunctionIfNotNil(p.onPointerOver, e);
    },
    onPointerMove: e => {
      menuKey.follow(e);
      applyFunctionIfNotNil(p.onPointerMove, e);
    },
    onPointerLeave: e => {
      menuKey.leave(e);
      applyFunctionIfNotNil(p.onPointerLeave, e);
    },
  });

  // An event that does not move, when the app wants to say why
  // (onEventMoveRefused): the same gesture, which only tells the app
  const refuseProps = (item, p) => ({
    onPointerDown: e => {
      startDrag(item, e, true);
      applyFunctionIfNotNil(p.onPointerDown, e);
    },
    onKeyDown: e => {
      refuseByKey(item, e);
      applyFunctionIfNotNil(p.onKeyDown, e);
    },
    onDragStart: e => {
      stopNativeDrag(e);
      applyFunctionIfNotNil(p.onDragStart, e);
    },
  });

  const renderEvent = (item, placement) => {
    const { event, start, end, allDay } = item;
    const busy = !!event.busy;
    const state = stateOf(event);
    const clickable = !busy && isFunction(onEventClick);
    // On the time grid, by minutes; in the all-day row, by whole days
    const canMove = placement ? movable(item) : changeable(item);
    const canRefuse = !canMove && refusesMoves;
    const followed = canMove || canRefuse;
    const dragging = canMove && dragPreview?.item.event.id === event.id;
    const color = colorOf(event.calendarId);
    const highlighted = isHighlighted(item);
    // An event that only says why it does not move must take the focus too,
    // or no arrow key ever reaches it (a busy slot: aria-disabled, still focusable)
    const focusable = clickable || followed;
    const Tag = focusable ? "button" : "div";
    const time = allDay ? null : `${format(start, TIME)} - ${format(end, TIME)}`;
    const position = placement
      ? { top: `${placement.top}%`, height: `${placement.height}%`, left: `${placement.left}%`, width: `${placement.width}%` }
      : {};

    return (
      <Tag key={event.id} { ...mergeProps("event", p => ({
        ...p,
        type: focusable ? "button" : undefined,
        title: isString(event.title) ? event.title : undefined,
        "data-event-id": event.id,
        "data-calendar-id": event.calendarId,
        "data-busy": busy ? "true" : "false",
        "data-all-day": allDay ? "true" : "false",
        "data-state": state ?? undefined,
        "data-highlighted": highlighted ? "true" : undefined,
        "aria-current": highlighted ? "true" : undefined,
        "aria-disabled": busy ? "true" : undefined,
        ...(canMove && dragProps(item, p, !placement)),
        ...(canRefuse && refuseProps(item, p)),
        ...menuProps(event, p),
        onClick: e => {
          if (followed && isDropClick(e)) {
            return;
          }
          if (clickable) {
            onEventClick(event, e);
          }
          applyFunctionIfNotNil(p.onClick, e);
        },
        style: busy ? position : { ...position, backgroundColor: tint(color), borderColor: borderOf(color, highlighted, dragging) },
        className: `${placement ? "absolute" : "relative"} pointer-events-auto flex min-w-0 flex-col overflow-hidden
          rounded-app-md border-l-4 px-app-xxs text-left text-app-xs leading-tight
          ${busy ? "border-soft-text bg-strong-bg text-medium-text" : "text-strong-text"}
          ${clickable ? "cursor-pointer active:brightness-soft" : (canMove ? "cursor-grab" : "cursor-default")}
          ${followed ? "select-none [-webkit-touch-callout:none]" : ""} ${fadeOf(highlighted, dragging, state)}
          ${highlighted ? HIGHLIGHT_CLASS_NAME : ""}`,
      }))}>
        <span className={`shrink-0 truncate font-app-semibold ${state === "done" ? "line-through" : ""}`}>
          {event.title ?? (busy ? mergedLabels.busy : "")}
          {renderStateText(state)}
        </span>
        {/* The subtitle before the time: the time is what the grid already
            says (the place of the block in the column of the hours), the
            subtitle is not, and a block of half an hour has room for two
            lines. The lines a short block has no room for are cut by its
            overflow, never squeezed over each other (shrink-0). */}
        {!busy && !isNil(event.subtitle) && <span className="shrink-0 truncate text-medium-text">{event.subtitle}</span>}
        {time && <span className="shrink-0 truncate">{time}</span>}
        {renderLateDot(state)}
        {/* The bottom edge: pulled, it moves the end. Taller under a finger,
            never more than 40% of a short event, which must stay movable. */}
        {canMove && placement &&
          <span { ...mergeProps("resizeHandle", p => ({
            ...p,
            "aria-hidden": "true",
            "data-resize-handle": "true",
            className: `absolute inset-x-0 bottom-0 h-2 max-h-[40%] cursor-ns-resize pointer-coarse:h-4
              after:absolute after:bottom-0.5 after:left-1/2 after:h-0.5 after:w-4 after:-translate-x-1/2 after:rounded-full
              after:bg-current after:opacity-0 hover:after:opacity-50 pointer-coarse:after:opacity-40`,
          }))} />
        }
      </Tag>
    );
  };

  // Where the dragged event would land, with its new hours, over the day
  // it would land on. The event itself stays in place, faded, until the
  // app changes it.
  const renderDragPreview = (day) => {
    const { item, mode, kind, range } = dragPreview ?? {};
    const [placed] = kind === "time" && range && isSameDay(range.start, day) ? layoutDayEvents([{ ...item, ...range }], day, grid) : [];
    if (!placed) {
      return null;
    }

    const color = colorOf(item.event.calendarId);
    return (
      <div { ...mergeProps("dragPreview", p => ({
        ...p,
        "aria-hidden": "true",
        "data-drag-preview": mode,
        style: { top: `${placed.top}%`, height: `${placed.height}%`, backgroundColor: tint(color), borderColor: color },
        className: `absolute inset-x-0 z-10 flex min-w-0 flex-col overflow-hidden rounded-app-md border border-l-4 px-app-xxs
          text-left text-app-xs leading-tight text-strong-text shadow-lg`,
      }))}>
        <span className="truncate font-app-semibold">{item.event.title}</span>
        <span className="truncate">{`${format(range.start, TIME)} - ${format(range.end, TIME)}`}</span>
      </div>
    );
  };

  // Where an event dragged by days would land: a line in each day cell it
  // would cover, with its hours when it has some. The event itself stays in
  // place, faded, until the app changes it.
  const renderDayPreview = (day) => {
    const { item, kind, range } = dragPreview ?? {};
    if (kind !== "day" || !range || !(range.start < addDays(day, 1) && range.end > day)) {
      return null;
    }

    const color = colorOf(item.event.calendarId);
    return (
      <div { ...mergeProps("dragPreview", p => ({
        ...p,
        "aria-hidden": "true",
        "data-drag-preview": "move",
        style: { backgroundColor: tint(color), borderColor: color },
        className: `relative z-10 flex min-w-0 shrink-0 items-center gap-app-xxs overflow-hidden rounded-app-md border border-l-4
          px-app-xxs py-px text-left text-app-xs leading-tight text-strong-text shadow-lg`,
      }))}>
        {!item.allDay && isSameDay(range.start, day) && <span className="shrink-0">{format(range.start, TIME)}</span>}
        <span className="truncate font-app-semibold">{item.event.title}</span>
      </div>
    );
  };

  // Month view: a touched day (or its "+N") opens in the day view when the
  // app offers it; else onDayClick hands it over.
  const opensDay = viewChoices.includes("day");
  const dayClickable = opensDay || isFunction(onDayClick);
  const eventRows = Number.isFinite(monthEventRows) ? Math.max(Math.floor(monthEventRows), 1) : 3;
  // Lines of a title in a day of the month grid: past one, it wraps (a phone,
  // whose days are too narrow for a title on one line) and the time leaves
  // the line, kept for screen readers
  const titleLines = Number.isFinite(monthEventLines) ? clamp(Math.floor(monthEventLines), 1, MAX_TITLE_LINES) : 1;
  const wrapsTitle = titleLines > 1;

  const openDay = (day, e) => {
    if (opensDay) {
      changeDate(day);
      changeView("day");
    } else {
      applyFunctionIfNotNil(onDayClick, day, e);
    }
  };

  // One line of a month day: a bar for an all-day event, a dot of its
  // calendar colour and the start time for a timed one. A busy line stays
  // grey and lets the touch through to its day, where it shows read-only.
  // Titles on several lines (monthEventLines): each event a tinted label
  // edged with its colour, in a smaller text, the whole width of the day
  // for its title (a dot would leave a narrow day a few letters per line).
  const renderMonthEvent = (item, day) => {
    const { event, start, allDay } = item;
    const busy = !!event.busy;
    const state = stateOf(event);
    const clickable = !busy && isFunction(onEventClick);
    // By whole days, its hours kept
    const canMove = changeable(item);
    const canRefuse = !canMove && refusesMoves;
    const followed = canMove || canRefuse;
    const dragging = canMove && dragPreview?.item.event.id === event.id;
    const color = colorOf(event.calendarId);
    const highlighted = isHighlighted(item);
    const Tag = clickable || canMove ? "button" : "div";
    // An event begun the day before (a night shift) has no start time here
    const time = allDay || !isSameDay(start, day) ? null : format(start, TIME);

    return (
      <Tag key={event.id} { ...mergeProps("event", p => ({
        ...p,
        type: clickable || canMove ? "button" : undefined,
        title: isString(event.title) ? event.title : undefined,
        "data-event-id": event.id,
        "data-calendar-id": event.calendarId,
        "data-busy": busy ? "true" : "false",
        "data-all-day": allDay ? "true" : "false",
        "data-state": state ?? undefined,
        "data-highlighted": highlighted ? "true" : undefined,
        "aria-current": highlighted ? "true" : undefined,
        "aria-disabled": busy ? "true" : undefined,
        ...(canMove && dragProps(item, p, true)),
        ...(canRefuse && refuseProps(item, p)),
        ...menuProps(event, p),
        onClick: e => {
          if (followed && isDropClick(e)) {
            return;
          }
          if (clickable) {
            onEventClick(event, e);
          }
          applyFunctionIfNotNil(p.onClick, e);
        },
        style: (allDay || wrapsTitle) && !busy ? { backgroundColor: tint(color), borderColor: borderOf(color, highlighted, dragging) } : undefined,
        className: `relative flex min-w-0 shrink-0 gap-app-xxs overflow-hidden rounded-app-md px-app-xxs py-px
          text-left text-app-xs leading-tight ${wrapsTitle ? "items-start" : "items-center"}
          ${busy ? "pointer-events-none text-medium-text" : "pointer-events-auto text-strong-text"}
          ${allDay ? "border-l-4" : (wrapsTitle ? "border-l-2" : "")} ${(allDay || wrapsTitle) && busy ? "border-soft-text bg-strong-bg" : ""}
          ${clickable ? "cursor-pointer hover:brightness-soft active:brightness-soft" : (canMove ? "cursor-grab" : "cursor-default")}
          ${followed ? "select-none [-webkit-touch-callout:none]" : ""} ${fadeOf(highlighted, dragging, state)}
          ${highlighted ? HIGHLIGHT_CLASS_NAME : ""}`,
      }))}>
        {!allDay && !wrapsTitle &&
          <span
            aria-hidden="true"
            style={{ backgroundColor: busy ? "var(--color-soft-text)" : color }}
            className="size-2 shrink-0 rounded-full"
          />
        }
        {/* A day narrower than 8rem (a phone, a tablet in portrait) keeps the
            title: the time alone would fill the line. */}
        {time && !wrapsTitle && <span className="shrink-0 text-medium-text @max-[8rem]:hidden">{time}</span>}
        {time && wrapsTitle && <span className="sr-only">{`${time} `}</span>}
        <span className={`${wrapsTitle ? `min-w-0 text-[0.85em] leading-[1.2] hyphens-auto [overflow-wrap:anywhere] ${TITLE_LINE_CLAMPS[titleLines]}` : "truncate"}
          ${allDay ? "font-app-semibold" : ""} ${state === "done" ? "line-through" : ""}`}>
          {event.title ?? (busy ? mergedLabels.busy : "")}
          {renderStateText(state)}
        </span>
        {renderLateDot(state)}
      </Tag>
    );
  };

  const renderMonthDay = (day) => {
    const isToday = isSameDay(day, now);
    const outside = day.getMonth() !== anchor.getMonth();
    const { shown, more, hidesHighlighted } = fitDayEvents(dayEventsOf(items, day), eventRows);
    const dayLabel = format(day, DAY_LABEL);
    const moreTemplate = isString(mergedLabels.more) ? mergedLabels.more : DEFAULT_LABELS.more;
    const moreLabel = `${moreTemplate.replace("{count}", String(more))}, ${dayLabel}`;
    const MoreTag = dayClickable ? "button" : "span";

    return (
      <div key={day.getTime()} { ...mergeProps("monthDay", p => ({
        ...p,
        "data-date": ISOFormat(day, "date"),
        "data-day-cell": "true",
        "data-outside-month": outside ? "true" : "false",
        "aria-current": isToday ? "date" : undefined,
        className: `@container relative flex min-w-0 flex-col gap-px overflow-hidden border-l border-border p-app-xxs first:border-l-0
          ${outside ? "bg-medium-bg" : ""}`,
      }))}>
        {/* Under the events, as the all-day cell of the time grid: a touch
            beside them reaches the day. */}
        {dayClickable &&
          <button
            type="button"
            aria-label={dayLabel}
            onClick={e => openDay(day, e)}
            className="absolute inset-0 cursor-pointer hover:bg-strong-bg/40 active:bg-strong-bg"
          />
        }
        <span className={`pointer-events-none relative mx-auto flex size-6 shrink-0 items-center justify-center rounded-full text-app-xs
          ${isToday ? "bg-primary font-app-semibold text-white" : (outside ? "text-soft-text" : "text-strong-text")}`}>
          {day.getDate()}
        </span>
        {shown.map(item => renderMonthEvent(item, day))}
        {renderDayPreview(day)}
        {more > 0 &&
          <MoreTag { ...mergeProps("more", p => ({
            ...p,
            type: dayClickable ? "button" : undefined,
            "data-more": more,
            // The day has no line for a highlighted event: its "+N" is lifted
            "data-highlighted": hidesHighlighted ? "true" : undefined,
            title: moreLabel,
            "aria-label": dayClickable ? moreLabel : undefined,
            onClick: e => {
              if (dayClickable) {
                openDay(day, e);
              }
              applyFunctionIfNotNil(p.onClick, e);
            },
            className: `relative shrink-0 rounded-app-md px-app-xxs text-left text-app-xs font-app-semibold leading-tight text-medium-text
              ${dayClickable ? "cursor-pointer hover:bg-medium-bg" : "pointer-events-none"} ${hidesHighlighted ? HIGHLIGHT_CLASS_NAME : ""}`,
          }))}>
            +{more}
          </MoreTag>
        }
      </div>
    );
  };

  const renderMonth = () => (
    <div ref={attachDays} className="flex min-h-full flex-col">
      <div { ...mergeProps("monthHeader", p => ({
        ...p,
        className: "sticky top-0 z-20 grid grid-cols-7 border-b border-border bg-soft-bg",
      }))}>
        {days.slice(0, 7).map(day =>
          <div key={day.getDay()} { ...mergeProps("weekday", p => ({
            ...p,
            className: "truncate py-app-xxs text-center text-app-xs uppercase text-soft-text",
          }))}>
            {format(day, { weekday: "short" })}
          </div>
        )}
      </div>

      {chunk(days, 7).map(week =>
        <div key={week[0].getTime()} { ...mergeProps("week", p => ({
          ...p,
          style: { minHeight: monthWeekHeight(eventRows) },
          className: "grid flex-1 grid-cols-7 border-b border-border",
        }))}>
          {week.map(day => renderMonthDay(day))}
        </div>
      )}
    </div>
  );

  // When a line of the list is: its hours on its only day, else where it
  // starts or ends, all day in between. `end` is exclusive: an event that
  // ends at midnight ends on its own day.
  const listTimeOf = ({ start, end, allDay }, day) => {
    const starts = isSameDay(start, day);
    const ends = end <= addDays(day, 1);
    if (allDay || (!starts && !ends)) {
      return mergedLabels.allDay;
    }
    if (starts && ends) {
      return `${format(start, TIME)} - ${format(end, TIME)}`;
    }
    return starts ? `${format(start, TIME)} →` : `→ ${format(end, TIME)}`;
  };

  // One line of the list: when, a bar of its calendar colour, the title and
  // the subtitle. A busy line stays grey and read-only.
  const renderListEvent = (item, day) => {
    const { event } = item;
    const busy = !!event.busy;
    const state = stateOf(event);
    const clickable = !busy && isFunction(onEventClick);
    const highlighted = isHighlighted(item);
    const Tag = clickable ? "button" : "div";

    return (
      <Tag key={event.id} { ...mergeProps("event", p => ({
        ...p,
        type: clickable ? "button" : undefined,
        title: isString(event.title) ? event.title : undefined,
        "data-event-id": event.id,
        "data-calendar-id": event.calendarId,
        "data-busy": busy ? "true" : "false",
        "data-all-day": item.allDay ? "true" : "false",
        "data-state": state ?? undefined,
        "data-highlighted": highlighted ? "true" : undefined,
        "aria-current": highlighted ? "true" : undefined,
        "aria-disabled": busy ? "true" : undefined,
        ...menuProps(event, p),
        onClick: e => {
          if (clickable) {
            onEventClick(event, e);
          }
          applyFunctionIfNotNil(p.onClick, e);
        },
        className: `relative flex w-full min-w-0 items-stretch gap-app-xs rounded-app-md px-app-xs py-app-xxs text-left text-app-sm leading-tight
          ${busy ? "text-medium-text" : "text-strong-text"}
          ${clickable ? "cursor-pointer hover:bg-medium-bg active:bg-strong-bg" : "cursor-default"}
          ${fadeOf(highlighted, false, state)} ${highlighted ? HIGHLIGHT_CLASS_NAME : ""}`,
      }))}>
        <span className="w-24 shrink-0 text-medium-text">{listTimeOf(item, day)}</span>
        <span
          aria-hidden="true"
          style={{ backgroundColor: busy ? "var(--color-soft-text)" : colorOf(event.calendarId) }}
          className="w-1 shrink-0 rounded-full"
        />
        <span className="flex min-w-0 flex-col">
          <span className={`truncate font-app-semibold ${state === "done" ? "line-through" : ""}`}>
            {event.title ?? (busy ? mergedLabels.busy : "")}
            {renderStateText(state)}
          </span>
          {!busy && !isNil(event.subtitle) && <span className="truncate text-app-xs text-medium-text">{event.subtitle}</span>}
        </span>
        {renderLateDot(state)}
      </Tag>
    );
  };

  // List view: the days of the two weeks that have events, their date beside
  // their lines (above them when the calendar is narrow), as the list of the
  // agenda of DoliCal. A touched date opens its day, as a month day does.
  // The wide layout is a second grid column, never a variant of a utility the
  // element already has (flex-col then @min:flex-row): the stylesheet of the
  // app, loaded after this one, has its own flex-col, which would win.
  const renderList = () => {
    const listDays = days
      .map(day => ({ day, dayItems: dayEventsOf(items, day) }))
      .filter(({ dayItems }) => dayItems.length > 0);

    if (listDays.length === 0) {
      return (
        <div { ...mergeProps("empty", p => ({
          ...p,
          "data-empty": "true",
          className: "flex flex-col items-center gap-app-xs p-app-lg text-app-sm text-soft-text",
        }))}>
          <FaRegCalendar aria-hidden="true" className="size-6" />
          {mergedLabels.noEvents}
        </div>
      );
    }

    return (
      <div className="@container flex flex-col">
        {listDays.map(({ day, dayItems }) => {
          const isToday = isSameDay(day, now);
          const dayLabel = format(day, DAY_LABEL);
          const DateTag = dayClickable ? "button" : "div";
          return (
            <div key={day.getTime()} { ...mergeProps("listDay", p => ({
              ...p,
              "data-date": ISOFormat(day, "date"),
              "aria-current": isToday ? "date" : undefined,
              className: "grid border-b border-border @min-[36rem]:grid-cols-[12rem_minmax(0,1fr)]",
            }))}>
              <DateTag { ...mergeProps("listDate", p => ({
                ...p,
                type: dayClickable ? "button" : undefined,
                "aria-label": dayClickable ? dayLabel : undefined,
                onClick: e => {
                  if (dayClickable) {
                    openDay(day, e);
                  }
                  applyFunctionIfNotNil(p.onClick, e);
                },
                className: `flex min-w-0 items-center gap-app-xs self-start px-app-xs pt-app-xs text-left @min-[36rem]:pb-app-xs
                  ${dayClickable ? "cursor-pointer hover:bg-medium-bg" : ""}`,
              }))}>
                <span className={`flex size-8 shrink-0 items-center justify-center rounded-full text-app-md
                  ${isToday ? "bg-primary font-app-semibold text-white" : ""}`}>
                  {day.getDate()}
                </span>
                <span className="flex min-w-0 flex-col leading-tight">
                  <span className="truncate text-app-sm font-app-semibold first-letter:uppercase">{format(day, LIST_WEEKDAY)}</span>
                  <span className="truncate text-app-xs text-soft-text">{format(day, LIST_MONTH)}</span>
                </span>
              </DateTag>
              <div className="flex min-w-0 flex-col gap-px p-app-xxs">
                {dayItems.map(item => renderListEvent(item, day))}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  // The days a bar shows, as short as its height wants them: "Mon, Dec 14",
  // "Dec 14 - 20", "January 2027"
  const pageTitleOf = (direction) => {
    const target = stepDate(direction);
    if (view === "month") {
      return format(target, MONTH_TITLE);
    }
    if (view === "day") {
      return format(target, PAGE_DAY);
    }
    const shown = getVisibleDays(view, target, weekStartsOn);
    const last = shown[shown.length - 1];
    try {
      return new Intl.DateTimeFormat(locale, PAGE_RANGE).formatRange(shown[0], last);
    } catch (error) {
      return `${format(shown[0], PAGE_RANGE)} - ${format(last, PAGE_RANGE)}`;
    }
  };

  // The bar armed fills up from its bottom in dragPageDelay: full, the page
  // turns. Started again at each page it turns (its key), never by a mere
  // render: the callback stays the same.
  const startFill = useCallback((element) => {
    if (typeof element?.animate === "function") {
      element.animate([{ transform: "scaleY(0)" }, { transform: "scaleY(1)" }], { duration: dragPageDelay, easing: "linear", fill: "forwards" });
    }
  }, [dragPageDelay]);

  // During a drag: the bars that turn the page on the sides of the calendar
  // (an event moved, with dragPageDelay), and the band that says the grid
  // scrolls. Drawn over the calendar, never under the pointer (the drop goes
  // to the day beneath), told to no screen reader (the keyboard has the
  // arrows of the app).
  const renderEdges = () => {
    if (!dragEdges) {
      return null;
    }
    const { bars, side, turns, before, after, scroll, top, gridTop, height, left, right } = dragEdges;
    const words = PAGE_WORDS[view];
    return <>
      {bars && words && [-1, 1].map(direction => {
        const armed = side === direction;
        const Icon = direction < 0 ? FaChevronLeft : FaChevronRight;
        const what = mergedLabels[words[direction < 0 ? 0 : 1]].replace("{count}", VIEW_DAYS[view]);
        return (
          <div key={direction} { ...mergeProps("pageBar", p => ({
            ...p,
            "aria-hidden": "true",
            "data-page-bar": direction < 0 ? "previous" : "next",
            "data-armed": armed ? "true" : undefined,
            style: { top, height, width: direction < 0 ? before : after, ...(direction < 0 ? { left } : { right }) },
            className: `pointer-events-none absolute z-30 flex flex-col items-center justify-center gap-app-xs overflow-hidden border-2
              text-primary transition-colors ${direction < 0 ? "rounded-r-app-md border-l-0" : "rounded-l-app-md border-r-0"}
              ${armed ? "border-solid border-primary bg-medium-bg/95 shadow-lg ring-4 ring-primary/30" : "border-dashed border-primary/60 bg-soft-bg/70"}`,
          }))}>
            {armed && <span key={turns} ref={startFill} data-page-bar-fill="true" style={{ transform: "scaleY(0)" }}
              className="absolute inset-0 origin-bottom bg-primary/40" />}
            <Icon className="relative shrink-0" />
            <span className={`relative whitespace-nowrap text-app-xxs font-app-semibold [writing-mode:vertical-rl] ${direction < 0 ? "rotate-180" : ""}`}>
              {what}{armed && ` · ${pageTitleOf(direction)}`}
            </span>
          </div>
        );
      })}

      {scroll !== 0 &&
        <div { ...mergeProps("scrollBand", p => ({
          ...p,
          "aria-hidden": "true",
          "data-scroll-band": scroll < 0 ? "up" : "down",
          style: { top: scroll < 0 ? gridTop : top + height - SCROLL_BAND, height: SCROLL_BAND, left, right },
          className: `pointer-events-none absolute z-30 flex items-center justify-center text-primary
            ${scroll < 0 ? "bg-linear-to-b" : "bg-linear-to-t"} from-primary/40 to-transparent`,
        }))}>
          {scroll < 0 ? <FaChevronUp /> : <FaChevronDown />}
        </div>
      }
    </>;
  };

  const onGrid = view !== "month" && view !== "list";

  return (
    <div { ...mergeProps("container", p => ({
      ...p,
      id,
      "data-component": "EventCalendar",
      "data-view": view,
      className: "relative flex h-full min-h-0 flex-col bg-soft-bg text-strong-text",
    }))}>

      {/* Without its toolbar (hideToolbar), the app moves it, its days and
          its view by the props: its own bar, a swipe */}
      {!hideToolbar && <div { ...mergeProps("toolbar", p => ({
        ...p,
        className: "flex flex-wrap items-center gap-app-xs p-app-xs",
      }))}>
        <div className="flex items-center gap-app-xxs">
          {toolbarButton("PreviousButton", {
            id: `${id}-previous`,
            icon: FaChevronLeft,
            buttonProps: { "aria-label": mergedLabels.previous },
          }, () => changeDate(stepDate(-1)))}
          {toolbarButton("TodayButton", {
            id: `${id}-today`,
            label: mergedLabels.today,
            buttonProps: { className: "border border-border px-app-sm" },
          }, () => changeDate(today()))}
          {toolbarButton("NextButton", {
            id: `${id}-next`,
            icon: FaChevronRight,
            buttonProps: { "aria-label": mergedLabels.next },
          }, () => changeDate(stepDate(1)))}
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
      </div>}

      {/* Without its list (hideCalendarList), the calendars still give their
          colours, the app checks them by hiddenCalendarIds */}
      {calendarList.length > 0 && !hideCalendarList &&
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
        ...(swipeable && swipeProps(p)),
        ref: scrollAreaRef,
        "data-swipeable": swipeable ? "true" : undefined,
        className: `relative min-h-0 flex-1 overflow-y-auto ${swipeable ? "touch-pan-y touch-pinch-zoom" : ""}`,
      }))}>
        {view === "month" && renderMonth()}
        {view === "list" && renderList()}

        {onGrid && <>
          <div { ...mergeProps("header", p => ({
            ...p,
            ref: headerRef,
            className: "sticky top-0 z-20 flex flex-col border-b border-border bg-soft-bg",
          }))}>
            <div className="flex">
              <div className={gutterClassName} />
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

            <div ref={attachDays} className="flex">
              {weekNumbers
                // The week number in the corner, as the usual agendas of a phone: the all-day cells keep their
                // accessible name ("All day, Monday 14 December")
                ? <div
                  data-week-number={weekNumbersOf(days)}
                  className={`${gutterClassName} flex items-center justify-end pr-app-xxs text-right text-app-xxs font-app-semibold leading-tight text-soft-text [overflow-wrap:anywhere]`}
                >
                  <span aria-hidden>{mergedLabels.weekNumber.replace("{number}", weekNumbersOf(days))}</span>
                  <span className="sr-only">{mergedLabels.weekNumberName.replace("{number}", weekNumbersOf(days))}</span>
                </div>
                : <div
                  lang={locale === "default" ? undefined : locale}
                  className={`${gutterClassName} flex items-center justify-end pr-app-xxs text-right text-app-xxs leading-tight text-soft-text hyphens-auto [overflow-wrap:anywhere]`}
                >
                  {mergedLabels.allDay}
                </div>}
              {days.map(day =>
                <div key={day.getTime()} { ...mergeProps("allDayCell", p => ({
                  ...p,
                  "data-date": ISOFormat(day, "date"),
                  "data-day-cell": "true",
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
                  {renderDayPreview(day)}
                </div>
              )}
            </div>
          </div>

          <div ref={attachGrid} className="flex" style={{ height: (totalMinutes / 60) * hourHeight }}>
            <div { ...mergeProps("gutter", p => ({
              ...p,
              className: `${gutterClassName} relative`,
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
                  {renderDragPreview(day)}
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

        </>}

        {/* Read by a screen reader on a draggable event (aria-describedby) */}
        {anyMovable && <>
          <span id={moveHintId} hidden>{mergedLabels.moveHint}</span>
          <span id={moveDayHintId} hidden>{mergedLabels.moveDayHint}</span>
        </>}
      </div>

      {renderEdges()}
    </div>
  );
};

EventCalendar.propTypes = propTypes;
EventCalendar.defaultProps = defaultProps;
