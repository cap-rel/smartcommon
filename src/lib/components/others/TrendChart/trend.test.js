import { describe, it, expect } from "vitest";

import { linearTrend } from "./trend";

describe("linearTrend", () => {
  it("finds the exact line through aligned values", () => {
    const trend = linearTrend([10, 12, 14, 16]);

    expect(trend.slope).toBeCloseTo(2);
    expect(trend.intercept).toBeCloseTo(10);
    expect(trend.values.map((value) => Math.round(value))).toEqual([10, 12, 14, 16]);
    expect(trend.start).toBeCloseTo(10);
    expect(trend.end).toBeCloseTo(16);
    expect(trend.change).toBeCloseTo(0.6);
  });

  it("fits the least-squares line through scattered values", () => {
    // x 0..4, y 2 4 5 4 5: slope 0.6, intercept 2.8 (computed by hand)
    const trend = linearTrend([2, 4, 5, 4, 5]);

    expect(trend.slope).toBeCloseTo(0.6);
    expect(trend.intercept).toBeCloseTo(2.8);
    expect(trend.start).toBeCloseTo(2.8);
    expect(trend.end).toBeCloseTo(5.2);
  });

  it("says by how much a falling margin falls, for the app's alert rule", () => {
    const margins = [3540, 3600, 3160, 3670, 3430, 3540, 3200, 2450, 2090, 2840, 2260, 2050];
    const trend = linearTrend(margins);

    expect(trend.slope).toBeLessThan(0);
    expect(trend.change).toBeLessThan(-0.1);
    expect(trend.change).toBeCloseTo((trend.end - trend.start) / trend.start);
  });

  it("leaves missing values out of the fit instead of counting them as zeros", () => {
    const trend = linearTrend([100, 90, null, 70]);

    expect(trend.slope).toBeCloseTo(-10);
    expect(trend.start).toBeCloseTo(100);
    expect(trend.end).toBeCloseTo(70);
    expect(trend.change).toBeCloseTo(-0.3);
    // The line still passes over the hole
    expect(trend.values[2]).toBeCloseTo(80);
  });

  it("covers only the span of the values it was fitted on", () => {
    const trend = linearTrend([null, null, 5, 6, 7, null]);

    expect(trend.firstIndex).toBe(2);
    expect(trend.lastIndex).toBe(4);
    expect(trend.values).toHaveLength(6);
    expect(trend.values[0]).toBeNull();
    expect(trend.values[1]).toBeNull();
    expect(trend.values[5]).toBeNull();
    expect(trend.start).toBeCloseTo(5);
    expect(trend.end).toBeCloseTo(7);
    expect(trend.change).toBeCloseTo(0.4);
  });

  it("reads numeric strings, as the Dolibarr API sends amounts", () => {
    const trend = linearTrend(["10.00000000", "12", "", "16"]);

    expect(trend.slope).toBeCloseTo(2);
    expect(trend.values[2]).toBeCloseTo(14);
  });

  it("ignores what is not a number", () => {
    const trend = linearTrend([1, NaN, "abc", {}, undefined, Infinity, 3]);

    expect(trend.firstIndex).toBe(0);
    expect(trend.lastIndex).toBe(6);
    expect(trend.start).toBeCloseTo(1);
    expect(trend.end).toBeCloseTo(3);
  });

  it("measures the variation of a negative start against its size", () => {
    // From -100 to -50: the line went up by half of what it started from
    expect(linearTrend([-100, -50]).change).toBeCloseTo(0.5);
  });

  it("has no variation when the line starts at zero", () => {
    const trend = linearTrend([0, 5, 10]);

    expect(trend.start).toBe(0);
    expect(trend.change).toBeNull();
  });

  it("has no variation when the line starts at a zero blurred by rounding", () => {
    const trend = linearTrend(Array.from({ length: 12 }, (_, index) => index * 123.37));

    // The fit lands a hair off zero, not on it
    expect(trend.start).not.toBe(0);
    expect(Math.abs(trend.start)).toBeLessThan(1e-9);
    expect(trend.slope).toBeCloseTo(123.37);
    expect(trend.change).toBeNull();
  });

  it("measures the variation of small values against their own size", () => {
    // A start of 1e-6 is no rounding error next to values of 1e-6
    expect(linearTrend([1e-6, 2e-6, 3e-6]).change).toBeCloseTo(2);
  });

  it("returns null when the fit overflows", () => {
    expect(linearTrend([1e308, -1e308])).toBeNull();
    expect(linearTrend([1e308, 1e308, -1e308])).toBeNull();
  });

  it("gives a flat line on constant values", () => {
    const trend = linearTrend([4, 4, 4]);

    expect(trend.slope).toBe(0);
    expect(trend.change).toBe(0);
  });

  it("returns null with fewer than two values", () => {
    expect(linearTrend([])).toBeNull();
    expect(linearTrend([5])).toBeNull();
    expect(linearTrend([null, 5, null])).toBeNull();
  });

  it("returns null on anything but an array", () => {
    expect(linearTrend(undefined)).toBeNull();
    expect(linearTrend(null)).toBeNull();
    expect(linearTrend("1,2,3")).toBeNull();
    expect(linearTrend({ 0: 1, 1: 2 })).toBeNull();
  });
});
