// Story data around today, so the current-time line and the "Today" button
// show something whatever the day the stories are opened. Yesterday holds a
// done event and a late one.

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
  { id: 1, calendarId: "alice", title: "Boiler service - Dupont", subtitle: "Dupont · Lyon", start: at(0, 9), end: at(0, 10, 30) },
  { id: 2, calendarId: "bruno", title: "Copier repair - Town hall", start: at(0, 10), end: at(0, 11) },
  { id: 3, calendarId: "bruno", title: "Lunch with the sales team", busy: true, start: at(0, 12), end: at(0, 13, 30) },
  { id: 4, calendarId: "chloe", title: "Annual inspection", start: at(0, 14), end: at(0, 16) },
  { id: 5, calendarId: "chloe", busy: true, start: at(0, 16, 30), end: at(0, 17, 30) },
  { id: 6, calendarId: "alice", title: "Heat pump install", start: at(1, 8, 30), end: at(1, 12) },
  { id: 7, calendarId: "bruno", title: "Team meeting", busy: true, start: at(1, 13), end: at(1, 14) },
  { id: 8, calendarId: "chloe", title: "Leave", allDay: true, start: day(2) },
  { id: 9, calendarId: "bruno", title: "Maintenance contract visit", start: at(2, 15), end: at(2, 17) },
  { id: 10, calendarId: "alice", title: "Emergency call", subtitle: "Town hall", done: true, start: at(-1, 10), end: at(-1, 11, 30) },
  { id: 13, calendarId: "bruno", title: "Copier repair - Library", subtitle: "Library · Vienne", late: true, start: at(-1, 14), end: at(-1, 15) },
  { id: 11, calendarId: "chloe", title: "Training", start: at(3, 9), end: at(3, 12) },
  { id: 12, calendarId: "alice", title: "Night shift", start: at(3, 18), end: at(4, 8) },
];

// The month around today: a busy day for "+N", a training over three days,
// leave and busy time, and days of the neighbouring months.
export const sampleMonthEvents = [
  ...sampleEvents,
  { id: 20, calendarId: "alice", title: "Boiler service - Martin", start: at(-12, 9), end: at(-12, 10) },
  { id: 21, calendarId: "bruno", title: "Copier repair - School", late: true, start: at(-9, 14), end: at(-9, 15, 30) },
  { id: 22, calendarId: "chloe", title: "Leave", allDay: true, start: day(-6) },
  { id: 23, calendarId: "alice", title: "Annual inspection", done: true, start: at(-5, 8, 30), end: at(-5, 10) },
  { id: 24, calendarId: "bruno", title: "Heat pump install", start: at(6, 10), end: at(6, 12) },
  { id: 25, calendarId: "alice", title: "Doctor", busy: true, start: at(7, 9), end: at(7, 10) },
  { id: 26, calendarId: "chloe", title: "Training course", allDay: true, start: day(8), end: `${day(10)}T23:59:59` },
  { id: 27, calendarId: "bruno", title: "Boiler service - Durand", start: at(11, 9), end: at(11, 10) },
  { id: 28, calendarId: "alice", title: "Copier repair - Bakery", start: at(11, 13), end: at(11, 14) },
  { id: 29, calendarId: "chloe", title: "Maintenance contract visit", start: at(11, 15), end: at(11, 16) },
  { id: 30, calendarId: "bruno", busy: true, start: at(11, 16, 30), end: at(11, 17) },
  { id: 31, calendarId: "alice", title: "Emergency call", start: at(14, 11), end: at(14, 12) },
  { id: 32, calendarId: "chloe", title: "Annual inspection", start: at(17, 14), end: at(17, 16) },
  { id: 33, calendarId: "bruno", title: "Heat pump service", start: at(20, 8), end: at(20, 9) },
  { id: 34, calendarId: "bruno", title: "Team meeting", busy: true, start: at(20, 14), end: at(20, 15) },
  { id: 35, calendarId: "alice", title: "Boiler service - Petit", start: at(24, 10), end: at(24, 11) },
];
