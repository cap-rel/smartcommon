import { setDefaultStory } from "../../../../../storybook";

import { TrendChart } from "../";

import { TrendChartFrame } from "./Frame";
import { compactEuros, euros, monthLabels, sampleAlertBounds, sampleMargin, sampleTurnover } from "./sampleData";

export const Default = {
  ...setDefaultStory({
    args: {
      id: "trend-chart",
      categories: monthLabels("en"),
      series: [
        { key: "turnover", label: "Turnover", values: sampleTurnover },
        { key: "margin", label: "Margin", values: sampleMargin },
      ],
      trend: "margin",
      alertZone: { values: sampleAlertBounds, label: "Margin under 18 %" },
      formatValue: euros("en"),
      formatTick: compactEuros("en"),
      locale: "en",
      height: 260,
      labels: { chart: "Turnover and margin over the last 12 months" },
    },
    code: `
      import { TrendChart, linearTrend } from "@cap-rel/smartcommon";

      const euros = new Intl.NumberFormat("en", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

      <TrendChart
        categories={months}                       // ["Dec 25", "Jan 26", ...]
        series={[
          { key: "turnover", label: "Turnover", values: turnover },
          { key: "margin", label: "Margin", values: margin },
        ]}
        trend="margin"
        alertZone={{ values: turnover.map(v => v * 0.18), label: "Margin under 18 %" }}
        formatValue={(value) => euros.format(value)}
      />

      // The app's own alert rule, on the same line
      const marginFalling = linearTrend(margin)?.change < -0.1;
    `,
  }),
  render: (args) => (
    <TrendChartFrame>
      <TrendChart {...args} />
    </TrendChartFrame>
  ),
};
