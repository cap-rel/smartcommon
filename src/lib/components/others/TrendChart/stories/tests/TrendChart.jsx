import { setTestStory } from "../../../../../../storybook";
import { propTypes } from "../../props";
import { euros, monthLabels, sampleAlertBounds, sampleMargin, sampleTurnover } from "../sampleData";

export const TrendChart = setTestStory({
  args: {
    categories: monthLabels("en"),
    series: [
      { key: "turnover", label: "Turnover", values: sampleTurnover },
      { key: "margin", label: "Margin", values: sampleMargin },
    ],
    trend: "margin",
    alertZone: { values: sampleAlertBounds, label: "Alert zone" },
    formatValue: euros("en"),
    height: 240,
  },
  props: propTypes,
  hidden: [
    "id", "formatValue", "formatTick", "labels", "locale",
    "containerProps", "legendProps", "chartProps", "svgProps", "tooltipProps", "TableButton", "tableProps", "emptyProps",
  ],
});
