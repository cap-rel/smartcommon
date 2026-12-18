import { fn } from "storybook/test";

import { EventAgenda } from "./";

import * as variants from "./variants";

const elements = [
  "EventCalendar", "MiniCalendar", "Navbar", "Drawer", "FAB",
  "containerProps", "barButtonProps", "menuButtonProps", "titleButtonProps", "todayButtonProps", "miniProps", "bodyProps", "drawerItemProps",
];

export default {
  title: "Components/Others/EventAgenda",
  component: EventAgenda,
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
    events: { control: false, table: { category: "Main" } },
    calendars: { control: false, table: { category: "Main" } },
    views: { table: { category: "Main" } },
    view: { control: false, table: { category: "Main" } },
    defaultView: { table: { category: "Main" } },
    date: { control: false, table: { category: "Main" } },
    defaultDate: { control: false, table: { category: "Main" } },
    hiddenCalendarIds: { control: false, table: { category: "Main" } },
    defaultHiddenCalendarIds: { table: { category: "Main" } },
    markedDates: { control: false, table: { category: "Main" } },
    weekStartsOn: { table: { category: "Main" } },
    locale: { table: { category: "Main" } },
    loading: { table: { category: "Main" } },
    leading: { control: false, table: { category: "Main" } },
    actions: { control: false, table: { category: "Main" } },
    children: { control: false, table: { category: "Main" } },
    hideDrawer: { table: { category: "Main" } },
    createActions: { control: false, table: { category: "Main" } },
    labels: { table: { category: "Main" } },
    onViewChange: { table: { category: "Events" } },
    onDateChange: { table: { category: "Events" } },
    onHiddenCalendarIdsChange: { table: { category: "Events" } },
    onRangeChange: { table: { category: "Events" } },
    onEventClick: { table: { category: "Events" } },
    onEventChange: { table: { category: "Events" } },
    onEventMoveRefused: { table: { category: "Events" } },
    onEventMenu: { table: { category: "Events" } },
    onSlotClick: { table: { category: "Events" } },
    onDayClick: { table: { category: "Events" } },
    onCreate: { table: { category: "Events" } },
    ...Object.fromEntries(elements.map(element => [element, { table: { category: "Elements" } }])),
  },
  args: {
    onViewChange: fn(),
    onDateChange: fn(),
    onRangeChange: fn(),
    onEventClick: fn(),
    onCreate: fn(),
  },
};

import { Phone as Pho } from "./stories";

export const Phone = { ...Pho, tags: ["!dev"] };

export { EventAgenda } from "./stories";
