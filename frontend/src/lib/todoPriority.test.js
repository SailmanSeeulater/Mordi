import { describe, it, expect } from 'vitest';
import { priorityBody, priorityLabel, priorityOf, priorityRank, PRIORITIES, sortTodos } from './todoPriority';

const todo = (id, priority, done = false, createdAt = `2026-12-01T09:0${id}:00`) => ({
  id,
  text: `To-do ${id}`,
  done,
  createdAt,
  priority,
});

describe('todoPriority', () => {
  it('lists the four tags lowest first, each with its label', () => {
    expect(PRIORITIES).toEqual(['low', 'mid', 'high', 'now']);
    expect(PRIORITIES.map(priorityLabel)).toEqual(['Low', 'Mid', 'High', 'Now']);
    expect(priorityLabel(null)).toBe('None');
  });

  it('ranks Now first and no tag last', () => {
    expect(['now', 'high', 'mid', 'low', null].map(priorityRank)).toEqual([0, 1, 2, 3, 4]);
    expect(priorityRank(undefined)).toBe(4);
  });

  it('reads a to-do from before tags, or with one it does not know, as having none', () => {
    expect(priorityOf({ id: 1, text: 'Old', done: false })).toBeNull();
    expect(priorityOf(todo(1, null))).toBeNull();
    expect(priorityOf(todo(1, 'urgent'))).toBeNull();
    expect(priorityOf(todo(1, 'high'))).toBe('high');
  });

  it('sends "none" to clear the tag, since null would leave it alone', () => {
    expect(priorityBody('now')).toEqual({ priority: 'now' });
    expect(priorityBody(null)).toEqual({ priority: 'none' });
  });

  it('sorts open before done, then Now, High, Mid, Low, untagged, then oldest first', () => {
    const list = [
      todo(1, null),
      todo(2, 'low'),
      todo(3, 'high'),
      todo(4, 'now', true),
      todo(5, 'mid'),
      todo(6, 'now'),
      todo(7, 'high'),
      todo(8, null, true),
      todo(9, undefined),
    ];

    expect(sortTodos(list).map((t) => t.id)).toEqual([6, 3, 7, 5, 2, 1, 9, 4, 8]);
    // A copy: the list it was given is left as it was.
    expect(list[0].id).toBe(1);
  });

  it('keeps the order they were added in among to-dos with the same tag', () => {
    const later = todo(1, 'mid', false, '2026-12-01T10:00:00');
    const earlier = todo(2, 'mid', false, '2026-12-01T08:00:00');
    expect(sortTodos([later, earlier]).map((t) => t.id)).toEqual([2, 1]);
  });
});
