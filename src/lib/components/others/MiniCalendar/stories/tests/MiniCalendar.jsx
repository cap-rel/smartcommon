import { setTestStory } from "../../../../../../storybook";
import { propTypes } from "../../props";

export const MiniCalendar = setTestStory({
  args: {
    markedDates: [],
    weekStartsOn: 1,
    hideArrows: false,
    swipeable: false,
  },
  props: propTypes,
  hidden: [
    "id", "date", "defaultDate", "month", "defaultMonth", "range", "markedDates", "locale",
    "onDateChange", "onMonthChange", "labels",
    "containerProps", "headerProps", "titleProps", "PreviousButton", "NextButton", "weekdayProps", "daysProps", "dayProps",
  ],
});
