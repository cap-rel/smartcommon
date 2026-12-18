import { setDefaultStory } from "../../../../../storybook";

import { EventCalendarDemo } from "./Demo";
import { sampleCalendars, sampleEvents } from "./sampleData";

// An event the app points at (a link of another page led to it): lifted by a
// shadow in every view while the others recede, scrolled into view when the
// calendar opens, never behind the "+N" of a month day.
export const Highlighted = {
  ...setDefaultStory({
    args: {
      id: "event-calendar-highlighted",
      defaultView: "threeDays",
      views: ["day", "threeDays", "week", "month", "list"],
      startHour: 0,
      endHour: 24,
      calendars: sampleCalendars,
      events: sampleEvents.map((event) => (event.id === 9 ? { ...event, highlighted: true } : event)),
    },
    code: `
      import { EventCalendar, locales } from "@cap-rel/smartcommon";

      // The appointment a task links to, from the address of the page
      <EventCalendar
        defaultView="threeDays"
        defaultDate={appointment.start}
        calendars={calendars}
        events={events.map(e => ({ ...e, highlighted: e.id === appointment.id }))}
        labels={locales.fr.EventCalendar}
        onEventClick={(event) => openSummary(event.id)}
      />
    `,
  }),
  render: (args) => <EventCalendarDemo {...args} />,
};
