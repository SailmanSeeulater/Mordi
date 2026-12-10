import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import EntryField from '../components/EntryField';
import { resetLabelsCache } from '../hooks/useLabels';
import { ENTRY_PROMPTS, entryPrompt } from '../lib/entryPrompts';
import { toIsoDate } from '../pages/dashboardData';
import client from '../api/client';

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

const work = { id: 12, name: 'Work', color: 'blue' };
const health = { id: 3, name: 'Health', color: 'green' };

const field = () => screen.getByRole('textbox', { name: 'What did you just do?' });
const labelButton = () => screen.getByRole('button', { name: /^Label for the next entry/ });
const timeThis = () => screen.queryByRole('button', { name: 'Time this' });
const session = () => JSON.parse(localStorage.getItem('mordi-timer'));

describe('EntryField', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    resetLabelsCache();
    client.get.mockResolvedValue({ data: [work, health] });
    client.post.mockImplementation((url, body) => Promise.resolve({ data: { id: 41, ...body, label: null } }));
  });

  it('is a card titled Entry with one field and no Add button', () => {
    render(<EntryField />);
    expect(screen.getByRole('heading', { level: 2, name: 'Entry' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Entry' })).toBeInTheDocument();
    expect(field()).toHaveAttribute('maxlength', '255');
    expect(screen.queryByRole('button', { name: /add/i })).not.toBeInTheDocument();
  });

  it('saves the line on Enter as a done entry for today with no goal, clears, and keeps focus', async () => {
    const onSaved = vi.fn();
    render(<EntryField onSaved={onSaved} />);

    await userEvent.type(field(), '  Called the dentist  {Enter}');

    expect(client.post).toHaveBeenCalledTimes(1);
    expect(client.post).toHaveBeenCalledWith('/api/behaviors', {
      goalId: null,
      note: 'Called the dentist',
      mood: null,
      completed: true,
      logDate: toIsoDate(new Date()),
      labelId: null,
    });
    expect(field()).toHaveValue('');
    expect(field()).toHaveFocus();
    // The saved entry goes to the page, which reloads and offers Undo.
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 41, note: 'Called the dentist' })));
  });

  it('does nothing on Enter with nothing typed, or only spaces', async () => {
    const onSaved = vi.fn();
    render(<EntryField onSaved={onSaved} />);
    await userEvent.type(field(), '{Enter}');
    await userEvent.type(field(), '   {Enter}');
    expect(client.post).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('takes a second line while the first is still saving', async () => {
    const answers = [];
    client.post.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    render(<EntryField />);

    await userEvent.type(field(), 'First{Enter}');
    expect(field()).toHaveValue('');
    await userEvent.type(field(), 'Second{Enter}');

    expect(client.post.mock.calls.map(([, body]) => body.note)).toEqual(['First', 'Second']);
    await act(async () => answers.forEach((resolve) => resolve({ data: { id: 1 } })));
  });

  it('gives the words back and says so when the save fails', async () => {
    client.post.mockRejectedValue(new Error('offline'));
    const onSaved = vi.fn();
    render(<EntryField onSaved={onSaved} />);

    await userEvent.type(field(), 'Called the dentist{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t save that.');
    expect(field()).toHaveValue('Called the dentist');
    expect(onSaved).not.toHaveBeenCalled();
  });

  describe('the label button', () => {
    it('carries the picked label on the next entry, as a pill until it is saved', async () => {
      render(<EntryField />);
      expect(labelButton()).toHaveAccessibleName('Label for the next entry: None');

      await userEvent.click(labelButton());
      await userEvent.click(await screen.findByRole('menuitemradio', { name: 'Work' }));

      // The pill stands where the tag was, and reopens the picker.
      expect(labelButton()).toHaveAccessibleName('Label for the next entry: Work');
      expect(within(labelButton()).getByText('Work')).toHaveClass('label-pill');
      // Ready to type: the cursor is in the field, not on the button.
      expect(field()).toHaveFocus();
      await userEvent.click(labelButton());
      expect(await screen.findByRole('menuitemradio', { name: 'Work' })).toHaveAttribute('aria-checked', 'true');
      await userEvent.keyboard('{Escape}');

      await userEvent.type(field(), 'Sent the invoice{Enter}');

      expect(client.post).toHaveBeenCalledWith('/api/behaviors', expect.objectContaining({ note: 'Sent the invoice', labelId: 12 }));
      // For that entry only.
      await waitFor(() => expect(labelButton()).toHaveAccessibleName('Label for the next entry: None'));
      await userEvent.type(field(), 'Lunch{Enter}');
      expect(client.post).toHaveBeenLastCalledWith('/api/behaviors', expect.objectContaining({ note: 'Lunch', labelId: null }));
    });

    it('gives the label back with the words when the save fails', async () => {
      client.post.mockRejectedValue(new Error('offline'));
      render(<EntryField />);
      await userEvent.click(labelButton());
      await userEvent.click(await screen.findByRole('menuitemradio', { name: 'Health' }));
      await userEvent.type(field(), 'Ran{Enter}');

      await screen.findByRole('alert');
      expect(field()).toHaveValue('Ran');
      expect(labelButton()).toHaveAccessibleName('Label for the next entry: Health');
    });

    it('does not save the entry when a label is made from the picker', async () => {
      client.get.mockResolvedValue({ data: [] });
      client.post.mockImplementation((url, body) =>
        Promise.resolve({ data: url === '/api/labels' ? { id: 30, ...body } : { id: 41, ...body } }),
      );
      render(<EntryField />);
      await userEvent.type(field(), 'Half a thought');
      await userEvent.click(labelButton());
      await userEvent.type(await screen.findByLabelText('Name'), 'Errands{Enter}');

      await waitFor(() => expect(labelButton()).toHaveAccessibleName('Label for the next entry: Errands'));
      expect(client.post).toHaveBeenCalledTimes(1);
      expect(client.post).toHaveBeenCalledWith('/api/labels', { name: 'Errands', color: 'red' });
      expect(field()).toHaveValue('Half a thought');
    });
  });

  describe('Time this', () => {
    it('is there only while the Timer is on the page', () => {
      const { unmount } = render(<EntryField />);
      expect(timeThis()).not.toBeInTheDocument();
      unmount();

      render(<EntryField timerOn />);
      expect(timeThis()).toBeInTheDocument();
      expect(timeThis()).toHaveAttribute('title', expect.stringContaining('Time this'));
    });

    it('is disabled until something is typed', async () => {
      render(<EntryField timerOn />);
      expect(timeThis()).toBeDisabled();
      await userEvent.type(field(), '  ');
      expect(timeThis()).toBeDisabled();
      await userEvent.type(field(), 'Deep work');
      expect(timeThis()).toBeEnabled();
    });

    it('starts the timer named with what is typed, clears the field, and saves nothing yet', async () => {
      render(<EntryField timerOn />);
      await userEvent.type(field(), ' Deep work ');
      await userEvent.click(timeThis());

      expect(client.post).not.toHaveBeenCalled();
      expect(field()).toHaveValue('');
      expect(field()).toHaveFocus();
      // The session as the Timer and the Mac app read it: nothing added to it.
      expect(session()).toEqual({
        status: 'running',
        name: 'Deep work',
        startedAt: expect.any(Number),
        resumedAt: expect.any(Number),
        accumulatedMs: 0,
      });
      expect(localStorage.getItem('mordi-timer-label')).toBeNull();
      // With a timer on the clock there is nothing to start.
      expect(timeThis()).not.toBeInTheDocument();
    });

    it('carries the chosen label to the timer, beside the session and not inside it', async () => {
      render(<EntryField timerOn />);
      await userEvent.click(labelButton());
      await userEvent.click(await screen.findByRole('menuitemradio', { name: 'Work' }));
      await userEvent.type(field(), 'Deep work');
      await userEvent.click(timeThis());

      expect(localStorage.getItem('mordi-timer-label')).toBe('12');
      expect(Object.keys(session()).sort()).toEqual(['accumulatedMs', 'name', 'resumedAt', 'startedAt', 'status']);
      // The label went with the timer: the next line starts without one.
      expect(labelButton()).toHaveAccessibleName('Label for the next entry: None');
    });

    it('is not offered while a timer is already running or waiting to be saved', () => {
      localStorage.setItem(
        'mordi-timer',
        JSON.stringify({ status: 'running', name: 'Reading', startedAt: Date.now(), resumedAt: Date.now(), accumulatedMs: 0 }),
      );
      render(<EntryField timerOn />);
      expect(timeThis()).not.toBeInTheDocument();
      // The label button is still there.
      expect(labelButton()).toBeInTheDocument();
    });
  });

  describe('the placeholder', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('is the phrase for this half hour, and changes when the half hour turns over', () => {
      vi.useFakeTimers({ now: new Date(2026, 11, 10, 9, 15, 0) });
      const { unmount } = render(<EntryField />);
      expect(field()).toHaveAttribute('placeholder', 'Been outside yet?');

      // One second short of the boundary: the same phrase.
      act(() => {
        vi.advanceTimersByTime(14 * 60_000 + 59_000);
      });
      expect(field()).toHaveAttribute('placeholder', 'Been outside yet?');

      act(() => {
        vi.advanceTimersByTime(1000);
      });
      const next = entryPrompt(new Date(2026, 11, 10, 9, 30));
      expect(next).not.toBe('Been outside yet?');
      expect(field()).toHaveAttribute('placeholder', next);

      // And again half an hour on: the timer is set afresh each time.
      act(() => {
        vi.advanceTimersByTime(30 * 60_000);
      });
      expect(field()).toHaveAttribute('placeholder', entryPrompt(new Date(2026, 11, 10, 10, 0)));

      // Nothing left ticking once the card is gone.
      unmount();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('is read afresh when the tab comes back into view', () => {
      vi.useFakeTimers({ now: new Date(2026, 11, 10, 9, 15, 0) });
      render(<EntryField />);
      expect(field()).toHaveAttribute('placeholder', 'Been outside yet?');

      // The laptop slept through the afternoon: no timer fired.
      vi.setSystemTime(new Date(2026, 11, 10, 16, 40, 0));
      expect(field()).toHaveAttribute('placeholder', 'Been outside yet?');
      act(() => {
        fireEvent(document, new Event('visibilitychange'));
      });

      const now = entryPrompt(new Date(2026, 11, 10, 16, 40));
      expect(ENTRY_PROMPTS).toContain(now);
      expect(field()).toHaveAttribute('placeholder', now);
    });
  });
});
