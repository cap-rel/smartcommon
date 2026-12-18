import PropTypes from "prop-types";

// Views in the order of the view switch: the time grid ones, the month, then
// the list.
export const VIEWS = ["day", "threeDays", "week", "month", "list"];

// Offered when the app gives no `views`: the list came later, an app that
// wants it asks for it (its view switch would grow a button otherwise).
export const DEFAULT_VIEWS = ["day", "threeDays", "week", "month"];

const dateType = PropTypes.oneOfType([
  PropTypes.instanceOf(Date),
  PropTypes.string,
  PropTypes.number,
]);

export const eventShape = PropTypes.shape({
  id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
  /** Id of the calendar the event belongs to: gives its colour and lets the calendar list hide it */
  calendarId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  title: PropTypes.node,
  /** Date, ISO string, or timestamp in seconds or milliseconds. "YYYY-MM-DD" is a local day */
  start: dateType.isRequired,
  /** Exclusive end. Missing: one step, or the whole day for an all-day event */
  end: dateType,
  allDay: PropTypes.bool,
  /** Grey, read-only block: the time is taken, the title is the one given (labels.busy when none) */
  busy: PropTypes.bool,
  /** Second line under the hours of a block of the time grid (the customer, the place): cut when the block is short */
  subtitle: PropTypes.node,
  /** Done: faded, its title struck through, in every view; told to screen readers (labels.done) */
  done: PropTypes.bool,
  /** Late (over and not done): a red dot in the corner of its block; told to screen readers (labels.late) */
  late: PropTypes.bool,
  /** Pointed at by the app (the event a link led to): lifted by a shadow in every view while the other events recede, never behind the "+N" of a month day, scrolled into view once; aria-current */
  highlighted: PropTypes.bool,
  /** Can be dragged (time grid, all-day row, month grid); overrides the calendar's `editable` either way */
  editable: PropTypes.bool,
});

export const calendarShape = PropTypes.shape({
  id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
  label: PropTypes.node,
  /** Any CSS colour, a theme token included ("var(--color-secondary)"). Default: the primary colour */
  color: PropTypes.string,
});

export const propTypes = {
  id: PropTypes.string,
  events: PropTypes.arrayOf(eventShape),
  calendars: PropTypes.arrayOf(calendarShape),

  /** Controlled view; uncontrolled with defaultView */
  view: PropTypes.oneOf(VIEWS),
  defaultView: PropTypes.oneOf(VIEWS),
  /** Views offered by the view switch (hidden with fewer than two) */
  views: PropTypes.arrayOf(PropTypes.oneOf(VIEWS)),

  /** Controlled anchor date; uncontrolled with defaultDate (default: today) */
  date: dateType,
  defaultDate: dateType,

  /** Controlled ids of the unchecked calendars; uncontrolled with defaultHiddenCalendarIds */
  hiddenCalendarIds: PropTypes.array,
  defaultHiddenCalendarIds: PropTypes.array,

  /** First hour shown (0-23) */
  startHour: PropTypes.number,
  /** Hour the grid ends at (1-24) */
  endHour: PropTypes.number,
  /** Minutes of one slot of the grid */
  step: PropTypes.number,
  /** Minutes a drag on the time grid snaps to (15 on a grid of 30); `step` when not given */
  dragStep: PropTypes.number,
  /** Height of one hour, in pixels */
  hourHeight: PropTypes.number,
  /** Lines of events in a day of the month view; a busier day shows one less and "+N" */
  monthEventRows: PropTypes.number,
  /** Lines of the title of an event in the month view: past one, it wraps (a phone), its time leaves the line and the event is a tinted label */
  monthEventLines: PropTypes.number,
  /** First day of the week: 0 Sunday, 1 Monday */
  weekStartsOn: PropTypes.number,
  /** Locale of the dates and hours (Intl), browser's by default */
  locale: PropTypes.oneOfType([PropTypes.string, PropTypes.arrayOf(PropTypes.string)]),

  /** Events can be dragged, unless they say otherwise (event.editable): on the time grid (move, stretch), and by whole days, their hours kept, in the all-day row and the month grid */
  editable: PropTypes.bool,

  /** Without the toolbar (previous, today, next, title, views): the app moves the calendar by `date` and `view` */
  hideToolbar: PropTypes.bool,
  /** Without the checkable list of calendars: they still give their colours, the app hides them by `hiddenCalendarIds` */
  hideCalendarList: PropTypes.bool,
  /** A finger swiped across the days shows the next ones (to the left) or the previous ones (to the right), as the arrows; a mouse never swipes */
  swipeable: PropTypes.bool,
  /** The week number of the days shown (ISO 8601) in the corner of the day, three days and week views, in place of the all-day label */
  weekNumbers: PropTypes.bool,
  /** Milliseconds a moved event stays on the bar at a side of the calendar before it shows the previous or next days (the agenda of DoliCal: 1500); 0, no bars */
  dragPageDelay: PropTypes.number,

  /** (event, domEvent) on a touched event; busy events never call it */
  onEventClick: PropTypes.func,
  /** ({ event, start, end }, domEvent) at the end of a drag: the app updates its events, or not */
  onEventChange: PropTypes.func,
  /** (event, domEvent) on a right click of an event, the key of the menu (on the event under the mouse, else the focused one), or a finger that holds it (lifted without moving when it drags): the app opens its menu at domEvent's clientX / clientY; busy events never call it */
  onEventMenu: PropTypes.func,
  /** (event, domEvent) when an event that does not move is dragged (a mouse that moves, a finger held then moved) or gets an arrow key: the app says why; the browser's menu of a long press then stays shut */
  onEventMoveRefused: PropTypes.func,
  /** ({ start, end, allDay }, domEvent) on a touched free slot or all-day cell */
  onSlotClick: PropTypes.func,
  /** (date, domEvent) on a touched day or "+N" of the month view, when the day view is not offered */
  onDayClick: PropTypes.func,
  onViewChange: PropTypes.func,
  onDateChange: PropTypes.func,
  /** ({ start, end, view }) when the shown days change, on mount included; end is exclusive */
  onRangeChange: PropTypes.func,
  onHiddenCalendarIdsChange: PropTypes.func,

  labels: PropTypes.shape({
    today: PropTypes.string,
    previous: PropTypes.string,
    next: PropTypes.string,
    day: PropTypes.string,
    threeDays: PropTypes.string,
    week: PropTypes.string,
    month: PropTypes.string,
    list: PropTypes.string,
    allDay: PropTypes.string,
    calendars: PropTypes.string,
    busy: PropTypes.string,
    /** Accessible name of "+N": "{count}" is replaced by N */
    more: PropTypes.string,
    /** Told to screen readers after the title of a done event, and of a late one */
    done: PropTypes.string,
    late: PropTypes.string,
    /** Written in the list view when none of its days has an event */
    noEvents: PropTypes.string,
    /** Accessible description of a draggable event: its keyboard keys */
    moveHint: PropTypes.string,
    /** Same, for an event dragged by days (all-day row, month grid) */
    moveDayHint: PropTypes.string,
    /** With weekNumbers, written in the corner: "{number}" is replaced by the week number ("51", "52–53") */
    weekNumber: PropTypes.string,
    /** Its accessible name */
    weekNumberName: PropTypes.string,
    /** On the bars that turn the page during a drag (dragPageDelay), by view; "{count}" is replaced by the days of the three days view */
    previousDay: PropTypes.string,
    nextDay: PropTypes.string,
    previousDays: PropTypes.string,
    nextDays: PropTypes.string,
    previousWeek: PropTypes.string,
    nextWeek: PropTypes.string,
    previousMonth: PropTypes.string,
    nextMonth: PropTypes.string,
  }),

  containerProps: PropTypes.object,
  toolbarProps: PropTypes.object,
  PreviousButton: PropTypes.object,
  TodayButton: PropTypes.object,
  NextButton: PropTypes.object,
  titleProps: PropTypes.object,
  viewSwitchProps: PropTypes.object,
  ViewButton: PropTypes.object,
  calendarListProps: PropTypes.object,
  calendarItemProps: PropTypes.object,
  bodyProps: PropTypes.object,
  headerProps: PropTypes.object,
  dayHeaderProps: PropTypes.object,
  allDayCellProps: PropTypes.object,
  gutterProps: PropTypes.object,
  dayColumnProps: PropTypes.object,
  slotProps: PropTypes.object,
  eventProps: PropTypes.object,
  resizeHandleProps: PropTypes.object,
  dragPreviewProps: PropTypes.object,
  pageBarProps: PropTypes.object,
  scrollBandProps: PropTypes.object,
  nowLineProps: PropTypes.object,
  monthHeaderProps: PropTypes.object,
  weekdayProps: PropTypes.object,
  weekProps: PropTypes.object,
  monthDayProps: PropTypes.object,
  moreProps: PropTypes.object,
  listDayProps: PropTypes.object,
  listDateProps: PropTypes.object,
  emptyProps: PropTypes.object,
};

export const defaultProps = {
  id: "event-calendar",
  events: [],
  calendars: [],
  defaultView: "week",
  views: DEFAULT_VIEWS,
  defaultHiddenCalendarIds: [],
  startHour: 7,
  endHour: 20,
  step: 30,
  hourHeight: 48,
  monthEventRows: 3,
  monthEventLines: 1,
  weekStartsOn: 1,
  locale: "default",
  editable: false,
  hideToolbar: false,
  hideCalendarList: false,
  swipeable: false,
  weekNumbers: false,
  dragPageDelay: 0,
};

export const DEFAULT_LABELS = {
  today: "Today",
  previous: "Previous",
  next: "Next",
  day: "Day",
  threeDays: "3 days",
  week: "Week",
  month: "Month",
  list: "List",
  allDay: "All day",
  calendars: "Calendars",
  busy: "Busy",
  more: "{count} more",
  done: "Done",
  late: "Late",
  noEvents: "No events",
  moveHint: "Arrow keys: move by one step or one day. Shift + up or down arrow: change the end.",
  moveDayHint: "Left or right arrow: move by one day. Up or down arrow: by one week.",
  weekNumber: "W{number}",
  weekNumberName: "Week {number}",
  previousDay: "Previous day",
  nextDay: "Next day",
  previousDays: "Previous {count} days",
  nextDays: "Next {count} days",
  previousWeek: "Previous week",
  nextWeek: "Next week",
  previousMonth: "Previous month",
  nextMonth: "Next month",
};
