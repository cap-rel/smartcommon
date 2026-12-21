import PropTypes from "prop-types";

const dateType = PropTypes.oneOfType([
  PropTypes.instanceOf(Date),
  PropTypes.string,
  PropTypes.number,
]);

export const propTypes = {
  id: PropTypes.string,

  /** Controlled chosen day; uncontrolled with defaultDate (default: today) */
  date: dateType,
  defaultDate: dateType,
  /** Controlled month shown (any day of it); uncontrolled with defaultMonth, it follows the chosen day */
  month: dateType,
  defaultMonth: dateType,

  /** Days shown beside it, as { start, end } (end exclusive): tinted, as the week of an agenda */
  range: PropTypes.shape({ start: dateType, end: dateType }),
  /** Days with something on them (Date or "YYYY-MM-DD"): a dot under their number */
  markedDates: PropTypes.arrayOf(dateType),
  /** First day of the week: 0 Sunday, 1 Monday */
  weekStartsOn: PropTypes.number,
  /** Locale of the month and the days (Intl), browser's by default */
  locale: PropTypes.oneOfType([PropTypes.string, PropTypes.arrayOf(PropTypes.string)]),

  /** Without the arrows of the month (a finger swipes it: swipeable) */
  hideArrows: PropTypes.bool,
  /** A finger swiped across the days shows the next month (to the left) or the previous one (to the right); a mouse never swipes */
  swipeable: PropTypes.bool,

  /** (date, domEvent) on a touched day */
  onDateChange: PropTypes.func,
  /** (first day of the month) when the month shown changes, by the arrows or a swipe */
  onMonthChange: PropTypes.func,

  labels: PropTypes.shape({
    previousMonth: PropTypes.string,
    nextMonth: PropTypes.string,
    /** Told to screen readers after a marked day */
    marked: PropTypes.string,
  }),

  containerProps: PropTypes.object,
  headerProps: PropTypes.object,
  titleProps: PropTypes.object,
  PreviousButton: PropTypes.object,
  NextButton: PropTypes.object,
  weekdayProps: PropTypes.object,
  daysProps: PropTypes.object,
  dayProps: PropTypes.object,
};

export const defaultProps = {
  id: "mini-calendar",
  markedDates: [],
  weekStartsOn: 1,
  locale: "default",
  hideArrows: false,
  swipeable: false,
};

export const DEFAULT_LABELS = {
  previousMonth: "Previous month",
  nextMonth: "Next month",
  marked: "with events",
};
