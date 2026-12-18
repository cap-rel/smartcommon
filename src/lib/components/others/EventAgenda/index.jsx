import { useEffect, useState } from "react";

import { applyFunctionIfNotNil, datetimeFormat } from "lib/utils";
import { useVariantMerger } from "lib/hooks";
import { useComponentLabels } from "lib/hooks/local/useComponentLabels";

import { DEFAULT_VIEWS, DEFAULT_LABELS as CALENDAR_LABELS } from "../EventCalendar/props";
import { addDays, getVisibleDays, startOfDay, toDate } from "../EventCalendar/layout";

import { PhoneAgenda } from "./PhoneAgenda";
import { markedDaysOf, periodTitleOf } from "./period";
import { propTypes, defaultProps, DEFAULT_LABELS } from "./props";

const TODAY_LABEL = { weekday: "long", day: "numeric", month: "long" };

/**
 * An agenda laid out as the usual agendas of a phone, around EventCalendar:
 * a bar with the title of the days shown, which unrolls a month to pick a
 * day (MiniCalendar), and a button back to today; under it the notices of
 * the app, then the calendar without its own bar, a finger swiped across it
 * showing the next or previous days, the week number in its corner.
 *
 * Display only, as EventCalendar: the events come in through props, the
 * view, the day and the checked calendars are each controlled when their
 * prop is given, else kept here. See docs/event-agenda.md.
 */
export const EventAgenda = (props) => {
  const { variantProps, mergeProps } = useVariantMerger("EventAgenda", props);

  const {
    id = "event-agenda",
    events = [],
    calendars = [],
    views = DEFAULT_VIEWS,
    view: viewProp,
    defaultView = "day",
    date: dateProp,
    defaultDate,
    hiddenCalendarIds: hiddenProp,
    defaultHiddenCalendarIds,
    markedDates,
    weekStartsOn = 1,
    locale = "default",
    loading = false,
    onViewChange,
    onDateChange,
    onHiddenCalendarIdsChange,
    labels,
  } = variantProps;

  const mergedLabels = { ...DEFAULT_LABELS, ...(labels ?? {}) };
  // The names of the views and of the list of calendars are the calendar's:
  // the app gives them once, to the calendar (props or theme)
  const calendarLabels = { ...CALENDAR_LABELS, ...useComponentLabels("EventCalendar", variantProps.EventCalendar?.labels) };

  // Today moves at midnight: read again each minute, as EventCalendar does,
  // for the number of the today button and the year of the title
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  const today = startOfDay(now);

  // View, day and unchecked calendars: each controlled when its prop is
  // given, else kept here (the rule of EventCalendar). The calendar under the
  // bar is always given them: both always show the same days.
  const [ownView, setOwnView] = useState(defaultView);
  const view = viewProp ?? ownView;
  const [ownDate, setOwnDate] = useState(() => toDate(defaultDate) ?? today);
  const date = startOfDay((dateProp === undefined ? ownDate : toDate(dateProp)) ?? today);
  const [ownHidden, setOwnHidden] = useState(() => defaultHiddenCalendarIds ?? []);
  const hiddenCalendarIds = hiddenProp ?? ownHidden;

  const changeView = (next) => {
    if (viewProp === undefined) {
      setOwnView(next);
    }
    applyFunctionIfNotNil(onViewChange, next);
  };

  const changeDate = (next) => {
    const day = startOfDay(next);
    if (dateProp === undefined) {
      setOwnDate(day);
    }
    applyFunctionIfNotNil(onDateChange, day);
  };

  // The menu of the phone (☰): a look, not a state the app keeps
  const [isDrawerOpen, setDrawerOpen] = useState(false);

  const changeHidden = (ids) => {
    if (hiddenProp === undefined) {
      setOwnHidden(ids);
    }
    applyFunctionIfNotNil(onHiddenCalendarIdsChange, ids);
  };

  // Intl throws on a malformed locale: the browser's one rather than a
  // broken page (as EventCalendar)
  const format = (value, options) => {
    try {
      return datetimeFormat(value, options, locale);
    } catch {
      return datetimeFormat(value, options);
    }
  };

  // The days shown, computed here as the calendar does (same view, day and
  // first day of the week): the title and the tint of the month are right
  // at the first render, before the calendar says its range
  const days = getVisibleDays(view, date, weekStartsOn);
  const range = { start: days[0], end: addDays(days[days.length - 1], 1) };

  const agenda = {
    id,
    view,
    views,
    date,
    range,
    today,
    hiddenCalendarIds,
    loading,
    title: periodTitleOf({ view, date, range, format, short: true, now }),
    todayLabel: mergedLabels.todayOf.replace("{day}", format(today, TODAY_LABEL)),
    labels: mergedLabels,
    calendarLabels,
    markedDates: markedDates ?? markedDaysOf(events, hiddenCalendarIds),
    changeView,
    changeDate,
    changeHidden,
    isDrawerOpen,
    openDrawer: () => setDrawerOpen(true),
    closeDrawer: () => setDrawerOpen(false),
  };

  return <PhoneAgenda agenda={agenda} variantProps={variantProps} mergeProps={mergeProps} />;
};

EventAgenda.propTypes = propTypes;
EventAgenda.defaultProps = defaultProps;
