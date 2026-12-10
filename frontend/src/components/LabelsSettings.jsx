import { useEffect, useRef, useState } from 'react';
import useLabels from '../hooks/useLabels';
import { MAX_LABELS, labelError } from '../lib/labels';
import { LabelFields } from './LabelPicker';
import LabelPill from './LabelPill';
import Modal from './Modal';

/**
 * Settings: the person's labels, each shown as the pill it is everywhere
 * else, with Edit (its name and colour, in place) and Delete, and a place to
 * make a new one.
 *
 * Deleting asks first, and says what happens to what carried it: entries
 * and to-dos keep their words and lose the label. A change made here shows
 * at once on whatever is on screen, since every picker and pill on the page
 * reads the same list.
 */
export default function LabelsSettings() {
  const { labels, loadState, retry, create, update, remove } = useLabels();
  // The id of the label whose name and colour are open for editing.
  const [editing, setEditing] = useState(null);
  const [adding, setAdding] = useState(false);
  const [confirming, setConfirming] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const list = useRef(null);
  const addButton = useRef(null);
  // Where focus goes once a form closes: the button that opened it.
  const [focusAfter, setFocusAfter] = useState(null);

  useEffect(() => {
    if (focusAfter === null) return;
    if (focusAfter === 'add') addButton.current?.focus();
    else list.current?.querySelector(`[data-edit-label="${focusAfter}"]`)?.focus();
    // Only once: the next render must not pull focus back here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFocusAfter(null);
  }, [focusAfter]);

  const closeEdit = (id) => {
    setEditing(null);
    setFocusAfter(id);
  };
  const closeAdd = () => {
    setAdding(false);
    setFocusAfter('add');
  };

  const erase = async (label) => {
    setBusy(true);
    setError('');
    try {
      await remove(label.id);
      setConfirming(null);
    } catch (err) {
      setConfirming(null);
      setError(labelError(err, `Couldn’t delete “${label.name}”. Check your connection and try again.`));
    } finally {
      setBusy(false);
    }
  };

  const ready = loadState === 'ready';
  const full = labels.length >= MAX_LABELS;

  return (
    <section className="app-panel" aria-labelledby="set-labels">
      <div className="app-panel__head">
        <h2 className="app-panel__title" id="set-labels">
          Labels
        </h2>
        <div className="app-panel__spacer" />
        {ready && labels.length > 0 && (
          <span className="app-panel__meta">
            {labels.length} of {MAX_LABELS}
          </span>
        )}
      </div>
      <p className="settings__note">
        A name and a colour of your own, like Work or Health, to put on entries and to-dos. Each
        one carries a single label, or none. Only you see them.
      </p>

      {loadState === 'loading' && labels.length === 0 && <p className="app-empty">Loading your labels…</p>}

      {loadState === 'error' && labels.length === 0 && (
        <div className="app-empty">
          <p>Couldn&rsquo;t load your labels.</p>
          <button type="button" className="app-btn app-btn--quiet app-btn--sm" onClick={retry}>
            Try again
          </button>
        </div>
      )}

      {labels.length > 0 && (
        <ul className="settings__labels" ref={list} aria-labelledby="set-labels">
          {labels.map((label) => (
            <li key={label.id} className="settings__label-row">
              {editing === label.id ? (
                <div className="settings__label-form">
                  <LabelFields
                    initial={label}
                    labels={labels}
                    saveLabel="Save"
                    onSave={async (fields) => {
                      await update(label.id, fields);
                      closeEdit(label.id);
                    }}
                    onCancel={() => closeEdit(label.id)}
                    onEscape={() => closeEdit(label.id)}
                  />
                </div>
              ) : (
                <>
                  <span className="settings__label-pill">
                    <LabelPill label={label} />
                  </span>
                  <button
                    type="button"
                    className="app-linkbtn"
                    data-edit-label={label.id}
                    onClick={() => {
                      setAdding(false);
                      setEditing(label.id);
                    }}
                    aria-label={`Edit ${label.name}`}
                    title="Rename it or change its colour"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="app-linkbtn settings__label-delete"
                    onClick={() => setConfirming(label)}
                    aria-label={`Delete ${label.name}`}
                  >
                    Delete
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      {ready && labels.length === 0 && !adding && (
        <p className="settings__status">No labels yet. Make your first.</p>
      )}

      {error && (
        <p className="settings__status settings__status--error" role="alert">
          {error}
        </p>
      )}

      {ready && adding && (
        <div className="settings__label-form settings__label-form--new">
          <LabelFields
            labels={labels}
            saveLabel="Create"
            onSave={async (fields) => {
              await create(fields);
              closeAdd();
            }}
            onCancel={closeAdd}
            onEscape={closeAdd}
          />
        </div>
      )}

      {ready && !adding && (
        <div className="settings__actions">
          <button
            type="button"
            ref={addButton}
            className="app-btn app-btn--quiet app-btn--sm"
            onClick={() => {
              setEditing(null);
              setError('');
              setAdding(true);
            }}
            disabled={full}
            aria-describedby={full ? 'set-labels-full' : undefined}
          >
            New label
          </button>
        </div>
      )}
      {ready && full && (
        <p className="settings__status" id="set-labels-full">
          That&rsquo;s {MAX_LABELS} labels, the most you can have. Delete one to add another.
        </p>
      )}

      {confirming && (
        <Modal title="Delete label" onClose={() => setConfirming(null)}>
          <p className="settings__confirm">
            Delete &ldquo;{confirming.name}&rdquo;?
            <span>
              Entries and to-dos that carry it keep their text and lose the label. This can&rsquo;t be
              undone.
            </span>
          </p>
          <div className="app-form">
            <div className="app-form__actions">
              <button type="button" className="app-btn app-btn--ghost" onClick={() => setConfirming(null)}>
                Keep it
              </button>
              <button
                type="button"
                className="app-btn app-btn--danger"
                onClick={() => erase(confirming)}
                disabled={busy}
              >
                {busy ? 'Deleting…' : 'Delete label'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
