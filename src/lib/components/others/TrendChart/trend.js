import { chartValue } from "./layout";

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
 * starting value. It is null when the line starts at 0.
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

  return {
    slope,
    intercept,
    values: values.map((value, index) => (index < firstIndex || index > lastIndex ? null : lineAt(index))),
    firstIndex,
    lastIndex,
    start,
    end,
    change: start === 0 ? null : (end - start) / Math.abs(start),
  };
};
