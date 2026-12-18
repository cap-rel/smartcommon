import { setDefaultStory } from "../../../../../storybook";

import { sampleCalendars, sampleEvents } from "../../EventCalendar/stories/sampleData";

import { EventAgenda } from "../";

// The agenda of a phone: 3 days by default, a finger turns them, the title
// unrolls the month, the button on the right comes back to today
export const Phone = {
  ...setDefaultStory({
    args: {
      id: "event-agenda-phone",
      defaultView: "threeDays",
      views: ["day", "threeDays", "month"],
      calendars: sampleCalendars,
      events: sampleEvents,
    },
    code: `
      import { EventAgenda, locales } from "@cap-rel/smartcommon";

      <Page id="agendaPage" contentProps={{ className: "flex h-full flex-col" }}>
        <EventAgenda
          defaultView="threeDays"
          views={["day", "threeDays", "month"]}
          calendars={calendars}
          events={events}
          labels={locales.fr.EventAgenda}
          EventCalendar={{ labels: locales.fr.EventCalendar, startHour: 7 }}
          MiniCalendar={{ labels: locales.fr.MiniCalendar }}
          onEventClick={(event) => openEvent(event)}
        >
          <OfflineNotice />
        </EventAgenda>
      </Page>
    `,
  }),
  render: (args) => (
    <div className="h-[640px] w-full max-w-sm">
      <EventAgenda {...args} />
    </div>
  ),
};
