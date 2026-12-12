import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { LabelField } from './LabelPicker';
import MoodPicker from './MoodPicker';
import PlaceField from './PlaceField';
import { MAX_ENTRY_NOTE } from './EntryField';

/** How close the box may come to the edge of the screen. */
const EDGE = 8;

/**
 * The small box that opens under a goal's ring. The ring itself is the
 * button that saves: pressed once it opens this, pressed again it logs the
 * goal for today, with whatever was put in here on the way. Everything in it
 * is optional, so two presses on the ring are still a whole entry.
 *
 * It is not a dialog over the page. Nothing is dimmed or locked, Tab is not
 * kept inside, and the page under it scrolls as usual. It closes without
 * saving on Escape, on a press anywhere outside it and its ring, on Cancel,
 * and when a dialog opens.
 *
 * Mounted only while it is open, as a sibling of the ring rail (which scrolls
 * sideways and would clip it): `anchor` is a ref to the ring it belongs to,
 * `id` the id its ring points at with aria-controls. What has been filled in
 * lives with the page, which does the saving: `draft` is `{ note, mood,
 * place, error }`, `label` the label picked as the person's list has it now,
 * and `onChange(patch)` changes them. It carries no instructions of its own:
 * the ring says what a press will do, to the eye and to a screen reader.
 * `onConfirm` is Enter in the note; `onClose(refocus)` closes, with
 * true when focus should go back to the ring.
 */
export default function GoalLogPopover({ id, goal, anchor, draft, label, onChange, onConfirm, onClose }) {
  const box = useRef(null);

  // The ring and the way out as last given, read when something happens
  // rather than when this rendered, as usePopover does.
  const given = useRef({ anchor, onClose });
  useEffect(() => {
    given.current = { anchor, onClose };
  }, [anchor, onClose]);
  const ring = useCallback(() => given.current.anchor.current, []);
  const close = useCallback((refocus) => given.current.onClose(refocus), []);

  // Under its ring, centred on it where there is room, and never past the
  // edge of the rail or the screen. The tip follows the ring.
  const place = useCallback(() => {
    const el = box.current;
    const from = ring()?.getBoundingClientRect();
    if (!el || !from) return;
    const host = el.parentElement.getBoundingClientRect();
    const width = el.offsetWidth;
    const centre = from.left + from.width / 2 - host.left;
    const least = Math.max(0, EDGE - host.left);
    const room = Math.min(host.width, document.documentElement.clientWidth - EDGE - host.left);
    const most = Math.max(least, room - width);
    const left = Math.min(Math.max(centre - width / 2, least), most);
    el.style.left = `${left}px`;
    el.style.setProperty('--tip', `${Math.min(Math.max(centre - left, 20), Math.max(20, width - 20))}px`);
  }, [ring]);

  // After every render, before paint: the ring may have been nudged along.
  useLayoutEffect(() => {
    place();
  });

  useLayoutEffect(() => {
    const rail = ring()?.parentElement;
    window.addEventListener('resize', place);
    rail?.addEventListener('scroll', place);
    // Opened low on the screen, it comes into view rather than hanging off it.
    box.current?.scrollIntoView?.({ block: 'nearest' });
    return () => {
      window.removeEventListener('resize', place);
      rail?.removeEventListener('scroll', place);
    };
  }, [ring, place]);

  useEffect(() => {
    const inside = (node) => Boolean(node) && (ring()?.contains(node) || box.current?.contains(node));

    // A press anywhere else closes it. The label picker is drawn at the end
    // of the page, but it is this box's own.
    const onPointerDown = (e) => {
      if (inside(e.target) || e.target.closest?.('.label-menu')) return;
      close(false);
    };

    const onKeyDown = (e) => {
      const at = document.activeElement;
      if (e.key === 'Escape') {
        // Focus goes back to the ring unless it has wandered off elsewhere.
        close(!at || at === document.body || inside(at));
        return;
      }
      if (e.key !== 'Tab') return;
      // The box follows the whole rail in the page, so Tab from its ring
      // would pass every other ring first. It goes straight to the note, and
      // Shift+Tab from the top of the box goes back to the ring.
      const first = box.current?.querySelector('button:not([disabled]), input:not([disabled])');
      if (!e.shiftKey && at === ring()) {
        const note = box.current?.querySelector('input');
        if (!note) return;
        e.preventDefault();
        note.focus();
      } else if (e.shiftKey && at === first) {
        e.preventDefault();
        ring()?.focus();
      }
    };

    // A dialog opening takes focus into itself; the box doesn't stay open
    // behind it.
    const onFocusIn = (e) => {
      if (e.target.closest?.('[aria-modal="true"]')) close(false);
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('focusin', onFocusIn);
    };
  }, [ring, close]);

  return (
    <div
      ref={box}
      id={id}
      className="ring-pop"
      role="dialog"
      aria-labelledby={`${id}-title`}
    >
      <div className="ring-pop__head">
        <p className="ring-pop__title" id={`${id}-title`}>
          Log {goal.title}
        </p>
        <button type="button" className="app-linkbtn" onClick={() => onClose(true)}>
          Cancel
        </button>
      </div>

      <div className="app-field">
        <label htmlFor="ring-note">Note</label>
        <input
          id="ring-note"
          value={draft.note}
          onChange={(e) => onChange({ note: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              onConfirm();
            }
          }}
          placeholder="Ran 3 miles before work"
          maxLength={MAX_ENTRY_NOTE}
          autoComplete="off"
          enterKeyHint="done"
        />
      </div>

      <div className="app-field">
        <span className="app-field__label" id="ring-mood-label">
          Mood
        </span>
        <MoodPicker value={draft.mood} onChange={(mood) => onChange({ mood })} labelledBy="ring-mood-label" optional />
      </div>

      <PlaceField id="ring-place-label" label="Where" value={draft.place} onChange={(next) => onChange({ place: next })} />

      <div className="app-field">
        <span className="app-field__label" id="ring-label-label">
          Label
        </span>
        <LabelField
          id="ring-label"
          label={label}
          onPick={(picked) => onChange({ label: picked })}
          labelledBy="ring-label-label"
        />
      </div>

      {draft.error && (
        <p className="app-form__error" role="alert">
          {draft.error}
        </p>
      )}
    </div>
  );
}
