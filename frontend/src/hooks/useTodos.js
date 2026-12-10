import { useCallback, useEffect, useRef, useState } from 'react';
import client from '../api/client';
import { toIsoDate } from '../pages/dashboardData';
import { addStep as withStep, finishSteps, toggleStep as tickStep } from '../lib/todoSteps';
import { priorityBody, priorityOf, sortTodos } from '../lib/todoPriority';

/**
 * Fired after any change to the list is saved. Finished to-dos show in Lately
 * and the week report, which load them separately and listen for this.
 */
export const TODOS_CHANGED = 'mordi:todos-changed';

/** As long as the server keeps: longer text is cut there, so it is cut here first. */
export const MAX_TODO_TEXT = 200;

/**
 * The caller's to-dos, with changes applied optimistically.
 *
 * Ticking an item off has to feel instant, so the list changes first and the
 * request follows. If the request fails, that one change is undone and the
 * error surfaced.
 *
 * Each action undoes its own change rather than restoring a snapshot of the
 * whole list. A snapshot taken inside a state updater is not reliable — React
 * runs updaters at render time — and with two quick edits in flight, restoring
 * the first one's snapshot would also throw away the second.
 */
export default function useTodos() {
  const [todos, setTodos] = useState([]);
  const [loadState, setLoadState] = useState('loading');
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  // The latest list, for actions that need to know what they are about to
  // remove. Read only from event handlers, never during render.
  const latest = useRef(todos);
  useEffect(() => {
    latest.current = todos;
  }, [todos]);

  useEffect(() => {
    let cancelled = false;
    client
      .get('/api/todos')
      .then((res) => {
        if (cancelled) return;
        if (!Array.isArray(res.data)) {
          setLoadState('error');
          return;
        }
        setTodos(sortTodos(res.data));
        setLoadState('ready');
      })
      .catch(() => {
        if (!cancelled) setLoadState('error');
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const retry = useCallback(() => {
    setLoadState('loading');
    setReloadKey((k) => k + 1);
  }, []);

  const run = useCallback(async ({ apply, undo, request, failure }) => {
    setTodos((list) => sortTodos(apply(list)));
    setError('');
    try {
      const result = await request();
      window.dispatchEvent(new Event(TODOS_CHANGED));
      return result;
    } catch {
      setTodos((list) => sortTodos(undo(list)));
      setError(failure);
      return null;
    }
  }, []);

  const add = useCallback(
    async (text) => {
      const trimmed = text.trim();
      if (!trimmed) return false;
      // A temporary row, swapped for the saved one when the server answers.
      const temp = {
        id: `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        text: trimmed,
        done: false,
        createdAt: new Date().toISOString(),
      };
      const saved = await run({
        apply: (list) => [...list, temp],
        undo: (list) => list.filter((t) => t.id !== temp.id),
        request: () => client.post('/api/todos', { text: trimmed }).then((res) => res.data),
        failure: 'Couldn’t add that. Check your connection and try again.',
      });
      if (saved) {
        setTodos((list) => sortTodos(list.map((t) => (t.id === temp.id ? saved : t))));
      }
      return Boolean(saved);
    },
    [run],
  );

  // One to-do swapped for its changed self, then saved; put back if the save
  // fails. Only saved to-dos (not a temporary row) can change this way.
  const replace = useCallback(
    (old, next, body, failure) => {
      const swap = (t) => (list) => list.map((x) => (x.id === t.id ? t : x));
      return run({
        apply: swap(next),
        undo: swap(old),
        request: () => client.put(`/api/todos/${old.id}`, body),
        failure,
      });
    },
    [run],
  );

  /** The to-do as the list has it now (a row may hold an older copy), once saved. */
  const current = useCallback((todo) => {
    const found = latest.current.find((t) => t.id === todo.id);
    return found && !String(found.id).startsWith('temp-') ? found : null;
  }, []);

  const toggle = useCallback(
    (todo) => {
      const now = current(todo) ?? todo;
      const done = !now.done;
      // The day it was finished is the person's own, not the server's: ticked
      // off at 11pm, it belongs to today in Lately and in this week's report.
      const completedOn = done ? toIsoDate(new Date()) : null;
      // Ticking the to-do ticks its steps too; reopening leaves them.
      const steps = finishSteps(now, done);
      const body = done ? { done, completedOn } : { done };
      if (now.steps?.length) body.steps = steps;
      return replace(now, { ...now, done, steps }, body, 'Couldn’t update that. Check your connection and try again.');
    },
    [current, replace],
  );

  /** One step ticked or unticked; the last one ticked finishes the to-do, unticking one reopens it. */
  const toggleStep = useCallback(
    (todo, stepId) => {
      const now = current(todo);
      if (!now) return null;
      const { steps, done } = tickStep(now, stepId);
      const body = { steps };
      if (done !== now.done) {
        body.done = done;
        if (done) body.completedOn = toIsoDate(new Date());
      }
      return replace(now, { ...now, steps, done }, body, 'Couldn’t update that step. Try again.');
    },
    [current, replace],
  );

  /** A new step at the end. False when it's blank, the to-do is full, or it couldn't be saved. */
  const addStep = useCallback(
    async (todo, text) => {
      const now = current(todo);
      const steps = now && withStep(now, text);
      if (!steps) return false;
      const saved = await replace(now, { ...now, steps }, { steps }, 'Couldn’t add that step. Try again.');
      return Boolean(saved);
    },
    [current, replace],
  );

  const removeStep = useCallback(
    (todo, stepId) => {
      const now = current(todo);
      if (!now) return null;
      const steps = (now.steps ?? []).filter((s) => s.id !== stepId);
      return replace(now, { ...now, steps }, { steps }, 'Couldn’t remove that step. Try again.');
    },
    [current, replace],
  );

  // One field of a to-do changed, then saved; only that field is put back if
  // the save fails, so another change made to the same to-do meanwhile stays.
  const change = useCallback(
    (now, field, value, body, failure) => {
      const set = (v) => (list) => list.map((t) => (t.id === now.id ? { ...t, [field]: v } : t));
      return run({
        apply: set(value),
        undo: set(now[field] ?? null),
        request: () => client.put(`/api/todos/${now.id}`, body),
        failure,
      });
    },
    [run],
  );

  /** The priority tag set, or taken off with null. The list re-sorts around it. */
  const setPriority = useCallback(
    (todo, priority) => {
      const now = current(todo);
      const next = priority ?? null;
      if (!now || priorityOf(now) === next) return null;
      return change(now, 'priority', next, priorityBody(next), 'Couldn’t change the priority. Try again.');
    },
    [current, change],
  );

  /** New text for a to-do. Blank, or the same as it was, changes nothing. */
  const rename = useCallback(
    (todo, text) => {
      const now = current(todo);
      const trimmed = text.trim().slice(0, MAX_TODO_TEXT);
      if (!now || !trimmed || trimmed === now.text) return null;
      return change(now, 'text', trimmed, { text: trimmed }, 'Couldn’t save that change. Try again.');
    },
    [current, change],
  );

  /**
   * The to-do's label set, or taken off with null. Its own request, as the
   * API has it, rather than a field of the to-do's update.
   */
  const setLabel = useCallback(
    (todo, label) => {
      const now = current(todo);
      const next = label ?? null;
      if (!now || (now.label?.id ?? null) === (next?.id ?? null)) return null;
      const set = (v) => (list) => list.map((t) => (t.id === now.id ? { ...t, label: v } : t));
      return run({
        apply: set(next),
        undo: set(now.label ?? null),
        request: () => client.put(`/api/todos/${now.id}/label`, { labelId: next?.id ?? null }),
        failure: 'Couldn’t change the label. Try again.',
      });
    },
    [current, run],
  );

  const remove = useCallback(
    (todo) =>
      run({
        apply: (list) => list.filter((t) => t.id !== todo.id),
        undo: (list) => (list.some((t) => t.id === todo.id) ? list : [...list, todo]),
        request: () => client.delete(`/api/todos/${todo.id}`),
        failure: 'Couldn’t delete that. Check your connection and try again.',
      }),
    [run],
  );

  const clearDone = useCallback(() => {
    const removed = latest.current.filter((t) => t.done);
    const removedIds = new Set(removed.map((t) => t.id));
    return run({
      apply: (list) => list.filter((t) => !removedIds.has(t.id)),
      undo: (list) => [...list, ...removed.filter((t) => !list.some((x) => x.id === t.id))],
      request: () => client.delete('/api/todos/done'),
      failure: 'Couldn’t clear those. Check your connection and try again.',
    });
  }, [run]);

  return {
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
    setLabel,
  };
}
