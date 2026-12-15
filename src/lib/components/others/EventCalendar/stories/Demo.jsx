import { useState } from "react";

import { datetimeFormat } from "lib/utils";

import { EventCalendar } from "../";

const TIME = { weekday: "short", hour: "numeric", minute: "2-digit" };

// The calendar in a full-height frame, with a line under it that says what
// the last touch handed back: the callbacks are what an app builds on.
export const EventCalendarDemo = (args) => {
  const [lastTouch, setLastTouch] = useState(null);

  return (
    <div className="flex h-dvh flex-col">
      <EventCalendar
        {...args}
        onEventClick={(event, e) => {
          args.onEventClick?.(event, e);
          setLastTouch(`onEventClick: ${event.title}`);
        }}
        onSlotClick={(slot, e) => {
          args.onSlotClick?.(slot, e);
          setLastTouch(slot.allDay
            ? `onSlotClick: all day, ${datetimeFormat(slot.start, { dateStyle: "medium" })}`
            : `onSlotClick: ${datetimeFormat(slot.start, TIME)} - ${datetimeFormat(slot.end, TIME)}`);
        }}
        onDayClick={(date, e) => {
          args.onDayClick?.(date, e);
          setLastTouch(`onDayClick: ${datetimeFormat(date, { dateStyle: "medium" })}`);
        }}
      />
      <div data-testid="last-touch" className="border-t border-border bg-medium-bg p-app-xs text-app-sm text-soft-text">
        {lastTouch ?? "Touch an event or a free slot"}
      </div>
    </div>
  );
};
