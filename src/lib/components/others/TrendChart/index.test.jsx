import { describe, it, expect } from "vitest";
import { render, fireEvent, act } from "@testing-library/react";

import { fr } from "lib/locales";

import { TrendChart } from "./index";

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
const tableButton = (container) => container.querySelector("[aria-controls$='-table']");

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
    const svgChildren = [...trendLine.parentElement.children];

    expect(trendLine.getAttribute("stroke-dasharray")).toBe("6 4");
    expect(trendLine.getAttribute("class")).toContain("stroke-medium-text");
    expect(svgChildren.indexOf(trendLine)).toBeLessThan(svgChildren.indexOf(container.querySelector("[data-series='turnover']")));
  });

  it("shades the alert zone in the warning colour, under the lines", () => {
    const { container } = renderChart();
    const zone = container.querySelector("[data-alert-zone]");

    expect(zone).not.toBeNull();
    expect(zone.querySelector("path").getAttribute("class")).toContain("fill-warning");
    expect(zone.querySelector("path").getAttribute("d")).toMatch(/Z$/);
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

  it("breaks a line on a missing value and dots a value left alone", () => {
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

  it("marks the month read with a hairline and a dot on each line", () => {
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

  it("is reachable with the keyboard and named, with a hint on its keys", () => {
    const { container } = renderChart({ labels: { chart: "Turnover and margin" } });
    const chart = chartOf(container);
    const hint = container.querySelector(`#${CSS.escape(chart.getAttribute("aria-describedby"))}`);

    expect(chart.getAttribute("tabindex")).toBe("0");
    expect(chart.getAttribute("aria-label")).toBe("Turnover and margin");
    expect(hint.textContent).toMatch(/arrows/);
  });

  it("follows the pointer to the nearest month", () => {
    const { container } = renderChart();
    const chart = chartOf(container);

    fireEvent.pointerMove(chart, { clientX: 0, pointerType: "mouse" });
    expect(tooltipOf(container).textContent).toContain("Dec 25");
    fireEvent.pointerMove(chart, { clientX: 100000, pointerType: "mouse" });
    expect(tooltipOf(container).textContent).toContain("Nov 26");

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

    fireEvent.click(button);
    const table = container.querySelector("table");
    expect(table.id).toBe(button.getAttribute("aria-controls"));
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
  });

  it("marks a missing value with a dash", () => {
    const { container } = renderChart({
      series: [{ key: "turnover", label: "Turnover", values: [1, null, 3] }],
      categories: MONTHS.slice(0, 3),
      trend: null,
      alertZone: null,
    });
    fireEvent.click(tableButton(container));

    const cells = [...container.querySelectorAll("tbody td")].map((cell) => cell.textContent);
    expect(cells).toEqual(["€1", "–", "€3"]);
  });
});

describe("TrendChart - labels", () => {
  it("speaks the language of the bundle it is given", () => {
    const { container } = renderChart({ labels: fr.TrendChart });

    expect(tableButton(container).textContent).toBe("Afficher les valeurs");
    expect(legendItem(container, "trend").textContent).toMatch(/^Tendance Margin \(/);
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

  it("draws one value alone as a dot in the middle", () => {
    const { container } = renderChart({
      series: [{ key: "turnover", label: "Turnover", values: [42] }],
      categories: ["Nov 26"],
      alertZone: { values: 10 },
    });

    expect(container.querySelector("[data-lone-point='0']")).not.toBeNull();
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
        return undefined;
      },
      trend: null,
      alertZone: null,
    });
    fireEvent.click(tableButton(container));

    const firstRow = [...container.querySelectorAll("tbody tr")[0].children].map((cell) => cell.textContent);
    expect(firstRow).toEqual(["Dec 25", "11800", ""]);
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
    expect(rows).toEqual([["Dec 25", "€1", "€1"], ["Jan 26", "€2", "–"], ["3", "€3", "–"]]);
  });
});
