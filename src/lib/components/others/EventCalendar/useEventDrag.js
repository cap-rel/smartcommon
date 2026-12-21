import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { addDays, dayDragRange, daysBetween, dragRange, isSameDay, startOfDay, toDate } from "./layout";

// Drag of the events of EventCalendar: on the time grid, move an event, or
// stretch it by its bottom edge; in a day cell (the all-day row, a day of the
// month grid), move it by whole days, its hours kept. With a mouse, a finger
// or the keyboard.
//
// The calendar stays controlled: a gesture never changes the events. It shows
// where the event would land (the preview), then hands the new start and end
// to onChange; the app updates its events, or does not and the event stays
// where it was.
//
// Pointer Events serve mouse, pen and finger alike, with two ways to start:
// - mouse: a click that moves more than MOUSE_SLOP pixels becomes a drag, a
//   click that does not stays a click (onEventClick);
// - finger and pen: the drag starts after a LONG_PRESS_MS rest. Before it,
//   the grid scrolls as usual and a tap stays a tap. Held, then lifted
//   without moving: the menu of the event (onMenu), as a right click, as
//   the agenda of DoliCal does on a phone. Once started, the
//   touchmove listener of the grid stops the scroll: a native listener, set
//   before the touch begins and not passive, because React's touch listeners
//   are passive and the browser ignores their preventDefault.
//
// Near the top or bottom edge of the visible grid, a drag scrolls it, frame
// by frame while the pointer stays there: a phone shows a few hours, and the
// touch that drags cannot scroll them.
//
// An event that does not move can still be followed, when the app wants to
// say why (onRefuse): the same gesture, without a preview, tells the app at
// its first move, once. The browser's own menu of a long press stays shut
// for it too, as for an event that drags.

// Finger: rest on an event before it can be dragged (Android's own long press is 400-500 ms).
export const LONG_PRESS_MS = 450;
// Mouse: pixels a click may move and stay a click.
const MOUSE_SLOP = 4;
// Finger: pixels it may wander during the long press; past them, it scrolls.
const TOUCH_SLOP = 8;
// The browser sends a click after the release of a drag: part of the drag,
// not a touch of the event, until this delay or the next press, whose click
// is a touch again. Measured on the events' timeStamp, not Date.now(): a
// test that freezes the clock would block every later click.
export const DROP_CLICK_MS = 400;

// Keyboard: up / down move by one step (with Shift: the end), left / right by one day.
const KEYS = {
  ArrowUp: { steps: -1 },
  ArrowDown: { steps: 1 },
  ArrowLeft: { days: -1 },
  ArrowRight: { days: 1 },
};

// Keyboard in a day cell: left / right by one day, up / down by one week (a
// row of the month grid).
const DAY_KEYS = {
  ArrowUp: { days: -7 },
  ArrowDown: { days: 7 },
  ArrowLeft: { days: -1 },
  ArrowRight: { days: 1 },
};

// A cell of a whole day (all-day row, day of the month grid): the events in
// it move by days. Its data-date is the day.
const DAY_CELL = "[data-day-cell]";

// Window listeners of a gesture, `true` in the capture phase: Escape must
// reach the drag before a dialog around the calendar closes on it, and a
// scrolled grid must move the preview under a pointer that stays still.
const WINDOW_LISTENERS = { pointermove: false, pointerup: false, pointercancel: false, keydown: true, scroll: true };

// Pixels from an edge of the visible grid where a drag scrolls it, and the
// speed there (pixels a frame), reached at the edge itself and beyond it.
const SCROLL_EDGE = 48;
const SCROLL_SPEED = 12;

const sameRange = (a, b) => a?.start.getTime() === b?.start.getTime() && a?.end.getTime() === b?.end.getTime();

// A finger lifted is still a tap for the browser: after the touchend it
// sends mousedown, mouseup and click. When the lift opens the menu of the
// event, that mousedown closes at once a menu that closes on a click
// outside it (ContextMenu): nothing shows. Canceling the touchend cancels
// them. Removed after DROP_CLICK_MS if no touchend comes, never to cancel
// a later tap.
const cancelNextTap = () => {
  const cancel = (e) => {
    if (e.cancelable) {
      e.preventDefault();
    }
  };
  document.addEventListener("touchend", cancel, { capture: true, once: true, passive: false });
  setTimeout(() => document.removeEventListener("touchend", cancel, { capture: true }), DROP_CLICK_MS);
};

/**
 * @param {object}   options
 * @param {boolean}  options.enabled  some event can be dragged
 * @param {object}   options.grid     { firstMinute, lastMinute, step } of the time grid, step being the snap of a drag
 * @param {Date[]}   options.days     shown days: the keyboard does not move an event out of them
 * @param {Array}    options.events   events prop, to know when the app has answered a change
 * @param {Function} options.onChange (item, { start, end }, domEvent) at the end of a gesture that changed something
 * @param {Function} [options.onMenu] (item, domEvent) when a finger holds an event, then lifts without moving
 * @param {Function} [options.onRefuse] (item, domEvent) when a gesture or an arrow key tries to move an event that does not move
 *
 * The returned scrollAreaRef goes on the element that scrolls the grid, and
 * headerRef on the sticky header over it: a drag near their edges scrolls.
 */
export const useEventDrag = ({ enabled, grid, days, events, onChange, onMenu, onRefuse }) => {
  // { item, mode, kind, range } during a drag (kind: "time" on the grid,
  // "day" in a day cell); range is null out of the grid or of the cells
  const [preview, setPreview] = useState(null);
  const gesture = useRef(null);
  const gridRef = useRef(null);
  const scrollAreaRef = useRef(null);
  const headerRef = useRef(null);
  const refocus = useRef(null);
  const dropClickUntil = useRef(0);
  // Read by the window listeners, which outlive the render that added them.
  const latest = useRef(null);
  useLayoutEffect(() => {
    latest.current = { grid, days, events, onChange, onMenu, onRefuse };
  });

  // Once a drag has started, a finger no longer scrolls what it moves on: a
  // native listener, set before the touch begins (cf the top of this file). Reads the
  // gesture through its ref: the same function serves every render.
  const stopScroll = (e) => {
    if (gesture.current?.active && e.cancelable) {
      e.preventDefault();
    }
  };

  // Ref of the time grid, whose children with data-date are the day columns.
  const attachGrid = useCallback((element) => {
    gridRef.current = element;
    if (!element || !enabled) {
      return undefined;
    }

    element.addEventListener("touchmove", stopScroll, { passive: false });
    return () => {
      element.removeEventListener("touchmove", stopScroll);
      gridRef.current = null;
    };
  }, [enabled]);

  // Ref of what holds day cells (the all-day row, the month grid): it stops
  // the scroll of a finger that drags, as the grid does. One callback for
  // several elements: each gets its own cleanup.
  const attachDays = useCallback((element) => {
    if (!element || !enabled) {
      return undefined;
    }
    element.addEventListener("touchmove", stopScroll, { passive: false });
    return () => element.removeEventListener("touchmove", stopScroll);
  }, [enabled]);

  // Hit test, not rectangles: the sticky header of the days covers the top
  // of the columns once the grid is scrolled, and it is not the grid.
  const columnAt = (x, y) => {
    const column = document.elementFromPoint?.(x, y)?.closest("[data-date]");
    return column && column.parentElement === gridRef.current ? column : null;
  };

  // The day cell under a point, of the same calendar as the one the drag
  // started in (two calendars on a page do not trade events)
  const dayCellAt = (root, x, y) => {
    const cell = document.elementFromPoint?.(x, y)?.closest(DAY_CELL);
    return cell && root?.contains(cell) ? cell : null;
  };

  const minuteAt = (column, y) => {
    const { firstMinute, lastMinute } = latest.current.grid;
    const rect = column.getBoundingClientRect();
    return firstMinute + (rect.height > 0 ? (y - rect.top) / rect.height : 0) * (lastMinute - firstMinute);
  };

  // Pixels a frame to scroll for a pointer at y: up (negative) near the top
  // of the visible grid, under the sticky header of the days, down near the
  // bottom; faster closer to the edge.
  const edgeSpeed = (y) => {
    const area = scrollAreaRef.current;
    if (!area || area.scrollHeight <= area.clientHeight) {
      return 0;
    }
    const rect = area.getBoundingClientRect();
    const top = Math.max(rect.top, headerRef.current?.getBoundingClientRect().bottom ?? rect.top);
    const speed = (depth) => Math.ceil((SCROLL_SPEED * Math.min(depth, SCROLL_EDGE)) / SCROLL_EDGE);
    if (y < top + SCROLL_EDGE) {
      return -speed(top + SCROLL_EDGE - y);
    }
    if (y > rect.bottom - SCROLL_EDGE) {
      return speed(y - (rect.bottom - SCROLL_EDGE));
    }
    return 0;
  };

  const commit = (item, range, domEvent, element) => {
    // The app moves the event: React remounts it in another column (or
    // reorders it in its own), and the focus it had falls to the body.
    if (element === document.activeElement) {
      refocus.current = { id: item.event.id, events: latest.current.events, root: element.closest("[data-component='EventCalendar']") };
    }
    latest.current.onChange(item, range, domEvent);
  };

  const finish = () => {
    const g = gesture.current;
    if (!g) {
      return;
    }
    clearTimeout(g.timer);
    cancelAnimationFrame(g.scrollFrame);
    Object.entries(WINDOW_LISTENERS).forEach(([type, capture]) => window.removeEventListener(type, g.listeners[type], capture));
    gesture.current = null;
    setPreview(null);
  };

  // Where the dragged event lands under a point: on the time grid, the
  // column and the minute; in a day cell, the day, its hours kept
  const rangeAt = (g, x, y) => {
    if (g.kind === "day") {
      const cell = dayCellAt(g.root, x, y);
      return cell && dayDragRange(g.item, daysBetween(g.day, toDate(cell.getAttribute("data-date"))));
    }
    const target = columnAt(x, y);
    return target && dragRange(g.item, {
      mode: g.mode,
      day: toDate(target.getAttribute("data-date")),
      deltaMinutes: minuteAt(target, y) - g.minute,
    }, latest.current.grid);
  };

  // fixed: the event does not move, the gesture only tells the app (onRefuse)
  const startDrag = (item, e, fixed = false) => {
    dropClickUntil.current = 0;
    const cell = e.currentTarget.closest(DAY_CELL);
    const column = cell ? null : e.currentTarget.closest("[data-date]");
    if (gesture.current || e.button !== 0 || (!cell && !column)) {
      return;
    }

    const g = {
      item,
      pointerId: e.pointerId,
      mouse: e.pointerType === "mouse",
      touch: e.pointerType === "touch",
      kind: cell ? "day" : "time",
      mode: !cell && e.target.closest?.("[data-resize-handle]") ? "resize" : "move",
      element: e.currentTarget,
      root: e.currentTarget.closest("[data-component='EventCalendar']"),
      originX: e.clientX,
      originY: e.clientY,
      x: e.clientX,
      y: e.clientY,
      // The day grabbed: an event over several days moves by the days the
      // pointer goes, whichever of them it was taken by
      day: cell ? toDate(cell.getAttribute("data-date")) : null,
      minute: column ? minuteAt(column, e.clientY) : 0,
      active: false,
      // A finger that went further than TOUCH_SLOP once the drag started:
      // not a hold for the menu
      moved: false,
      canceled: false,
      fixed,
      refused: false,
      range: null,
      scrollFrame: null,
    };

    const follow = (x, y, force = false) => {
      g.x = x;
      g.y = y;
      // An event that does not move has no preview: see refuse
      if (g.fixed) {
        return;
      }
      const range = g.canceled ? null : rangeAt(g, x, y);
      // A render per slot or day crossed, not per pixel
      if (force || !sameRange(range, g.range)) {
        g.range = range;
        setPreview(g.canceled ? null : { item: g.item, mode: g.mode, kind: g.kind, range });
      }
    };

    // One frame of the scroll near an edge, then the next while the pointer
    // stays there and the grid has more to show.
    const autoScroll = () => {
      g.scrollFrame = null;
      const area = scrollAreaRef.current;
      // The all-day row stays in the sticky header whatever the grid shows:
      // a drag along it, under the edge band, must not scroll the hours away.
      const alongHeader = g.kind === "day" && !!headerRef.current?.contains(g.element);
      const speed = g.active && !g.fixed && !g.canceled && !alongHeader ? edgeSpeed(g.y) : 0;
      if (!area || speed === 0) {
        return;
      }
      const before = area.scrollTop;
      area.scrollTop = before + speed;
      if (area.scrollTop === before) {
        return;
      }
      follow(g.x, g.y);
      g.scrollFrame = requestAnimationFrame(autoScroll);
    };

    const scrollAtEdge = () => {
      if (g.scrollFrame === null) {
        g.scrollFrame = requestAnimationFrame(autoScroll);
      }
    };

    const activate = () => {
      g.active = true;
      follow(g.x, g.y, true);
      scrollAtEdge();
    };

    // The first move of a gesture that would drag an event that does not
    // move: the app hears of it once, to say why (a colleague's slot, a
    // busy time...).
    const refuse = (event) => {
      if (g.fixed && !g.refused && !g.canceled) {
        g.refused = true;
        latest.current.onRefuse?.(g.item, event);
      }
    };

    g.listeners = {
      pointermove: (event) => {
        if (event.pointerId !== g.pointerId) {
          return;
        }
        const distance = Math.hypot(event.clientX - g.originX, event.clientY - g.originY);
        if (!g.active) {
          if (!g.mouse) {
            // Moved before the long press: a scroll, which the browser takes
            // over (pointercancel), not a drag.
            if (distance > TOUCH_SLOP) {
              finish();
            }
            return;
          }
          if (distance <= MOUSE_SLOP) {
            return;
          }
          g.x = event.clientX;
          g.y = event.clientY;
          activate();
          refuse(event);
          return;
        }
        if (distance > TOUCH_SLOP) {
          g.moved = true;
        }
        // A finger held on an event that does not move, then moved: no
        // menu when it lifts, the move is refused
        if (g.fixed) {
          if (g.moved) {
            refuse(event);
          }
          return;
        }
        follow(event.clientX, event.clientY);
        scrollAtEdge();
      },
      pointerup: (event) => {
        if (event.pointerId !== g.pointerId) {
          return;
        }
        if (g.active) {
          follow(event.clientX, event.clientY);
          dropClickUntil.current = event.timeStamp + DROP_CLICK_MS;
          if (g.range && !sameRange(g.range, g.item)) {
            commit(g.item, g.range, event, g.element);
          } else if (!g.mouse && !g.moved && !g.canceled) {
            // Held, lifted where it was: the menu, as a right click, and
            // not a tap that would close it (cancelNextTap)
            finish();
            if (g.touch) {
              cancelNextTap();
            }
            latest.current.onMenu?.(g.item, event);
            return;
          }
        }
        finish();
      },
      pointercancel: (event) => {
        if (event.pointerId === g.pointerId) {
          finish();
        }
      },
      keydown: (event) => {
        if (event.key !== "Escape") {
          return;
        }
        if (!g.active) {
          finish();
          return;
        }
        // Listen on until the release, whose click must not touch the event
        event.stopPropagation();
        g.canceled = true;
        follow(g.x, g.y, true);
      },
      scroll: () => {
        if (g.active) {
          follow(g.x, g.y);
        }
      },
    };

    gesture.current = g;
    Object.entries(WINDOW_LISTENERS).forEach(([type, capture]) => window.addEventListener(type, g.listeners[type], capture));
    if (!g.mouse) {
      g.timer = setTimeout(activate, LONG_PRESS_MS);
    }
  };

  const dragByKey = (item, e) => {
    const byDay = !!e.currentTarget.closest(DAY_CELL);
    const key = (byDay ? DAY_KEYS : KEYS)[e.key];
    if (!key || e.altKey || e.ctrlKey || e.metaKey || gesture.current) {
      return;
    }

    const day = addDays(startOfDay(item.start), key.days ?? 0);
    if (!(latest.current.days ?? []).some((shown) => isSameDay(shown, day))) {
      return;
    }

    e.preventDefault();
    const range = byDay ? dayDragRange(item, key.days) : dragRange(item, {
      mode: e.shiftKey && !key.days ? "resize" : "move",
      day,
      deltaMinutes: (key.steps ?? 0) * latest.current.grid.step,
    }, latest.current.grid);
    if (!sameRange(range, item)) {
      commit(item, range, e, e.currentTarget);
    }
  };

  // An arrow key on an event that does not move: the app hears of it, as
  // for a gesture, and the key does not scroll the grid instead.
  const refuseByKey = (item, e) => {
    if (!KEYS[e.key] || e.altKey || e.ctrlKey || e.metaKey || gesture.current || !latest.current.onRefuse) {
      return;
    }
    e.preventDefault();
    latest.current.onRefuse(item, e);
  };

  // Android opens its menu on a long press: not while it starts a drag (the
  // menu of the event comes when the finger lifts, see onMenu). True when
  // the menu of the browser was stopped for a gesture.
  const preventDragMenu = (e) => {
    if (!gesture.current) {
      return false;
    }
    e.preventDefault();
    return true;
  };

  // A mouse drag over a block that does not move selects text, across the
  // events around it. Pressed inside that selection, an event the calendar
  // drags would start the browser's own drag of the text (pointercancel):
  // nothing moved, until the selection was gone. The calendar drags it, never
  // the browser.
  const stopNativeDrag = (e) => {
    e.preventDefault();
  };

  const isDropClick = (e) => e.timeStamp < dropClickUntil.current;

  // Gives the focus back to a moved event, once the app has answered with
  // new events, if the move took it away (it is then on the body). Focus
  // that went somewhere else on purpose is left there.
  useEffect(() => {
    const pending = refocus.current;
    if (!pending || pending.events === events) {
      return;
    }
    refocus.current = null;
    const active = document.activeElement;
    if (active && active !== document.body) {
      return;
    }
    [...(pending.root?.querySelectorAll("[data-event-id]") ?? [])]
      .find((element) => element.getAttribute("data-event-id") === String(pending.id))
      ?.focus();
  });

  // A refused move leaves the events as they were: the focus to give back
  // would wait for any later change of them (a reload, a sync) and take the
  // focus then. A press anywhere after the move drops it; the remount of the
  // moved event presses nothing.
  useEffect(() => {
    const forget = () => {
      refocus.current = null;
    };
    window.addEventListener("pointerdown", forget, true);
    return () => window.removeEventListener("pointerdown", forget, true);
  }, []);

  // A calendar unmounted during a drag leaves no listener behind
  useEffect(() => finish, []);

  // Separate values, not one object: given to `ref`, attachGrid would make
  // a linter take the whole object for a ref.
  // An event is being dragged: a swipe of the calendar leaves it alone
  const isDragging = () => gesture.current?.active === true;

  return { attachGrid, attachDays, scrollAreaRef, headerRef, dragPreview: preview, startDrag, dragByKey, refuseByKey, preventDragMenu, stopNativeDrag, isDropClick, isDragging };
};
