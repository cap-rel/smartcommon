import { fn } from "storybook/test";

import { EventCalendar } from "./";

import * as variants from "./variants";

const elements = [
  "containerProps", "toolbarProps", "PreviousButton", "TodayButton", "NextButton", "titleProps",
  "viewSwitchProps", "ViewButton", "calendarListProps", "calendarItemProps", "bodyProps", "headerProps",
  "dayHeaderProps", "allDayCellProps", "gutterProps", "dayColumnProps", "slotProps", "eventProps",
  "resizeHandleProps", "dragPreviewProps", "pageBarProps", "scrollBandProps", "nowLineProps",
  "monthHeaderProps", "weekdayProps", "weekProps", "monthDayProps", "moreProps",
  "listDayProps", "listDateProps", "emptyProps",
];

export default {
  title: "Components/Others/EventCalendar",
  component: EventCalendar,
  parameters: {
    docs: {
      codePanel: true
    },
    layout: "fullscreen",
  },
  tags: ["Others"],
  argTypes: {
    id: { control: false, table: { category: "Main" } },
    variant: {
      control: "inline-check",
      options: Object.keys(variants),
      table: { category: "Main" },
    },
    events: { table: { category: "Main" } },
    calendars: { table: { category: "Main" } },
    view: { control: "select", options: ["day", "threeDays", "week", "month", "list"], table: { category: "Main" } },
    defaultView: { control: "select", options: ["day", "threeDays", "week", "month", "list"], table: { category: "Main" } },
    views: { table: { category: "Main" } },
    date: { control: false, table: { category: "Main" } },
    defaultDate: { control: false, table: { category: "Main" } },
    hiddenCalendarIds: { table: { category: "Main" } },
    defaultHiddenCalendarIds: { table: { category: "Main" } },
    startHour: { table: { category: "Main" } },
    endHour: { table: { category: "Main" } },
    step: { table: { category: "Main" } },
    hourHeight: { table: { category: "Main" } },
    monthEventRows: { table: { category: "Main" } },
    monthEventLines: { table: { category: "Main" } },
    hideToolbar: { table: { category: "Main" } },
    hideCalendarList: { table: { category: "Main" } },
    swipeable: { table: { category: "Main" } },
    weekNumbers: { table: { category: "Main" } },
    dragPageDelay: { table: { category: "Main" } },
    weekStartsOn: { table: { category: "Main" } },
    locale: { table: { category: "Main" } },
    labels: { table: { category: "Main" } },
    editable: { table: { category: "Main" } },
    onEventClick: { table: { category: "Events" } },
    onEventChange: { table: { category: "Events" } },
    onEventMoveRefused: { table: { category: "Events" } },
    onSlotClick: { table: { category: "Events" } },
    onDayClick: { table: { category: "Events" } },
    onViewChange: { table: { category: "Events" } },
    onDateChange: { table: { category: "Events" } },
    onRangeChange: { table: { category: "Events" } },
    onHiddenCalendarIdsChange: { table: { category: "Events" } },
    ...Object.fromEntries(elements.map(element => [element, { table: { category: "Elements" } }])),
  },
  args: {
    onEventClick: fn(),
    onEventChange: fn(),
    onSlotClick: fn(),
    onDayClick: fn(),
    onViewChange: fn(),
    onDateChange: fn(),
    onRangeChange: fn(),
    onHiddenCalendarIdsChange: fn(),
  },
};

import { Default as Def, Editable as Edi, Highlighted as Hig, Month as Mon, Phone as Pho } from "./stories";

export const Default = { ...Def, tags: ["!dev"] };
export const Editable = { ...Edi, tags: ["!dev"] };
export const Highlighted = { ...Hig, tags: ["!dev"] };
export const Month = { ...Mon, tags: ["!dev"] };
export const Phone = { ...Pho, tags: ["!dev"] };

export { EventCalendar } from "./stories";
