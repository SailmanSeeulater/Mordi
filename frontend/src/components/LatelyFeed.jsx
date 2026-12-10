import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { groupByDay } from '../lib/feed';
import { describeDuration, formatDuration } from '../lib/timer';
import { parseIsoDate } from '../pages/dashboardData';
import { currentLabel } from '../lib/labels';
import LabelPill from './LabelPill';
import { LabelButton } from './LabelPicker';
import './lately.css';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const MOOD_TONE = { great: 'up', good: 'up', neutral: 'flat', bad: 'down', terrible: 'down' };
const capitalize = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

/** The time of day an entry was logged, in the reader's own zone, if known. */
function loggedTime(entry) {
  if (!entry.loggedAt) return null;
  const d = new Date(entry.loggedAt);
  return Number.isNaN(d.getTime()) ? null : clock.format(d);
}

/** Pixels per second. Slow enough to read a line as it passes. */
const SPEED = 24;

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function dayLabel(iso, todayIso) {
  if (iso === todayIso) return 'Today';
  const date = parseIsoDate(iso);
  return `${WEEKDAYS[date.getDay()]}, ${MONTHS[date.getMonth()]} ${date.getDate()}`;
}

const pin = (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0116 0z" />
    <circle cx="12" cy="10" r="2.6" />
  </svg>
);

const tick = (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

/** A finished to-do: what it was, its label if it has one, and when it was ticked off. */
function TodoItem({ item, labels }) {
  const time = loggedTime(item);
  const label = currentLabel(item.label, labels);
  return (
    <li className="lately__entry lately__entry--todo">
      <div className="lately__top">
        <span className="lately__tick">{tick}</span>
        <p className="lately__note">{item.note}</p>
        {label && <LabelPill label={label} className="lately__label" />}
      </div>
      <div className="lately__foot">
        {time && (
          <time className="lately__time" dateTime={item.loggedAt}>
            {time}
          </time>
        )}
        <span className="lately__goal">To-do done</span>
      </div>
    </li>
  );
}

/**
 * An entry's Remove: shows on hover, or when the entry is tapped or tabbed
 * to, the way a Together message's Delete does. `e.detail` is 0 for a click
 * made from the keyboard, which tells the toast to take focus.
 */
function RemoveButton({ entry, onRemove }) {
  return (
    <button
      type="button"
      className="lately__remove app-linkbtn"
      onClick={(e) => onRemove(entry, { viaKeyboard: e.detail === 0 })}
      aria-label={`Remove ${entry.note || 'this entry'}`}
    >
      Remove
    </button>
  );
}

/**
 * One entry. Its label shows as a pill beside its words. Where the page can
 * change labels (`onLabel`), the pill is a button that opens the picker, and
 * an entry without one has a small tag beside Remove that does the same,
 * shown as Remove is: on hover, or when the entry is tapped or tabbed to.
 *
 * Every entry here is the person's own. Other people's entries on a shared
 * goal never reach this feed, so there is nobody else's label to show or set.
 */
function Entry({ entry, labels, onRemove, onLabel }) {
  const label = currentLabel(entry.label, labels);
  const what = entry.note || 'this entry';
  return (
    // tabIndex -1: a tap focuses the entry, which is what shows its
    // Remove on a touch screen; it stays out of the Tab order.
    <li className="lately__entry" tabIndex={onRemove || onLabel ? -1 : undefined}>
      <div className="lately__top">
        <p className="lately__note">{entry.note}</p>
        {label &&
          (onLabel ? (
            <LabelButton
              label={label}
              onPick={(next) => onLabel(entry, next)}
              what={what}
              className="lately__label lately__label--btn"
            />
          ) : (
            <LabelPill label={label} className="lately__label" />
          ))}
        {entry.durationSeconds != null && (
          <span className="lately__duration">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
              <circle cx="12" cy="12" r="8.5" />
              <path d="M12 7.5V12l3 2" />
            </svg>
            <span aria-hidden="true">{formatDuration(entry.durationSeconds)}</span>
            <span className="app-sr">{describeDuration(entry.durationSeconds)}</span>
          </span>
        )}
        {entry.mood && (
          <span className={`mood mood--${MOOD_TONE[entry.mood] ?? 'flat'}`}>
            {capitalize(entry.mood)}
          </span>
        )}
      </div>
      {(entry.goal || entry.placeName || loggedTime(entry) || onRemove || (onLabel && !label)) && (
        <div className="lately__foot">
          {loggedTime(entry) && (
            <time className="lately__time" dateTime={entry.loggedAt}>
              {loggedTime(entry)}
            </time>
          )}
          {entry.goal && <span className="lately__goal">{entry.goal.title}</span>}
          {entry.placeName && (
            <span className="lately__place">
              {pin}
              <span className="app-trunc">{entry.placeName}</span>
            </span>
          )}
          {(onRemove || (onLabel && !label)) && (
            <span className="lately__actions">
              {onLabel && !label && (
                <LabelButton
                  label={null}
                  onPick={(next) => onLabel(entry, next)}
                  what={what}
                  className="lately__tag"
                />
              )}
              {onRemove && <RemoveButton entry={entry} onRemove={onRemove} />}
            </span>
          )}
        </div>
      )}
    </li>
  );
}

function Groups({ groups, todayIso, labels, onRemove, onLabel }) {
  return groups.map((group) => (
    <li className="lately__day" key={group.iso}>
      <p className="lately__date">{dayLabel(group.iso, todayIso)}</p>
      <ul className="lately__entries">
        {group.entries.map((entry) =>
          entry.kind === 'todo' ? (
            <TodoItem item={entry} labels={labels} key={entry.id} />
          ) : (
            <Entry entry={entry} labels={labels} onRemove={onRemove} onLabel={onLabel} key={entry.id} />
          ),
        )}
      </ul>
    </li>
  ));
}

/**
 * The entry feed, as a fixed-height window that drifts upward on its own when
 * there is more than fits — the same moving list the landing page shows off.
 *
 * Motion is driven by a transform while it plays, so it moves smoothly at
 * sub-pixel speeds. Stopping it hands the same position to the element's own
 * scroll, so a paused feed is an ordinary list that a wheel, a finger or the
 * keyboard scroll normally, from exactly where it stopped. Starting it again
 * picks up from wherever it was left.
 *
 * Stops on a click or tap anywhere in it, when the pointer grabs it with a
 * wheel or a touch, or from the pause button, which keyboard and screen reader
 * users need because moving content has to be stoppable without a pointer.
 * Under prefers-reduced-motion it never moves at all.
 *
 * The groups are rendered twice so the loop has no seam; the second copy is
 * hidden from assistive technology and cannot take focus.
 *
 * `labels` is the person's labels once loaded (null until then, when each
 * item shows the copy of its label it arrived with); `onLabel(entry, label)`
 * lets an entry's label be set or changed from here.
 */
export default function LatelyFeed({ entries, todayIso, weekCount, onRemove, labels = null, onLabel }) {
  const groups = useMemo(() => groupByDay(entries), [entries]);

  const viewportRef = useRef(null);
  const trackRef = useRef(null);
  const firstRef = useRef(null);
  const secondRef = useRef(null);
  const offset = useRef(0);
  // The length of one loop: from the top of the first copy to the top of the
  // second. Measured when the boxes change size, never inside the drift's
  // frame loop, so playing does no layout reads.
  const loop = useRef(0);

  const [overflowing, setOverflowing] = useState(false);
  const [paused, setPaused] = useState(false);
  const [reduced] = useState(reducedMotion);
  const [visible, setVisible] = useState(true);

  const playing = overflowing && !paused && !reduced && visible;

  // Whether one copy of the list is taller than the window, and how long one
  // loop is. Measured before paint, and again whenever either box changes size.
  useLayoutEffect(() => {
    const measure = () => {
      const viewport = viewportRef.current;
      const first = firstRef.current;
      if (!viewport || !first) return;
      setOverflowing(first.offsetHeight > viewport.clientHeight + 4);
      loop.current = (secondRef.current?.offsetTop ?? 0) - first.offsetTop;
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    if (viewportRef.current) observer.observe(viewportRef.current);
    if (firstRef.current) observer.observe(firstRef.current);
    return () => observer.disconnect();
  }, [groups]);

  // No work at all while the feed is off screen.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || !viewportRef.current) return undefined;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(viewportRef.current);
    return () => observer.disconnect();
  }, []);

  // The drift. The distance of one loop is the gap from the top of the first
  // copy to the top of the second, so wrapping lands on an identical frame.
  useEffect(() => {
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!playing || !viewport || !track) return undefined;

    // Take over from wherever the list was scrolled to by hand. The second
    // copy has only just been rendered, so the loop is measured here once;
    // the observer above keeps it current from then on.
    offset.current = viewport.scrollTop;
    viewport.scrollTop = 0;
    loop.current = (secondRef.current?.offsetTop ?? 0) - (firstRef.current?.offsetTop ?? 0);

    let frame;
    let last = performance.now();
    const step = (now) => {
      const length = loop.current;
      // Capped, so returning to a background tab does not jump the list.
      const dt = Math.min(now - last, 64);
      last = now;
      offset.current += (SPEED * dt) / 1000;
      if (length > 0 && offset.current >= length) offset.current -= length;
      track.style.transform = `translate3d(0, ${-offset.current}px, 0)`;
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);

    return () => {
      cancelAnimationFrame(frame);
      // Hand the position back to the native scroll, so stopping is seamless.
      track.style.transform = '';
      viewport.scrollTop = Math.round(offset.current);
    };
  }, [playing]);

  const pause = useCallback(() => setPaused(true), []);
  const toggle = useCallback(() => setPaused((p) => !p), []);
  // A click on an entry only ever stops the drift: it is a reach for that
  // entry or its Remove, and starting the list again under it would carry
  // it away. A click anywhere else in the window toggles, as before.
  const clickFeed = useCallback(
    (e) => (e.target.closest?.('.lately__entry') ? pause() : toggle()),
    [pause, toggle],
  );

  // Keyboard focus stops the drift, so someone tabbing in can read and scroll,
  // and a Remove tabbed to stays where it is. Pointer focus must not: a click
  // focuses first and then clicks, so pausing here would be undone by the
  // click's own toggle a moment later.
  const pauseOnKeyboardFocus = useCallback((e) => {
    if (e.target.matches?.(':focus-visible')) setPaused(true);
  }, []);

  const empty = groups.length === 0;

  return (
    <section className="lately" aria-labelledby="dash-feed-title">
      <div className="app-panel__head">
        <h2 className="app-panel__title" id="dash-feed-title">
          Lately
        </h2>
        <div className="app-panel__spacer" />
        <span className="app-panel__meta">{weekCount} this week</span>
        {overflowing && !reduced && (
          <button
            type="button"
            className="app-iconbtn app-iconbtn--sm"
            onClick={toggle}
            aria-pressed={paused}
            aria-label={paused ? 'Resume scrolling the feed' : 'Pause scrolling the feed'}
            title={paused ? 'Resume' : 'Pause'}
          >
            {paused ? (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
                <path d="M8 5.5v13l11-6.5z" />
              </svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
                <rect x="6.5" y="5" width="4" height="14" rx="1" />
                <rect x="13.5" y="5" width="4" height="14" rx="1" />
              </svg>
            )}
          </button>
        )}
      </div>

      {empty ? (
        <p className="app-empty">Nothing logged yet. Your entries show up here.</p>
      ) : (
        <div
          ref={viewportRef}
          className={
            'lately__viewport' +
            (overflowing ? ' lately__viewport--overflow' : '') +
            (playing ? ' lately__viewport--playing' : '')
          }
          // A scrolling region has to be reachable from the keyboard.
          tabIndex={overflowing ? 0 : undefined}
          role={overflowing ? 'region' : undefined}
          aria-label={overflowing ? 'Recent entries' : undefined}
          onClick={overflowing && !reduced ? clickFeed : undefined}
          onWheel={playing ? pause : undefined}
          onTouchStart={playing ? pause : undefined}
          onFocus={playing ? pauseOnKeyboardFocus : undefined}
        >
          <div ref={trackRef} className="lately__track">
            <ul ref={firstRef} className="lately__copy">
              <Groups groups={groups} todayIso={todayIso} labels={labels} onRemove={onRemove} onLabel={onLabel} />
            </ul>
            {overflowing && !reduced && (
              <ul ref={secondRef} className="lately__copy" aria-hidden="true" inert>
                {/* The same rows, Remove included, so both copies are the same
                    height and the loop stays seamless. Inert, so never used. */}
                <Groups groups={groups} todayIso={todayIso} labels={labels} onRemove={onRemove} onLabel={onLabel} />
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
