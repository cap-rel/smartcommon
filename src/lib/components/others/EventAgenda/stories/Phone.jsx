import { FaCalendarPlus, FaListCheck } from "react-icons/fa6";

import { setDefaultStory } from "../../../../../storybook";

import { sampleCalendars, sampleEvents } from "../../EventCalendar/stories/sampleData";

import { EventAgenda } from "../";

// The agenda of a phone: 3 days by default, a finger turns them, the title
// unrolls the month, the button on the right comes back to today; the menu
// (☰) changes the view and checks the calendars, the "+" offers two choices
export const Phone = {
  ...setDefaultStory({
    args: {
      id: "event-agenda-phone",
      defaultView: "threeDays",
      views: ["day", "threeDays", "month"],
      calendars: sampleCalendars,
      events: sampleEvents,
      createActions: [
        { icon: FaCalendarPlus, label: "Appointment", onClick: () => {}, color: "primary" },
        { icon: FaListCheck, label: "Task", onClick: () => {}, color: "primary" },
      ],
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
          createActions={[
            { icon: FaCalendarPlus, label: "Rendez-vous", onClick: newAppointment, color: "primary" },
            { icon: FaListCheck, label: "Tâche", onClick: newTask, color: "primary" },
          ]}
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
