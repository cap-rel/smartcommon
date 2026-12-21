import { chartValue } from "./layout";

// Below a billionth of the largest value, a start is a zero blurred by the
// float rounding of the fit (0, 123.37, 246.74... starts at -1.1e-13): a
// variation measured against it would be some 1e16 %.
const NEGLIGIBLE_START = 1e-9;

/**
 * Least-squares straight line through a series of values, the index of each
 * value as abscissa (equally spaced points: months, weeks...).
 *
 * Missing values (null, undefined, NaN, a non-numeric string) are left out of
 * the fit; they do not count as zeros. Numeric strings ("1234.50") count.
 *
 * The line covers the values it was fitted on: `values` is null before the
 * first value and after the last one, as is `start` / `end` / `change`
 * measured on those two points. `change` is the relative variation between
 * them, `(end - start) / |start|`: -0.12 is a line that loses 12 % of its
 * starting value. It is null when the line starts at 0, or so close to it
 * that the start is a rounding error: under a billionth of the largest value
 * in absolute terms.
 *
 * Values so large that the fit overflows (around 1e308) give null too.
 *
 * @param {Array<number|string|null>} values
 * @returns {null|{
 *   slope: number,
 *   intercept: number,
 *   values: Array<number|null>,
 *   firstIndex: number,
 *   lastIndex: number,
 *   start: number,
 *   end: number,
 *   change: number|null,
 * }} null with fewer than two values: no line goes through a single point.
 *
 * @example
 * linearTrend([100, 90, null, 70]).change; // -0.3
 * linearTrend(margins)?.change < -0.1;     // margin trending down by more than 10 %
 */
export const linearTrend = (values) => {
  if (!Array.isArray(values)) {
    return null;
  }

  const points = [];
  values.forEach((value, index) => {
    const number = chartValue(value);
    if (number !== null) {
      points.push({ x: index, y: number });
    }
  });
  if (points.length < 2) {
    return null;
  }

  const meanX = points.reduce((sum, point) => sum + point.x, 0) / points.length;
  const meanY = points.reduce((sum, point) => sum + point.y, 0) / points.length;
  let covariance = 0;
  let variance = 0;
  points.forEach((point) => {
    covariance += (point.x - meanX) * (point.y - meanY);
    variance += (point.x - meanX) ** 2;
  });

  // Two distinct indexes at least: the variance of x is never 0 here.
  const slope = covariance / variance;
  const intercept = meanY - slope * meanX;
  const lineAt = (index) => intercept + slope * index;

  const firstIndex = points[0].x;
  const lastIndex = points[points.length - 1].x;
  const start = lineAt(firstIndex);
  const end = lineAt(lastIndex);
  if (![slope, intercept, start, end].every(Number.isFinite)) {
    return null;
  }

  const largest = points.reduce((max, point) => Math.max(max, Math.abs(point.y)), 0);
  const startIsZero = Math.abs(start) <= NEGLIGIBLE_START * largest;

  return {
    slope,
    intercept,
    values: values.map((value, index) => (index < firstIndex || index > lastIndex ? null : lineAt(index))),
    firstIndex,
    lastIndex,
    start,
    end,
    change: startIsZero ? null : (end - start) / Math.abs(start),
  };
};
