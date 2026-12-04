/**
 * A to-do's priority tag: low, mid, high or now, or none at all. The list
 * puts Now first, then High, Mid and Low, then the untagged. The server
 * sends the list in that order; sorting here too keeps it right while a
 * change is still being saved.
 */

/** As the menu lists them, lowest first. The values are the API's own. */
export const PRIORITIES = ['low', 'mid', 'high', 'now'];

const LABELS = { low: 'Low', mid: 'Mid', high: 'High', now: 'Now' };

/** What the API takes to clear the tag: null there means "leave it alone". */
export const NO_PRIORITY = 'none';

/** The to-do's tag, or null when it has none (or one this app doesn't know). */
export function priorityOf(todo) {
  return PRIORITIES.includes(todo?.priority) ? todo.priority : null;
}

/** "High" for "high"; "None" for no tag. */
export function priorityLabel(priority) {
  return LABELS[priority] ?? 'None';
}

/** Where a tag sorts: 0 for Now down to 3 for Low, 4 for none. */
export function priorityRank(priority) {
  const at = PRIORITIES.indexOf(priority);
  return at === -1 ? PRIORITIES.length : PRIORITIES.length - 1 - at;
}

/** The body that sets the tag, or clears it for null. */
export function priorityBody(priority) {
  return { priority: priority ?? NO_PRIORITY };
}

/**
 * Open items first; among them Now, High, Mid, Low, then the untagged; then
 * in the order they were added. The same order as the API.
 */
export function sortTodos(todos) {
  return [...todos].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    const byPriority = priorityRank(priorityOf(a)) - priorityRank(priorityOf(b));
    if (byPriority) return byPriority;
    const byTime = String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? ''));
    return byTime || String(a.id).localeCompare(String(b.id));
  });
}
