import { FaCalendarDay, FaCalendarDays, FaCalendarWeek, FaList, FaTableColumns } from "react-icons/fa6";

import { Panel } from "lib/components";

// An icon for each view, as the menus of the usual agendas of a phone
const VIEW_ICONS = {
  day: FaCalendarDay,
  threeDays: FaTableColumns,
  week: FaCalendarWeek,
  month: FaCalendarDays,
  list: FaList,
};

const ITEM_CLASS = `flex w-full items-center gap-app-sm rounded-app-md px-app-sm py-app-sm text-left text-app-base
  text-strong-text active:bg-medium-bg disabled:opacity-50`;
const SECTION_TITLE_CLASS = "px-app-sm pt-app-xs text-app-sm font-app-semibold text-soft-text";

/**
 * The menu of the agenda on a phone (☰ of the bar): the views, then the
 * calendars to check, each with its colour (the calendar shows no list of
 * its own on a phone). Pure render: the state comes from EventAgenda.
 */
export const AgendaDrawer = ({ agenda, variantProps, mergeProps }) => {
  const {
    id,
    view,
    views,
    hiddenCalendarIds,
    labels,
    calendarLabels,
    isDrawerOpen,
    closeDrawer,
    changeView,
    changeHidden,
  } = agenda;

  const { calendars = [] } = variantProps;

  const hidden = new Set((hiddenCalendarIds ?? []).map(String));

  const itemClass = mergeProps("drawerItem", p => ({ ...p, className: ITEM_CLASS })).className;

  // A view touched: the agenda shows it and the menu closes, as the usual
  // agendas
  const pickView = (next) => {
    changeView(next);
    closeDrawer();
  };

  // A calendar checked or unchecked: the menu stays open, several may be
  // changed in a row
  const toggleCalendar = (calendarId, isShown) => {
    const others = (hiddenCalendarIds ?? []).filter(hiddenId => String(hiddenId) !== String(calendarId));
    changeHidden(isShown ? others : [...others, calendarId]);
  };

  return (
    <Panel { ...mergeProps("Drawer", p => ({
      position: "left",
      title: labels.menu,
      ...p,
      id: p.id ?? `${id}-drawer`,
      isOpen: isDrawerOpen,
      close: closeDrawer,
      panelProps: { className: "w-72 gap-app-xs" },
      dashProps: { className: "hidden" },
      titleProps: { className: "px-app-sm py-app-xs text-app-lg" },
    }))}>
      {views.length > 1 && (
        <nav aria-label={labels.views} className="flex flex-col">
          {views.map(drawerView => {
            const Icon = VIEW_ICONS[drawerView] ?? FaCalendarDays;
            const isCurrent = drawerView === view;
            return (
              <button
                key={drawerView}
                type="button"
                data-view={drawerView}
                aria-current={isCurrent ? "true" : undefined}
                onClick={() => pickView(drawerView)}
                className={`${itemClass} ${isCurrent ? "bg-primary/15 font-app-semibold" : ""}`}
              >
                <Icon aria-hidden="true" className={isCurrent ? "text-primary" : "text-soft-text"} />
                {calendarLabels[drawerView] ?? drawerView}
              </button>
            );
          })}
        </nav>
      )}

      {calendars.length > 0 && (
        <fieldset className="flex flex-col border-t border-border pt-app-xs">
          <legend className={SECTION_TITLE_CLASS}>{calendarLabels.calendars}</legend>
          {calendars.map(calendar => (
            <label key={calendar.id} className={`${itemClass} cursor-pointer`}>
              <input
                type="checkbox"
                data-calendar-id={calendar.id}
                className="size-4 accent-primary"
                checked={!hidden.has(String(calendar.id))}
                onChange={e => toggleCalendar(calendar.id, e.target.checked)}
              />
              <span aria-hidden="true" className="size-3 shrink-0 rounded-full" style={{ backgroundColor: calendar.color }} />
              <span>{calendar.label}</span>
            </label>
          ))}
        </fieldset>
      )}
    </Panel>
  );
};
