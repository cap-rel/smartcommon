import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { addDays, dragRange, isSameDay, startOfDay, toDate } from "./layout";

// Drag of the events of EventCalendar's time grid: move an event, or stretch
// it by its bottom edge, with a mouse, a finger or the keyboard.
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
//   the grid scrolls as usual and a tap stays a tap. Once started, the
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

// Window listeners of a gesture, `true` in the capture phase: Escape must
// reach the drag before a dialog around the calendar closes on it, and a
// scrolled grid must move the preview under a pointer that stays still.
const WINDOW_LISTENERS = { pointermove: false, pointerup: false, pointercancel: false, keydown: true, scroll: true };

// Pixels from an edge of the visible grid where a drag scrolls it, and the
// speed there (pixels a frame), reached at the edge itself and beyond it.
const SCROLL_EDGE = 48;
const SCROLL_SPEED = 12;

const sameRange = (a, b) => a?.start.getTime() === b?.start.getTime() && a?.end.getTime() === b?.end.getTime();

/**
 * @param {object}   options
 * @param {boolean}  options.enabled  some event can be dragged
 * @param {object}   options.grid     { firstMinute, lastMinute, step } of the time grid
 * @param {Date[]}   options.days     shown days: the keyboard does not move an event out of them
 * @param {Array}    options.events   events prop, to know when the app has answered a change
 * @param {Function} options.onChange (item, { start, end }, domEvent) at the end of a gesture that changed something
 * @param {Function} [options.onRefuse] (item, domEvent) when a gesture or an arrow key tries to move an event that does not move
 *
 * The returned scrollAreaRef goes on the element that scrolls the grid, and
 * headerRef on the sticky header over it: a drag near their edges scrolls.
 */
export const useEventDrag = ({ enabled, grid, days, events, onChange, onRefuse }) => {
  // { item, mode, range } during a drag; range is null out of the grid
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
    latest.current = { grid, days, events, onChange, onRefuse };
  });

  // Ref of the time grid, whose children with data-date are the day columns.
  const attachGrid = useCallback((element) => {
    gridRef.current = element;
    if (!element || !enabled) {
      return undefined;
    }

    const stopScroll = (e) => {
      if (gesture.current?.active && e.cancelable) {
        e.preventDefault();
      }
    };
    element.addEventListener("touchmove", stopScroll, { passive: false });
    return () => {
      element.removeEventListener("touchmove", stopScroll);
      gridRef.current = null;
    };
  }, [enabled]);

  // Hit test, not rectangles: the sticky header of the days covers the top
  // of the columns once the grid is scrolled, and it is not the grid.
  const columnAt = (x, y) => {
    const column = document.elementFromPoint?.(x, y)?.closest("[data-date]");
    return column && column.parentElement === gridRef.current ? column : null;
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
      refocus.current = { id: item.event.id, events: latest.current.events };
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

  // fixed: the event does not move, the gesture only tells the app (onRefuse)
  const startDrag = (item, e, fixed = false) => {
    dropClickUntil.current = 0;
    const column = e.currentTarget.closest("[data-date]");
    if (gesture.current || e.button !== 0 || !column) {
      return;
    }

    const g = {
      item,
      pointerId: e.pointerId,
      mouse: e.pointerType === "mouse",
      mode: e.target.closest?.("[data-resize-handle]") ? "resize" : "move",
      element: e.currentTarget,
      originX: e.clientX,
      originY: e.clientY,
      x: e.clientX,
      y: e.clientY,
      minute: minuteAt(column, e.clientY),
      active: false,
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
      const target = g.canceled ? null : columnAt(x, y);
      const range = target && dragRange(g.item, {
        mode: g.mode,
        day: toDate(target.getAttribute("data-date")),
        deltaMinutes: minuteAt(target, y) - g.minute,
      }, latest.current.grid);
      // A render per slot crossed, not per pixel
      if (force || !sameRange(range, g.range)) {
        g.range = range;
        setPreview(g.canceled ? null : { item: g.item, mode: g.mode, range });
      }
    };

    // One frame of the scroll near an edge, then the next while the pointer
    // stays there and the grid has more to show.
    const autoScroll = () => {
      g.scrollFrame = null;
      const area = scrollAreaRef.current;
      const speed = g.active && !g.fixed && !g.canceled ? edgeSpeed(g.y) : 0;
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
        // A finger held on an event that does not move, then moved
        if (g.fixed) {
          if (distance > TOUCH_SLOP) {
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
    const key = KEYS[e.key];
    if (!key || e.altKey || e.ctrlKey || e.metaKey || gesture.current) {
      return;
    }

    const day = addDays(startOfDay(item.start), key.days ?? 0);
    if (!(latest.current.days ?? []).some((shown) => isSameDay(shown, day))) {
      return;
    }

    e.preventDefault();
    const range = dragRange(item, {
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

  // Android opens its menu on a long press: not while it starts a drag.
  const preventDragMenu = (e) => {
    if (gesture.current) {
      e.preventDefault();
    }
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
    [...(gridRef.current?.querySelectorAll("[data-event-id]") ?? [])]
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
  return { attachGrid, scrollAreaRef, headerRef, dragPreview: preview, startDrag, dragByKey, refuseByKey, preventDragMenu, stopNativeDrag, isDropClick };
};
