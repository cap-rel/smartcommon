import { setDefaultStory } from "../../../../../storybook";

import { TrendChart } from "../";

import { TrendChartFrame } from "./Frame";
import { compactEuros, euros, monthLabels, newCustomerMargin, newCustomerTurnover } from "./sampleData";

// A customer won in March, July's figures missing: the lines start late and
// break on the unknown month; the trend is fitted on the months that exist.
// A month without any order is a 0, which draws a point, not a hole.
export const MissingValues = {
  ...setDefaultStory({
    args: {
      id: "trend-chart-missing-values",
      categories: monthLabels("en"),
      series: [
        { key: "turnover", label: "Turnover", values: newCustomerTurnover },
        { key: "margin", label: "Margin", values: newCustomerMargin },
      ],
      trend: "turnover",
      formatValue: euros("en"),
      formatTick: compactEuros("en"),
      locale: "en",
    },
    code: `
      <TrendChart
        categories={months}
        series={[
          { key: "turnover", label: "Turnover", values: [null, null, null, 4200, 5100, 4800, 5600, null, 6100, ...] },
          { key: "margin", label: "Margin", values: [null, null, null, 1260, 1480, 1390, 1570, null, 1650, ...] },
        ]}
        trend="turnover"
      />
    `,
  }),
  render: (args) => (
    <TrendChartFrame>
      <TrendChart {...args} />
    </TrendChartFrame>
  ),
};
