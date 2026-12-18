import { useEffect, useRef } from "react";

// The key of the menu (or Shift+F10): the browser sends its contextmenu to
// the element that has the focus (with the focus on the page, Chromium sends
// it to what is at the top left of the page), so with the mouse on an event
// the menu of the browser opened. As in a desktop app, the key opens the
// menu of the event under the mouse, as a right click there would, at the
// mouse; with the mouse on no event, the one that has the focus (Tab).
// The focus does not follow the mouse for that: crossing the calendar, the
// mouse would take it from a field being typed in (the search of an agenda).
// A text field that has the focus keeps the key, for its own menu (paste...):
// the one that has the focus, not the target, which may be a field nobody
// typed in, at the top left of the page.
const EDITABLE = "input, textarea, select, [contenteditable]";

export const useMenuKey = (enabled) => {
  // The event under the mouse and where the mouse is. Never under a finger
  // or a pen: a long press sends its own contextmenu to what it holds, and
  // must not open the menu of an event the mouse left there.
  const hovered = useRef(null);

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    // Capture: before the menu of the event that has the focus
    const onMenu = (e) => {
      const { element, x, y } = hovered.current ?? {};
      // A right click lands on what the mouse is on: the event, which
      // opens its own menu
      if (!element?.isConnected || element.contains(e.target) || document.activeElement?.closest?.(EDITABLE)) {
        return;
      }
      const menu = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: x, clientY: y });
      // Its menu opened (not a busy event): no other one
      if (!element.dispatchEvent(menu)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    document.addEventListener("contextmenu", onMenu, true);
    return () => document.removeEventListener("contextmenu", onMenu, true);
  }, [enabled]);

  return {
    follow: (e) => {
      hovered.current = e.pointerType === "mouse" ? { element: e.currentTarget, x: e.clientX, y: e.clientY } : null;
    },
    leave: (e) => {
      if (hovered.current?.element === e.currentTarget) {
        hovered.current = null;
      }
    },
  };
};
