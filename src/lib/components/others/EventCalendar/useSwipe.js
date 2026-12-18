import { useRef } from "react";

// Swipe of a finger across the calendar (swipeable): to the left, the next
// days (the next month in the month view), to the right, the previous ones,
// as the arrows of the toolbar. The days follow the finger; let go far
// enough, or flicked, the new ones slide in from the side the finger left,
// else the days come back.
//
// A finger only: a mouse keeps its clicks and its drags, and the arrows. Up
// or down, the browser scrolls as usual (touch-action: pan-y on the swiped
// element), and its pointercancel ends the gesture. An event held for a drag
// (isBlocked) is never swiped. The click a browser may send after the
// release is part of the swipe, not a touch of what is under the finger.
// Times are read on performance.now(), one clock for the press, the release
// and that click.

// Pixels a finger goes before the gesture knows its axis: past the slop of
// the long press of an event (useEventDrag), which then gives up
const AXIS_SLOP = 10;
// A swipe turns the page past this share of the width, at least SWIPE_MIN
// pixels, or when flicked faster than FLICK_SPEED pixels a millisecond over
// at least FLICK_MIN pixels
const SWIPE_SHARE = 0.2;
const SWIPE_MIN = 40;
const FLICK_SPEED = 0.5;
const FLICK_MIN = 24;
// The new days slide in from this share of the width
const SLIDE_SHARE = 0.25;
const SLIDE_MS = 180;
// The click after a swipe: one click at most, within this delay on the clock
// of the page (as the speed of a flick)
const CLICK_AFTER_MS = 400;

export const reducesMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;

// Brings the element back from `from` pixels to its place; no animation
// for who asked the system for less motion, or where there is none (tests)
const slideFrom = (element, from) => {
  element.style.transform = "";
  if (from === 0 || reducesMotion() || typeof element.animate !== "function") {
    return;
  }
  element.animate(
    [{ transform: `translateX(${from}px)`, opacity: 0.4 }, { transform: "translateX(0)", opacity: 1 }],
    { duration: SLIDE_MS, easing: "ease-out" },
  );
};

const chain = (own, theirs) => (e) => {
  own(e);
  theirs?.(e);
};

/**
 * @param {object}   options
 * @param {boolean}  options.enabled    the calendar is swipeable
 * @param {Function} options.onSwipe    (direction): 1 to the next days, -1 to the previous ones
 * @param {Function} [options.isBlocked] () true while an event is dragged
 * @returns {Function} (props) the props of the swiped element, its own handlers called after
 */
export const useSwipe = ({ enabled, onSwipe, isBlocked }) => {
  const gesture = useRef(null);
  const clickUntil = useRef(0);

  const end = (e, turns) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g || g.axis !== "x") {
      return;
    }
    clickUntil.current = performance.now() + CLICK_AFTER_MS;
    const width = g.element.clientWidth;
    if (!turns) {
      slideFrom(g.element, g.dx);
      return;
    }
    const elapsed = Math.max(performance.now() - g.t, 1);
    const far = Math.abs(g.dx) >= Math.max(width * SWIPE_SHARE, SWIPE_MIN);
    const flicked = Math.abs(g.dx) >= FLICK_MIN && Math.abs(g.dx) / elapsed >= FLICK_SPEED;
    if (!far && !flicked) {
      slideFrom(g.element, g.dx);
      return;
    }
    // The finger went left: the next days, coming from the right
    const direction = g.dx < 0 ? 1 : -1;
    onSwipe(direction);
    slideFrom(g.element, direction * Math.max(width, SWIPE_MIN / SLIDE_SHARE) * SLIDE_SHARE);
  };

  const handlers = {
    onPointerDown: (e) => {
      if (!enabled || e.pointerType === "mouse" || e.isPrimary === false || gesture.current) {
        return;
      }
      // Its start on the clock of the page, for the speed of a flick
      gesture.current = { id: e.pointerId, element: e.currentTarget, x: e.clientX, y: e.clientY, t: performance.now(), axis: null, dx: 0 };
    },
    onPointerMove: (e) => {
      const g = gesture.current;
      if (!g || e.pointerId !== g.id) {
        return;
      }
      const dx = e.clientX - g.x;
      const dy = e.clientY - g.y;
      if (!g.axis) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) <= AXIS_SLOP) {
          return;
        }
        if (Math.abs(dx) <= Math.abs(dy) || isBlocked?.()) {
          gesture.current = null;
          return;
        }
        g.axis = "x";
        // The rest of the gesture comes here, even off the element
        g.element.setPointerCapture?.(e.pointerId);
      }
      g.dx = dx;
      g.element.style.transform = `translateX(${dx}px)`;
    },
    onPointerUp: (e) => {
      if (gesture.current?.id === e.pointerId) {
        end(e, true);
      }
    },
    onPointerCancel: (e) => {
      if (gesture.current?.id === e.pointerId) {
        end(e, false);
      }
    },
    onClickCapture: (e) => {
      if (performance.now() < clickUntil.current) {
        e.preventDefault();
        e.stopPropagation();
      }
      clickUntil.current = 0;
    },
  };

  return (props) => Object.fromEntries(Object.entries(handlers).map(([name, own]) => [name, chain(own, props?.[name])]));
};
