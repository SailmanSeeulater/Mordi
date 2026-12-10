import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * A small panel that opens from a button: a to-do's priority menu, the label
 * picker.
 *
 * The panel is portalled to the nearest [data-theme] and placed from a
 * measurement of the button, as Select's list is: the card a row sits in
 * clips what overflows it, and the theme's colours are declared on that
 * element. It goes below the button, or above when there is no room below,
 * and stays there while the page scrolls under it. Pressing anywhere else
 * closes it.
 *
 * `anchor` is a ref to the button. `align` is which of the button's edges
 * the panel lines up with: 'end' (its right edge, for a button at the end of
 * a row) or 'start'. `onClose` is told whenever it closes, for a panel whose
 * parent only mounts it while it is open.
 *
 * Returns `host` (where to portal to; null while closed), `panel` (a ref for
 * the panel's element), `show`, `close(refocus)` (true hands focus back to
 * the button) and `place` (measure again, after the panel changes size).
 */
export default function usePopover(anchor, { align = 'end', onClose } = {}) {
  // The themed element the panel is drawn in; null while it's closed.
  const [host, setHost] = useState(null);
  const panel = useRef(null);
  const open = host !== null;

  // The caller's ref and callback as last given, read when something
  // happens rather than when this rendered, so show, close and place keep
  // their identity and the effects below run only when it opens or closes.
  const given = useRef({ anchor, onClose });
  useEffect(() => {
    given.current = { anchor, onClose };
  }, [anchor, onClose]);
  const button = useCallback(() => given.current.anchor.current, []);

  const show = useCallback(() => {
    setHost(button()?.closest('[data-theme]') ?? document.body);
  }, [button]);

  const close = useCallback(
    (refocus = false) => {
      setHost(null);
      if (refocus) button()?.focus();
      given.current.onClose?.(refocus);
    },
    [button],
  );

  const place = useCallback(() => {
    const from = button()?.getBoundingClientRect();
    const el = panel.current;
    if (!from || !el) return;
    const gap = 6;
    const below = window.innerHeight - from.bottom;
    const up = below < el.offsetHeight + gap * 2 && from.top > below;
    const wanted = align === 'start' ? from.left : from.right - el.offsetWidth;
    const left = Math.min(wanted, window.innerWidth - el.offsetWidth - gap);
    el.style.top = `${up ? from.top - el.offsetHeight - gap : from.bottom + gap}px`;
    el.style.left = `${Math.max(gap, left)}px`;
  }, [button, align]);

  // Before paint, so it never shows at the wrong place for a frame.
  useLayoutEffect(() => {
    if (!open) return undefined;
    place();
    // Capture, so scrolling inside a dialog or a list counts too.
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, place]);

  // Pressing anywhere else closes it. The panel is portalled, so "inside"
  // means either element.
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e) => {
      if (!button()?.contains(e.target) && !panel.current?.contains(e.target)) close(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open, button, close]);

  return { open, host, panel, show, close, place };
}

/**
 * The keys of a menu whose items are buttons: arrows walk them, wrapping
 * round, Home and End go to either end, Escape closes and hands focus back to
 * the button, and so does Tab, which then carries on from there rather than
 * from wherever the menu was drawn. Enter and Space press the item, as they
 * press any button.
 */
export function walkMenu(e, menu, close) {
  if (!menu) return;
  const items = [...menu.querySelectorAll('button:not([disabled])')];
  const at = items.indexOf(document.activeElement);
  const go = (to) => {
    e.preventDefault();
    items[(to + items.length) % items.length]?.focus();
  };
  switch (e.key) {
    case 'ArrowDown':
      go(at + 1);
      break;
    case 'ArrowUp':
      go(at - 1);
      break;
    case 'Home':
      go(0);
      break;
    case 'End':
      go(items.length - 1);
      break;
    case 'Escape':
      e.preventDefault();
      // The menu's own Escape: nothing around it should close as well.
      e.stopPropagation();
      close(true);
      break;
    case 'Tab':
      // Not prevented: with focus back on the button, Tab carries on from
      // there.
      close(true);
      break;
    default:
      break;
  }
}
