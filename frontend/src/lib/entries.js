/**
 * Small, pure helpers around single entries: whether a goal is already done
 * for a day, what an entry is called in a toast, what to send to put a
 * removed entry back, and what a goal's ring logs.
 */

/**
 * Whether `goalId` already has a completed entry on `iso`. A goal counts one
 * day per day however many entries it gets, so this is the question to ask
 * before logging it done again.
 */
export function doneOnDay(behaviors, goalId, iso) {
  if (goalId === '' || goalId == null) return false;
  const id = String(goalId);
  return behaviors.some((b) => b.completed && b.logDate === iso && b.goal && String(b.goal.id) === id);
}

/** What an entry is called in a toast: its goal, or its own words. */
export function entryName(entry) {
  return entry.goal?.title || entry.note || 'that entry';
}

/**
 * The body that re-creates a removed entry with the fields it had: the Undo
 * after Remove. The server gives it a new id; everything the person wrote,
 * the label it carried and the moment it was logged come back as they were.
 */
export function restoreRequest(entry) {
  return {
    goalId: entry.goal?.id ?? null,
    note: entry.note ?? '',
    completed: Boolean(entry.completed),
    mood: entry.mood ?? null,
    logDate: entry.logDate,
    latitude: entry.latitude ?? null,
    longitude: entry.longitude ?? null,
    placeName: entry.placeName ?? null,
    durationSeconds: entry.durationSeconds ?? null,
    loggedAt: entry.loggedAt ?? null,
    // The label it carried goes back on with it.
    labelId: entry.label?.id ?? null,
  };
}

/**
 * What the box under a goal's ring starts with: nothing written, no mood, and
 * the goal's usual place if it has one. `usual` keeps that starting place, so
 * it can be told from one the person attached themselves.
 */
export function ringDraft(goal) {
  const usual = goal.placeName ? { placeName: goal.placeName } : null;
  return { goalId: goal.id, note: '', mood: null, place: usual, usual, label: null, error: '' };
}

/**
 * Whether the person has put anything in the box: a note, a mood, a label
 * (`label` is the picked one as the list has it now), or a place of their
 * own. The goal's usual place doesn't count, since it was there already.
 */
export function ringDraftFilled(draft, label) {
  return (
    draft.note.trim() !== '' ||
    draft.mood != null ||
    label != null ||
    (draft.place != null && draft.place !== draft.usual)
  );
}

/**
 * The body a goal's ring logs for `iso`: done, named after the goal unless a
 * note was written, and with no mood unless one was picked.
 */
export function ringLogRequest(goal, draft, label, iso) {
  return {
    goalId: goal.id,
    note: draft.note.trim() || goal.title,
    completed: true,
    mood: draft.mood ?? null,
    logDate: iso,
    latitude: draft.place?.latitude ?? null,
    longitude: draft.place?.longitude ?? null,
    placeName: draft.place?.placeName || null,
    labelId: label?.id ?? null,
  };
}
