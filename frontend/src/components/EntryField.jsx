import { useRef, useState } from 'react';
import client from '../api/client';
import useEntryPrompt from '../hooks/useEntryPrompt';
import useLabels from '../hooks/useLabels';
import { useTimerStart } from '../hooks/useTimer';
import { currentLabel } from '../lib/labels';
import { toIsoDate } from '../pages/dashboardData';
import { LabelButton } from './LabelPicker';
import './entry.css';

/** As long as an entry's note can be: BehaviorService.MAX_NOTE. */
export const MAX_ENTRY_NOTE = 255;

const IconTimer = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <circle cx="12" cy="13.5" r="7.5" />
    <path d="M12 9.5v4l2.5 1.5M9.5 2.5h5" />
  </svg>
);

/**
 * Write down what you just did, right now: one line and Enter. No goal, no
 * form, no choices. It is saved as an ordinary entry for today, done, with
 * no goal, exactly as the timer saves a session, so it shows in Lately and
 * History like anything else logged.
 *
 * The field clears the moment Enter is pressed and keeps focus, so a second
 * line can follow while the first saves; if the save fails, the words come
 * back. Enter on an empty field does nothing. There is no Add button: the
 * field is the whole of it, and `enterKeyHint` gives a phone's keyboard its
 * own.
 *
 * Two quiet buttons sit at the start of the row. The tag picks a label for
 * the next entry (it shows as that label's pill once picked, and is cleared
 * once the entry is saved). The stopwatch, there only while the Timer is on
 * the page and nothing is on its clock, starts the timer named with what is
 * typed instead of saving it now; the label goes with it, onto the entry the
 * timer saves.
 *
 * `onSaved` is given the saved entry, so the page can reload and offer Undo.
 */
export default function EntryField({ timerOn = false, onSaved }) {
  const prompt = useEntryPrompt();
  const { labels, loadState } = useLabels();
  const timer = useTimerStart();
  const [draft, setDraft] = useState('');
  // The label picked for the next entry, or null.
  const [picked, setPicked] = useState(null);
  const [error, setError] = useState('');
  const input = useRef(null);

  // As the list has it now: renamed in Settings since, or deleted.
  const label = currentLabel(picked, loadState === 'ready' ? labels : null);
  const typed = draft.trim() !== '';

  const submit = async (e) => {
    e.preventDefault();
    const note = draft.trim();
    if (!note) return;
    const sent = label;
    // Clear straight away, so the next line can be typed while this saves.
    setDraft('');
    setPicked(null);
    setError('');
    try {
      const res = await client.post('/api/behaviors', {
        goalId: null,
        note,
        mood: null,
        completed: true,
        // The person's own day, read as it is sent.
        logDate: toIsoDate(new Date()),
        labelId: sent?.id ?? null,
      });
      onSaved?.(res.data ?? {});
    } catch {
      // The words come back, unless something else has been typed since.
      setDraft((now) => (now === '' ? note : now));
      setPicked((now) => now ?? sent);
      setError('Couldn’t save that. Check your connection and try again.');
    }
  };

  const timeIt = () => {
    const name = draft.trim();
    if (!name) return;
    timer.start(name, label?.id ?? null);
    setDraft('');
    setPicked(null);
    setError('');
    input.current?.focus();
  };

  return (
    <section className="app-panel entry" aria-labelledby="dash-entry-title">
      <div className="app-panel__head">
        <h2 className="app-panel__title" id="dash-entry-title">
          Entry
        </h2>
      </div>

      <form className="entry__row" onSubmit={submit}>
        {timerOn && timer.idle && (
          <button
            type="button"
            className="entry__quiet"
            onClick={timeIt}
            disabled={!typed}
            aria-label="Time this"
            title={typed ? 'Time this: start the timer with what you typed' : 'Time this: type what you’re starting first'}
          >
            <IconTimer />
          </button>
        )}
        <LabelButton
          label={label}
          onPick={(next) => {
            setPicked(next);
            // A label is picked on the way to writing the line, so the
            // cursor goes to the words, not back to the button.
            input.current?.focus();
          }}
          what="the next entry"
          className="entry__label"
          align="start"
        />
        <label className="app-sr" htmlFor="entry-new">
          What did you just do?
        </label>
        <input
          id="entry-new"
          ref={input}
          className="entry__input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={prompt}
          maxLength={MAX_ENTRY_NOTE}
          autoComplete="off"
          enterKeyHint="done"
        />
      </form>

      {error && (
        <p className="app-form__error entry__error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
