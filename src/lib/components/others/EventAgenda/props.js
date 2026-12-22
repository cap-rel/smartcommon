import PropTypes from "prop-types";

import { VIEWS, DEFAULT_VIEWS, calendarShape, eventShape } from "../EventCalendar/props";

const dateType = PropTypes.oneOfType([
  PropTypes.instanceOf(Date),
  PropTypes.string,
  PropTypes.number,
]);

export const propTypes = {
  id: PropTypes.string,

  /** Events and calendars, as EventCalendar takes them */
  events: PropTypes.arrayOf(eventShape),
  calendars: PropTypes.arrayOf(calendarShape),
  /** Views offered, in this order */
  views: PropTypes.arrayOf(PropTypes.oneOf(VIEWS)),

  /** Controlled view; uncontrolled with defaultView */
  view: PropTypes.oneOf(VIEWS),
  defaultView: PropTypes.oneOf(VIEWS),
  /** Controlled day the agenda is on; uncontrolled with defaultDate (default: today) */
  date: dateType,
  defaultDate: dateType,
  /** Controlled ids of the unchecked calendars; uncontrolled with defaultHiddenCalendarIds */
  hiddenCalendarIds: PropTypes.array,
  defaultHiddenCalendarIds: PropTypes.array,

  /** Days with a dot in the month under the title; by default the days of the events of the checked calendars */
  markedDates: PropTypes.arrayOf(dateType),
  /** First day of the week: 0 Sunday, 1 Monday */
  weekStartsOn: PropTypes.number,
  /** Locale of the dates (Intl), browser's by default */
  locale: PropTypes.oneOfType([PropTypes.string, PropTypes.arrayOf(PropTypes.string)]),
  /** The events are being read: a spinner in place of the calendar */
  loading: PropTypes.bool,

  /** Nodes of the app at the start of the bar (a way back) */
  leading: PropTypes.node,
  /** Nodes of the app at the end of the bar, before the today button (a search) */
  actions: PropTypes.node,
  /** Under the bar, above the calendar: the notices of the app (offline, days kept...) */
  children: PropTypes.node,
  /** Without the menu (☰) of the views and the calendars */
  hideDrawer: PropTypes.bool,
  /** (domEvent) the "+" button is touched: the button shows when given */
  onCreate: PropTypes.func,
  /** Choices of the "+" button, opened as a speed-dial: [{ icon, label, onClick, color }]; onCreate is then not called */
  createActions: PropTypes.arrayOf(PropTypes.shape({
    icon: PropTypes.elementType,
    label: PropTypes.string,
    onClick: PropTypes.func,
    color: PropTypes.string,
  })),

  /** (view) when the view changes */
  onViewChange: PropTypes.func,
  /** (date) when the day changes: title, month, today button, a finger swiped across the calendar */
  onDateChange: PropTypes.func,
  /** (ids) when a calendar is checked or unchecked */
  onHiddenCalendarIdsChange: PropTypes.func,
  /** Given to the calendar as they are (see EventCalendar) */
  onRangeChange: PropTypes.func,
  onEventClick: PropTypes.func,
  onEventChange: PropTypes.func,
  onEventMoveRefused: PropTypes.func,
  onEventMenu: PropTypes.func,
  onSlotClick: PropTypes.func,
  onDayClick: PropTypes.func,

  labels: PropTypes.shape({
    /** Name of the title of the days shown, which unrolls the month: "{title}" is replaced by the title */
    pickDay: PropTypes.string,
    /** Name of the today button: "{day}" is replaced by today, written in full */
    todayOf: PropTypes.string,
    /** Name of the menu button */
    openMenu: PropTypes.string,
    /** Title of the menu */
    menu: PropTypes.string,
    /** Name of the list of views of the menu */
    views: PropTypes.string,
    /** Name of the "+" button */
    create: PropTypes.string,
  }),

  /** Props of the calendar (hours, steps, labels...), laid over the ones of the agenda */
  EventCalendar: PropTypes.object,
  /** Props of the month under the title */
  MiniCalendar: PropTypes.object,
  /** Props of the bar */
  Navbar: PropTypes.object,
  /** Props of the menu (a Panel) */
  Drawer: PropTypes.object,
  /** Props of the "+" button (a FAB) */
  FAB: PropTypes.object,

  containerProps: PropTypes.object,
  barButtonProps: PropTypes.object,
  titleButtonProps: PropTypes.object,
  todayButtonProps: PropTypes.object,
  menuButtonProps: PropTypes.object,
  drawerItemProps: PropTypes.object,
  miniProps: PropTypes.object,
  bodyProps: PropTypes.object,
};

export const defaultProps = {
  id: "event-agenda",
  events: [],
  calendars: [],
  views: DEFAULT_VIEWS,
  defaultView: "day",
  weekStartsOn: 1,
  locale: "default",
  loading: false,
  hideDrawer: false,
};

export const DEFAULT_LABELS = {
  pickDay: "{title}, choose a day",
  todayOf: "Today, {day}",
  openMenu: "Open the menu",
  menu: "Menu",
  views: "Views",
  create: "New",
};
