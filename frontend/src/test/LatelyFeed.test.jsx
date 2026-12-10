import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import LatelyFeed from '../components/LatelyFeed';

vi.mock('../api/client', () => ({
  default: { get: vi.fn(() => Promise.resolve({ data: [] })), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

const TODAY_ISO = '2026-12-10';
const work = { id: 12, name: 'Work', color: 'blue' };
const health = { id: 3, name: 'Health', color: 'green' };

const entry = (id, note, extra = {}) => ({ id, note, logDate: TODAY_ISO, loggedAt: `2026-12-10T0${id}:00:00Z`, completed: true, ...extra });
const todo = (id, note, extra = {}) => ({ kind: 'todo', id: `todo-${id}`, note, logDate: TODAY_ISO, loggedAt: '2026-12-10T08:30:00Z', ...extra });

const row = (text) => screen.getByText(text).closest('li');
const show = (entries, props = {}) => render(<LatelyFeed entries={entries} todayIso={TODAY_ISO} weekCount={entries.length} {...props} />);

describe('LatelyFeed labels', () => {
  it('shows a pill beside the words of a labelled entry and a labelled to-do, and nothing on the rest', () => {
    show([entry(1, 'Sent the invoice', { label: work }), entry(2, 'Lunch'), todo(7, 'Renew library card', { label: health })]);

    expect(within(row('Sent the invoice')).getByText('Work')).toHaveClass('label-pill');
    expect(row('Sent the invoice').querySelector('.lately__top .label-pill')).not.toBeNull();
    expect(within(row('Renew library card')).getByText('Health')).toHaveClass('label-pill');
    expect(row('Lunch').querySelector('.label-pill')).toBeNull();
    // A screen reader hears what the word beside the entry is.
    expect(within(row('Sent the invoice')).getByText('Label:')).toHaveClass('app-sr');
  });

  it('draws each label in its own colour, never the priority tag’s accent', () => {
    show([entry(1, 'Sent the invoice', { label: work }), todo(7, 'Renew library card', { label: health })]);
    expect(within(row('Sent the invoice')).getByText('Work').style.getPropertyValue('--label')).toBe('#4A7FD6');
    expect(within(row('Renew library card')).getByText('Health').style.getPropertyValue('--label')).toBe('#4E9F6B');
  });

  it('is read-only where the page gives no way to change labels', () => {
    show([entry(1, 'Sent the invoice', { label: work }), entry(2, 'Lunch')]);
    expect(screen.queryByRole('button', { name: /^Label for/ })).not.toBeInTheDocument();
  });

  it('makes the pill the way to change an entry’s label, and offers a tag on an entry without one', () => {
    show([entry(1, 'Sent the invoice', { label: work }), entry(2, 'Lunch'), todo(7, 'Renew library card', { label: health })], {
      onLabel: () => {},
      onRemove: () => {},
    });

    expect(within(row('Sent the invoice')).getByRole('button', { name: 'Label for Sent the invoice: Work' })).toHaveTextContent('Work');
    // The tag sits with Remove, at the end of the entry's foot.
    const tag = within(row('Lunch')).getByRole('button', { name: 'Label for Lunch: None' });
    expect(tag).toHaveAttribute('title', 'Add a label');
    expect(tag.nextElementSibling).toBe(within(row('Lunch')).getByRole('button', { name: 'Remove Lunch' }));
    // A finished to-do's label is changed on the to-do, not here.
    expect(within(row('Renew library card')).queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows labels as they read now once the list is in hand, and drops a deleted one', () => {
    show(
      [entry(1, 'Sent the invoice', { label: work }), entry(2, 'Ran', { label: health })],
      { labels: [{ id: 12, name: 'Job', color: 'red' }] },
    );
    expect(within(row('Sent the invoice')).getByText('Job').style.getPropertyValue('--label')).toBe('#D9534F');
    expect(row('Ran').querySelector('.label-pill')).toBeNull();
  });
});
