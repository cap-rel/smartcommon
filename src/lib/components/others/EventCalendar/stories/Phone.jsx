import { setDefaultStory } from "../../../../../storybook";

import { EventCalendarDemo } from "./Demo";
import { sampleCalendars, sampleEvents } from "./sampleData";

// The set an app gives on a phone: a week of seven columns is too narrow to
// touch, so day and 3 days only. Two technicians are unchecked to start with.
export const Phone = {
  ...setDefaultStory({
    args: {
      id: "event-calendar-phone",
      defaultView: "threeDays",
      views: ["day", "threeDays"],
      calendars: sampleCalendars,
      defaultHiddenCalendarIds: ["bruno", "chloe"],
      events: sampleEvents,
    },
    code: `
      import { EventCalendar } from "@cap-rel/smartcommon";

      <EventCalendar
        defaultView="threeDays"
        views={["day", "threeDays"]}
        calendars={calendars}
        defaultHiddenCalendarIds={otherTechnicianIds}
        events={events}
      />
    `,
  }),
  render: (args) => <EventCalendarDemo {...args} />,
};
