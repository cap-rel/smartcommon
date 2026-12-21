import { describe, it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, act, createEvent } from "@testing-library/react";

import { fr } from "lib/locales";

import { TrendChart } from "./index";

afterEach(() => {
  vi.restoreAllMocks();
});

const MONTHS = ["Dec 25", "Jan 26", "Feb 26", "Mar 26", "Apr 26", "May 26", "Jun 26", "Jul 26", "Aug 26", "Sep 26", "Oct 26", "Nov 26"];
const TURNOVER = [11800, 12400, 10900, 13100, 12700, 13600, 12300, 9800, 8700, 12900, 13300, 12800];
const MARGIN = [3540, 3600, 3160, 3670, 3430, 3540, 3200, 2450, 2090, 2840, 2260, 2050];
const BOUNDS = TURNOVER.map((value) => Math.round(value * 0.18));

const euros = (value) => `€${Math.round(value)}`;

const renderChart = (props = {}) => render(
  <TrendChart
    categories={MONTHS}
    series={[
      { key: "turnover", label: "Turnover", values: TURNOVER },
      { key: "margin", label: "Margin", values: MARGIN },
    ]}
    trend="margin"
    alertZone={{ values: BOUNDS, label: "Margin under 18 %" }}
    formatValue={euros}
    locale="en"
    {...props}
  />
);

const chartOf = (container) => container.querySelector("[role='group']");
const tooltipOf = (container) => container.querySelector("[data-tooltip]");
const legendItem = (container, item) => container.querySelector(`[data-legend-item='${item}']`);
const seriesPaths = (container, key) => [...container.querySelectorAll(`[data-series='${key}'] path`)];
const readingTexts = (container) => [...container.querySelectorAll("[data-reading]")].map((row) => row.textContent);
const tableButton = (container) => container.querySelector("button[aria-expanded]");
const drawingOf = (container) => chartOf(container).querySelector("svg");
const svgChildren = (container) => [...drawingOf(container).children];
const describedBy = (container) => chartOf(container).getAttribute("aria-describedby")
  .split(" ")
  .map((id) => container.querySelector(`#${CSS.escape(id)}`));
const SHAPES = ["circle", "square", "triangle", "diamond"];

// happy-dom lays nothing out: every box is 0 px wide, and the chart falls
// back on its default width. These tests give the chart a width of their own.
const withWidth = (width) => vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
  x: 0, y: 0, left: 0, top: 0, width, height: 240, right: width, bottom: 240,
});

const fourSeries = (valuesOf) => ["a", "b", "c", "d"].map((key, index) => ({ key, label: key.toUpperCase(), values: valuesOf(index) }));

describe("TrendChart - drawing", () => {
  it("draws one line per series, coloured in the fixed order of the theme", () => {
    const { container } = renderChart();

    expect(container.querySelector("[data-component='TrendChart']")).not.toBeNull();
    expect(seriesPaths(container, "turnover")).toHaveLength(1);
    expect(seriesPaths(container, "turnover")[0].getAttribute("class")).toContain("stroke-chart-1");
    expect(seriesPaths(container, "margin")[0].getAttribute("class")).toContain("stroke-chart-2");
    expect(seriesPaths(container, "margin")[0].getAttribute("stroke-width")).toBe("2");
  });

  it("names every line in the legend, the trend with its variation, the zone with its icon", () => {
    const { container } = renderChart();

    expect(legendItem(container, "series-turnover").textContent).toBe("Turnover");
    expect(legendItem(container, "series-margin").textContent).toBe("Margin");
    expect(legendItem(container, "trend").textContent).toMatch(/^Margin trend \(-\d+%\)$/);
    expect(legendItem(container, "zone").textContent).toBe("Margin under 18 %");
    expect(legendItem(container, "zone").querySelector("svg")).not.toBeNull();
  });

  it("draws the trend line dashed, in the text colour, under the data lines", () => {
    const { container } = renderChart();
    const trendLine = container.querySelector("[data-trend-line]");
    const children = svgChildren(container);

    expect(trendLine.getAttribute("stroke-dasharray")).toBe("6 4");
    expect(trendLine.getAttribute("class")).toContain("stroke-medium-text");
    expect(children.indexOf(trendLine)).toBeLessThan(children.indexOf(container.querySelector("[data-series='turnover']")));
    expect(children.indexOf(trendLine)).toBeLessThan(children.indexOf(container.querySelector("[data-series='margin']")));
  });

  it("shades the alert zone in the warning colour, under the trend and the lines", () => {
    const { container } = renderChart();
    const zone = container.querySelector("[data-alert-zone]");
    const children = svgChildren(container);

    expect(zone.querySelector("path").getAttribute("class")).toContain("fill-warning");
    expect(zone.querySelector("path").getAttribute("d")).toMatch(/Z$/);
    // Painted first, so the lines are drawn over it
    expect(children.indexOf(zone)).toBeLessThan(children.indexOf(container.querySelector("[data-trend-line]")));
    expect(children.indexOf(zone)).toBeLessThan(children.indexOf(container.querySelector("[data-series='turnover']")));
  });

  it("gives each series the shape of its position, in the legend and on the drawing", () => {
    const { container } = renderChart({
      series: fourSeries((index) => [index + 1, index + 2, index + 3]),
      categories: MONTHS.slice(0, 3),
      trend: null,
      alertZone: null,
    });

    ["a", "b", "c", "d"].forEach((key, index) => {
      const legendMarker = legendItem(container, `series-${key}`).querySelector("[data-marker]");
      const endMarker = container.querySelector(`[data-series='${key}'] [data-end-dot]`);

      expect(legendMarker.getAttribute("data-marker")).toBe(SHAPES[index]);
      expect(endMarker.getAttribute("data-marker")).toBe(SHAPES[index]);
      // In the colour of the series, ringed with the surface colour
      expect(endMarker.getAttribute("class")).toContain(`fill-chart-${index + 1}`);
      expect(endMarker.getAttribute("class")).toContain("stroke-soft-bg");
      expect(legendMarker.getAttribute("class")).toContain(`fill-chart-${index + 1}`);
    });
    expect(container.querySelector("[data-series='a'] [data-end-dot]").tagName.toLowerCase()).toBe("circle");
    expect(container.querySelector("[data-series='b'] [data-end-dot]").tagName.toLowerCase()).toBe("rect");
    expect(container.querySelector("[data-series='c'] [data-end-dot]").getAttribute("points").split(" ")).toHaveLength(3);
    expect(container.querySelector("[data-series='d'] [data-end-dot]").getAttribute("points").split(" ")).toHaveLength(4);
  });

  it("draws the shape on the points read and on a value alone", () => {
    const { container } = renderChart({
      series: fourSeries((index) => (index === 1 ? [5, null, 6, null, 7] : [index, index, index, index, index])),
      categories: MONTHS.slice(0, 5),
      trend: null,
      alertZone: null,
    });
    act(() => chartOf(container).focus());

    expect(container.querySelector("[data-series='b'] [data-lone-point='2']").getAttribute("data-marker")).toBe("square");
    expect(container.querySelector("[data-series='b'] [data-lone-point='0']").getAttribute("data-marker")).toBe("square");
    const active = [...container.querySelectorAll("[data-active-dot]")].map((marker) => marker.getAttribute("data-marker"));
    expect(active).toEqual(SHAPES);
  });

  it("marks with its shape a line that has no name at its end", () => {
    const { container } = renderChart({
      series: [
        { key: "turnover", label: "Turnover", values: [1, 2, 3, null] },
        { key: "margin", label: "Margin", values: [3, 2, 1, 2] },
      ],
      categories: MONTHS.slice(0, 4),
      trend: null,
      alertZone: null,
    });

    // No value at the last month: no name there, its shape tells it apart
    expect(container.querySelector("[data-end-label='series-turnover']")).toBeNull();
    expect(container.querySelector("[data-series='turnover'] [data-end-dot]").getAttribute("data-marker")).toBe("circle");
    expect(container.querySelector("[data-series='margin'] [data-end-dot]").getAttribute("data-marker")).toBe("square");
  });

  it("writes the names of the lines at their end", () => {
    const { container } = renderChart();
    const endLabels = [...container.querySelectorAll("[data-end-label]")].map((label) => label.textContent);

    expect(endLabels).toContain("Turnover");
    expect(endLabels).toContain("Margin");
  });

  it("writes no name at the end of a single line: the title says what it is", () => {
    const { container } = renderChart({
      series: [{ key: "margin", label: "Margin", values: MARGIN }],
      trend: null,
      alertZone: null,
    });

    expect(container.querySelectorAll("[data-end-label]")).toHaveLength(0);
    expect(container.querySelector("[data-legend]")).toBeNull();
  });

  it("puts round ticks on the value axis, from zero", () => {
    const { container } = renderChart({ formatTick: (value) => `${value / 1000}k` });
    const ticks = [...container.querySelectorAll("[data-tick]")].map((tick) => tick.textContent);

    expect(ticks[0]).toBe("0k");
    expect(ticks).toContain("10k");
    expect(container.querySelectorAll("[data-grid-line]")).toHaveLength(ticks.length);
  });

  it("formats the ticks with formatValue when there is no formatTick", () => {
    const { container } = renderChart();

    expect(container.querySelector("[data-tick='0']").textContent).toBe("€0");
  });

  it("breaks a line on a missing value and marks a value left alone", () => {
    const { container } = renderChart({
      series: [{ key: "turnover", label: "Turnover", values: [1, 2, null, 4, null, 6, 7] }],
      categories: MONTHS.slice(0, 7),
    });

    expect(seriesPaths(container, "turnover")).toHaveLength(2);
    expect(container.querySelector("[data-lone-point='3']")).not.toBeNull();
  });

  it("reads numeric strings, as the Dolibarr API sends amounts", () => {
    const { container } = renderChart({
      series: [{ key: "turnover", label: "Turnover", values: ["100.00000000", "120", "90"] }],
      categories: MONTHS.slice(0, 3),
    });

    expect(seriesPaths(container, "turnover")).toHaveLength(1);
  });

  it("keeps the colour of a series when the one before it is replaced by null", () => {
    const { container } = renderChart({
      series: [null, { key: "margin", label: "Margin", values: MARGIN }],
    });

    expect(container.querySelector("[data-series='turnover']")).toBeNull();
    expect(seriesPaths(container, "margin")[0].getAttribute("class")).toContain("stroke-chart-2");
  });

  it("draws four series at most: a fifth colour could not be told apart", () => {
    const series = ["a", "b", "c", "d", "e"].map((key, index) => ({ key, label: key, values: [index, index + 1] }));
    const { container } = renderChart({ series, trend: null, alertZone: null, categories: ["x", "y"] });

    expect(container.querySelectorAll("[data-series]")).toHaveLength(4);
    expect(container.querySelector("[data-series='e']")).toBeNull();
    expect(seriesPaths(container, "d")[0].getAttribute("class")).toContain("stroke-chart-4");
    expect(legendItem(container, "series-e")).toBeNull();
  });

  it("finds the trend series by a key given as text or as a number", () => {
    const { container } = renderChart({
      series: [{ key: 1, label: "Turnover", values: TURNOVER }, { key: 2, label: "Margin", values: MARGIN }],
      trend: "1",
    });

    expect(container.querySelector("[data-trend-line]")).not.toBeNull();
    expect(legendItem(container, "trend").textContent).toMatch(/^Turnover trend \(/);
  });

  it("draws no trend for an unknown key, or for a series of one value", () => {
    const unknown = renderChart({ trend: "profit" });
    expect(unknown.container.querySelector("[data-trend-line]")).toBeNull();
    expect(legendItem(unknown.container, "trend")).toBeNull();
    unknown.unmount();

    const single = renderChart({ series: [{ key: "margin", label: "Margin", values: [null, 5, null] }], categories: MONTHS.slice(0, 3) });
    expect(single.container.querySelector("[data-trend-line]")).toBeNull();
    expect(single.container.querySelector("[data-lone-point='1']")).not.toBeNull();
  });

  it("draws a flat alert zone from a single number", () => {
    const { container } = renderChart({ alertZone: { values: 2000 } });

    expect(container.querySelector("[data-alert-zone]")).not.toBeNull();
    expect(legendItem(container, "zone").textContent).toBe("Alert zone");
  });

  it("draws no alert zone without any bound", () => {
    const { container } = renderChart({ alertZone: { values: [null, null], label: "Nothing" } });

    expect(container.querySelector("[data-alert-zone]")).toBeNull();
    expect(legendItem(container, "zone")).toBeNull();
  });

  it("leaves a gap in the zone where a bound is missing", () => {
    const bounds = [...BOUNDS];
    bounds[5] = null;
    const { container } = renderChart({ alertZone: { values: bounds } });

    expect(container.querySelectorAll("[data-alert-zone]")).toHaveLength(2);
  });

  it("draws 120 px high at least", () => {
    const { container } = renderChart({ height: 50 });

    expect(drawingOf(container).getAttribute("height")).toBe("120");
  });

  it("follows the width of its box, which may shrink", () => {
    withWidth(700);
    const { container } = renderChart();

    expect(drawingOf(container).getAttribute("width")).toBe("700");
    expect(chartOf(container).getAttribute("class")).toContain("min-w-0");
  });

  it("writes every month on a wide chart, fewer on a narrow one, the last one always", () => {
    const categoriesShown = (container) => [...container.querySelectorAll("[data-category]")].map((label) => Number(label.getAttribute("data-category")));

    withWidth(1400);
    const wide = renderChart();
    expect(categoriesShown(wide.container)).toEqual(MONTHS.map((_, index) => index));
    wide.unmount();

    withWidth(260);
    const narrow = renderChart();
    const shown = categoriesShown(narrow.container);
    expect(shown.length).toBeLessThan(MONTHS.length);
    expect(shown.at(-1)).toBe(11);
    // Evenly spaced, counted back from the last one
    const steps = shown.slice(1).map((index, position) => index - shown[position]);
    expect(new Set(steps).size).toBe(1);
    expect(steps[0]).toBeGreaterThan(1);
  });

  it("leaves to the legend a name wider than 30 % of the chart", () => {
    const series = [
      { key: "turnover", label: "Turnover of the whole group of customers", values: TURNOVER },
      { key: "margin", label: "Margin", values: MARGIN },
    ];
    const endLabels = (container) => [...container.querySelectorAll("[data-end-label]")].map((label) => label.textContent);

    withWidth(320);
    const narrow = renderChart({ series, trend: null });
    expect(endLabels(narrow.container)).toEqual(["Margin"]);
    expect(legendItem(narrow.container, "series-turnover").textContent).toBe("Turnover of the whole group of customers");
    narrow.unmount();

    withWidth(2400);
    const wide = renderChart({ series, trend: null });
    expect(endLabels(wide.container)).toEqual(["Turnover of the whole group of customers", "Margin"]);
  });

  it("forwards data-* attributes to the chart container", () => {
    const { container } = renderChart({ "data-testid": "customer-trend" });

    expect(container.querySelector("[data-testid='customer-trend']").getAttribute("data-component")).toBe("TrendChart");
  });
});

describe("TrendChart - reading the values", () => {
  it("reads the last month on focus, then moves with the arrow keys", () => {
    const { container } = renderChart();
    const chart = chartOf(container);

    expect(tooltipOf(container)).toBeNull();
    act(() => chart.focus());
    expect(tooltipOf(container).textContent).toContain("Nov 26");

    fireEvent.keyDown(chart, { key: "ArrowLeft" });
    expect(tooltipOf(container).textContent).toContain("Oct 26");
    fireEvent.keyDown(chart, { key: "Home" });
    expect(tooltipOf(container).textContent).toContain("Dec 25");
    fireEvent.keyDown(chart, { key: "ArrowLeft" });
    expect(tooltipOf(container).textContent).toContain("Dec 25");
    fireEvent.keyDown(chart, { key: "End" });
    expect(tooltipOf(container).textContent).toContain("Nov 26");
    fireEvent.keyDown(chart, { key: "ArrowRight" });
    expect(tooltipOf(container).textContent).toContain("Nov 26");

    fireEvent.keyDown(chart, { key: "Escape" });
    expect(tooltipOf(container)).toBeNull();
  });

  it("starts again from the last month with a value on an arrow after Escape", () => {
    const { container } = renderChart();
    const chart = chartOf(container);
    act(() => chart.focus());

    fireEvent.keyDown(chart, { key: "Escape" });
    fireEvent.keyDown(chart, { key: "ArrowLeft" });
    expect(tooltipOf(container).textContent).toContain("Nov 26");
  });

  it("keeps the Escape that hides a reading from the dialog around the chart", () => {
    const { container } = renderChart();
    const chart = chartOf(container);
    const escape = () => {
      const event = createEvent.keyDown(chart, { key: "Escape" });
      fireEvent(chart, event);
      return event;
    };
    act(() => chart.focus());

    // A reading is shown: this Escape hides it, a Modal must not close
    expect(escape().defaultPrevented).toBe(true);
    expect(tooltipOf(container)).toBeNull();
    // Nothing left to hide: the next Escape belongs to the dialog
    expect(escape().defaultPrevented).toBe(false);
  });

  it("lists every series at that month, the value first, then the trend and the zone bound", () => {
    const { container } = renderChart();
    act(() => chartOf(container).focus());

    const readings = readingTexts(container);
    expect(readings[0]).toBe("€12800Turnover");
    expect(readings[1]).toBe("€2050Margin");
    expect(readings[2]).toMatch(/^€\d+Margin trend$/);
    expect(readings[3]).toBe(`€${BOUNDS[11]}Margin under 18 %`);
    expect(container.querySelector("[data-reading='zone'] svg")).not.toBeNull();
  });

  it("marks the month read with a hairline and a marker on each line", () => {
    const { container } = renderChart();
    act(() => chartOf(container).focus());

    expect(container.querySelector("[data-crosshair]")).not.toBeNull();
    expect(container.querySelectorAll("[data-active-dot]")).toHaveLength(2);
  });

  it("says the same reading to screen readers while the chart has the focus", () => {
    const { container } = renderChart();
    const live = container.querySelector("[aria-live='polite']");

    expect(live.textContent).toBe("");
    act(() => chartOf(container).focus());
    expect(live.textContent).toMatch(/^Nov 26, Turnover €12800, Margin €2050, Margin trend €\d+, Margin under 18 % €\d+$/);

    act(() => chartOf(container).blur());
    expect(live.textContent).toBe("");
    expect(tooltipOf(container)).toBeNull();
  });

  it("says a missing value in words to screen readers", () => {
    const { container } = renderChart({
      series: [{ key: "turnover", label: "Turnover", values: [1, null, 3] }],
      categories: MONTHS.slice(0, 3),
      trend: null,
      alertZone: null,
    });
    act(() => chartOf(container).focus());
    fireEvent.keyDown(chartOf(container), { key: "ArrowLeft" });

    expect(container.querySelector("[aria-live='polite']").textContent).toBe("Jan 26, Turnover no value");
  });

  it("is reachable with the keyboard and named, with a hint on its keys and its table", () => {
    const { container } = renderChart({ labels: { chart: "Turnover and margin" } });
    const chart = chartOf(container);
    const hint = describedBy(container).at(-1);

    expect(chart.getAttribute("tabindex")).toBe("0");
    expect(chart.getAttribute("aria-label")).toBe("Turnover and margin");
    expect(hint.textContent).toMatch(/arrows/);
    expect(hint.textContent).toMatch(/Home and End/);
    expect(hint.textContent).toMatch(/Escape/);
    expect(hint.textContent).toMatch(/table/);
  });

  it("describes the chart to screen readers without any interaction", () => {
    const { container } = renderChart();
    const [summary] = describedBy(container);

    expect(summary.getAttribute("class")).toContain("sr-only");
    expect(summary.textContent).toMatch(
      /^Turnover, last value: €12800 \(Nov 26\)\. Margin, last value: €2050 \(Nov 26\)\. Margin trend: -\d+% from its start to its end\.$/,
    );
  });

  it("gives in the description the last value that exists, and says a series has none", () => {
    const { container } = renderChart({
      series: [
        { key: "turnover", label: "Turnover", values: [0, 2, null] },
        { key: "margin", label: "Margin", values: [null, null, null] },
      ],
      categories: MONTHS.slice(0, 3),
      // Starts at 0: no variation to say
      trend: "turnover",
      alertZone: null,
    });

    expect(describedBy(container)[0].textContent).toBe("Turnover, last value: €2 (Jan 26). Margin: no value.");
  });

  it("follows the pointer to the nearest month", () => {
    withWidth(600);
    const { container } = renderChart();
    const chart = chartOf(container);
    const crosshairX = () => Number(container.querySelector("[data-crosshair]").getAttribute("x1"));

    fireEvent.pointerMove(chart, { clientX: 0, pointerType: "mouse" });
    expect(tooltipOf(container).textContent).toContain("Dec 25");
    const firstX = crosshairX();
    fireEvent.pointerMove(chart, { clientX: 100000, pointerType: "mouse" });
    expect(tooltipOf(container).textContent).toContain("Nov 26");
    const spacing = (crosshairX() - firstX) / 11;

    // Past the middle between two months: the next one, not the one before
    fireEvent.pointerMove(chart, { clientX: firstX + 0.6 * spacing, pointerType: "mouse" });
    expect(tooltipOf(container).textContent).toContain("Jan 26");
    fireEvent.pointerMove(chart, { clientX: firstX + 0.4 * spacing, pointerType: "mouse" });
    expect(tooltipOf(container).textContent).toContain("Dec 25");
    fireEvent.pointerMove(chart, { clientX: firstX + 9.6 * spacing, pointerType: "mouse" });
    expect(tooltipOf(container).textContent).toContain("Oct 26");

    fireEvent.pointerLeave(chart, { pointerType: "mouse" });
    expect(tooltipOf(container)).toBeNull();
  });

  it("keeps the reading of a finger lifted from the chart", () => {
    const { container } = renderChart();
    const chart = chartOf(container);

    fireEvent.pointerDown(chart, { clientX: 0, pointerType: "touch" });
    fireEvent.pointerLeave(chart, { pointerType: "touch" });
    expect(tooltipOf(container).textContent).toContain("Dec 25");
  });

  it("starts the keyboard reading on the last month that has a value", () => {
    const { container } = renderChart({
      series: [{ key: "turnover", label: "Turnover", values: [1, 2, 3, null, null] }],
      categories: MONTHS.slice(0, 5),
      trend: null,
      alertZone: null,
    });
    act(() => chartOf(container).focus());

    expect(tooltipOf(container).textContent).toContain("Feb 26");
  });
});

describe("TrendChart - table view", () => {
  it("shows and hides a table of every value", () => {
    const { container } = renderChart();
    const button = tableButton(container);

    expect(button.textContent).toBe("Show the values");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector("table")).toBeNull();
    // Points at nothing while there is no table
    expect(button.hasAttribute("aria-controls")).toBe(false);

    fireEvent.click(button);
    const table = container.querySelector("table");
    expect(table.id).toBeTruthy();
    expect(button.getAttribute("aria-controls")).toBe(table.id);
    expect(button.textContent).toBe("Hide the values");
    expect(button.getAttribute("aria-expanded")).toBe("true");

    const headers = [...table.querySelectorAll("thead th")].map((cell) => cell.textContent);
    expect(headers[0]).toBe("Period");
    expect(headers[1]).toBe("Turnover");
    expect(headers[2]).toBe("Margin");
    expect(headers[3]).toMatch(/^Margin trend \(-\d+%\)$/);
    expect(headers[4]).toBe("Margin under 18 %");

    const rows = [...table.querySelectorAll("tbody tr")];
    expect(rows).toHaveLength(12);
    const firstRow = [...rows[0].children].map((cell) => cell.textContent);
    expect(firstRow.slice(0, 3)).toEqual(["Dec 25", "€11800", "€3540"]);
    expect(firstRow[4]).toBe(`€${BOUNDS[0]}`);

    fireEvent.click(button);
    expect(container.querySelector("table")).toBeNull();
    expect(button.hasAttribute("aria-controls")).toBe(false);
  });

  it("marks a missing value with a dash, said in words to screen readers", () => {
    const { container } = renderChart({
      series: [{ key: "turnover", label: "Turnover", values: [1, null, 3] }],
      categories: MONTHS.slice(0, 3),
      trend: null,
      alertZone: null,
    });
    fireEvent.click(tableButton(container));

    const cells = [...container.querySelectorAll("tbody td")];
    expect(cells.map((cell) => cell.textContent)).toEqual(["€1", "-no value", "€3"]);
    expect(cells[1].querySelector("[aria-hidden='true']").textContent).toBe("-");
    expect(cells[1].querySelector(".sr-only").textContent).toBe("no value");
  });

  it("writes its button in the text colour, readable at its size", () => {
    const { container } = renderChart();
    const classes = tableButton(container).getAttribute("class").split(/\s+/);

    expect(classes).toContain("text-strong-text");
    expect(classes).not.toContain("text-primary");
  });
});

describe("TrendChart - labels", () => {
  it("speaks the language of the bundle it is given", () => {
    const { container } = renderChart({ labels: fr.TrendChart });

    expect(tableButton(container).textContent).toBe("Afficher les valeurs");
    expect(legendItem(container, "trend").textContent).toMatch(/^Tendance Margin \(/);
    expect(describedBy(container)[0].textContent).toMatch(/^Turnover, dernière valeur : €12800 \(Nov 26\)\. /);
    expect(describedBy(container)[1].textContent).toMatch(/Échap/);
  });

  it("keeps the default of a label given as undefined", () => {
    const { container } = renderChart({ labels: { ...fr.TrendChart, chart: undefined, missing: undefined } });

    expect(chartOf(container).getAttribute("aria-label")).toBe("Chart");
    expect(tableButton(container).textContent).toBe("Afficher les valeurs");
  });

  it("puts a trend label given as plain text before the series name", () => {
    const { container } = renderChart({ labels: { trendOf: "Trend" } });

    expect(legendItem(container, "trend").textContent).toMatch(/^Trend Margin \(/);
  });

  it("formats the trend variation in the given locale", () => {
    const { container } = renderChart({ locale: "fr-FR" });

    expect(legendItem(container, "trend").textContent).toMatch(/\(-\d+\s%\)$/);
  });
});

describe("TrendChart - defensive", () => {
  it("says there is nothing to show when no series has a value", () => {
    [
      { series: [] },
      { series: undefined },
      { series: null },
      { series: [{ key: "turnover", label: "Turnover", values: [null, undefined, "abc"] }] },
      { series: [{ key: "turnover" }] },
    ].forEach((props) => {
      const { container, unmount } = renderChart(props);

      expect(container.textContent).toBe("No data to display");
      expect(container.querySelector("[data-empty]")).not.toBeNull();
      expect(container.querySelector("svg")).toBeNull();
      unmount();
    });
  });

  it("names the points by their rank without categories", () => {
    const { container } = renderChart({ categories: undefined, alertZone: null });
    fireEvent.click(tableButton(container));

    const rowHeaders = [...container.querySelectorAll("tbody th")].map((cell) => cell.textContent);
    expect(rowHeaders).toEqual(MONTHS.map((_, index) => String(index + 1)));
  });

  it("draws all zeros as a flat line on a single 0 tick", () => {
    const { container } = renderChart({
      series: [{ key: "turnover", label: "Turnover", values: [0, 0, 0] }],
      categories: MONTHS.slice(0, 3),
      trend: "turnover",
      alertZone: null,
    });

    expect([...container.querySelectorAll("[data-tick]")].map((tick) => tick.textContent)).toEqual(["€0"]);
    expect(seriesPaths(container, "turnover")).toHaveLength(1);
    // Flat at zero: no variation to print
    expect(legendItem(container, "trend").textContent).toBe("Turnover trend");
  });

  it("draws one value alone as a marker in the middle", () => {
    const { container } = renderChart({
      series: [{ key: "turnover", label: "Turnover", values: [42] }],
      categories: ["Nov 26"],
      alertZone: { values: 10 },
    });
    const gridLine = container.querySelector("[data-grid-line]");
    const middle = (Number(gridLine.getAttribute("x1")) + Number(gridLine.getAttribute("x2"))) / 2;

    expect(Number(container.querySelector("[data-lone-point='0']").getAttribute("cx"))).toBeCloseTo(middle, 0);
    expect(container.querySelector("[data-trend-line]")).toBeNull();
    expect(container.querySelector("[data-alert-zone]")).not.toBeNull();
  });

  it("goes below zero for a negative margin", () => {
    const { container } = renderChart({
      series: [{ key: "margin", label: "Margin", values: [500, -300, 200] }],
      categories: MONTHS.slice(0, 3),
      alertZone: null,
    });
    const ticks = [...container.querySelectorAll("[data-tick]")].map((tick) => Number(tick.getAttribute("data-tick")));

    expect(Math.min(...ticks)).toBeLessThanOrEqual(-300);
    expect(ticks).toContain(0);
  });

  it("survives broken props", () => {
    expect(() => renderChart({
      categories: "Nov 26",
      alertZone: "high",
      labels: null,
      height: -5,
      formatTick: "not a function",
      series: [undefined, 12, { key: "margin", values: "1,2" }, { key: "turnover", label: "Turnover", values: TURNOVER }],
    })).not.toThrow();
  });

  it("keeps the raw number when formatValue throws or returns nothing", () => {
    const { container } = renderChart({
      formatValue: (value) => {
        if (value > 10000) {
          throw new Error("broken formatter");
        }
        return value > 3500 ? undefined : null;
      },
      trend: null,
      alertZone: null,
    });
    fireEvent.click(tableButton(container));

    const rowOf = (index) => [...container.querySelectorAll("tbody tr")[index].children].map((cell) => cell.textContent);
    expect(rowOf(0)).toEqual(["Dec 25", "11800", "3540"]);
    expect(rowOf(2)).toEqual(["Feb 26", "10900", "3160"]);
  });

  it("keeps the raw number when formatTick returns nothing", () => {
    const { container } = renderChart({ formatTick: () => null });

    expect(container.querySelector("[data-tick='0']").textContent).toBe("0");
    expect(container.querySelector("[data-tick='5000']").textContent).toBe("5000");
  });

  it("draws values near the largest number without NaN", () => {
    const { container } = renderChart({
      series: [{ key: "turnover", label: "Turnover", values: [1e308, -1e308, 5] }],
      categories: MONTHS.slice(0, 3),
      trend: "turnover",
      alertZone: null,
      formatTick: () => "x",
    });
    const drawing = drawingOf(container).outerHTML;
    const ticks = [...container.querySelectorAll("[data-tick]")].map((tick) => Number(tick.getAttribute("data-tick")));

    expect(drawing).not.toMatch(/NaN|Infinity/);
    expect(ticks.every(Number.isFinite)).toBe(true);
    expect(Math.min(...ticks)).toBeLessThanOrEqual(-1e308);
    expect(Math.max(...ticks)).toBeGreaterThanOrEqual(1e308);
  });

  it("uses more values than categories, and more categories than values", () => {
    const { container } = renderChart({
      categories: MONTHS.slice(0, 2),
      series: [{ key: "turnover", label: "Turnover", values: [1, 2, 3] }, { key: "margin", label: "Margin", values: [1] }],
      trend: null,
      alertZone: null,
    });
    fireEvent.click(tableButton(container));

    const rows = [...container.querySelectorAll("tbody tr")].map((row) => [...row.children].map((cell) => cell.textContent));
    expect(rows).toEqual([["Dec 25", "€1", "€1"], ["Jan 26", "€2", "-no value"], ["3", "€3", "-no value"]]);
  });
});
