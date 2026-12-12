import { describe, it, expect } from "vitest";

import { chartValue, labelStep, niceScale, niceStep, segmentsOf, spreadLabels, textWidth } from "./layout";

describe("chartValue", () => {
  it("keeps finite numbers and reads numeric strings", () => {
    expect(chartValue(12.5)).toBe(12.5);
    expect(chartValue(0)).toBe(0);
    expect(chartValue(-3)).toBe(-3);
    expect(chartValue("1234.50000000")).toBe(1234.5);
    expect(chartValue(" 7 ")).toBe(7);
  });

  it("turns everything else into a hole, never into a zero", () => {
    [null, undefined, NaN, Infinity, -Infinity, "", "  ", "abc", {}, [], true].forEach((value) => {
      expect(chartValue(value)).toBeNull();
    });
  });
});

describe("niceStep", () => {
  it("picks 1, 2 or 5 times a power of ten", () => {
    expect(niceStep(13600, 4)).toBe(5000);
    expect(niceStep(100, 5)).toBe(20);
    expect(niceStep(1, 4)).toBe(0.5);
    expect(niceStep(0.3, 3)).toBe(0.1);
  });

  it("falls back on 1 for an empty or broken span", () => {
    expect(niceStep(0, 4)).toBe(1);
    expect(niceStep(NaN, 4)).toBe(1);
    expect(niceStep(-5, 4)).toBe(1);
  });
});

describe("niceScale", () => {
  it("widens the range to whole steps, ticks included", () => {
    expect(niceScale(0, 13600, 4)).toEqual({ min: 0, max: 15000, ticks: [0, 5000, 10000, 15000] });
  });

  it("goes below zero for negative values", () => {
    const scale = niceScale(-1200, 3000, 4);

    expect(scale.min).toBeLessThanOrEqual(-1200);
    expect(scale.max).toBeGreaterThanOrEqual(3000);
    expect(scale.ticks).toContain(0);
  });

  it("prints decimal ticks without float noise", () => {
    expect(niceScale(0, 0.3, 3).ticks).toEqual([0, 0.1, 0.2, 0.3]);
  });

  it("draws all zeros as a single 0 tick at the bottom", () => {
    expect(niceScale(0, 0, 4)).toEqual({ min: 0, max: 1, ticks: [0] });
  });

  it("brings in zero around a single non-zero value", () => {
    const scale = niceScale(50, 50, 4);

    expect(scale.min).toBe(0);
    expect(scale.max).toBeGreaterThanOrEqual(50);
  });

  it("survives inverted or missing bounds", () => {
    expect(niceScale(100, 0, 4).ticks[0]).toBe(0);
    expect(niceScale(undefined, NaN, 4)).toEqual({ min: 0, max: 1, ticks: [0] });
  });

  it("falls back on the bounds and zero when their difference overflows", () => {
    expect(niceScale(-1e308, 1e308, 4)).toEqual({ min: -1e308, max: 1e308, ticks: [-1e308, 0, 1e308] });
  });

  it("never writes a tick past the largest number", () => {
    // 1.7e308 on round steps of 5e307 would end on 2e308, which is Infinity
    const scale = niceScale(0, 1.7e308, 4);

    expect(scale.ticks.every(Number.isFinite)).toBe(true);
    expect(scale.min).toBe(0);
    expect(scale.max).toBeGreaterThanOrEqual(1.7e308);
  });

  it("keeps two ticks apart when the values are too close for round steps", () => {
    // 1e15 and 1e15 + 1 round to the same tick at 12 digits
    const scale = niceScale(1e15, 1e15 + 1, 5);

    expect(scale.ticks.length).toBeGreaterThanOrEqual(2);
    expect(scale.max).toBeGreaterThan(scale.min);
  });

  it("writes 50 ticks at most, whatever is asked", () => {
    const scale = niceScale(0, 1000, 1e6);

    expect(scale.ticks.length).toBeLessThanOrEqual(50);
    expect(scale.ticks.length).toBeGreaterThanOrEqual(2);
    expect(scale.max).toBeGreaterThanOrEqual(1000);
  });
});

describe("segmentsOf", () => {
  it("cuts the line at each missing value", () => {
    expect(segmentsOf([1, 2, null, 4, undefined, null, 7, 8])).toEqual([[0, 1], [3], [6, 7]]);
  });

  it("keeps a zero, which is a value", () => {
    expect(segmentsOf([0, 0, 0])).toEqual([[0, 1, 2]]);
  });

  it("returns no segment for nothing", () => {
    expect(segmentsOf([])).toEqual([]);
    expect(segmentsOf([null, null])).toEqual([]);
    expect(segmentsOf(undefined)).toEqual([]);
  });
});

describe("textWidth", () => {
  it("grows with the length of the text and the font size", () => {
    expect(textWidth("Margin", 12)).toBeCloseTo(43.2);
    expect(textWidth("Margin", 24)).toBeCloseTo(86.4);
    expect(textWidth(null, 12)).toBe(0);
  });
});

describe("labelStep", () => {
  it("shows every label while they fit", () => {
    expect(labelStep(100, 60)).toBe(1);
  });

  it("skips labels when the points are closer than one label", () => {
    expect(labelStep(25, 60)).toBe(3);
  });

  it("skips as many labels as it takes, with no upper bound", () => {
    expect(labelStep(5, 60)).toBe(12);
  });

  it("shows every label when nothing can be measured", () => {
    expect(labelStep(0, 60)).toBe(1);
    expect(labelStep(25, 0)).toBe(1);
  });
});

describe("spreadLabels", () => {
  it("leaves names that do not touch where they are", () => {
    expect(spreadLabels([20, 80, 150], 14, 0, 200)).toEqual([20, 80, 150]);
  });

  it("pushes apart names that would touch, keeping their order", () => {
    const [trend, margin] = spreadLabels([100, 104], 14, 0, 200);

    expect(trend).toBe(100);
    expect(margin).toBe(114);
  });

  it("works whatever the order of the lines in the props", () => {
    expect(spreadLabels([104, 100], 14, 0, 200)).toEqual([114, 100]);
  });

  it("moves names back up when the bottom one would leave the plot", () => {
    expect(spreadLabels([190, 195, 198], 14, 0, 200)).toEqual([172, 186, 200]);
  });

  it("keeps the names inside the range", () => {
    expect(spreadLabels([-30, 400], 14, 0, 200)).toEqual([0, 200]);
  });

  it("returns nothing for nothing", () => {
    expect(spreadLabels([], 14, 0, 200)).toEqual([]);
    expect(spreadLabels(undefined, 14, 0, 200)).toEqual([]);
  });
});
