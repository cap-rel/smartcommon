import { fn } from "storybook/test";

import { setDefaultStory } from "../../../../../storybook";

import { EditableEventCalendarDemo } from "./Demo";
import { sampleCalendars, sampleEvents } from "./sampleData";

// Alice is the user: her slots can be dragged (editable: true on each), her
// colleagues' too once the calendar is `editable` (the right to plan for the
// whole team). Busy and all-day events never move; trying one of the grid
// calls onEventMoveRefused, written under the calendar.
const ownSlots = sampleEvents.map(event => (event.calendarId === "alice" ? { ...event, editable: true } : event));

// Drag an event to move it, its bottom edge to stretch it: at once with a
// mouse, after a long press with a finger. Arrow keys on a focused event.
// Held on a bar at a side of the calendar, it goes to the previous or next
// days (dragPageDelay, as the agenda of DoliCal).
export const Editable = {
  ...setDefaultStory({
    args: {
      id: "event-calendar-editable",
      defaultView: "week",
      editable: false,
      dragPageDelay: 1500,
      calendars: sampleCalendars,
      events: ownSlots,
      onEventMoveRefused: fn(),
    },
    code: `
      import { EventCalendar } from "@cap-rel/smartcommon";

      <EventCalendar
        events={slots.map(slot => ({ ...slot, editable: slot.technicianId === me.id }))}
        editable={canPlan}
        dragPageDelay={1500}
        onEventChange={({ event, start, end }) => {
          // Shown at once, put back if the server refuses
          setSlots(list => list.map(s => (s.id === event.id ? { ...s, start, end } : s)));
          saveSlot(event.id, start, end).catch(() => reloadSlots());
        }}
        onEventMoveRefused={(event) => showMessage(event.busy ? t("planning.busy") : t("planning.notYourSlot"))}
      />
    `,
  }),
  render: (args) => <EditableEventCalendarDemo {...args} />,
};
