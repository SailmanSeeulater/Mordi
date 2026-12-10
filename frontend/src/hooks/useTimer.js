import { useCallback, useEffect, useRef, useState } from 'react';
import client from '../api/client';
import { toIsoDate } from '../pages/dashboardData';
import {
  IDLE,
  TIMER_KEY,
  TIMER_LABEL_KEY,
  durationSeconds,
  pauseSession,
  readSession,
  readTimerLabel,
  resumeSession,
  startSession,
  stopSession,
} from '../lib/timer';

/**
 * Fired in this tab when a copy of the hook changes the session, so the
 * others follow: the Entry field starts a timer that the Timer card shows.
 * Another tab hears of it through the storage event instead.
 */
const TIMER_CHANGED = 'mordi:timer-changed';

function load() {
  try {
    return readSession(localStorage.getItem(TIMER_KEY));
  } catch {
    return IDLE;
  }
}

function loadLabel() {
  try {
    return readTimerLabel(localStorage.getItem(TIMER_LABEL_KEY));
  } catch {
    return null;
  }
}

function store(session, labelId) {
  try {
    if (session.status === 'idle') {
      localStorage.removeItem(TIMER_KEY);
      // The label was for that session; the next one starts without it.
      localStorage.removeItem(TIMER_LABEL_KEY);
      return;
    }
    localStorage.setItem(TIMER_KEY, JSON.stringify(session));
    if (labelId == null) localStorage.removeItem(TIMER_LABEL_KEY);
    else localStorage.setItem(TIMER_LABEL_KEY, String(labelId));
  } catch {
    // Private windows throw. The timer still works; it just will not survive
    // a reload.
  }
}

/**
 * The session and the label it will be saved with, the same in every copy
 * of the hook on the page and in every tab.
 *
 * Both live in localStorage, so a timer keeps running across a reload, a
 * move to another page, or the laptop lid. Another open tab picks up a start
 * or stop through the storage event, and another copy in this tab through
 * TIMER_CHANGED, so two places never show two different timers.
 */
function useTimerState() {
  const [state, setState] = useState(() => {
    const session = load();
    return { session, labelId: session.status === 'idle' ? null : loadLabel() };
  });

  // What was last stored, and what another copy of the hook told this one:
  // neither needs storing or telling again. Starting with what was loaded,
  // so mounting writes nothing.
  const settled = useRef(state);
  useEffect(() => {
    if (settled.current === state) return;
    settled.current = state;
    store(state.session, state.labelId);
    window.dispatchEvent(new CustomEvent(TIMER_CHANGED, { detail: state }));
  }, [state]);

  useEffect(() => {
    const onChanged = (e) => {
      if (!e.detail?.session) return;
      settled.current = e.detail;
      setState(e.detail);
    };
    const onStorage = (e) => {
      if (e.key !== TIMER_KEY && e.key !== TIMER_LABEL_KEY) return;
      const session = load();
      const next = { session, labelId: session.status === 'idle' ? null : loadLabel() };
      settled.current = next;
      setState(next);
    };
    window.addEventListener(TIMER_CHANGED, onChanged);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(TIMER_CHANGED, onChanged);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  /** The session changed by `change(session)`; going idle drops the label with it. */
  const setSession = useCallback((change) => {
    setState((current) => {
      const session = typeof change === 'function' ? change(current.session) : change;
      if (session === current.session) return current;
      return { session, labelId: session.status === 'idle' ? null : current.labelId };
    });
  }, []);

  /** A fresh session, named, carrying a label (an id) or none. */
  const begin = useCallback((name, labelId, at) => {
    setState({ session: startSession(name, at), labelId: labelId ?? null });
  }, []);

  return { session: state.session, labelId: state.labelId, setSession, begin };
}

/**
 * The time logger: idle, running, paused, or stopped and waiting to be saved.
 *
 * `now` only drives the display. Elapsed time is always computed from the
 * stored timestamps, so a throttled background tab cannot make it drift.
 *
 * A session can carry a label, given when it starts (the Entry field's
 * "Time this" does): `labelId` is that label's id, and the saved entry gets
 * it.
 */
export default function useTimer() {
  const { session, labelId, setSession, begin } = useTimerState();
  const [now, setNow] = useState(() => Date.now());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // A quarter-second tick, so the seconds digit turns over crisply rather
  // than up to a second late. Only while running.
  useEffect(() => {
    if (session.status !== 'running') return undefined;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [session.status]);

  const start = useCallback(
    (name, label = null) => {
      if (!name.trim()) return;
      const at = Date.now();
      setError('');
      setNow(at);
      begin(name, label, at);
    },
    [begin],
  );

  const pause = useCallback(() => {
    const at = Date.now();
    setNow(at);
    setSession((current) => pauseSession(current, at));
  }, [setSession]);

  const resume = useCallback(() => {
    const at = Date.now();
    setNow(at);
    setSession((current) => resumeSession(current, at));
  }, [setSession]);

  const stop = useCallback(() => {
    const at = Date.now();
    setNow(at);
    setSession((current) => stopSession(current, at));
  }, [setSession]);

  const discard = useCallback(() => {
    setError('');
    setSession(IDLE);
  }, [setSession]);

  /**
   * Saves the session as an entry, dated the day it started, so a timer run
   * past midnight still belongs to the evening it began. Resolves to the saved
   * entry; on failure to null, and the session stays stopped so saving can be
   * retried.
   */
  const save = useCallback(async () => {
    if (session.status !== 'stopped') return null;
    setSaving(true);
    setError('');
    const body = {
      goalId: null,
      note: session.name,
      mood: null,
      completed: true,
      logDate: toIsoDate(new Date(session.startedAt)),
      durationSeconds: durationSeconds(session, Date.now()),
      // When the work began, so the time of day on the entry is the start
      // of the session rather than the moment Save was pressed.
      loggedAt: new Date(session.startedAt).toISOString(),
    };
    try {
      let res;
      try {
        res = await client.post('/api/behaviors', labelId == null ? body : { ...body, labelId });
      } catch (err) {
        // The label was deleted while the clock ran, which is the one thing
        // here the server calls not found. The time is what matters: it is
        // saved without the label rather than not at all.
        if (labelId == null || err?.response?.status !== 404) throw err;
        res = await client.post('/api/behaviors', body);
      }
      setSession(IDLE);
      return res.data ?? {};
    } catch {
      setError('Couldn’t save that time. Check your connection and try again.');
      return null;
    } finally {
      setSaving(false);
    }
  }, [session, labelId, setSession]);

  return { session, labelId, now, saving, error, start, pause, resume, stop, discard, save };
}

/**
 * Starting a timer from somewhere other than the Timer card, without its
 * quarter-second tick: whether one can be started now (nothing on the clock,
 * and nothing finished still waiting to be saved), and the start itself.
 */
export function useTimerStart() {
  const { session, begin } = useTimerState();
  const start = useCallback(
    (name, label = null) => {
      if (!name.trim()) return;
      begin(name, label, Date.now());
    },
    [begin],
  );
  return { idle: session.status === 'idle', start };
}
