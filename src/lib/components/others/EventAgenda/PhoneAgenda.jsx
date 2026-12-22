import { Children, useState } from "react";
import { isEmpty, isFunction } from "lodash";
import { FaBars, FaCaretDown, FaPlus } from "react-icons/fa6";

import { applyFunctionIfNotNil } from "lib/utils";
import { FAB, Navbar, Spinner } from "lib/components";

import { EventCalendar } from "../EventCalendar";
import { MiniCalendar } from "../MiniCalendar";

import { AgendaDrawer } from "./AgendaDrawer";

// Buttons of the bar: no background of their own, the colour of the bar's
// title (white on the primary bar; an app whose bar is light gives its own
// colour through barButtonProps or its theme)
const BAR_BUTTON_CLASS = `flex shrink-0 items-center justify-center rounded-app-xl px-app-xs py-app-xs
  text-app-lg text-white active:brightness-soft`;

/**
 * The phone layout of EventAgenda. Pure render: the state and the derived
 * values (title, days shown, today) come from EventAgenda.
 */
export const PhoneAgenda = ({ agenda, variantProps, mergeProps }) => {
  const {
    id,
    view,
    views,
    date,
    range,
    today,
    hiddenCalendarIds,
    loading,
    title,
    todayLabel,
    labels,
    markedDates,
    changeView,
    changeDate,
    changeHidden,
    openDrawer,
  } = agenda;

  const {
    events = [],
    calendars = [],
    weekStartsOn = 1,
    locale = "default",
    leading,
    actions,
    children,
    hideDrawer = false,
    onCreate,
    createActions,
    onRangeChange,
    onEventClick,
    onEventChange,
    onEventMoveRefused,
    onEventMenu,
    onSlotClick,
    onDayClick,
  } = variantProps;

  // The month unrolled under the title: a look, not a state the app keeps
  const [isMiniOpen, setMiniOpen] = useState(false);

  const barButtonClass = mergeProps("barButton", p => ({ ...p, className: BAR_BUTTON_CLASS })).className;

  // The menu (☰): the views and the calendars to check, as the usual
  // agendas of a phone
  const menuButton = !hideDrawer && (
    <button key="menu" { ...mergeProps("menuButton", p => ({
      ...p,
      type: "button",
      id: `${id}-menu`,
      "aria-label": labels.openMenu,
      "aria-haspopup": "dialog",
      onClick: e => {
        setMiniOpen(false);
        openDrawer();
        applyFunctionIfNotNil(p.onClick, e);
      },
      className: barButtonClass,
    }))}>
      <FaBars aria-hidden="true" />
    </button>
  );

  // The "+" of the agenda: a click, or a choice of things to create
  // (speed-dial) when the app gives several; FAB then opens the choices on
  // its click and never calls onCreate
  const hasCreateActions = Array.isArray(createActions) && !isEmpty(createActions);
  const canCreate = hasCreateActions || isFunction(onCreate);

  // The title of the days shown; touched, the month unrolls under it
  const titleButton = (
    <button key="title" { ...mergeProps("titleButton", p => ({
      ...p,
      type: "button",
      id: `${id}-title`,
      "aria-expanded": isMiniOpen,
      "aria-controls": isMiniOpen ? `${id}-mini` : undefined,
      "aria-label": labels.pickDay.replace("{title}", title),
      onClick: e => {
        setMiniOpen(open => !open);
        applyFunctionIfNotNil(p.onClick, e);
      },
      className: `${barButtonClass} min-w-0 gap-app-xs font-app-semibold`,
    }))}>
      <span className="truncate">{title}</span>
      <FaCaretDown aria-hidden="true" className={`shrink-0 transition-transform ${isMiniOpen ? "rotate-180" : ""}`} />
    </button>
  );

  // Back to today, its number drawn in a small calendar, as the usual
  // agendas: laid over the drawing of an icon, the number of a font never
  // sits inside its box
  const todayButton = (
    <button key="today" { ...mergeProps("todayButton", p => ({
      ...p,
      type: "button",
      id: `${id}-today`,
      "aria-label": todayLabel,
      onClick: e => {
        changeDate(today);
        setMiniOpen(false);
        applyFunctionIfNotNil(p.onClick, e);
      },
      className: barButtonClass,
    }))}>
      <span aria-hidden="true" className="flex size-[1.05em] flex-col overflow-hidden rounded-[0.2em] border-[0.09em] border-current">
        <span className="h-[0.2em] shrink-0 bg-current" />
        <span className="flex min-h-0 flex-1 items-center justify-center text-[0.55em] font-app-bold leading-none tabular-nums">
          {today.getDate()}
        </span>
      </span>
    </button>
  );

  return (
    <div { ...mergeProps("container", p => ({
      ...p,
      id,
      "data-component": "EventAgenda",
      "data-view": view,
      className: "flex h-full min-h-0 flex-col",
    }))}>
      <Navbar { ...mergeProps("Navbar", p => ({
        hideOnScroll: false,
        ...p,
        id: p.id ?? `${id}-navbar`,
        left: [...Children.toArray(leading), menuButton, titleButton].filter(Boolean),
        right: [...Children.toArray(actions), todayButton],
        leftContainerProps: { className: "min-w-0 items-center" },
        rightContainerProps: { className: "items-center" },
      }))} />

      {isMiniOpen && (
        <div { ...mergeProps("mini", p => ({
          ...p,
          id: `${id}-mini`,
          className: "shrink-0 border-b border-border bg-soft-bg px-app-sm pb-app-xs",
        }))}>
          <MiniCalendar { ...mergeProps("MiniCalendar", p => ({
            hideArrows: true,
            swipeable: true,
            ...p,
            id: p.id ?? `${id}-mini-calendar`,
            date,
            range,
            markedDates,
            locale,
            weekStartsOn,
            // A day touched: the agenda goes there and the month rolls up
            onDateChange: (day, e) => {
              changeDate(day);
              setMiniOpen(false);
              applyFunctionIfNotNil(p.onDateChange, day, e);
            },
          }))} />
        </div>
      )}

      {children}

      <div { ...mergeProps("body", p => ({
        ...p,
        "data-loading": loading ? "true" : undefined,
        className: "min-h-80 flex-1 bg-soft-bg",
      }))}>
        {loading ? (
          <div className="flex h-full items-center justify-center">
            <Spinner />
          </div>
        ) : (
          <EventCalendar { ...mergeProps("EventCalendar", p => ({
            // The bar of the agenda replaces the one of the calendar; a
            // finger turns its days; the week number takes the corner of
            // "All day"; titles of the month view on three lines, the width
            // of a day on a phone
            hideToolbar: true,
            hideCalendarList: true,
            weekNumbers: true,
            swipeable: true,
            monthEventLines: 3,
            ...p,
            id: p.id ?? `${id}-calendar`,
            events,
            calendars,
            views,
            view,
            date,
            hiddenCalendarIds,
            weekStartsOn,
            locale,
            onViewChange: (next) => {
              changeView(next);
              applyFunctionIfNotNil(p.onViewChange, next);
            },
            onDateChange: (next) => {
              changeDate(next);
              applyFunctionIfNotNil(p.onDateChange, next);
            },
            onHiddenCalendarIdsChange: (ids) => {
              changeHidden(ids);
              applyFunctionIfNotNil(p.onHiddenCalendarIdsChange, ids);
            },
            onRangeChange: onRangeChange ?? p.onRangeChange,
            onEventClick: onEventClick ?? p.onEventClick,
            onEventChange: onEventChange ?? p.onEventChange,
            onEventMoveRefused: onEventMoveRefused ?? p.onEventMoveRefused,
            onEventMenu: onEventMenu ?? p.onEventMenu,
            onSlotClick: onSlotClick ?? p.onSlotClick,
            onDayClick: onDayClick ?? p.onDayClick,
          }))} />
        )}
      </div>

      {canCreate && (
        <FAB { ...mergeProps("FAB", p => ({
          icon: FaPlus,
          color: "primary",
          size: 56,
          iconSize: 24,
          label: labels.create,
          ...p,
          actions: hasCreateActions ? createActions : undefined,
          onClick: onCreate,
        }))} />
      )}

      {!hideDrawer && <AgendaDrawer agenda={agenda} variantProps={variantProps} mergeProps={mergeProps} />}
    </div>
  );
};
