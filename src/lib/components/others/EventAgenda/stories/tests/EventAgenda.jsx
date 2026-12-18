import { setTestStory } from "../../../../../../storybook";
import { propTypes } from "../../props";

export const EventAgenda = setTestStory({
  args: {
    defaultView: "day",
    weekStartsOn: 1,
    loading: false,
    hideDrawer: false,
  },
  props: propTypes,
  hidden: [
    "id", "events", "calendars", "views", "view", "date", "defaultDate", "hiddenCalendarIds", "defaultHiddenCalendarIds",
    "markedDates", "locale", "leading", "actions", "children", "createActions", "onCreate",
    "onViewChange", "onDateChange", "onHiddenCalendarIdsChange", "onRangeChange", "onEventClick", "onEventChange",
    "onEventMoveRefused", "onEventMenu", "onSlotClick", "onDayClick", "labels",
    "EventCalendar", "MiniCalendar", "Navbar", "Drawer", "FAB",
    "containerProps", "barButtonProps", "menuButtonProps", "titleButtonProps", "todayButtonProps", "miniProps", "bodyProps", "drawerItemProps",
  ],
});
