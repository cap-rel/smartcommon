import { setDefaultStory } from "../../../../../storybook";
import { fr } from "lib/locales";

import { TrendChart } from "../";

import { TrendChartFrame } from "./Frame";
import { compactEuros, euros, monthLabels, sampleAlertBounds, sampleMargin, sampleTurnover } from "./sampleData";

// A customer file on a phone, in French: the ticks shortened by formatTick,
// one month label out of two or three, the names at the end of the lines
// kept while they fit.
export const Phone = {
  ...setDefaultStory({
    args: {
      id: "trend-chart-phone",
      categories: monthLabels("fr-FR"),
      series: [
        { key: "turnover", label: "CA", values: sampleTurnover },
        { key: "margin", label: "Marge", values: sampleMargin },
      ],
      trend: "margin",
      alertZone: { values: sampleAlertBounds },
      formatValue: euros("fr-FR"),
      formatTick: compactEuros("fr-FR"),
      locale: "fr-FR",
      height: 240,
      labels: { ...fr.TrendChart, chart: "CA et marge des 12 derniers mois" },
    },
    code: `
      import { TrendChart, locales } from "@cap-rel/smartcommon";

      <TrendChart
        categories={months}
        series={[
          { key: "turnover", label: "CA", values: turnover },
          { key: "margin", label: "Marge", values: margin },
        ]}
        trend="margin"
        alertZone={{ values: alertBounds }}
        formatValue={(value) => euros.format(value)}
        formatTick={(value) => compactEuros.format(value)}
        locale="fr-FR"
        labels={locales.fr.TrendChart}
      />
    `,
  }),
  render: (args) => (
    <TrendChartFrame className="max-w-[412px]">
      <TrendChart {...args} />
    </TrendChartFrame>
  ),
};
