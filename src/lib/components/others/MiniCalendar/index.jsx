import { useEffect, useState } from "react";
import { FaChevronLeft, FaChevronRight } from "react-icons/fa6";

import { applyFunctionIfNotNil, datetimeFormat, ISOFormat, monthGridDays } from "lib/utils";
import { useVariantMerger } from "lib/hooks";
import { Button } from "lib/components";

import { addMonths, isSameDay, startOfDay, toDate } from "../EventCalendar/layout";
import { useSwipe } from "../EventCalendar/useSwipe";

import { propTypes, defaultProps, DEFAULT_LABELS } from "./props";

const MONTH_TITLE = { month: "long", year: "numeric" };
const DAY_LABEL = { weekday: "long", day: "numeric", month: "long", year: "numeric" };

const firstOfMonth = (date) => new Date(date.getFullYear(), date.getMonth(), 1);
const dayKey = (date) => ISOFormat(date, "date");

/**
 * A compact calendar of one month to pick a day, beside an agenda
 * (EventCalendar): today, the chosen day, the days the agenda shows tinted, a
 * dot under the days that have something on them. Its arrows, or a finger
 * swiped across its days, show the other months.
 *
 * Display only: the chosen day and the marked days come in through props,
 * a touched day goes back through onDateChange. See docs/mini-calendar.md.
 */
export const MiniCalendar = (props) => {
  const { variantProps, mergeProps } = useVariantMerger("MiniCalendar", props);

  const {
    id = "mini-calendar",
    date: dateProp,
    defaultDate,
    month: monthProp,
    defaultMonth,
    range,
    markedDates = [],
    weekStartsOn = 1,
    locale = "default",
    hideArrows = false,
    swipeable = false,
    onDateChange,
    onMonthChange,
    labels,
  } = variantProps;

  const mergedLabels = { ...DEFAULT_LABELS, ...(labels ?? {}) };

  // Today moves at midnight: read again each minute, as EventCalendar does
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  const today = startOfDay(now);

  // Chosen day and month shown: each controlled when its prop is given, else
  // kept here (same rule as EventCalendar)
  const [ownDate, setOwnDate] = useState(() => toDate(defaultDate) ?? today);
  const chosen = startOfDay((dateProp === undefined ? ownDate : toDate(dateProp)) ?? today);
  const [ownMonth, setOwnMonth] = useState(() => firstOfMonth(toDate(defaultMonth) ?? chosen));

  // A month of its own follows the chosen day to another month (the agenda
  // beside it went there): set during the render, not in an effect, so the
  // old month is never drawn
  const chosenMonth = dayKey(firstOfMonth(chosen));
  const [followedMonth, setFollowedMonth] = useState(chosenMonth);
  if (followedMonth !== chosenMonth) {
    setFollowedMonth(chosenMonth);
    setOwnMonth(firstOfMonth(chosen));
  }

  const shown = firstOfMonth((monthProp === undefined ? ownMonth : toDate(monthProp)) ?? chosen);

  const changeMonth = (nextMonth) => {
    if (monthProp === undefined) {
      setOwnMonth(nextMonth);
    }
    applyFunctionIfNotNil(onMonthChange, nextMonth);
  };

  const chooseDay = (day, e) => {
    if (dateProp === undefined) {
      setOwnDate(day);
    }
    applyFunctionIfNotNil(onDateChange, day, e);
  };

  const swipeProps = useSwipe({
    enabled: swipeable,
    onSwipe: (direction) => changeMonth(addMonths(shown, direction)),
  });

  // Intl throws on a malformed locale: the browser's one rather than a
  // broken page (as EventCalendar)
  const format = (date, options) => {
    try {
      return datetimeFormat(date, options, locale);
    } catch {
      return datetimeFormat(date, options);
    }
  };

  const days = monthGridDays(shown.getFullYear(), shown.getMonth(), weekStartsOn);
  const marked = new Set((markedDates ?? [])
    .map((value) => toDate(value))
    .filter((value) => !!value)
    .map((value) => dayKey(startOfDay(value))));
  const rangeStart = toDate(range?.start);
  const rangeEnd = toDate(range?.end);
  const inRange = (day) => !!rangeStart && !!rangeEnd && day >= startOfDay(rangeStart) && day < rangeEnd;

  const arrow = (key, defaults, direction) => (
    <Button { ...mergeProps(key, p => ({
      size: "sm",
      ...defaults,
      ...p,
      onClick: e => {
        changeMonth(addMonths(shown, direction));
        applyFunctionIfNotNil(p.onClick, e);
      },
      buttonProps: {
        ...defaults.buttonProps,
        ...p.buttonProps,
        className: `flex size-8 items-center justify-center rounded-full bg-transparent text-soft-text hover:bg-medium-bg
          ${p.buttonProps?.className ?? ""}`,
      },
    }))} />
  );

  const renderDay = (day) => {
    const key = dayKey(day);
    const isToday = isSameDay(day, today);
    const isChosen = isSameDay(day, chosen);
    const outside = day.getMonth() !== shown.getMonth();
    const hasMark = marked.has(key);
    const dayLabel = format(day, DAY_LABEL);
    const numberClass = (isToday && "bg-primary font-app-semibold text-white")
      || (isChosen && "bg-primary/20 font-app-semibold text-strong-text")
      || (outside && "text-soft-text")
      || "text-strong-text";

    return (
      <button key={key} { ...mergeProps("day", p => ({
        ...p,
        type: "button",
        "data-date": key,
        "data-outside-month": outside ? "true" : "false",
        "data-marked": hasMark ? "true" : undefined,
        "data-in-range": inRange(day) ? "true" : undefined,
        "aria-label": hasMark ? `${dayLabel}, ${mergedLabels.marked}` : dayLabel,
        "aria-current": isToday ? "date" : undefined,
        "aria-pressed": isChosen,
        onClick: e => {
          chooseDay(day, e);
          applyFunctionIfNotNil(p.onClick, e);
        },
        className: `flex h-9 min-w-0 cursor-pointer flex-col items-center justify-center gap-px
          ${inRange(day) ? "bg-primary/10" : "bg-transparent"} hover:brightness-soft`,
      }))}>
        <span aria-hidden="true" className={`flex size-7 items-center justify-center rounded-full text-app-xs ${numberClass}`}>
          {day.getDate()}
        </span>
        <span aria-hidden="true" className={`size-1 rounded-full ${hasMark ? "bg-soft-text" : "bg-transparent"}`} />
      </button>
    );
  };

  return (
    <div { ...mergeProps("container", p => ({
      ...p,
      id,
      "data-component": "MiniCalendar",
      "data-month": dayKey(shown),
      className: "flex select-none flex-col gap-app-xxs text-strong-text",
    }))}>
      <div { ...mergeProps("header", p => ({
        ...p,
        className: "flex items-center gap-app-xxs",
      }))}>
        <span { ...mergeProps("title", p => ({
          ...p,
          "aria-live": "polite",
          className: "min-w-0 grow truncate px-app-xs text-app-sm font-app-semibold first-letter:uppercase",
        }))}>
          {format(shown, MONTH_TITLE)}
        </span>
        {!hideArrows && arrow("PreviousButton", {
          id: `${id}-previous`,
          icon: FaChevronLeft,
          buttonProps: { "aria-label": mergedLabels.previousMonth },
        }, -1)}
        {!hideArrows && arrow("NextButton", {
          id: `${id}-next`,
          icon: FaChevronRight,
          buttonProps: { "aria-label": mergedLabels.nextMonth },
        }, 1)}
      </div>

      <div aria-hidden="true" className="grid grid-cols-7">
        {days.slice(0, 7).map(day =>
          <span key={day.getDay()} { ...mergeProps("weekday", p => ({
            ...p,
            className: "truncate text-center text-app-xs uppercase text-soft-text",
          }))}>
            {format(day, { weekday: "narrow" })}
          </span>
        )}
      </div>

      <div { ...mergeProps("days", p => ({
        ...p,
        ...(swipeable && swipeProps(p)),
        "data-swipeable": swipeable ? "true" : undefined,
        className: `grid grid-cols-7 ${swipeable ? "touch-pan-y touch-pinch-zoom" : ""}`,
      }))}>
        {days.map(renderDay)}
      </div>
    </div>
  );
};

MiniCalendar.propTypes = propTypes;
MiniCalendar.defaultProps = defaultProps;
