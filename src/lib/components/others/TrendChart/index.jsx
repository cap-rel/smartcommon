import { useEffect, useId, useLayoutEffect, useState } from "react";
import { FaTriangleExclamation } from "react-icons/fa6";
import { isFunction, isNil, isPlainObject, isUndefined, omitBy } from "lodash";

import { applyFunctionIfNotNil, createLogger } from "lib/utils";
import { useVariantMerger } from "lib/hooks";
import { Button } from "lib/components";

import { propTypes, defaultProps, DEFAULT_LABELS } from "./props";
import { chartValue, labelStep, niceScale, segmentsOf, spreadLabels, textWidth } from "./layout";
import { linearTrend } from "./trend";

const log = createLogger("TrendChart");

// Series colours, in this order and never cycled: the order is what keeps
// two neighbouring lines apart for colour-blind readers (blue, orange, aqua,
// yellow, checked for protanopia and deuteranopia on the light and dark
// surfaces, cf the --color-chart-* tokens of theme.css). A fifth series would
// need a fifth hue that no order can keep apart: it is not drawn. The
// classes are written out whole for Tailwind to generate them.
// Each position has its shape too, drawn on the last point, the point read,
// a value alone and in the legend: the colour is never the only way to tell
// the series apart, even where a line has no name at its end.
const SERIES_STYLES = [
  { line: "stroke-chart-1", dot: "fill-chart-1", shape: "circle" },
  { line: "stroke-chart-2", dot: "fill-chart-2", shape: "square" },
  { line: "stroke-chart-3", dot: "fill-chart-3", shape: "triangle" },
  { line: "stroke-chart-4", dot: "fill-chart-4", shape: "diamond" },
];

// Before the first measure, and where nothing is measured (tests, a hidden
// parent): a phone width, the size of text-app-xs.
const DEFAULT_WIDTH = 320;
const DEFAULT_FONT_SIZE = 12;

const DEFAULT_HEIGHT = 240;
// Below this, the ticks and the category labels leave no room for the lines.
const MIN_HEIGHT = 120;

// Room of the plot that the names at the end of the lines may take. Past
// it, the legend names the lines alone.
const END_LABELS_MAX_SHARE = 0.3;

const DOT_RADIUS = 4;
// Half-width of the widest marker (the triangle) and its outline.
const MARKER_REACH = 6;
// From the last point to the start of its name: the marker, then room for a
// leader line when the name had to move.
const END_LABEL_OFFSET = MARKER_REACH + 12;
// Size of the markers in the legend and the tooltip, beside 12 px text.
const KEY_MARKER_RADIUS = 3.5;
// Gap between the plot edges and the outer points, at most
const MAX_INSET = 12;
const MISSING = "–";

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

// 0.1 px is finer than any screen and keeps the paths short.
const round = (value) => Math.round(value * 10) / 10;

const pointsOf = (points) => points.map(([x, y]) => `${round(x)},${round(y)}`).join(" ");

// Marker of a series centred on (x, y). Every shape has the area of the
// circle of `radius`, so that none weighs more than the others.
const SeriesMarker = ({ shape, x, y, radius, ...attributes }) => {
  if (shape === "square") {
    const half = radius * Math.sqrt(Math.PI) / 2;
    return (
      <rect data-marker={shape} x={round(x - half)} y={round(y - half)} width={round(2 * half)} height={round(2 * half)} {...attributes} />
    );
  }
  if (shape === "triangle") {
    const side = radius * Math.sqrt(4 * Math.PI / Math.sqrt(3));
    const outer = side / Math.sqrt(3);
    return (
      <polygon data-marker={shape} points={pointsOf([[x, y - outer], [x + side / 2, y + outer / 2], [x - side / 2, y + outer / 2]])} {...attributes} />
    );
  }
  if (shape === "diamond") {
    const half = radius * Math.sqrt(Math.PI / 2);
    return (
      <polygon data-marker={shape} points={pointsOf([[x, y - half], [x + half, y], [x, y + half], [x - half, y]])} {...attributes} />
    );
  }
  return <circle data-marker="circle" cx={round(x)} cy={round(y)} r={radius} {...attributes} />;
};

// A bit of the line with the marker of the series, for the legend and the
// tooltip: what the reader looks for on the drawing.
const SeriesKey = ({ style }) => (
  <svg aria-hidden="true" width={20} height={12} className="shrink-0 overflow-visible">
    <line x1={1} x2={19} y1={6} y2={6} strokeWidth={2} strokeLinecap="round" className={style.line} />
    <SeriesMarker
      shape={style.shape}
      x={10}
      y={6}
      radius={KEY_MARKER_RADIUS}
      strokeWidth={1.5}
      className={`${style.dot} stroke-soft-bg`}
    />
  </svg>
);

// Upper bound of the alert zone at each point: one number repeats, an array
// is read point by point, anything else draws no zone.
const zoneBoundsOf = (zone, count) => {
  if (!isPlainObject(zone)) {
    return null;
  }
  const flat = Array.isArray(zone.values) ? null : chartValue(zone.values);
  const bounds = Array.from({ length: count }, (_, index) => (Array.isArray(zone.values)
    ? chartValue(zone.values[index])
    : flat));
  return bounds.some((bound) => bound !== null) ? bounds : null;
};

// Width of the chart and its font size, followed through ResizeObserver: the
// drawing is laid out in real pixels, so its texts keep the app's text size
// on a 412 px phone as on a desktop, where a viewBox would scale them.
// Measured before the first paint, so that the chart never shows at the
// default width first.
const useChartBox = () => {
  const [element, setElement] = useState(null);
  const [box, setBox] = useState({ width: 0, fontSize: 0 });

  useLayoutEffect(() => {
    if (!element) {
      return undefined;
    }
    const measure = () => {
      const width = Math.floor(element.getBoundingClientRect?.()?.width ?? 0);
      const fontSize = parseFloat(window.getComputedStyle?.(element)?.fontSize) || 0;
      setBox((previous) => (previous.width === width && previous.fontSize === fontSize
        ? previous
        : { width, fontSize }));
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      return undefined;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);

  return { element, setElement, box };
};

/**
 * Line chart of values over equally spaced categories (12 months...), on a
 * single value axis: up to 4 series, the least-squares trend line of one of
 * them, and an alert zone shaded from the bottom up to a bound.
 *
 * Display only: data in through props, nothing fetched. The pointer or the
 * arrow keys read every series at one category; a button shows the same
 * values in a table. See docs/trend-chart.md.
 */
export const TrendChart = (props) => {
  const { variantProps, mergeProps } = useVariantMerger("TrendChart", props);

  const {
    id,
    categories = [],
    series = [],
    trend = null,
    alertZone = null,
    formatValue,
    formatTick,
    locale = "default",
    height = DEFAULT_HEIGHT,
    labels,
  } = variantProps;

  // A label left undefined keeps its default: `labels={{ chart: undefined }}`
  // must not leave the chart without a name.
  const mergedLabels = { ...DEFAULT_LABELS, ...(isPlainObject(labels) ? omitBy(labels, isUndefined) : {}) };
  // Sentences built from values: a function, the default one otherwise.
  const sentence = (key, ...args) => String((isFunction(mergedLabels[key]) ? mergedLabels[key] : DEFAULT_LABELS[key])(...args));
  const generatedId = useId();
  const chartId = id ?? `trend-chart-${generatedId}`;
  const summaryId = `${chartId}-summary`;
  const hintId = `${chartId}-hint`;
  const tableId = `${chartId}-table`;

  const { element, setElement, box } = useChartBox();
  const [activeIndex, setActiveIndex] = useState(null);
  const [isFocused, setIsFocused] = useState(false);
  const [isTableShown, setIsTableShown] = useState(false);

  const seriesList = Array.isArray(series) ? series : [];
  const tooManySeries = seriesList.length > SERIES_STYLES.length;
  useEffect(() => {
    if (tooManySeries) {
      log.warning(`only the first ${SERIES_STYLES.length} series are drawn, the others are left out`);
    }
  }, [tooManySeries]);

  // The colour goes with the position in the array, not with the rank among
  // the series drawn: a null in place of a hidden series keeps the others'.
  const shownSeries = seriesList
    .slice(0, SERIES_STYLES.length)
    .map((entry, index) => (isPlainObject(entry)
      ? {
        key: entry.key ?? index,
        label: isNil(entry.label) ? String(entry.key ?? index + 1) : String(entry.label),
        values: (Array.isArray(entry.values) ? entry.values : []).map(chartValue),
        style: SERIES_STYLES[index],
      }
      : null))
    .filter((entry) => entry !== null);

  const categoryList = Array.isArray(categories) ? categories : [];
  const count = shownSeries.reduce((longest, entry) => Math.max(longest, entry.values.length), categoryList.length);
  const valueAt = (entry, index) => entry.values[index] ?? null;
  const categoryOf = (index) => (isNil(categoryList[index]) ? String(index + 1) : String(categoryList[index]));

  // "1" names the series of key 1: a key read from a select or an URL is text.
  const trendSeries = isNil(trend) ? null : shownSeries.find((entry) => String(entry.key) === String(trend)) ?? null;
  const trendLine = trendSeries ? linearTrend(trendSeries.values) : null;
  const trendName = trendSeries
    ? (isFunction(mergedLabels.trendOf)
      ? String(mergedLabels.trendOf(trendSeries.label))
      : `${mergedLabels.trendOf ?? ""} ${trendSeries.label}`.trim())
    : null;
  const trendAt = (index) => trendLine?.values[index] ?? null;

  const zoneBounds = zoneBoundsOf(alertZone, count);
  const zoneLabel = alertZone?.label ?? mergedLabels.alertZone;
  const zoneAt = (index) => zoneBounds?.[index] ?? null;

  const intlLocale = locale === "default" ? undefined : locale;

  // A formatter of the app that throws or returns nothing must not take the
  // chart down: the raw number is still a reading.
  const formatWith = (formatter, value) => {
    if (value === null) {
      return MISSING;
    }
    try {
      const text = isFunction(formatter) ? formatter(value) : new Intl.NumberFormat(intlLocale).format(value);
      return isNil(text) ? String(value) : String(text);
    } catch {
      return String(value);
    }
  };
  const valueText = (value) => formatWith(formatValue, value);
  const tickText = (value) => formatWith(formatTick ?? formatValue, value);
  // What a screen reader says of a value: a dash alone is read as nothing,
  // or as "dash".
  const spokenValue = (value) => (value === null ? String(mergedLabels.missing) : valueText(value));

  let changeText = null;
  if (!isNil(trendLine?.change)) {
    try {
      changeText = new Intl.NumberFormat(intlLocale, {
        style: "percent",
        maximumFractionDigits: 0,
        signDisplay: "exceptZero",
      }).format(trendLine.change);
    } catch {
      changeText = `${Math.round(trendLine.change * 100)} %`;
    }
  }
  const trendTitle = changeText ? `${trendName} (${changeText})` : trendName;

  const hasData = shownSeries.some((entry) => entry.values.some((value) => value !== null));
  const chartHeight = Number.isFinite(height) && height > 0 ? Math.max(height, MIN_HEIGHT) : DEFAULT_HEIGHT;

  if (!hasData) {
    return (
      <div {...mergeProps("container", (p) => ({
        ...p,
        id: chartId,
        "data-component": "TrendChart",
        className: "min-w-0 text-app-xs",
      }), { forwardAttributes: true })}>
        <div {...mergeProps("empty", (p) => ({
          ...p,
          "data-empty": "true",
          style: { minHeight: chartHeight },
          className: "flex items-center justify-center text-app-sm text-medium-text",
        }))}>
          {mergedLabels.empty}
        </div>
      </div>
    );
  }

  // Layout, in pixels of the actual width. Top and bottom first: the value
  // scale depends on the plot height, the left margin on the tick texts, the
  // right margin on the names at the end of the lines.
  const width = box.width > 0 ? box.width : DEFAULT_WIDTH;
  const fontSize = box.fontSize > 0 ? box.fontSize : DEFAULT_FONT_SIZE;
  const top = Math.ceil(fontSize * 0.6) + 2;
  const bottom = Math.ceil(fontSize * 1.4) + 12;
  const plotHeight = Math.max(chartHeight - top - bottom, 20);
  const plotBottom = top + plotHeight;

  // One axis, from zero: a margin that drops reads against the same zero as
  // the turnover, and the alert zone starts at the bottom of the chart.
  const allValues = [
    ...shownSeries.flatMap((entry) => entry.values),
    ...(trendLine?.values ?? []),
    ...(zoneBounds ?? []),
  ].filter((value) => value !== null);
  const scale = niceScale(
    Math.min(0, ...allValues),
    Math.max(0, ...allValues),
    Math.max(Math.round(plotHeight / 48), 2),
  );
  // Halves, and the ratio first: values near ±1e308 must not overflow.
  const yOf = (value) => top + plotHeight * ((scale.max / 2 - value / 2) / (scale.max / 2 - scale.min / 2));

  const ticks = scale.ticks.map((value) => ({ value, text: tickText(value), y: yOf(value) }));
  const left = Math.ceil(Math.max(...ticks.map((tick) => textWidth(tick.text, fontSize)), 0)) + 8;

  // Names at the end of the lines that reach the last category, when two
  // lines or more need telling apart. Names that would touch are spread
  // apart and tied to their line by a leader line; a name wider than the
  // room allowed is left to the legend.
  const last = count - 1;
  const endRoom = width * END_LABELS_MAX_SHARE;
  const endCandidates = (shownSeries.length + (trendLine ? 1 : 0) < 2
    ? []
    : [
      ...shownSeries
        .filter((entry) => valueAt(entry, last) !== null)
        .map((entry) => ({ id: `series-${entry.key}`, text: entry.label, y: yOf(valueAt(entry, last)), isTrend: false })),
      ...(trendLine && trendLine.lastIndex === last
        ? [{ id: "trend", text: trendName, y: yOf(trendLine.end), isTrend: true }]
        : []),
    ])
    .filter((candidate) => textWidth(candidate.text, fontSize) + END_LABEL_OFFSET <= endRoom);
  const endHeights = spreadLabels(endCandidates.map((candidate) => candidate.y), fontSize + 2, top, plotBottom);
  const endLabels = endCandidates.map((candidate, index) => ({ ...candidate, labelY: endHeights[index] }));
  const right = endLabels.length > 0
    ? Math.ceil(Math.max(...endLabels.map((label) => textWidth(label.text, fontSize)))) + END_LABEL_OFFSET + 2
    : 8;

  const plotLeft = left;
  const plotWidth = Math.max(width - left - right, 20);
  const plotRight = plotLeft + plotWidth;
  // Points evenly spaced, inset from the plot edges by half their spacing,
  // 12 px at most: off the value axis, and the names at the end of the lines
  // start right past the plot, not over the grid. A single point is centred.
  const inset = count > 1 ? Math.min(plotWidth / count / 2, MAX_INSET) : plotWidth / 2;
  const spacing = count > 1 ? (plotWidth - 2 * inset) / (count - 1) : 0;
  const xOf = (index) => plotLeft + inset + spacing * index;

  const categoryWidths = Array.from({ length: count }, (_, index) => textWidth(categoryOf(index), fontSize));
  const step = labelStep(spacing, Math.max(...categoryWidths, 0) + fontSize);
  const categoryLabels = Array.from({ length: count }, (_, index) => index)
    .filter((index) => (last - index) % step === 0)
    .map((index) => ({
      index,
      text: categoryOf(index),
      // Kept inside the drawing: an outer label may be wider than the inset
      x: clamp(xOf(index), categoryWidths[index] / 2, width - categoryWidths[index] / 2),
    }));

  const pathOf = (indexes, valueOf) => indexes
    .map((index, position) => `${position === 0 ? "M" : "L"}${round(xOf(index))},${round(yOf(valueOf(index)))}`)
    .join("");

  // The zone reaches past its outer points: to the plot edge for the first
  // and the last point, half-way to the next point elsewhere. A zone set on
  // every point covers the whole width; a missing bound leaves a gap.
  const reach = (index) => (index === 0 || index === last ? inset : spacing / 2);
  const zoneSegments = segmentsOf(zoneBounds ?? []).map((indexes) => {
    const firstX = round(xOf(indexes[0]) - reach(indexes[0]));
    const lastX = round(xOf(indexes[indexes.length - 1]) + reach(indexes[indexes.length - 1]));
    const edge = [
      `M${firstX},${round(yOf(zoneAt(indexes[0])))}`,
      ...indexes.map((index) => `L${round(xOf(index))},${round(yOf(zoneAt(index)))}`),
      `L${lastX},${round(yOf(zoneAt(indexes[indexes.length - 1])))}`,
    ].join("");
    return { key: indexes[0], edge, area: `${edge}L${lastX},${round(plotBottom)}L${firstX},${round(plotBottom)}Z` };
  });

  const lastIndexWithData = () => {
    for (let index = last; index >= 0; index--) {
      if (shownSeries.some((entry) => valueAt(entry, index) !== null)) {
        return index;
      }
    }
    return last;
  };

  const lastValueIndexOf = (entry) => {
    for (let index = entry.values.length - 1; index >= 0; index--) {
      if (entry.values[index] !== null) {
        return index;
      }
    }
    return null;
  };

  // Read without touching anything, through aria-describedby: the last value
  // of each series, with its category, and where the trend goes.
  const summary = [
    ...shownSeries.map((entry) => {
      const index = lastValueIndexOf(entry);
      return index === null
        ? sentence("lastValue", entry.label, spokenValue(null), null)
        : sentence("lastValue", entry.label, valueText(valueAt(entry, index)), categoryOf(index));
    }),
    ...(changeText ? [sentence("trendChange", trendName, changeText)] : []),
  ].join(" ");

  const shownIndex = activeIndex !== null && activeIndex < count ? activeIndex : null;

  const indexAtPointer = (e) => {
    const rect = element?.getBoundingClientRect?.();
    const x = (e.clientX ?? 0) - (rect?.left ?? 0);
    // The nearest point: the reader aims at a month, not at a 2 px line
    return spacing > 0 ? clamp(Math.round((x - plotLeft - inset) / spacing), 0, last) : 0;
  };

  const readings = (index) => [
    ...shownSeries.map((entry) => ({
      id: `series-${entry.key}`,
      name: entry.label,
      value: valueText(valueAt(entry, index)),
      spoken: spokenValue(valueAt(entry, index)),
      style: entry.style,
    })),
    ...(trendLine && trendAt(index) !== null
      ? [{ id: "trend", name: trendName, value: valueText(trendAt(index)), spoken: spokenValue(trendAt(index)), isTrend: true }]
      : []),
    ...(zoneAt(index) !== null
      ? [{ id: "zone", name: zoneLabel, value: valueText(zoneAt(index)), spoken: spokenValue(zoneAt(index)), isZone: true }]
      : []),
  ];

  // What the tooltip shows, as one sentence for screen readers: read out
  // while the chart has the keyboard focus.
  const spokenReading = shownIndex === null
    ? ""
    : [categoryOf(shownIndex), ...readings(shownIndex).map((reading) => `${reading.name} ${reading.spoken}`)].join(", ");

  const KEY_MOVES = { ArrowLeft: -1, ArrowRight: 1 };
  const onChartKeyDown = (e) => {
    if (!isNil(KEY_MOVES[e.key])) {
      e.preventDefault();
      // Nothing read (Escape): an arrow starts again where the focus does
      setActiveIndex(shownIndex === null ? lastIndexWithData() : clamp(shownIndex + KEY_MOVES[e.key], 0, last));
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      setActiveIndex(e.key === "Home" ? 0 : last);
    } else if (e.key === "Escape" && shownIndex !== null) {
      // This Escape hides the reading only: the Modal or Panel the chart
      // sits in (useDialog) leaves an Escape already handled alone. With
      // nothing to hide, the Escape is theirs.
      e.preventDefault();
      setActiveIndex(null);
    }
  };

  const markerOf = (entry, index) => ({
    shape: entry.style.shape,
    x: xOf(index),
    y: yOf(valueAt(entry, index)),
    radius: DOT_RADIUS,
    strokeWidth: 2,
    className: `${entry.style.dot} stroke-soft-bg`,
  });

  // The visible dash of a missing value, said in words to screen readers
  const tableValue = (value) => (value === null
    ? <><span aria-hidden="true">{MISSING}</span><span className="sr-only">{mergedLabels.missing}</span></>
    : valueText(value));

  const showLegend = shownSeries.length >= 2 || !!trendLine || !!zoneBounds;
  const warningIcon = (className) => (
    <FaTriangleExclamation aria-hidden="true" className={`shrink-0 text-strong-warning ${className ?? ""}`} />
  );

  const tooltipX = shownIndex === null ? 0 : xOf(shownIndex);
  // On the side with more room, so that it never leaves the chart.
  const tooltipPosition = tooltipX > width / 2
    ? { top, right: width - tooltipX + 12 }
    : { top, left: tooltipX + 12 };

  return (
    <div {...mergeProps("container", (p) => ({
      ...p,
      id: chartId,
      "data-component": "TrendChart",
      className: "flex min-w-0 flex-col gap-app-xs text-app-xs text-strong-text",
    }), { forwardAttributes: true })}>

      {showLegend &&
        <ul {...mergeProps("legend", (p) => ({
          ...p,
          "data-legend": "true",
          className: "flex flex-wrap items-center gap-x-app-base gap-y-app-xxs text-medium-text",
        }))}>
          {shownSeries.map((entry) => (
            <li key={`series-${entry.key}`} data-legend-item={`series-${entry.key}`} className="flex items-center gap-app-xxs">
              <SeriesKey style={entry.style} />
              <span>{entry.label}</span>
            </li>
          ))}
          {trendLine &&
            <li data-legend-item="trend" className="flex items-center gap-app-xxs">
              <span aria-hidden="true" className="w-4 shrink-0 border-t-2 border-dashed border-medium-text" />
              <span>{trendTitle}</span>
            </li>
          }
          {zoneBounds &&
            <li data-legend-item="zone" className="flex items-center gap-app-xxs">
              <span aria-hidden="true" className="size-3 shrink-0 rounded-sm border border-strong-warning bg-warning/25" />
              {warningIcon()}
              <span>{zoneLabel}</span>
            </li>
          }
        </ul>
      }

      <div {...mergeProps("chart", (p) => ({
        ...p,
        ref: setElement,
        role: "group",
        tabIndex: 0,
        "aria-label": mergedLabels.chart,
        "aria-describedby": `${summaryId} ${hintId}`,
        onPointerDown: (e) => {
          setActiveIndex(indexAtPointer(e));
          applyFunctionIfNotNil(p.onPointerDown, e);
        },
        onPointerMove: (e) => {
          setActiveIndex(indexAtPointer(e));
          applyFunctionIfNotNil(p.onPointerMove, e);
        },
        // A finger lifted leaves the reading up until the next touch
        // elsewhere (blur): pointerleave follows every touch.
        onPointerLeave: (e) => {
          if (e.pointerType === "mouse") {
            setActiveIndex(null);
          }
          applyFunctionIfNotNil(p.onPointerLeave, e);
        },
        onFocus: (e) => {
          setIsFocused(true);
          setActiveIndex((current) => current ?? lastIndexWithData());
          applyFunctionIfNotNil(p.onFocus, e);
        },
        onBlur: (e) => {
          setIsFocused(false);
          setActiveIndex(null);
          applyFunctionIfNotNil(p.onBlur, e);
        },
        onKeyDown: (e) => {
          onChartKeyDown(e);
          applyFunctionIfNotNil(p.onKeyDown, e);
        },
        // pan-y: a vertical swipe still scrolls the page, a horizontal one
        // moves the reading from month to month.
        // min-w-0: the measured box may shrink in a grid or a flex row, the
        // drawing follows it.
        className: "relative w-full min-w-0 touch-pan-y select-none rounded-app-md outline-none focus-visible:ring-2 focus-visible:ring-primary",
      }))}>
        <svg {...mergeProps("svg", (p) => ({
          ...p,
          width,
          height: chartHeight,
          "aria-hidden": "true",
          className: "block overflow-visible",
        }))}>
          {/* Grid: solid hairlines, the bottom one a shade stronger */}
          {ticks.map((tick) => (
            <line
              key={`grid-${tick.value}`}
              data-grid-line={tick.value}
              x1={plotLeft}
              x2={plotRight}
              y1={round(tick.y)}
              y2={round(tick.y)}
              strokeWidth={1}
              strokeOpacity={tick.value === scale.min || tick.value === 0 ? 1 : 0.5}
              className="stroke-border"
              shapeRendering="crispEdges"
            />
          ))}
          {ticks.map((tick) => (
            <text
              key={`tick-${tick.value}`}
              data-tick={tick.value}
              x={plotLeft - 6}
              y={round(tick.y)}
              dy="0.32em"
              textAnchor="end"
              className="fill-medium-text tabular-nums"
            >
              {tick.text}
            </text>
          ))}
          {categoryLabels.map((label) => (
            <text
              key={`category-${label.index}`}
              data-category={label.index}
              x={round(label.x)}
              y={round(plotBottom + 10 + fontSize * 0.8)}
              textAnchor="middle"
              className="fill-medium-text"
            >
              {label.text}
            </text>
          ))}

          {/* Alert zone: a light wash under the data, its edge marked */}
          {zoneSegments.map((segment) => (
            <g key={`zone-${segment.key}`} data-alert-zone="true">
              <path d={segment.area} fillOpacity={0.16} className="fill-warning" />
              <path d={segment.edge} fill="none" strokeWidth={1} strokeOpacity={0.8} className="stroke-strong-warning" />
            </g>
          ))}

          {/* Trend: under the data lines, dashed, in the secondary text colour */}
          {trendLine &&
            <path
              data-trend-line="true"
              d={pathOf([trendLine.firstIndex, trendLine.lastIndex], trendAt)}
              fill="none"
              strokeWidth={1.5}
              strokeDasharray="6 4"
              strokeLinecap="round"
              className="stroke-medium-text"
            />
          }

          {shownIndex !== null &&
            <line
              data-crosshair="true"
              x1={round(xOf(shownIndex))}
              x2={round(xOf(shownIndex))}
              y1={top}
              y2={round(plotBottom)}
              strokeWidth={1}
              className="stroke-medium-text"
              shapeRendering="crispEdges"
            />
          }

          {shownSeries.map((entry) => {
            const segments = segmentsOf(Array.from({ length: count }, (_, index) => valueAt(entry, index)));
            const lastPoint = segments.length > 0 ? segments[segments.length - 1].at(-1) : null;
            return (
              <g key={`series-${entry.key}`} data-series={entry.key}>
                {segments.filter((indexes) => indexes.length > 1).map((indexes) => (
                  <path
                    key={indexes[0]}
                    d={pathOf(indexes, (index) => valueAt(entry, index))}
                    fill="none"
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    className={entry.style.line}
                  />
                ))}
                {/* A value between two holes has no line: its marker shows it */}
                {segments.filter((indexes) => indexes.length === 1).map(([index]) => (
                  <SeriesMarker key={`alone-${index}`} data-lone-point={index} {...markerOf(entry, index)} />
                ))}
                {lastPoint !== null && lastPoint !== shownIndex &&
                  <SeriesMarker data-end-dot="true" {...markerOf(entry, lastPoint)} />
                }
              </g>
            );
          })}

          {endLabels.map((label) => (
            <g key={label.id} data-end-label={label.id}>
              {Math.abs(label.labelY - label.y) > 1 &&
                <line
                  data-leader-line="true"
                  x1={round(xOf(last) + MARKER_REACH + 2)}
                  y1={round(label.y)}
                  x2={round(xOf(last) + END_LABEL_OFFSET - 2)}
                  y2={round(label.labelY)}
                  strokeWidth={1}
                  className="stroke-medium-text"
                />
              }
              <text
                x={round(xOf(last) + END_LABEL_OFFSET)}
                y={round(label.labelY)}
                dy="0.32em"
                className={label.isTrend ? "fill-medium-text" : "fill-strong-text"}
              >
                {label.text}
              </text>
            </g>
          ))}

          {/* Points read: the marker of each series, ringed with the surface colour */}
          {shownIndex !== null && shownSeries
            .filter((entry) => valueAt(entry, shownIndex) !== null)
            .map((entry) => (
              <SeriesMarker key={`active-${entry.key}`} data-active-dot={entry.key} {...markerOf(entry, shownIndex)} />
            ))}
        </svg>

        {shownIndex !== null &&
          <div {...mergeProps("tooltip", (p) => ({
            ...p,
            "aria-hidden": "true",
            "data-tooltip": "true",
            style: tooltipPosition,
            className: "pointer-events-none absolute z-10 flex max-w-[65%] flex-col gap-app-xxs rounded-app-md border border-border bg-soft-bg px-app-xs py-app-xxs shadow-md",
          }))}>
            <span className="text-medium-text">{categoryOf(shownIndex)}</span>
            {readings(shownIndex).map((reading) => (
              <span key={reading.id} data-reading={reading.id} className="flex items-center gap-app-xxs">
                {reading.isZone && warningIcon("size-3")}
                {reading.isTrend && <span aria-hidden="true" className="w-3 shrink-0 border-t-2 border-dashed border-medium-text" />}
                {reading.style && <SeriesKey style={reading.style} />}
                <span className="font-app-semibold tabular-nums text-strong-text">{reading.value}</span>
                <span className="text-medium-text">{reading.name}</span>
              </span>
            ))}
          </div>
        }
      </div>

      <span id={summaryId} className="sr-only">{summary}</span>
      <span id={hintId} className="sr-only">{mergedLabels.keyboardHint}</span>
      <span aria-live="polite" className="sr-only">{isFocused ? spokenReading : ""}</span>

      <div className="flex justify-end">
        <Button {...mergeProps("TableButton", (p) => ({
          id: `${chartId}-table-button`,
          size: "sm",
          variant: "ghost",
          label: isTableShown ? mergedLabels.hideTable : mergedLabels.showTable,
          ...p,
          onClick: (e) => {
            setIsTableShown((shown) => !shown);
            applyFunctionIfNotNil(p.onClick, e);
          },
          buttonProps: {
            ...p.buttonProps,
            "aria-expanded": isTableShown ? "true" : "false",
            // Only while the table exists: an id that names nothing is an error
            "aria-controls": isTableShown ? tableId : undefined,
            // The text colour of the page: the primary red of the ghost
            // variant reads under 4.5:1 at this size.
            className: `px-app-xs py-app-xxs text-app-xs text-strong-text ${p.buttonProps?.className ?? ""}`,
          },
        }))} />
      </div>

      {isTableShown &&
        <div className="overflow-x-auto">
          <table {...mergeProps("table", (p) => ({
            ...p,
            id: tableId,
            className: "w-full border-collapse text-app-xs",
          }))}>
            <caption className="sr-only">{mergedLabels.chart}</caption>
            <thead>
              <tr className="border-b border-border align-bottom text-medium-text">
                <th scope="col" className="px-app-xxs py-app-xxs text-left font-app-semibold">{mergedLabels.category}</th>
                {shownSeries.map((entry) => (
                  <th key={`series-${entry.key}`} scope="col" className="px-app-xxs py-app-xxs text-right font-app-semibold">
                    {entry.label}
                  </th>
                ))}
                {trendLine &&
                  <th scope="col" className="px-app-xxs py-app-xxs text-right font-app-semibold">{trendTitle}</th>
                }
                {zoneBounds &&
                  <th scope="col" className="px-app-xxs py-app-xxs text-right font-app-semibold">
                    {warningIcon("mr-1 inline size-3 align-[-0.1em]")}
                    {zoneLabel}
                  </th>
                }
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: count }, (_, index) => (
                <tr key={index} className="border-b border-border last:border-b-0">
                  <th scope="row" className="whitespace-nowrap px-app-xxs py-app-xxs text-left font-app-base text-medium-text">{categoryOf(index)}</th>
                  {shownSeries.map((entry) => (
                    <td key={`series-${entry.key}`} className="whitespace-nowrap px-app-xxs py-app-xxs text-right tabular-nums">
                      {tableValue(valueAt(entry, index))}
                    </td>
                  ))}
                  {trendLine &&
                    <td className="whitespace-nowrap px-app-xxs py-app-xxs text-right tabular-nums text-medium-text">{tableValue(trendAt(index))}</td>
                  }
                  {zoneBounds &&
                    <td className="whitespace-nowrap px-app-xxs py-app-xxs text-right tabular-nums text-medium-text">{tableValue(zoneAt(index))}</td>
                  }
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      }
    </div>
  );
};

TrendChart.propTypes = propTypes;
TrendChart.defaultProps = defaultProps;
