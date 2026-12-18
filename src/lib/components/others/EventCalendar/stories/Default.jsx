import { setDefaultStory } from "../../../../../storybook";

import { EventCalendarDemo } from "./Demo";
import { sampleCalendars, sampleEvents } from "./sampleData";

export const Default = {
  ...setDefaultStory({
    args: {
      id: "event-calendar",
      defaultView: "week",
      calendars: sampleCalendars,
      events: sampleEvents,
    },
    code: `
      import { EventCalendar, locales } from "@cap-rel/smartcommon";

      <EventCalendar
        defaultView={isMobile ? "threeDays" : "week"}
        views={isMobile ? ["day", "threeDays"] : ["day", "threeDays", "week"]}
        calendars={technicians.map(t => ({ id: t.id, label: t.name, color: t.color }))}
        events={slots}
        startHour={7}
        endHour={20}
        labels={locales.fr.EventCalendar}
        onRangeChange={({ start, end }) => loadSlots(start, end)}
        onEventClick={(event) => openSummary(event.id)}
        onSlotClick={({ start, end, allDay }) => createIntervention(start, end, allDay)}
      />
    `,
  }),
  render: (args) => <EventCalendarDemo {...args} />,
};
