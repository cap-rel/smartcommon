import { TrendChart } from "./";

const elements = [
  "containerProps", "legendProps", "chartProps", "svgProps", "tooltipProps", "TableButton", "tableProps", "emptyProps",
];

export default {
  title: "Components/Others/TrendChart",
  component: TrendChart,
  parameters: {
    docs: {
      codePanel: true
    },
    layout: "fullscreen",
  },
  tags: ["Others"],
  argTypes: {
    id: { control: false, table: { category: "Main" } },
    categories: { table: { category: "Main" } },
    series: { table: { category: "Main" } },
    trend: { control: "select", options: ["turnover", "margin", null], table: { category: "Main" } },
    alertZone: { table: { category: "Main" } },
    formatValue: { control: false, table: { category: "Main" } },
    formatTick: { control: false, table: { category: "Main" } },
    locale: { table: { category: "Main" } },
    height: { control: { type: "number", min: 120, step: 20 }, table: { category: "Main" } },
    labels: { table: { category: "Main" } },
    ...Object.fromEntries(elements.map(element => [element, { table: { category: "Elements" } }])),
  },
  args: {},
};

import { Default as Def, Phone as Pho, MissingValues as Mis } from "./stories";

export const Default = { ...Def, tags: ["!dev"] };
export const Phone = { ...Pho, tags: ["!dev"] };
export const MissingValues = { ...Mis, tags: ["!dev"] };

export { TrendChart } from "./stories";
