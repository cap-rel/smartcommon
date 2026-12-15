import { useState } from "react";

import { datetimeFormat, ISOFormat } from "lib/utils";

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
        onEventChange={(change, e) => {
          args.onEventChange?.(change, e);
          setLastTouch(`onEventChange: ${change.event.title}, ${datetimeFormat(change.start, TIME)} - ${datetimeFormat(change.end, TIME)}`);
        }}
        // Only for the stories that pass it: the others keep the browser's
        // menu of a long press, as an app without it
        onEventMoveRefused={args.onEventMoveRefused && ((event, e) => {
          args.onEventMoveRefused(event, e);
          setLastTouch(`onEventMoveRefused: ${event.title ?? "Busy"}`);
        })}
      />
      <div data-testid="last-touch" className="border-t border-border bg-medium-bg p-app-xs text-app-sm text-soft-text">
        {lastTouch ?? "Touch an event or a free slot"}
      </div>
    </div>
  );
};

// The app side of a drag: onEventChange writes the new hours into its
// events. An app that does not (a refused change) leaves the event where it
// was.
export const EditableEventCalendarDemo = (args) => {
  const [events, setEvents] = useState(args.events);

  return (
    <EventCalendarDemo
      {...args}
      events={events}
      onEventChange={(change, e) => {
        args.onEventChange?.(change, e);
        setEvents(current => current.map(event => (event.id === change.event.id
          ? { ...event, start: ISOFormat(change.start), end: ISOFormat(change.end) }
          : event)));
      }}
    />
  );
};
