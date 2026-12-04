import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import useTodos, { MAX_TODO_TEXT } from '../hooks/useTodos';
import { MAX_STEPS } from '../lib/todoSteps';
import { PRIORITIES, priorityLabel, priorityOf } from '../lib/todoPriority';
import './todo.css';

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

const IconRemove = () => (
  <svg {...icon}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

const IconPlus = () => (
  <svg {...icon}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

const IconFlag = () => (
  <svg {...icon}>
    <path d="M6 21V4M6 4.5h11l-2.5 4 2.5 4H6" />
  </svg>
);

const IconEdit = () => (
  <svg {...icon}>
    <path d="M4 20l1-4.5L16.5 4l3.5 3.5L8.5 19 4 20zM14 6.5l3.5 3.5" />
  </svg>
);

/**
 * The to-do's tick when it has steps: a ring like the goals', filling as the
 * steps are ticked, then a filled circle with a tick when the to-do is done.
 */
function StepRing({ fraction, done }) {
  const r = 7.25;
  const length = 2 * Math.PI * r;
  return (
    <span className={`todo__ring${done ? ' todo__ring--done' : ''}`} aria-hidden="true">
      <svg width="18" height="18" viewBox="0 0 18 18" focusable="false">
        <circle className="todo__ring-track" cx="9" cy="9" r={r} />
        <circle
          className="todo__ring-fill"
          cx="9"
          cy="9"
          r={r}
          strokeDasharray={length}
          strokeDashoffset={length * (1 - (done ? 1 : fraction))}
          transform="rotate(-90 9 9)"
        />
      </svg>
      {done && <IconTick />}
    </span>
  );
}

/**
 * One-line to-dos. Type and press Enter to add; tick to finish; the x removes
 * one. No description field, on purpose: a to-do here is a reminder, not a
 * task with a body. A to-do can have a few steps under it, though: its tick
 * becomes a ring that fills as they're done, and the last one finishes it.
 * It can carry a priority tag, which moves it up the list, and the pencil
 * changes its words.
 */
export default function TodoList() {
  const {
    todos,
    loadState,
    error,
    retry,
    add,
    toggle,
    remove,
    clearDone,
    toggleStep,
    addStep,
    removeStep,
    setPriority,
    rename,
  } = useTodos();
  const [draft, setDraft] = useState('');

  const open = todos.filter((t) => !t.done).length;
  const done = todos.length - open;

  const submit = async (e) => {
    e.preventDefault();
    const text = draft;
    // Clear straight away, so a second item can be typed while the first saves.
    setDraft('');
    const ok = await add(text);
    if (!ok) setDraft(text);
  };

  return (
    <section className="todo" aria-labelledby="dash-todo-title">
      <div className="app-panel__head">
        <h2 className="app-panel__title" id="dash-todo-title">
          To do
        </h2>
        <div className="app-panel__spacer" />
        {loadState === 'ready' && (
          <span className="app-panel__meta">{open === 0 ? 'All clear' : `${open} open`}</span>
        )}
      </div>

      <form className="todo__add" onSubmit={submit}>
        <label className="app-sr" htmlFor="todo-new">
          New to-do
        </label>
        <input
          id="todo-new"
          className="todo__input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Add a to-do"
          maxLength={200}
          autoComplete="off"
          enterKeyHint="done"
          disabled={loadState !== 'ready'}
        />
        <button
          type="submit"
          className="app-btn app-btn--quiet app-btn--sm"
          disabled={loadState !== 'ready' || !draft.trim()}
        >
          Add
        </button>
      </form>

      {error && (
        <p className="app-form__error todo__error" role="alert">
          {error}
        </p>
      )}

      {loadState === 'loading' && <p className="app-empty">Loading your to-dos…</p>}

      {loadState === 'error' && (
        <div className="app-empty">
          <p>Couldn&rsquo;t load your to-dos.</p>
          <button type="button" className="app-btn app-btn--quiet app-btn--sm" onClick={retry}>
            Try again
          </button>
        </div>
      )}

      {loadState === 'ready' && todos.length === 0 && (
        <p className="app-empty todo__empty">Nothing on the list.</p>
      )}

      {loadState === 'ready' && todos.length > 0 && (
        <ul className="todo__list">
          {todos.map((todo) => (
            <TodoItem
              key={todo.id}
              todo={todo}
              onToggle={toggle}
              onRemove={remove}
              onToggleStep={toggleStep}
              onAddStep={addStep}
              onRemoveStep={removeStep}
              onPriority={setPriority}
              onRename={rename}
            />
          ))}
        </ul>
      )}

      {loadState === 'ready' && done > 0 && (
        <div className="todo__foot">
          <button
            type="button"
            className="app-linkbtn"
            onClick={clearDone}
            title="Takes them off this list. They stay in Lately and your weekly report."
          >
            Clear {done} done
          </button>
        </div>
      )}
    </section>
  );
}

/**
 * The to-do's priority: a small tag when it has one, a faint flag when it
 * doesn't. Either opens a menu of the four tags and None, with Edit under
 * them: on a phone the row has no room for a pencil of its own.
 *
 * The menu is portalled to the nearest [data-theme] and placed from a
 * measurement of the button, as Select's list is: the card the list sits in
 * clips what overflows it, and the theme's colours are declared on that
 * element. Unlike Select, focus moves into the menu, the way a menu button's
 * does: arrows walk it, Enter picks, Escape hands focus back.
 */
function PriorityTag({ todo, onPick, onEdit }) {
  // The themed element the menu is drawn in; null while it's closed.
  const [host, setHost] = useState(null);
  const button = useRef(null);
  const menu = useRef(null);
  const menuId = useId();
  const open = host !== null;
  const priority = priorityOf(todo);
  const choices = [...PRIORITIES, null];

  const close = (refocus) => {
    setHost(null);
    if (refocus) button.current?.focus();
  };

  // Below the button and ending at its right edge; above it when there is
  // no room below. Kept there while the page scrolls under it.
  useLayoutEffect(() => {
    if (!open) return undefined;
    const place = () => {
      const from = button.current?.getBoundingClientRect();
      const el = menu.current;
      if (!from || !el) return;
      const gap = 6;
      const below = window.innerHeight - from.bottom;
      const up = below < el.offsetHeight + gap * 2 && from.top > below;
      const left = Math.min(from.right - el.offsetWidth, window.innerWidth - el.offsetWidth - gap);
      el.style.top = `${up ? from.top - el.offsetHeight - gap : from.bottom + gap}px`;
      el.style.left = `${Math.max(gap, left)}px`;
    };
    place();
    // Start on the tag it has, so Enter straight away changes nothing; on
    // the first of them when it has none.
    const has = priority && menu.current?.querySelector('[aria-checked="true"]');
    (has || menu.current?.querySelector('button'))?.focus();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, priority]);

  // Pressing anywhere else closes it.
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e) => {
      if (!button.current?.contains(e.target) && !menu.current?.contains(e.target)) setHost(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const onMenuKeyDown = (e) => {
    const items = [...menu.current.querySelectorAll('button')];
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
        // there rather than from wherever the menu was drawn.
        close(true);
        break;
      default:
        break;
    }
  };

  return (
    <>
      <button
        type="button"
        ref={button}
        className={priority ? 'todo__prio' : 'todo__quiet todo__flag'}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`Priority for ${todo.text}: ${priorityLabel(priority)}`}
        title={priority ? 'Change priority' : 'Set a priority'}
        onClick={() => (open ? close(false) : setHost(button.current.closest('[data-theme]') ?? document.body))}
      >
        {priority ? <span className={`todo__tag todo__tag--${priority}`}>{priorityLabel(priority)}</span> : <IconFlag />}
      </button>
      {open &&
        createPortal(
          <div id={menuId} ref={menu} className="todo__menu" role="menu" aria-label={todo.text} onKeyDown={onMenuKeyDown}>
            <div role="group" aria-label="Priority">
              {choices.map((choice) => (
                <button
                  key={choice ?? 'none'}
                  type="button"
                  role="menuitemradio"
                  aria-checked={choice === priority}
                  tabIndex={-1}
                  className="todo__menu-item"
                  onClick={() => {
                    close(true);
                    onPick(todo, choice);
                  }}
                >
                  <span className={`todo__dot todo__dot--${choice ?? 'none'}`} aria-hidden="true" />
                  <span>{priorityLabel(choice)}</span>
                  {choice === priority && <IconTick />}
                </button>
              ))}
            </div>
            <div className="todo__menu-rule" role="separator" />
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              className="todo__menu-item"
              onClick={() => {
                // No focus back to the tag: the field takes it.
                close(false);
                onEdit(button.current);
              }}
            >
              <IconEdit />
              <span>Edit</span>
            </button>
          </div>,
          host,
        )}
    </>
  );
}

/** One to-do, its steps under it while it's open, and a line for adding a step. */
function TodoItem({ todo, onToggle, onRemove, onToggleStep, onAddStep, onRemoveStep, onPriority, onRename }) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  // The new words while the to-do's text is being changed; null otherwise.
  const [editing, setEditing] = useState(null);
  const input = useRef(null);
  const editInput = useRef(null);
  const editButton = useRef(null);
  const steps = todo.steps ?? [];
  const stepsDone = steps.filter((s) => s.done).length;
  const saved = !String(todo.id).startsWith('temp-');
  const canAddStep = saved && !todo.done && steps.length < MAX_STEPS;
  const showSteps = !todo.done && (steps.length > 0 || adding);

  const openStep = () => {
    setAdding(true);
    // After the field is drawn.
    requestAnimationFrame(() => input.current?.focus());
  };
  const closeStep = () => {
    setAdding(false);
    setDraft('');
  };

  // Saves it and leaves the line open for the next; Enter on an empty line closes it.
  const submitStep = async (e) => {
    e.preventDefault();
    const text = draft;
    if (!text.trim()) {
      closeStep();
      return;
    }
    setDraft('');
    const ok = await onAddStep(todo, text);
    if (!ok) setDraft(text);
    else if (steps.length + 1 >= MAX_STEPS) closeStep();
  };

  // The field opens focused with the words selected, ready to type over.
  const isEditing = editing !== null;
  useEffect(() => {
    if (!isEditing) return;
    editInput.current?.focus();
    editInput.current?.select();
  }, [isEditing]);

  // Enter and leaving the field save; Escape puts the words back. Enter and
  // Escape hand focus back to the row, so the keyboard stays on it. That
  // move blurs the field, which would save a second time (or save what
  // Escape just dropped), so only the first close counts.
  const editOpen = useRef(false);
  // The button that opened the field (the pencil, or the tag whose menu has
  // Edit), which is where focus goes back to.
  const editFrom = useRef(null);
  const openEdit = (from) => {
    editOpen.current = true;
    editFrom.current = from;
    setEditing(todo.text);
  };
  const closeEdit = (save, refocus) => {
    if (!editOpen.current) return;
    editOpen.current = false;
    setEditing(null);
    if (save) onRename(todo, editing);
    if (refocus) editFrom.current?.focus();
  };

  // The box, or the ring when it has steps.
  const mark = steps.length ? (
    <StepRing fraction={stepsDone / steps.length} done={todo.done} />
  ) : (
    <span className="todo__box" aria-hidden="true">
      {todo.done && <IconTick />}
    </span>
  );

  return (
    <li className={`todo__item${todo.done ? ' todo__item--done' : ''}`}>
      <div className="todo__row">
        {isEditing ? (
          <form
            className="todo__check todo__check--edit"
            onSubmit={(e) => {
              e.preventDefault();
              closeEdit(true, true);
            }}
          >
            {mark}
            <label className="app-sr" htmlFor={`todo-edit-${todo.id}`}>
              New text for {todo.text}
            </label>
            <input
              id={`todo-edit-${todo.id}`}
              ref={editInput}
              className="todo__edit"
              value={editing}
              onChange={(e) => setEditing(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') closeEdit(false, true);
              }}
              onBlur={() => closeEdit(true, false)}
              maxLength={MAX_TODO_TEXT}
              autoComplete="off"
              enterKeyHint="done"
            />
          </form>
        ) : (
          <button
            type="button"
            className="todo__check"
            role="checkbox"
            aria-checked={todo.done}
            aria-describedby={steps.length ? `todo-steps-${todo.id}` : undefined}
            onClick={() => onToggle(todo)}
          >
            {mark}
            <span className="todo__text">{todo.text}</span>
            {steps.length > 0 && (
              <span className="todo__count" id={`todo-steps-${todo.id}`}>
                <span aria-hidden="true">
                  {stepsDone}/{steps.length}
                </span>
                <span className="app-sr">
                  {stepsDone} of {steps.length} steps done
                </span>
              </span>
            )}
          </button>
        )}
        {canAddStep && (
          <button
            type="button"
            className="todo__quiet"
            onClick={openStep}
            aria-label={`Add a step to ${todo.text}`}
            title="Add a step"
          >
            <IconPlus />
          </button>
        )}
        {saved && <PriorityTag todo={todo} onPick={onPriority} onEdit={openEdit} />}
        {saved && (
          <button
            type="button"
            ref={editButton}
            className="todo__quiet todo__pencil"
            // Pressing it while the field is open keeps the field's focus, so
            // the click is what saves, not a blur followed by a fresh edit.
            onMouseDown={(e) => {
              if (isEditing) e.preventDefault();
            }}
            onClick={() => (isEditing ? closeEdit(true, true) : openEdit(editButton.current))}
            aria-label={`Edit: ${todo.text}`}
            title="Edit"
          >
            <IconEdit />
          </button>
        )}
        <button
          type="button"
          className="todo__quiet todo__remove"
          onClick={() => onRemove(todo)}
          aria-label={`Delete: ${todo.text}`}
          title="Delete"
        >
          <IconRemove />
        </button>
      </div>

      {showSteps && (
        <ul className="todo__steps" aria-label={`Steps of ${todo.text}`}>
          {steps.map((step) => (
            <li key={step.id} className={`todo__step${step.done ? ' todo__step--done' : ''}`}>
              <button
                type="button"
                className="todo__check todo__check--step"
                role="checkbox"
                aria-checked={step.done}
                onClick={() => onToggleStep(todo, step.id)}
              >
                <span className="todo__box todo__box--step" aria-hidden="true">
                  {step.done && <IconTick />}
                </span>
                <span className="todo__text">{step.text}</span>
              </button>
              <button
                type="button"
                className="todo__quiet todo__remove"
                onClick={() => onRemoveStep(todo, step.id)}
                aria-label={`Remove step: ${step.text}`}
                title="Remove step"
              >
                <IconRemove />
              </button>
            </li>
          ))}
          {adding && (
            <li className="todo__step">
              <form className="todo__step-add" onSubmit={submitStep}>
                <span className="todo__step-plus" aria-hidden="true">
                  <IconPlus />
                </span>
                <label className="app-sr" htmlFor={`todo-step-new-${todo.id}`}>
                  New step for {todo.text}
                </label>
                <input
                  id={`todo-step-new-${todo.id}`}
                  ref={input}
                  className="todo__step-input"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') closeStep();
                  }}
                  onBlur={() => {
                    if (!draft.trim()) closeStep();
                  }}
                  placeholder="Add a step"
                  maxLength={200}
                  autoComplete="off"
                  enterKeyHint="done"
                />
              </form>
            </li>
          )}
        </ul>
      )}
    </li>
  );
}
