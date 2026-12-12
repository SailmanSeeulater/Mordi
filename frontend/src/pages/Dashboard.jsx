import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import client from '../api/client';
import useDocumentTitle from '../hooks/useDocumentTitle';
import useToday from '../hooks/useToday';
import useWeekData from '../hooks/useWeekData';
import useFinishedTodos from '../hooks/useFinishedTodos';
import useSortOrder from '../hooks/useSortOrder';
import useDragSort from '../hooks/useDragSort';
import useLabels from '../hooks/useLabels';
import AppShell from '../components/AppShell';
import Modal from '../components/Modal';
import GoalForm from '../components/GoalForm';
import LogEntryForm from '../components/LogEntryForm';
import GoalLogPopover from '../components/GoalLogPopover';
import CalendarModal from '../components/CalendarModal';
import WeatherStrip from '../components/WeatherStrip';
import NotesPanel from '../components/NotesPanel';
import TimeLogger from '../components/TimeLogger';
import EntryField from '../components/EntryField';
import ActivityHeatmap from '../components/ActivityHeatmap';
import TodoList from '../components/TodoList';
import LatelyFeed from '../components/LatelyFeed';
import PlanToday from '../components/PlanToday';
import UndoToast from '../components/UndoToast';
import WeekReviewCard from '../components/WeekReviewCard';
import useCountUp from '../hooks/useCountUp';
import AddToPage from '../components/AddToPage';
import Tour from '../components/Tour';
import { useAuth } from '../context/useAuth';
import { composeReminder } from '../lib/reminder';
import { setTourStage, tourStage } from '../lib/tour';
import { ESTABLISHED_DAYS, enableModule, initialPrefs, isOn, savePrefs, useModules } from '../lib/modules';
import { sharedGoals } from '../lib/together';
import { goalIcon } from '../lib/categories';
import { mergeFeed } from '../lib/feed';
import { entryName, restoreRequest, ringDraft, ringDraftFilled, ringLogRequest } from '../lib/entries';
import { currentLabel } from '../lib/labels';
import { DAY_LETTERS, DAY_NAMES, isoDayOrder, plannedDaysLabel } from '../lib/plannedDays';
import { useWeekStart } from '../lib/weekStart';
import {
  addDays,
  bestDay,
  entriesPerDay,
  paceLabel,
  weekPace,
  formatWeekRange,
  parseIsoDate,
  recentEntries,
  toIsoDate,
  weekDays,
  weekSummary,
} from './dashboardData';
import './dashboard.css';

/**
 * One goal's ring. Logging from it takes two presses. The first opens a small
 * box under the ring and turns the ring into the button that saves: a tick on
 * the accent, "Log it". The second logs the goal for today, with whatever was
 * put in the box on the way, and an Undo follows in case it was a slip.
 *
 * Once today is logged the ring shows a tick. It still opens the box, but a
 * goal counts once a day, so the second press does nothing (`blocked`) until
 * there is a note, a mood, a place or a label to save as a second entry.
 * It is aria-disabled rather than disabled then, so it keeps focus and its
 * keys.
 *
 * It is draggable where it sits. A press only becomes a drag after
 * useDragSort's threshold, so a tap is still a tap, and `touch-action: pan-y`
 * leaves the page free to scroll vertically under a finger.
 */
function GoalRing({
  row,
  onClick,
  order,
  held,
  over,
  dragProps,
  onNudge,
  busy,
  loggedToday,
  calendarStart,
  open = false,
  blocked = false,
  boxId,
  buttonRef,
}) {
  const percent = Math.min(row.done / row.target, 1) * 100;
  const empty = row.done === 0 && !open;
  const planned = plannedDaysLabel(row.goal, calendarStart);
  let action;
  if (!open) {
    action = loggedToday
      ? 'Done today. Opens a small box to add a note, a mood or a place to it.'
      : 'Opens a small box to log it for today. Press again to log it.';
  } else if (blocked) {
    action = 'Already logged today. Put something in the box, then press again to save it as a second entry.';
  } else {
    action = 'Press again to log it for today, or fill in the box first.';
  }
  return (
    <button
      type="button"
      ref={buttonRef}
      className={
        'ring-item' +
        (held ? ' ring-item--held' : '') +
        (over ? ' ring-item--over' : '') +
        (busy ? ' ring-item--busy' : '') +
        (loggedToday ? ' ring-item--today' : '') +
        (open ? ' ring-item--confirm' : '')
      }
      onClick={onClick}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls={open ? boxId : undefined}
      aria-disabled={open && blocked ? true : undefined}
      data-sort-id={row.id}
      {...dragProps}
      style={{ order }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          onNudge(row.id, -1);
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          onNudge(row.id, 1);
        }
      }}
    >
      <span
        className={`app-ring ring-item__ring${empty ? ' app-ring--empty' : ''}`}
        style={{ '--ring-p': percent }}
        aria-hidden="true"
      >
        <span className="app-ring__inner ring-item__inner">
          {open ? (
            <>
              <span className="ring-item__icon">
                <IconTick />
              </span>
              Log it
            </>
          ) : (
            <>
              <span className="ring-item__icon">{goalIcon(row.goal)}</span>
              {row.done}/{row.target}
            </>
          )}
        </span>
      </span>
      <span className="ring-item__label">{row.goal.title}</span>
      <span className="app-sr">
        {row.done} of {row.target} logged this week.{' '}
        {planned && `Planned for ${planned === 'Every day' ? 'every day' : planned}. `}
        {action} Use the left and right arrow keys to move it.
      </span>
    </button>
  );
}

const iconProps = {
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.9,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
};

const IconGrip = () => (
  <svg {...iconProps} width="14" height="14" strokeWidth="2.2">
    <path d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01" />
  </svg>
);

const IconTick = () => (
  <svg {...iconProps} width="16" height="16" strokeWidth="3">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

const IconRearrange = () => (
  <svg {...iconProps}>
    <path d="M4 7h9M4 12h13M4 17h7" />
    <path d="M17 5.5L20.5 9M20.5 9L17 12.5" />
  </svg>
);

/* One tap from an empty dashboard to a working one. */
/* The first-run tour, in two parts: the welcome and the first goal, then,
   once a goal exists, the loop the rest of the app is built around. A step
   whose target is not on the page is skipped. */
const TOUR_START = [
  {
    id: 'welcome',
    title: 'Welcome to Mordi.',
    body: 'You set how often you want to work toward your goal weekly, log your progress, and let Mordi keep track. :)',
  },
  {
    id: 'starter',
    target: '[data-tour="starters"]',
    title: 'Start with one goal',
    body: 'Pick a starter or write your own. You can change the target, or the goal, any time.',
    doneLabel: 'Got it',
  },
];
const TOUR_LOOP = [
  {
    id: 'pass',
    target: '[data-tour="pass"]',
    title: 'The week card',
    body: 'Your progress count toward the targets you set. This shows if you are on pace for today and what is still left this week. A day with nothing logged only counts as missed for a goal meant to happen every day.',
  },
  {
    id: 'log',
    target: '[data-tour="log"]',
    title: 'Log today',
    body: 'The one action. One tap, how it felt, and a note if you want one. Or tap a goal ring, then tap it again to log that goal. Logged by mistake? Tap Undo, or remove it from Lately.',
  },
  {
    id: 'rings',
    target: '[data-tour="rings"]',
    title: 'Your goals',
    body: 'Each ring fills as the week goes. Drag them into the order you like, and add more with the plus.',
  },
  {
    id: 'focused',
    target: '[data-tour="account"]',
    title: 'You are in Focused mode',
    body: 'A new account only shows the goals, the week, and what you logged. Calendar view, notes, timer, places, and the rest are toggled features in Settings, here, if you want to add them.',
    doneLabel: 'Done',
  },
];

const STARTERS = [
  { title: 'Morning run', category: 'fitness', target: 3 },
  { title: 'Read before bed', category: 'sleep', target: 7 },
  { title: 'Deep work block', category: 'productivity', target: 5 },
  { title: 'Stretch', category: 'health', target: 3 },
];

/* The left column's blocks, in their default order. Lately is not here: it
   lives in the other column and is the one thing that stays put. */
const SECTIONS = [
  { id: 'rings', label: 'Goal rings' },
  { id: 'week', label: 'This week' },
  { id: 'plan', label: 'Today’s plan' },
  { id: 'activity', label: 'Activity' },
  { id: 'notes', label: 'Notes' },
];

/**
 * One rearrangeable block.
 *
 * Position comes from the CSS `order` property, not from re-sorting the DOM:
 * moving a node restarts the CSS animations on it, which during a drag is a
 * flicker on every step. The grip only exists while Rearrange is on, so the
 * page carries no permanent chrome for a thing most people set once.
 */
function Block({ id, label, order, rearrange, drag, onNudge, children }) {
  const held = drag.dragId === id;
  const over = drag.overId === id;
  return (
    <div
      className={
        'mod' +
        (rearrange ? ' mod--movable' : '') +
        (held ? ' mod--held' : '') +
        (over ? ' mod--over' : '')
      }
      style={{ order }}
      data-sort-id={rearrange ? id : undefined}
    >
      {rearrange && (
        <button
          type="button"
          className="mod__grip"
          {...drag.handleProps(id)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              onNudge(id, -1);
            }
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              onNudge(id, 1);
            }
          }}
          aria-label={`Move ${label}. Drag, or use the up and down arrow keys.`}
        >
          <IconGrip />
          {label}
        </button>
      )}
      {children}
    </div>
  );
}

export default function Dashboard() {
  useDocumentTitle('Today');

  const today = useToday();
  const { goals, behaviors, loadState, weekStart, todayIso, reload, retry } = useWeekData(today);
  const user = useAuth()?.user;
  // Only orders the planned days in words; the week itself is Monday to Sunday.
  const calendarStart = useWeekStart();

  // The first-run tour, kept per account in this browser. Someone who has
  // already logged entries has found their way around and never sees it.
  const [tour, setTour] = useState(() => tourStage(user?.email));
  const endTour = useCallback(() => {
    setTourStage(user?.email, 'done');
    setTour('done');
  }, [user?.email]);
  const afterStart = useCallback(() => {
    setTourStage(user?.email, 'goal');
    setTour('goal');
  }, [user?.email]);
  let tourSteps = null;
  if (loadState === 'ready' && tour !== 'done' && !(tour === 'new' && behaviors.length > 0)) {
    if (goals.length > 0) tourSteps = TOUR_LOOP;
    else if (tour === 'new') tourSteps = TOUR_START;
  }

  const [modal, setModal] = useState(null);
  const [logGoalId, setLogGoalId] = useState('');
  // The day the log form writes to: null for today, or an earlier day this
  // week picked from the calendar.
  const [logDay, setLogDay] = useState(null);

  const summary = useMemo(
    () => weekSummary(goals, behaviors, weekStart, today),
    [goals, behaviors, weekStart, today],
  );

  // The rings keep a saved order of their own, dragged into place.
  const rowsWithId = useMemo(
    () => summary.rows.map((row) => ({ ...row, id: String(row.goal.id) })),
    [summary.rows],
  );
  const goalOrder = useSortOrder('mordi-goal-order', rowsWithId);
  // The box under a goal's ring: which goal it is open for and what has been
  // put in it so far, or null while it is closed. One at a time.
  const [ringLog, setRingLog] = useState(null);
  // A press that turned into a drag puts the box away, and the click that
  // ends it on the same ring is not a press on the ring.
  const ringDragged = useRef(false);
  const goalDrag = useDragSort(goalOrder.moveOver, {
    onStart: () => {
      ringDragged.current = true;
      setRingLog(null);
    },
  });

  // Focused or everything: decided once, from this person's own history,
  // then grown with use. Until the week has loaded it is undecided.
  const savedModules = useModules();
  const modules = savedModules ?? (loadState === 'ready' ? initialPrefs(behaviors) : null);
  const on = (id) => isOn(modules, id);
  const focused = modules?.mode === 'focused';
  useEffect(() => {
    if (loadState !== 'ready') return;
    if (!savedModules) {
      savePrefs(initialPrefs(behaviors));
      return;
    }
    // Some things turn themselves on once there is something to show.
    if (sharedGoals(goals).length > 0) enableModule('together');
    if (new Set(behaviors.map((b) => b.logDate)).size >= ESTABLISHED_DAYS) enableModule('activity');
  }, [loadState, savedModules, behaviors, goals]);

  const [rearrange, setRearrange] = useState(false);
  const blockOrder = useSortOrder('mordi-dash-blocks', SECTIONS);
  const blockDrag = useDragSort(blockOrder.moveOver);
  // Finished to-dos sit in Lately beside entries, over the same eight weeks.
  const finishedTodos = useFinishedTodos(toIsoDate(addDays(weekStart, -7 * 8)), todayIso);
  const recent = useMemo(
    () => mergeFeed(recentEntries(behaviors, 40), finishedTodos, 40),
    [behaviors, finishedTodos],
  );
  const weekStartIso = toIsoDate(weekStart);
  const todosThisWeek = finishedTodos.filter((t) => t.completedOn >= weekStartIso).length;
  // Bumped after a save, so the year of activity picks up the new entry too.
  const [historyKey, setHistoryKey] = useState(0);

  const closeModal = useCallback(() => setModal(null), []);
  const handleSaved = useCallback(() => {
    setModal(null);
    reload();
    setHistoryKey((k) => k + 1);
  }, [reload]);

  const handleTimeSaved = useCallback(() => {
    reload();
    setHistoryKey((k) => k + 1);
  }, [reload]);

  // An Undo for whatever was just logged or removed: a log from a ring, a planned
  // block marked done, an entry taken out of Lately. Each toast has its own
  // key, so the one closing never clears the one that replaced it.
  const [toast, setToast] = useState(null);
  const toastKey = useRef(0);
  const showToast = useCallback((t) => {
    toastKey.current += 1;
    setToast({ ...t, key: toastKey.current });
  }, []);
  const clearToast = useCallback((key) => setToast((t) => (t && t.key === key ? null : t)), []);

  // Opening a dialog puts away the toast: on a phone it would sit over the
  // sheet's buttons, and the dialog's focus trap would keep its Undo out of
  // reach of the keyboard anyway. The box under a ring goes with it.
  const openLog = useCallback((goalId = '', day = null) => {
    setToast(null);
    setRingLog(null);
    setLogGoalId(goalId);
    setLogDay(day);
    setModal('log');
  }, []);

  const loggedToday = useMemo(
    () => new Set(behaviors.filter((b) => b.completed && b.logDate === todayIso && b.goal).map((b) => b.goal.id)),
    [behaviors, todayIso],
  );
  const [loggingId, setLoggingId] = useState(null);
  // The entries as last loaded, for what has to tell one load from the next.
  const loadedEntries = useRef(behaviors);
  useEffect(() => {
    loadedEntries.current = behaviors;
  }, [behaviors]);
  // Goals logged from a ring whose reload hasn't landed yet, so going straight
  // back to the ring still finds it done. They hold for the entries they were
  // logged over, and lapse once newer ones are in.
  const [justLogged, setJustLogged] = useState(() => ({ ids: new Set(), entries: behaviors }));
  const doneToday = (goalId) =>
    loggedToday.has(goalId) || (justLogged.entries === behaviors && justLogged.ids.has(goalId));

  // Every way of logging ends with an Undo: a slip costs one tap to take back,
  // not a trip into the feed or the calendar.
  const offerUndo = useCallback(
    (entry, message) => {
      if (entry?.id == null) return;
      showToast({
        message,
        undo: async () => {
          try {
            await client.delete(`/api/behaviors/${entry.id}`);
          } catch {
            showToast({ message: 'Couldn’t undo that. Check your connection and try again.', undoable: false });
            return;
          }
          handleTimeSaved();
        },
      });
    },
    [handleTimeSaved, showToast],
  );
  const loggedMessage = useCallback(
    (entry) => {
      const day =
        !entry?.logDate || entry.logDate === todayIso
          ? 'today'
          : parseIsoDate(entry.logDate).toLocaleDateString(undefined, { weekday: 'long' });
      return `Logged ${entryName(entry)} for ${day}`;
    },
    [todayIso],
  );
  const handleLogSaved = useCallback(
    (entry) => {
      handleSaved();
      offerUndo(entry, loggedMessage(entry));
    },
    [handleSaved, offerUndo, loggedMessage],
  );
  const handleTimerSaved = useCallback(
    (entry) => {
      handleTimeSaved();
      offerUndo(entry, `Saved ${entryName(entry)}`);
    },
    [handleTimeSaved, offerUndo],
  );

  // The person's labels, for the box under a ring and for Lately.
  const labelList = useLabels();
  const knownLabels = labelList.loadState === 'ready' ? labelList.labels : null;

  // Logging from a ring takes two presses: the first opens the box under it,
  // the second saves. What is in the box lives here, with the saving.
  const ringEl = useRef(null);
  const ringBoxId = useId();
  const ringRow = ringLog ? rowsWithId.find((row) => row.goal.id === ringLog.goalId) : null;
  const ringLabel = ringLog ? currentLabel(ringLog.label, knownLabels) : null;
  // A goal counts once a day, so a ring already done today doesn't log it
  // again with nothing new to say: a stray extra press adds no empty double.
  const ringBlocked = Boolean(ringLog) && doneToday(ringLog.goalId) && !ringDraftFilled(ringLog, ringLabel);
  // Which goal the box is open for now, for a save that comes back later.
  const openRingId = useRef(null);
  useEffect(() => {
    openRingId.current = ringLog?.goalId ?? null;
  }, [ringLog]);
  const closeRing = useCallback((refocus = false) => {
    if (refocus) ringEl.current?.focus();
    setRingLog(null);
  }, []);
  const changeRing = useCallback((patch) => setRingLog((draft) => (draft ? { ...draft, ...patch } : draft)), []);

  const confirmRing = async (goal) => {
    if (loggingId !== null || !ringLog || ringLog.goalId !== goal.id || ringBlocked) return;
    setLoggingId(goal.id);
    changeRing({ error: '' });
    try {
      const res = await client.post('/api/behaviors', ringLogRequest(goal, ringLog, ringLabel, todayIso));
      setJustLogged((was) => ({
        entries: loadedEntries.current,
        ids: new Set(was.entries === loadedEntries.current ? was.ids : []).add(goal.id),
      }));
      if (openRingId.current === goal.id) {
        // Saved with Enter in the note: focus goes back to the ring rather
        // than nowhere when the box closes.
        if (document.getElementById(ringBoxId)?.contains(document.activeElement)) ringEl.current?.focus();
        setRingLog(null);
      }
      handleTimeSaved();
      offerUndo(res.data, `Logged ${goal.title} for today`);
    } catch {
      // What was typed stays where it is, with the reason under it. If the
      // box was closed meanwhile, the reason still has to be said somewhere.
      const message = 'Couldn’t log that. Check your connection and try again.';
      if (openRingId.current === goal.id) changeRing({ error: message });
      else showToast({ message, undoable: false });
    } finally {
      setLoggingId(null);
    }
  };

  const tapRing = (row, event) => {
    if (ringDragged.current) {
      ringDragged.current = false;
      return;
    }
    if (loggingId !== null) return;
    if (ringLog?.goalId === row.goal.id) {
      confirmRing(row.goal);
      return;
    }
    setRingLog(ringDraft(row.goal));
    // Focus stays on the ring, so a second press, or Enter, logs it. Some
    // browsers don't focus a button that was clicked.
    event?.currentTarget?.focus?.({ preventScroll: true });
  };
  const ringDragProps = (id) => {
    const { onPointerDown } = goalDrag.handleProps(id);
    return {
      onPointerDown: (e) => {
        ringDragged.current = false;
        onPointerDown(e);
      },
    };
  };

  // Taking an entry back, from Lately: gone at once, no confirm, with an Undo
  // that puts it back with the fields it had. It drops out of the feed
  // straight away and the counts follow on the same reload a log uses.
  const [hiddenIds, setHiddenIds] = useState(() => new Set());
  const unhide = useCallback((id) => {
    setHiddenIds((ids) => {
      const next = new Set(ids);
      next.delete(id);
      return next;
    });
  }, []);
  const restoreEntry = useCallback(
    async (entry) => {
      const res = await client.post('/api/behaviors', restoreRequest(entry));
      handleTimeSaved();
      return res.data;
    },
    [handleTimeSaved],
  );
  const removeEntry = useCallback(
    async (entry, { viaKeyboard = false } = {}) => {
      setHiddenIds((ids) => new Set(ids).add(entry.id));
      try {
        await client.delete(`/api/behaviors/${entry.id}`);
      } catch {
        unhide(entry.id);
        showToast({ message: 'Couldn’t remove that entry. Check your connection and try again.', undoable: false });
        return;
      }
      handleTimeSaved();
      showToast({
        message: `Removed ${entryName(entry)}`,
        focus: viaKeyboard,
        undo: async () => {
          try {
            await restoreEntry(entry);
          } catch {
            showToast({ message: 'Couldn’t put that entry back. Check your connection and try again.', undoable: false });
          }
        },
      });
    },
    [handleTimeSaved, restoreEntry, showToast, unhide],
  );
  // Putting a label on an entry from Lately, or taking it off. The pill
  // changes at once and the request follows; if it fails, that one change is
  // undone and a line says so. A change that was saved stands until the
  // entries have been loaded again, so the pill never blinks back while the
  // reload is on its way; after that the entries carry it themselves.
  const [labelChanges, setLabelChanges] = useState(() => new Map());
  const labelEntry = useCallback(
    async (entry, label) => {
      const change = { label: label ?? null };
      // Only this change is settled or undone below: a later one for the
      // same entry stays as it is.
      const settle = (next) =>
        setLabelChanges((changes) => {
          if (changes.get(entry.id) !== change) return changes;
          const map = new Map(changes);
          if (next) map.set(entry.id, next);
          else map.delete(entry.id);
          return map;
        });
      setLabelChanges((changes) => new Map(changes).set(entry.id, change));
      try {
        await client.put(`/api/behaviors/${entry.id}/label`, { labelId: label?.id ?? null });
        settle({ ...change, until: loadedEntries.current });
        // The calendar and anything else that reads the entries follow.
        reload();
      } catch {
        settle(null);
        showToast({ message: 'Couldn’t change that label. Check your connection and try again.', undoable: false });
      }
    },
    [reload, showToast],
  );
  const feed = useMemo(
    () =>
      recent
        .filter((e) => !hiddenIds.has(e.id))
        .map((e) => {
          const change = labelChanges.get(e.id);
          // A saved change gives way once newer entries than it saw are in.
          const stands = change && (change.until === undefined || change.until === behaviors);
          return stands ? { ...e, label: change.label } : e;
        }),
    [recent, hiddenIds, labelChanges, behaviors],
  );
  // The month calendar keeps its own Undo, in place of the entry, because a
  // toast behind its dialog can't be reached.
  const removeFromCalendar = useCallback(
    async (entry) => {
      await client.delete(`/api/behaviors/${entry.id}`);
      handleTimeSaved();
    },
    [handleTimeSaved],
  );

  // Whether anything was logged last week, which decides whether there is a
  // week to write up and review.
  const lastWeekIso = toIsoDate(addDays(weekStart, -7));
  const thisWeekIso = toIsoDate(weekStart);
  const loggedLastWeek = behaviors.some((b) => b.logDate >= lastWeekIso && b.logDate < thisWeekIso);

  const [starting, setStarting] = useState('');
  const addStarter = async (starter) => {
    setStarting(starter.title);
    try {
      await client.post('/api/goals', {
        title: starter.title,
        category: starter.category,
        targetPerWeek: starter.target,
        frequency: starter.target === 7 ? 'daily' : 'weekly',
      });
      reload();
    } catch {
      showToast({ message: 'Couldn’t add that goal. Check your connection and try again.', undoable: false });
    } finally {
      setStarting('');
    }
  };

  const [calendarDay, setCalendarDay] = useState(null);
  const openCalendar = (iso) => {
    setToast(null);
    setRingLog(null);
    setCalendarDay(iso);
    setModal('calendar');
  };
  const openGoalForm = () => {
    setToast(null);
    setRingLog(null);
    setModal('goal');
  };

  const todayColumn = summary.days.indexOf(todayIso);
  // What is still left, in the words the push reminder uses, the moment the
  // page opens. Nothing once every target is met.
  const reminder = useMemo(
    () => composeReminder(summary.rows, todayColumn, calendarStart),
    [summary.rows, todayColumn, calendarStart],
  );
  const planned = summary.rows.reduce((sum, r) => sum + r.target, 0);
  const achieved = summary.rows.reduce((sum, r) => sum + Math.min(r.done, r.target), 0);
  // A goal planned for particular days owes those days so far; the rest
  // spread their target over the week.
  const pace = weekPace(planned, achieved, todayColumn, summary.rows, calendarStart);
  // The weekday in each column of the week, the week's first day first.
  const dayOrder = isoDayOrder(calendarStart);
  const [shownAchieved, counting] = useCountUp(achieved);
  const perDay = useMemo(() => entriesPerDay(behaviors, summary.days), [behaviors, summary.days]);
  const busiest = bestDay(perDay);
  const maxPerDay = Math.max(1, ...perDay);
  const onTarget = summary.rows.filter((r) => r.done >= r.target).length;

  // The pass's day strip reads the user's own logging, across every goal.
  const dayStates = useMemo(() => {
    const doneDays = new Set(behaviors.filter((b) => b.completed).map((b) => b.logDate));
    const loggedDays = new Set(behaviors.map((b) => b.logDate));
    return weekDays(weekStart).map((date) => {
      const iso = toIsoDate(date);
      if (doneDays.has(iso)) return 'done';
      if (iso > todayIso) return 'ahead';
      if (loggedDays.has(iso) || iso === todayIso) return 'open';
      return 'missed';
    });
  }, [behaviors, weekStart, todayIso]);

  return (
    <AppShell
      title="Today"
      action={
        loadState === 'ready' && goals.length > 0 && !focused ? (
          <>
            <button
              type="button"
              className="app-iconbtn"
              onClick={() => setRearrange((on) => !on)}
              aria-pressed={rearrange}
              aria-label={rearrange ? 'Finish rearranging' : 'Rearrange this page'}
              title={rearrange ? 'Done rearranging' : 'Rearrange this page'}
            >
              <IconRearrange />
            </button>
          </>
        ) : null
      }
    >
      {loadState === 'loading' && (
        <p className="app-status" role="status">
          Loading your week…
        </p>
      )}

      {loadState === 'error' && (
        <div className="app-status" role="alert">
          <span>Couldn&rsquo;t load your week.</span>
          <button type="button" className="app-btn app-btn--quiet" onClick={retry}>
            Try again
          </button>
        </div>
      )}

      {loadState === 'ready' && goals.length === 0 && (
        <section className="onboard app-card" aria-labelledby="dash-onboard-title">
          <h2 className="onboard__title" id="dash-onboard-title">
            Start with one goal.
          </h2>
          <p className="onboard__body">
            Mordi counts what you do against a target you set — two runs a week, or reading every
            night. Nothing here is a streak you have to protect.
          </p>
          <ol className="onboard__steps">
            <li>Add a goal and say how many days a week it should happen.</li>
            <li>Log an entry when you do it. One line is enough.</li>
            <li>Come back to see the week fill in.</li>
          </ol>
          <p className="onboard__body">Start from one of these, or write your own:</p>
          <ul className="onboard__starters" data-tour="starters">
            {STARTERS.map((st) => (
              <li key={st.title}>
                <button
                  type="button"
                  className="onboard__starter"
                  onClick={() => addStarter(st)}
                  disabled={starting !== ''}
                >
                  {starting === st.title ? 'Adding\u2026' : st.title}
                  <small>{st.target === 7 ? 'every day' : `${st.target}\u00d7 a week`}</small>
                </button>
              </li>
            ))}
          </ul>
          <div className="onboard__actions">
            <button type="button" className="app-btn" onClick={openGoalForm}>
              Write your own goal
            </button>
            <button type="button" className="app-btn app-btn--ghost" onClick={() => openLog()}>
              Just log something
            </button>
          </div>
        </section>
      )}

      {loadState === 'ready' && goals.length > 0 && (
        <WeekReviewCard today={today} loggedLastWeek={loggedLastWeek} />
      )}

      {loadState === 'ready' && goals.length > 0 && (
        <div className="dash">
          <div className="dash__col">
            <Block
              id="rings"
              label="Goal rings"
              order={blockOrder.indexOf('rings')}
              rearrange={rearrange}
              drag={blockDrag}
              onNudge={blockOrder.nudge}
            >
              {/* The rail scrolls sideways and clips what hangs out of it, so
                  the box a ring opens is its sibling, placed under that ring. */}
              <div className="rings-wrap">
              <div className="rings" data-tour="rings">
                {rowsWithId.map((row) => {
                  const open = ringRow?.id === row.id;
                  return (
                    <GoalRing
                      key={row.id}
                      row={row}
                      onClick={(e) => tapRing(row, e)}
                      busy={loggingId === row.goal.id}
                      loggedToday={doneToday(row.goal.id)}
                      calendarStart={calendarStart}
                      order={goalOrder.indexOf(row.id)}
                      held={goalDrag.dragId === row.id}
                      over={goalDrag.overId === row.id}
                      dragProps={ringDragProps(row.id)}
                      onNudge={goalOrder.nudge}
                      open={open}
                      blocked={open && ringBlocked}
                      boxId={ringBoxId}
                      buttonRef={open ? ringEl : undefined}
                    />
                  );
                })}
                {/* Always last, whatever the goals are doing. */}
                <button
                  type="button"
                  className="ring-item ring-item--add"
                  style={{ order: 999 }}
                  onClick={openGoalForm}
                >
                  <span className="app-ring ring-item__ring" aria-hidden="true">
                    <span className="app-ring__inner ring-item__inner">+</span>
                  </span>
                  <span className="ring-item__label">Add goal</span>
                </button>
              </div>
              {ringRow && (
                <GoalLogPopover
                  key={ringRow.id}
                  id={ringBoxId}
                  goal={ringRow.goal}
                  anchor={ringEl}
                  draft={ringLog}
                  label={ringLabel}
                  onChange={changeRing}
                  onConfirm={() => confirmRing(ringRow.goal)}
                  onClose={closeRing}
                />
              )}
              </div>
            </Block>

            <Block
              id="week"
              label="This week"
              order={blockOrder.indexOf('week')}
              rearrange={rearrange}
              drag={blockDrag}
              onNudge={blockOrder.nudge}
            >
            <section className="pass" aria-labelledby="dash-pass-title" data-tour="pass">
              <h2 className="app-sr" id="dash-pass-title">
                This week, {formatWeekRange(weekStart)}
              </h2>
              {/* Same card, because it is the same question: what is this week
                  actually like. */}
              {on('clock') && (
                <div className="pass__crown">
                  <WeatherStrip />
                </div>
              )}
              <div className="pass__body">
                <div className="pass__headline">
                  {/* The count against the target, not a percent of the whole
                      week: 8 of 24 on a Thursday is on pace, 33% reads as
                      failure. The count-up is the card's one motion: it runs
                      on arrival, and again the moment something is logged. */}
                  <p className="pass__figure">
                    <span className={'pass__count' + (counting ? ' pass__count--pop' : '')}>
                      {shownAchieved}
                    </span>
                    <small>of {planned}</small>
                  </p>
                  <p className={`pass__pace pass__pace--${pace.state}`}>
                    {paceLabel(pace)}
                    <span className="pass__range">
                      {' '}
                      &middot; {formatWeekRange(weekStart)}
                      {planned > 0 && ` · ${summary.percent}%`}
                    </span>
                  </p>
                  {reminder && (
                    <p className="pass__left">
                      <strong>{reminder.title}</strong>
                      {reminder.items.map((l) => (
                        <span className="pass__left-item" key={l.title}>
                          {l.title}: {l.left} of {l.target} left
                        </span>
                      ))}
                      {reminder.more > 0 && <span className="pass__left-item">and {reminder.more} more</span>}
                    </p>
                  )}
                </div>
                <dl className="pass__fields">
                  <div className="pass__field">
                    <dt>Goals on target</dt>
                    <dd>
                      {onTarget} of {summary.rows.length}
                    </dd>
                  </div>
                  <div className="pass__field">
                    <dt>Best day</dt>
                    <dd>{busiest === null ? '—' : DAY_NAMES[dayOrder[busiest]].slice(0, 3)}</dd>
                  </div>
                </dl>
              </div>

              {/* Each day is its own button, so its state stays in the
                  accessible name instead of being swallowed by a wrapper. */}
              <div className="pass__days">
                {dayStates.map((state, i) => (
                  <button
                    key={i}
                    type="button"
                    className={
                      'day-chip' +
                      (state === 'done' ? ' day-chip--done' : '') +
                      (state === 'missed' ? ' day-chip--missed' : '') +
                      (state === 'ahead' ? ' day-chip--ahead' : '') +
                      (i === todayColumn ? ' day-chip--today' : '')
                    }
                    style={{ '--fill': perDay[i] / maxPerDay, '--i': i }}
                    onClick={() => openCalendar(summary.days[i])}
                    aria-label={
                      `${DAY_NAMES[dayOrder[i]]} ${parseIsoDate(summary.days[i]).getDate()}` +
                      (perDay[i] > 0
                        ? `, ${perDay[i]} ${perDay[i] === 1 ? 'entry' : 'entries'}`
                        : state === 'missed'
                          ? ', nothing logged'
                          : state === 'ahead'
                            ? ', still to come'
                            : ', nothing logged yet') +
                      (i === todayColumn ? ', today' : '') +
                      '. Open the month calendar.'
                    }
                  >
                    <span className="day-chip__bar" aria-hidden="true" />
                    <span className="day-chip__letter" aria-hidden="true">
                      {DAY_LETTERS[dayOrder[i]]}
                    </span>
                    <span className="day-chip__num" aria-hidden="true">
                      {parseIsoDate(summary.days[i]).getDate()}
                    </span>
                    <span className="day-chip__count" aria-hidden="true">
                      {perDay[i] > 0 ? perDay[i] : state === 'missed' ? '–' : ''}
                    </span>
                  </button>
                ))}
              </div>

              {/* One action. Adding a goal is the + ring above and the top bar. */}
              <div className="pass__action">
                <button type="button" className="pass__cta" onClick={() => openLog()} data-tour="log">
                  Log today
                </button>
              </div>
            </section>
            </Block>

            {on('plan') && (
            <Block
              id="plan"
              label="Today’s plan"
              order={blockOrder.indexOf('plan')}
              rearrange={rearrange}
              drag={blockDrag}
              onNudge={blockOrder.nudge}
            >
              <PlanToday today={today} goals={goals} onChanged={handleTimeSaved} onToast={showToast} />
            </Block>
            )}

            {on('activity') && (
            <Block
              id="activity"
              label="Activity"
              order={blockOrder.indexOf('activity')}
              rearrange={rearrange}
              drag={blockDrag}
              onNudge={blockOrder.nudge}
            >
              <ActivityHeatmap today={today} reloadKey={historyKey} onPickDay={openCalendar} />
            </Block>
            )}

            {on('notes') && (
            <Block
              id="notes"
              label="Notes"
              order={blockOrder.indexOf('notes')}
              rearrange={rearrange}
              drag={blockDrag}
              onNudge={blockOrder.nudge}
            >
              <section className="app-panel" aria-labelledby="dash-notes-title">
                <NotesPanel />
              </section>
            </Block>
            )}
          </div>

          <div className="dash__col">
            {/* A card of its own, first in the column: the quickest way to
                put something in Lately sits above everything it feeds. On a
                phone, where the columns stack, it still comes before To do. */}
            {/* Saved exactly as a timed session is: the same reload of Lately
                and the week, and the same Undo. */}
            {on('entry') && <EntryField timerOn={on('timer')} onSaved={handleTimerSaved} />}
            {/* To do, the timer and Lately share one card, read top to bottom
                as the day goes: what is left to do, what is being done now,
                and what is done. */}
            <div className="app-panel side">
              {on('todo') && <TodoList />}
              {on('timer') && <TimeLogger onSaved={handleTimerSaved} />}
              <LatelyFeed
                entries={feed}
                todayIso={todayIso}
                weekCount={summary.entries + todosThisWeek}
                onRemove={removeEntry}
                labels={knownLabels}
                onLabel={labelEntry}
              />
            </div>
          </div>
        </div>
      )}

      {loadState === 'ready' && goals.length > 0 && focused && <AddToPage prefs={modules} />}

      {modal === 'log' && (
        <Modal title={logDay && logDay !== todayIso ? 'Log a day' : 'Log today'} onClose={closeModal}>
          <LogEntryForm
            goals={goals}
            behaviors={behaviors}
            initialGoalId={logGoalId}
            logDate={logDay}
            onSaved={handleLogSaved}
            onCancel={closeModal}
          />
        </Modal>
      )}
      {modal === 'goal' && (
        <Modal title="Add a goal" onClose={closeModal}>
          <GoalForm onSaved={handleSaved} onCancel={closeModal} />
        </Modal>
      )}
      {modal === 'calendar' && (
        <CalendarModal
          goals={goals}
          behaviors={behaviors}
          today={today}
          initialSelected={calendarDay}
          onClose={closeModal}
          onLogDay={(day) => openLog('', day)}
          onRemove={removeFromCalendar}
          onRestore={restoreEntry}
        />
      )}
      <UndoToast
        key={toast?.key}
        toast={toast}
        onUndo={(t) => t.undo?.()}
        onDone={clearToast}
      />
      {tourSteps && (
        <Tour
          key={goals.length === 0 ? 'start' : 'loop'}
          steps={tourSteps}
          onDone={goals.length === 0 ? afterStart : endTour}
          onSkip={endTour}
        />
      )}
      </AppShell>
  );
}
