// Pure geometry of TrendChart: the values read from the props, round ticks,
// the runs of a line broken by missing values, how many category labels fit.
// Kept out of index.jsx so it is tested without rendering anything.

// A drawable value: a finite number, or a numeric string as the Dolibarr API
// sends amounts ("1234.50000000"). Anything else (null, "", NaN, an object)
// is a hole in the line, never a zero. A hole is a value nobody knows, left
// out of the trend; a month without any activity is not one: it is a real
// 0, which the app sends as 0.
export const chartValue = (value) => {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }
  return null;
};

// 0.1 + 0.2 must print as 0.3 on an axis.
const tidy = (value) => Number(value.toPrecision(12)) || 0;

// More ticks than this is a scale gone wrong: the safe scale is used instead.
const MAX_TICKS = 50;
// Intervals asked for, at most: a nice step may add one or two.
const MAX_INTERVALS = 40;

// The bounds themselves as ticks, with zero between them: where no round
// step can be found, a drawing that stays finite.
const safeScale = (low, high) => ({
  min: low,
  max: high,
  ticks: low < 0 && high > 0 ? [low, 0, high] : [low, high],
});

// Step of about `count` intervals over `span`, taken among 1, 2 and 5 times a
// power of ten: the ticks read 0 / 500 / 1,000, never 0 / 437 / 874.
export const niceStep = (span, count) => {
  const raw = span / Math.max(count, 1);
  if (!(raw > 0) || !Number.isFinite(raw)) {
    return 1;
  }
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const factor = [1, 2, 5, 10].find((candidate) => candidate * magnitude >= raw) ?? 10;
  return tidy(factor * magnitude);
};

/**
 * Value range of the axis, widened to whole steps, and its ticks.
 *
 * All at zero (or nothing at all) gives a single 0 tick at the bottom of a
 * [0, 1] range: a flat line on the axis rather than ticks invented around it.
 *
 * Values so far apart that their difference overflows (±1e308), or so close
 * that the float rounding of the ticks merges them, get the safe scale: the
 * two bounds and zero. Never more than 50 ticks.
 *
 * @param {number} min
 * @param {number} max
 * @param {number} count Wished number of intervals (the result may have one or two more)
 * @returns {{ min: number, max: number, ticks: number[] }}
 */
export const niceScale = (min, max, count = 5) => {
  let low = Number.isFinite(min) ? min : 0;
  let high = Number.isFinite(max) ? max : 0;
  if (low > high) {
    [low, high] = [high, low];
  }
  if (low === high) {
    if (low === 0) {
      return { min: 0, max: 1, ticks: [0] };
    }
    low = Math.min(low, 0);
    high = Math.max(high, 0);
  }

  if (!Number.isFinite(high - low)) {
    return safeScale(low, high);
  }

  const intervals = Math.min(Math.max(Number(count) || 0, 1), MAX_INTERVALS);
  const step = niceStep(high - low, intervals);
  const first = Math.floor(tidy(low / step));
  const last = Math.ceil(tidy(high / step));
  if (!(last - first >= 1) || last - first >= MAX_TICKS) {
    return safeScale(low, high);
  }
  const ticks = [];
  for (let index = first; index <= last && ticks.length < MAX_TICKS; index++) {
    ticks.push(tidy(index * step));
  }
  // A step near the largest number: the outer tick may overflow
  if (!ticks.every(Number.isFinite)) {
    return safeScale(low, high);
  }
  return { min: ticks[0], max: ticks[ticks.length - 1], ticks };
};

// Runs of consecutive indexes holding a value, one path each: a missing
// value breaks the line instead of bridging the gap with a guess.
export const segmentsOf = (values) => {
  const segments = [];
  let current = [];
  (values ?? []).forEach((value, index) => {
    if (value === null || value === undefined) {
      if (current.length > 0) {
        segments.push(current);
      }
      current = [];
    } else {
      current.push(index);
    }
  });
  if (current.length > 0) {
    segments.push(current);
  }
  return segments;
};

// Width of a text in the chart font, estimated: an SVG text cannot be
// measured before it is drawn, and drawing twice to measure would make the
// chart jump. 0.6 em is a generous average for digits, lower case letters
// and the narrow spaces of Intl. Too wide only costs a little air.
export const textWidth = (text, fontSize) => String(text ?? "").length * fontSize * 0.6;

/**
 * Heights of the names written at the end of the lines: each one as close
 * to the end of its line as it can be, at least `gap` from the others, and
 * between `minY` and `maxY`. A name pushed off its line gets a leader line
 * from the chart; it is never dropped for being close to another one.
 *
 * @param {number[]} positions Height of the end of each line
 * @returns {number[]} Height of each name, in the same order
 */
export const spreadLabels = (positions, gap, minY, maxY) => {
  const placed = (positions ?? [])
    .map((y, index) => ({ index, at: Math.min(Math.max(y, minY), maxY) }))
    .sort((a, b) => a.at - b.at);
  // Down from the highest, then back up from the bottom if the last one
  // went past maxY.
  for (let index = 1; index < placed.length; index++) {
    placed[index].at = Math.max(placed[index].at, placed[index - 1].at + gap);
  }
  if (placed.length > 0 && placed[placed.length - 1].at > maxY) {
    placed[placed.length - 1].at = maxY;
    for (let index = placed.length - 2; index >= 0; index--) {
      placed[index].at = Math.min(placed[index].at, placed[index + 1].at - gap);
    }
  }
  const heights = [];
  placed.forEach((entry) => {
    heights[entry.index] = entry.at;
  });
  return heights;
};

// Show every `step`-th category label, so that the labels do not run into
// each other: `spacing` is the distance between two points, `slot` the room
// one label needs, its gap included. No upper bound: 60 points on a phone
// may write one label in eight.
export const labelStep = (spacing, slot) => {
  if (!(spacing > 0) || !(slot > 0)) {
    return 1;
  }
  return Math.max(Math.ceil(slot / spacing), 1);
};
