// Twelve months of a fictitious customer, December to November: the turnover
// holds, the margin slides down into the alert zone (a margin under 18 % of
// the turnover) over the last two months.
export const sampleTurnover = [11800, 12400, 10900, 13100, 12700, 13600, 12300, 9800, 8700, 12900, 13300, 12800];
export const sampleMargin = [3540, 3600, 3160, 3670, 3430, 3540, 3200, 2450, 2090, 2840, 2260, 2050];
export const sampleAlertBounds = sampleTurnover.map((value) => Math.round(value * 0.18));

// A customer won in March, whose July figures are missing: holes, left out
// of the trend. A month without any order would be a real 0, not a hole.
export const newCustomerTurnover = [null, null, null, 4200, 5100, 4800, 5600, null, 6100, 5900, 6400, 6800];
export const newCustomerMargin = [null, null, null, 1260, 1480, 1390, 1570, null, 1650, 1530, 1790, 1840];

export const monthLabels = (locale) => {
  const format = new Intl.DateTimeFormat(locale, { month: "short", year: "2-digit" });
  return Array.from({ length: 12 }, (_, index) => format.format(new Date(2025, 11 + index, 1)));
};

export const euros = (locale) => {
  const format = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
  return (value) => format.format(value);
};

// Shorter on the value axis, where every character costs plot width
export const compactEuros = (locale) => {
  const format = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR", notation: "compact", maximumFractionDigits: 1 });
  return (value) => format.format(value);
};
