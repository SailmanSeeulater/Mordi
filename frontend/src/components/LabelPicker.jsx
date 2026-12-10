import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import useLabels from '../hooks/useLabels';
import usePopover, { walkMenu } from '../hooks/usePopover';
import {
  LABEL_COLORS,
  LABEL_COLOR_NAMES,
  MAX_LABELS,
  MAX_LABEL_NAME,
  labelError,
  labelHex,
  nextLabelColor,
} from '../lib/labels';
import LabelPill, { LabelDot } from './LabelPill';
import './labels.css';

const icon = {
  width: 14,
  height: 14,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2.2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
};

const IconTick = () => (
  <svg {...icon} width="12" height="12" strokeWidth="3">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

const IconPlus = () => (
  <svg {...icon}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

/** A luggage tag: what a label is, where there is no label to show yet. */
export const IconLabel = () => (
  <svg {...icon}>
    <path d="M3.5 12.6V5a1.5 1.5 0 011.5-1.5h7.6a1.5 1.5 0 011.06.44l6.4 6.4a1.5 1.5 0 010 2.12l-7.6 7.6a1.5 1.5 0 01-2.12 0l-6.4-6.4a1.5 1.5 0 01-.44-1.06z" />
    <path d="M8 8h.01" />
  </svg>
);

/**
 * The nine colours as a row of round swatches: one radio group, as the icon
 * picker is. Tab lands on the chosen one only, and the arrow keys move the
 * choice, wrapping round.
 */
function Swatches({ value, onChange, labelledBy, onEnter }) {
  const refs = useRef([]);
  const chosen = Math.max(LABEL_COLORS.indexOf(value), 0);

  const choose = (index) => {
    const next = (index + LABEL_COLORS.length) % LABEL_COLORS.length;
    onChange(LABEL_COLORS[next]);
    refs.current[next]?.focus();
  };

  const onKeyDown = (e, index) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (step) {
      e.preventDefault();
      choose(index + step);
    } else if (e.key === 'Home') {
      e.preventDefault();
      choose(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      choose(LABEL_COLORS.length - 1);
    } else if (e.key === 'Enter' && onEnter) {
      // Name typed, colour picked: Enter finishes, as it does in the name.
      e.preventDefault();
      onEnter();
    }
  };

  return (
    <div className="label-swatches" role="radiogroup" aria-labelledby={labelledBy}>
      {LABEL_COLORS.map((color, i) => (
        <button
          key={color}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={i === chosen}
          aria-label={LABEL_COLOR_NAMES[color]}
          title={LABEL_COLOR_NAMES[color]}
          tabIndex={i === chosen ? 0 : -1}
          className="label-swatch"
          style={{ '--label': labelHex(color) }}
          onClick={() => onChange(color)}
          onKeyDown={(e) => onKeyDown(e, i)}
        />
      ))}
    </div>
  );
}

/**
 * A label's name and colour, for making one or changing one. Not a <form>:
 * the picker opens from inside other forms (the Entry field, the log form),
 * and a submit here must never reach them. Enter in the name saves.
 *
 * `onSave({ name, color })` may throw; what the server said is shown in
 * place. `onEscape`, when given, is called for Escape in the name instead of
 * letting it travel on.
 */
export function LabelFields({ initial, labels, saveLabel, onSave, onCancel, cancelLabel = 'Cancel', onEscape, lede }) {
  const id = useId();
  const [name, setName] = useState(initial?.name ?? '');
  const [color, setColor] = useState(() => initial?.color ?? nextLabelColor(labels));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const nameRef = useRef(null);

  // Opens ready to type.
  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  const save = async () => {
    if (saving) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Give the label a name.');
      nameRef.current?.focus();
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave({ name: trimmed, color });
    } catch (err) {
      setError(labelError(err, 'Couldn’t save that label. Check your connection and try again.'));
      setSaving(false);
      nameRef.current?.focus();
    }
  };

  return (
    <div className="label-form" role="group" aria-labelledby={`${id}-title`}>
      <p className="label-form__title" id={`${id}-title`}>
        {initial ? `Edit ${initial.name}` : 'New label'}
      </p>
      {lede && <p className="label-form__lede">{lede}</p>}
      <div className="label-form__field">
        <label htmlFor={`${id}-name`}>Name</label>
        <input
          id={`${id}-name`}
          ref={nameRef}
          className="label-form__name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              save();
            } else if (e.key === 'Escape' && onEscape) {
              e.preventDefault();
              e.stopPropagation();
              onEscape();
            }
          }}
          placeholder="Work"
          maxLength={MAX_LABEL_NAME}
          autoComplete="off"
          enterKeyHint="done"
          data-autofocus
        />
      </div>
      <div className="label-form__field">
        <span className="label-form__legend" id={`${id}-color`}>
          Colour
        </span>
        <Swatches value={color} onChange={setColor} labelledBy={`${id}-color`} onEnter={save} />
      </div>
      {error && (
        <p className="label-form__error" role="alert">
          {error}
        </p>
      )}
      <div className="label-form__actions">
        {onCancel && (
          <button type="button" className="app-btn app-btn--ghost app-btn--sm" onClick={onCancel}>
            {cancelLabel}
          </button>
        )}
        <button type="button" className="app-btn app-btn--sm" onClick={save} disabled={saving}>
          {saving ? 'Saving…' : saveLabel}
        </button>
      </div>
    </div>
  );
}

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The label picker: a small panel hung from a button, listing the person's
 * labels with a tick on the one in use, then None (when there is one to take
 * off) and "New label…", which turns the same panel into a short form.
 * Making a label picks it straight away. With no labels yet, it opens on the
 * form.
 *
 * Mounted only while it is open: `anchor` is a ref to the button it hangs
 * from and hands focus back to, `value` the id of the label in use (or
 * null), `onPick(label | null)` the choice, `onClose` what unmounts it.
 * `what` names the thing being labelled, for a screen reader.
 *
 * It shares the priority menu's portal, placement and keys (usePopover). As
 * a list it is a menu: arrows walk it, Enter picks, Escape and Tab close and
 * hand focus back. As a form, Tab stays inside it (it is drawn at the end of
 * the page, where Tab would otherwise wander off) and Escape closes.
 */
export default function LabelPicker({ anchor, value = null, onPick, onClose, what = 'this', align = 'end' }) {
  const { labels, loadState, retry, create } = useLabels();
  const { host, panel, show, close, place } = usePopover(anchor, { align, onClose });
  // 'new' once "New label…" is chosen, 'list' after Back; until then it
  // follows what there is to show.
  const [chosenView, setChosenView] = useState(null);
  const menuId = useId();

  const waiting = loadState !== 'ready' && labels.length === 0;
  const view = waiting ? loadState : (chosenView ?? (labels.length === 0 ? 'new' : 'list'));
  const full = labels.length >= MAX_LABELS;

  // Opens as it mounts: its parent draws it only while it is wanted.
  useLayoutEffect(() => {
    show();
  }, [show]);

  // The panel changes size with what it shows, so it is measured again, and
  // focus goes to where each view starts: the label in use (so Enter straight
  // away changes nothing) or the first item, or the name of a new label.
  const open = host !== null;
  useLayoutEffect(() => {
    if (!open) return;
    place();
    const el = panel.current;
    const start =
      el?.querySelector('[data-autofocus]') ??
      el?.querySelector('[aria-checked="true"]') ??
      el?.querySelector('button:not([disabled])');
    (start ?? el)?.focus();
  }, [open, view, place, panel]);
  useLayoutEffect(() => {
    if (open) place();
  }, [open, labels.length, place]);

  const pick = (label) => {
    close(true);
    onPick(label);
  };

  const onKeyDown = (e) => {
    if (view === 'list') {
      walkMenu(e, panel.current, close);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    } else if (e.key === 'Tab') {
      // The swatches are one stop: only the chosen one takes Tab.
      const items = [...panel.current.querySelectorAll(FOCUSABLE)].filter((el) => el.tabIndex !== -1);
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    }
    // A dialog this was opened from traps Tab and closes on Escape by
    // listening further out; neither is its to handle while the picker is
    // open. And a key pressed here is never one for the row or form behind.
    e.stopPropagation();
  };

  if (!host) return null;

  return createPortal(
    <div
      id={menuId}
      ref={panel}
      className="label-menu"
      role={view === 'list' ? 'menu' : 'dialog'}
      aria-label={view === 'list' ? `Label for ${what}` : view === 'new' ? 'New label' : 'Labels'}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      // Drawn outside the row, but still inside it as React sees it: a
      // click here is not a click on the row, the feed or the form behind.
      onClick={(e) => e.stopPropagation()}
    >
      {view === 'loading' && <p className="label-menu__line">Loading your labels…</p>}

      {view === 'error' && (
        <>
          <p className="label-menu__line" role="alert">
            Couldn’t load your labels.
          </p>
          <button type="button" className="label-menu__item" onClick={retry}>
            Try again
          </button>
        </>
      )}

      {view === 'list' && (
        <>
          <div role="group" aria-label="Labels">
            {labels.map((label) => (
              <button
                key={label.id}
                type="button"
                role="menuitemradio"
                aria-checked={label.id === value}
                tabIndex={-1}
                className="label-menu__item"
                onClick={() => pick(label)}
              >
                <LabelDot color={label.color} />
                <span className="label-menu__name">{label.name}</span>
                {label.id === value && <IconTick />}
              </button>
            ))}
          </div>
          {value != null && (
            <button type="button" role="menuitem" tabIndex={-1} className="label-menu__item" onClick={() => pick(null)}>
              <span className="label-dot label-dot--none" aria-hidden="true" />
              <span className="label-menu__name">None</span>
            </button>
          )}
          <div className="label-menu__rule" role="separator" />
          {full ? (
            <p className="label-menu__line">
              That’s {MAX_LABELS} labels, the most you can have. Delete one in Settings to add another.
            </p>
          ) : (
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              className="label-menu__item"
              onClick={() => setChosenView('new')}
            >
              <IconPlus />
              <span className="label-menu__name">New label…</span>
            </button>
          )}
        </>
      )}

      {view === 'new' && (
        <LabelFields
          labels={labels}
          saveLabel="Create"
          lede={labels.length === 0 ? 'No labels yet. Make your first.' : undefined}
          onSave={async (body) => {
            const made = await create(body);
            pick(made);
          }}
          // With no labels there is no list to go back to.
          onCancel={labels.length === 0 ? () => close(true) : () => setChosenView('list')}
          cancelLabel={labels.length === 0 ? 'Cancel' : 'Back'}
        />
      )}
    </div>,
    host,
  );
}

/**
 * A button that shows what label something has and opens the picker to
 * change it: the label's pill when there is one, a small tag when there
 * isn't. One button either way, so focus has somewhere to come back to
 * whichever was picked.
 *
 * `label` is the label in use or null; `onPick(label | null)` the choice;
 * `what` names the thing ("Ran 3 miles", "the next entry") for the button's
 * name; `className` is added to the button.
 */
export function LabelButton({ label, onPick, what, className = '', align = 'end', disabled = false }) {
  const [open, setOpen] = useState(false);
  const button = useRef(null);

  return (
    <>
      <button
        type="button"
        ref={button}
        className={`label-btn${className ? ` ${className}` : ''}`}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`Label for ${what}: ${label ? label.name : 'None'}`}
        title={label ? 'Change label' : 'Add a label'}
        disabled={disabled}
        onClick={() => setOpen((was) => !was)}
      >
        {label ? <LabelPill label={label} bare /> : <IconLabel />}
      </button>
      {open && (
        <LabelPicker
          anchor={button}
          value={label?.id ?? null}
          onPick={onPick}
          onClose={() => setOpen(false)}
          what={what}
          align={align}
        />
      )}
    </>
  );
}

/**
 * The same choice as a form's row: a full-width button like Select's, showing
 * the label's pill or "None", that opens the picker under itself.
 * `labelledBy` is the id of the row's visible name.
 */
export function LabelField({ id, label, onPick, labelledBy, what = 'this entry' }) {
  const [open, setOpen] = useState(false);
  const button = useRef(null);
  const valueId = useId();

  return (
    <div className="app-select">
      <button
        type="button"
        id={id}
        ref={button}
        className="app-select__trigger"
        aria-haspopup="true"
        aria-expanded={open}
        aria-labelledby={`${labelledBy} ${valueId}`}
        onClick={() => setOpen((was) => !was)}
      >
        <span className={`app-select__value${label ? '' : ' app-select__value--empty'}`} id={valueId}>
          {label ? <LabelPill label={label} bare /> : 'None'}
        </span>
        <svg className="app-select__caret" width="16" height="16" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
          aria-hidden="true" focusable="false">
          <path d="M6 9.5l6 6 6-6" />
        </svg>
      </button>
      {open && (
        <LabelPicker
          anchor={button}
          value={label?.id ?? null}
          onPick={onPick}
          onClose={() => setOpen(false)}
          what={what}
          align="start"
        />
      )}
    </div>
  );
}
