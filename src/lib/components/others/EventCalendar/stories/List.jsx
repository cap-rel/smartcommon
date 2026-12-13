import { setDefaultStory } from "../../../../../storybook";

import { EventCalendarDemo } from "./Demo";
import { sampleCalendars, sampleMonthEvents } from "./sampleData";

// The list view: the days of two weeks that have events, as the list of the
// agenda of DoliCal. A touched date opens in the day view.
export const List = {
  ...setDefaultStory({
    args: {
      id: "event-calendar-list",
      defaultView: "list",
      views: ["day", "week", "month", "list"],
      calendars: sampleCalendars,
      events: sampleMonthEvents,
    },
    code: `
      import { EventCalendar, locales } from "@cap-rel/smartcommon";

      <EventCalendar
        defaultView="list"
        views={["day", "week", "month", "list"]}
        calendars={calendars}
        events={events.map(e => ({ ...e, subtitle: e.customerName, done: e.percent === 100 }))}
        labels={locales.fr.EventCalendar}
        onRangeChange={({ start, end }) => loadSlots(start, end)}
        onEventClick={(event) => openSummary(event.id)}
      />
    `,
  }),
  render: (args) => <EventCalendarDemo {...args} />,
};
