// Story data around today, so the current-time line and the "Today" button
// show something whatever the day the stories are opened.

import { ISOFormat } from "lib/utils";

const at = (dayOffset, hour, minute = 0) => {
  const today = new Date();
  return ISOFormat(new Date(today.getFullYear(), today.getMonth(), today.getDate() + dayOffset, hour, minute));
};

const day = (dayOffset) => at(dayOffset, 0).slice(0, 10);

export const sampleCalendars = [
  { id: "alice", label: "Alice Martin", color: "var(--color-primary)" },
  { id: "bruno", label: "Bruno Petit", color: "#3b82f6" },
  { id: "chloe", label: "Chloé Bernard", color: "var(--color-success)" },
];

export const sampleEvents = [
  { id: 1, calendarId: "alice", title: "Boiler service - Dupont", start: at(0, 9), end: at(0, 10, 30) },
  { id: 2, calendarId: "bruno", title: "Copier repair - Town hall", start: at(0, 10), end: at(0, 11) },
  { id: 3, calendarId: "bruno", title: "Lunch with the sales team", busy: true, start: at(0, 12), end: at(0, 13, 30) },
  { id: 4, calendarId: "chloe", title: "Annual inspection", start: at(0, 14), end: at(0, 16) },
  { id: 5, calendarId: "chloe", busy: true, start: at(0, 16, 30), end: at(0, 17, 30) },
  { id: 6, calendarId: "alice", title: "Heat pump install", start: at(1, 8, 30), end: at(1, 12) },
  { id: 7, calendarId: "bruno", title: "Team meeting", busy: true, start: at(1, 13), end: at(1, 14) },
  { id: 8, calendarId: "chloe", title: "Leave", allDay: true, start: day(2) },
  { id: 9, calendarId: "bruno", title: "Maintenance contract visit", start: at(2, 15), end: at(2, 17) },
  { id: 10, calendarId: "alice", title: "Emergency call", start: at(-1, 10), end: at(-1, 11, 30) },
  { id: 11, calendarId: "chloe", title: "Training", start: at(3, 9), end: at(3, 12) },
  { id: 12, calendarId: "alice", title: "Night shift", start: at(3, 18), end: at(4, 8) },
];
