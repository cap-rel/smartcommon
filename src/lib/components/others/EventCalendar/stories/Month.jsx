import { setDefaultStory } from "../../../../../storybook";

import { EventCalendarDemo } from "./Demo";
import { sampleCalendars, sampleMonthEvents } from "./sampleData";

// The month view: a touched day, or its "+N", opens in the day view.
export const Month = {
  ...setDefaultStory({
    args: {
      id: "event-calendar-month",
      defaultView: "month",
      calendars: sampleCalendars,
      events: sampleMonthEvents,
    },
    code: `
      import { EventCalendar, locales } from "@cap-rel/smartcommon";

      <EventCalendar
        defaultView="month"
        views={isMobile ? ["day", "threeDays", "month"] : ["day", "threeDays", "week", "month"]}
        calendars={calendars}
        events={events}
        monthEventRows={3}
        labels={locales.fr.EventCalendar}
        onRangeChange={({ start, end }) => loadSlots(start, end)}
        onEventClick={(event) => openSummary(event.id)}
      />
    `,
  }),
  render: (args) => <EventCalendarDemo {...args} />,
};
