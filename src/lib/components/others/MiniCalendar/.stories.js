import { fn } from "storybook/test";

import { MiniCalendar } from "./";

import * as variants from "./variants";

const elements = ["containerProps", "headerProps", "titleProps", "PreviousButton", "NextButton", "weekdayProps", "daysProps", "dayProps"];

export default {
  title: "Components/Others/MiniCalendar",
  component: MiniCalendar,
  parameters: {
    docs: {
      codePanel: true
    },
  },
  tags: ["Others"],
  argTypes: {
    id: { control: false, table: { category: "Main" } },
    variant: {
      control: "inline-check",
      options: Object.keys(variants),
      table: { category: "Main" },
    },
    date: { control: false, table: { category: "Main" } },
    defaultDate: { control: false, table: { category: "Main" } },
    month: { control: false, table: { category: "Main" } },
    defaultMonth: { control: false, table: { category: "Main" } },
    range: { table: { category: "Main" } },
    markedDates: { table: { category: "Main" } },
    weekStartsOn: { table: { category: "Main" } },
    locale: { table: { category: "Main" } },
    hideArrows: { table: { category: "Main" } },
    swipeable: { table: { category: "Main" } },
    labels: { table: { category: "Main" } },
    onDateChange: { table: { category: "Events" } },
    onMonthChange: { table: { category: "Events" } },
    ...Object.fromEntries(elements.map(element => [element, { table: { category: "Elements" } }])),
  },
  args: {
    onDateChange: fn(),
    onMonthChange: fn(),
  },
};

import { Default as Def } from "./stories";

export const Default = { ...Def, tags: ["!dev"] };

export { MiniCalendar } from "./stories";
