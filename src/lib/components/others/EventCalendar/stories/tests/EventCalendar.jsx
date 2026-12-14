import { setTestStory } from "../../../../../../storybook";
import { propTypes } from "../../props";
import { sampleCalendars, sampleEvents } from "../sampleData";

export const EventCalendar = setTestStory({
  args: {
    calendars: sampleCalendars,
    events: sampleEvents,
    defaultView: "week",
    startHour: 7,
    endHour: 20,
    step: 30,
    hourHeight: 48,
    monthEventRows: 3,
    editable: false,
  },
  props: propTypes,
  hidden: [
    "id", "view", "date", "defaultDate", "hiddenCalendarIds", "defaultHiddenCalendarIds",
    "onEventClick", "onEventChange", "onEventMoveRefused", "onSlotClick", "onDayClick", "onViewChange", "onDateChange", "onRangeChange", "onHiddenCalendarIdsChange",
    "labels", "locale",
    "containerProps", "toolbarProps", "PreviousButton", "TodayButton", "NextButton", "titleProps",
    "viewSwitchProps", "ViewButton", "calendarListProps", "calendarItemProps", "bodyProps", "headerProps",
    "dayHeaderProps", "allDayCellProps", "gutterProps", "dayColumnProps", "slotProps", "eventProps",
    "resizeHandleProps", "dragPreviewProps", "nowLineProps",
    "monthHeaderProps", "weekdayProps", "weekProps", "monthDayProps", "moreProps",
  ],
});
