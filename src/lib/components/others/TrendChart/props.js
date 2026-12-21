import PropTypes from "prop-types";

// A value of a point: a number, a numeric string (Dolibarr amounts), or
// null for a missing one, drawn as a hole in the line.
const valueType = PropTypes.oneOfType([PropTypes.number, PropTypes.string]);

export const seriesShape = PropTypes.shape({
  /** Identifies the series: the `trend` prop names it by this key */
  key: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
  /** Name shown in the legend, at the end of the line, in the tooltip and the table */
  label: PropTypes.string,
  /** One value per category, in the same order; null leaves a hole */
  values: PropTypes.arrayOf(valueType),
});

export const alertZoneShape = PropTypes.shape({
  /** Upper bound of the zone at each point (null: no zone there), or one number for a flat bound */
  values: PropTypes.oneOfType([PropTypes.arrayOf(valueType), valueType]),
  /** Overrides labels.alertZone */
  label: PropTypes.string,
});

export const propTypes = {
  id: PropTypes.string,
  /** Labels of the abscissa, one per point, oldest first ("Jan 26", "Feb 26"...) */
  categories: PropTypes.arrayOf(PropTypes.oneOfType([PropTypes.string, PropTypes.number])),
  /** At most 4 series, all in the unit of the single value axis. Colours and marker shapes follow
   * the position in the array: put null in place of a hidden series to keep those of the others */
  series: PropTypes.arrayOf(seriesShape),
  /** Key of the series whose least-squares line is drawn (see linearTrend) */
  trend: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  /** Shaded zone from the bottom of the chart up to a bound, warning colour, with its icon and label */
  alertZone: alertZoneShape,
  /** (value) => text of a value in the tooltip, the table and, without formatTick, the ticks */
  formatValue: PropTypes.func,
  /** (value) => text of a tick of the value axis, shorter if need be ("12 k€") */
  formatTick: PropTypes.func,
  /** Locale of the default number format and of the trend variation (Intl), browser's by default */
  locale: PropTypes.oneOfType([PropTypes.string, PropTypes.arrayOf(PropTypes.string)]),
  /** Height of the drawing in pixels (120 at least), category labels included; legend and table come on top */
  height: PropTypes.number,

  labels: PropTypes.shape({
    /** Accessible name of the chart */
    chart: PropTypes.string,
    /** How to read it with the keyboard, and where the table is */
    keyboardHint: PropTypes.string,
    /** (series, value, category) => sentence of the summary read by screen readers; category is
     * null for a series without any value */
    lastValue: PropTypes.func,
    /** (trendName, change) => sentence of the summary on the variation of the trend */
    trendChange: PropTypes.func,
    /** Said, and in the table read by screen readers, for a missing value (shown as a dash) */
    missing: PropTypes.string,
    /** (seriesLabel) => name of the trend line of that series */
    trendOf: PropTypes.oneOfType([PropTypes.func, PropTypes.string]),
    alertZone: PropTypes.string,
    /** Header of the category column of the table */
    category: PropTypes.string,
    showTable: PropTypes.string,
    hideTable: PropTypes.string,
    /** Shown instead of the chart when no series has a value */
    empty: PropTypes.string,
  }),

  containerProps: PropTypes.object,
  legendProps: PropTypes.object,
  chartProps: PropTypes.object,
  svgProps: PropTypes.object,
  tooltipProps: PropTypes.object,
  TableButton: PropTypes.object,
  tableProps: PropTypes.object,
  emptyProps: PropTypes.object,
};

export const defaultProps = {
  categories: [],
  series: [],
  trend: null,
  alertZone: null,
  locale: "default",
  height: 240,
};

export const DEFAULT_LABELS = {
  chart: "Chart",
  keyboardHint: "Left and right arrows: read the values point by point. Home and End: first and last point. "
    + "Escape: hide the reading. The button under the chart shows every value in a table.",
  lastValue: (series, value, category) => (category === null || category === undefined
    ? `${series}: ${value}.`
    : `${series}, last value: ${value} (${category}).`),
  trendChange: (trend, change) => `${trend}: ${change} from its start to its end.`,
  missing: "no value",
  trendOf: (series) => `${series} trend`,
  alertZone: "Alert zone",
  category: "Period",
  showTable: "Show the values",
  hideTable: "Hide the values",
  empty: "No data to display",
};
