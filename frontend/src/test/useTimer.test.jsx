import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import useTimer, { useTimerStart } from '../hooks/useTimer';
import { TIMER_KEY, TIMER_LABEL_KEY, readTimerLabel } from '../lib/timer';
import client from '../api/client';

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

const stored = () => JSON.parse(localStorage.getItem(TIMER_KEY));
const storedLabel = () => localStorage.getItem(TIMER_LABEL_KEY);

describe('the timer’s label', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    client.post.mockImplementation((url, body) => Promise.resolve({ data: { id: 9, ...body } }));
  });

  it('uses the keys the Mac app shares', () => {
    expect(TIMER_KEY).toBe('mordi-timer');
    expect(TIMER_LABEL_KEY).toBe('mordi-timer-label');
  });

  it('reads a stored label id, and nothing from anything else', () => {
    expect(readTimerLabel('12')).toBe(12);
    expect(readTimerLabel(null)).toBeNull();
    expect(readTimerLabel('')).toBeNull();
    expect(readTimerLabel('0')).toBeNull();
    expect(readTimerLabel('abc')).toBeNull();
    expect(readTimerLabel('{"id":12}')).toBeNull();
  });

  it('keeps the label id in its own key, leaving the session as it always was', () => {
    const { result } = renderHook(() => useTimer());
    act(() => result.current.start('Deep work', 12));

    expect(result.current.labelId).toBe(12);
    expect(storedLabel()).toBe('12');
    expect(Object.keys(stored()).sort()).toEqual(['accumulatedMs', 'name', 'resumedAt', 'startedAt', 'status']);
  });

  it('stores no label key for a timer started without one', () => {
    localStorage.setItem(TIMER_LABEL_KEY, '7');
    const { result } = renderHook(() => useTimer());
    act(() => result.current.start('Reading'));

    expect(result.current.labelId).toBeNull();
    expect(storedLabel()).toBeNull();
  });

  it('keeps the label through pause, resume and finish, and across a reload', () => {
    const first = renderHook(() => useTimer());
    act(() => first.result.current.start('Deep work', 12));
    act(() => first.result.current.pause());
    act(() => first.result.current.resume());
    act(() => first.result.current.stop());
    expect(storedLabel()).toBe('12');
    first.unmount();

    const reloaded = renderHook(() => useTimer());
    expect(reloaded.result.current.session.status).toBe('stopped');
    expect(reloaded.result.current.labelId).toBe(12);
  });

  it('saves the entry with the label, then clears the key as the timer goes idle', async () => {
    const { result } = renderHook(() => useTimer());
    act(() => result.current.start('Deep work', 12));
    act(() => result.current.stop());

    let saved;
    await act(async () => {
      saved = await result.current.save();
    });

    expect(client.post).toHaveBeenCalledTimes(1);
    expect(client.post).toHaveBeenCalledWith(
      '/api/behaviors',
      expect.objectContaining({ goalId: null, note: 'Deep work', completed: true, labelId: 12 }),
    );
    expect(saved).toEqual(expect.objectContaining({ id: 9 }));
    expect(result.current.session.status).toBe('idle');
    expect(result.current.labelId).toBeNull();
    expect(localStorage.getItem(TIMER_KEY)).toBeNull();
    expect(storedLabel()).toBeNull();
  });

  it('sends no labelId at all for a timer without a label, as before', async () => {
    const { result } = renderHook(() => useTimer());
    act(() => result.current.start('Reading'));
    act(() => result.current.stop());
    await act(async () => {
      await result.current.save();
    });
    expect(client.post.mock.calls[0][1]).not.toHaveProperty('labelId');
  });

  it('clears the label when the time is discarded', () => {
    const { result } = renderHook(() => useTimer());
    act(() => result.current.start('Deep work', 12));
    act(() => result.current.stop());
    act(() => result.current.discard());
    expect(storedLabel()).toBeNull();
    expect(result.current.labelId).toBeNull();
  });

  it('still saves the time when the label was deleted while the clock ran', async () => {
    client.post
      .mockRejectedValueOnce({ response: { status: 404, data: { error: 'Label not found' } } })
      .mockResolvedValueOnce({ data: { id: 9 } });
    const { result } = renderHook(() => useTimer());
    act(() => result.current.start('Deep work', 12));
    act(() => result.current.stop());

    let saved;
    await act(async () => {
      saved = await result.current.save();
    });

    expect(client.post).toHaveBeenCalledTimes(2);
    expect(client.post.mock.calls[0][1].labelId).toBe(12);
    expect(client.post.mock.calls[1][1]).not.toHaveProperty('labelId');
    expect(saved).toEqual({ id: 9 });
    expect(result.current.error).toBe('');
    expect(result.current.session.status).toBe('idle');
  });

  it('keeps the session and the label when saving fails, so it can be tried again', async () => {
    client.post.mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => useTimer());
    act(() => result.current.start('Deep work', 12));
    act(() => result.current.stop());
    await act(async () => {
      await result.current.save();
    });

    expect(client.post).toHaveBeenCalledTimes(1);
    expect(result.current.error).toMatch(/Couldn’t save that time/);
    expect(result.current.session.status).toBe('stopped');
    expect(storedLabel()).toBe('12');
  });

  it('a timer started from the Entry field shows in the Timer card at once, and the reverse', () => {
    const card = renderHook(() => useTimer());
    const entry = renderHook(() => useTimerStart());
    expect(entry.result.current.idle).toBe(true);

    act(() => entry.result.current.start('Deep work', 12));
    expect(card.result.current.session).toEqual(expect.objectContaining({ status: 'running', name: 'Deep work' }));
    expect(card.result.current.labelId).toBe(12);
    expect(entry.result.current.idle).toBe(false);

    act(() => card.result.current.stop());
    expect(entry.result.current.idle).toBe(false);
    act(() => card.result.current.discard());
    expect(entry.result.current.idle).toBe(true);
    expect(storedLabel()).toBeNull();
  });

  it('follows a timer started in another tab, label and all', () => {
    const { result } = renderHook(() => useTimer());
    const session = { status: 'running', name: 'Reading', startedAt: Date.now(), resumedAt: Date.now(), accumulatedMs: 0 };
    act(() => {
      localStorage.setItem(TIMER_KEY, JSON.stringify(session));
      localStorage.setItem(TIMER_LABEL_KEY, '3');
      window.dispatchEvent(new StorageEvent('storage', { key: TIMER_KEY }));
    });
    expect(result.current.session.name).toBe('Reading');
    expect(result.current.labelId).toBe(3);
  });

  it('writes nothing to storage just by being on the page', () => {
    const set = vi.spyOn(Storage.prototype, 'setItem');
    const remove = vi.spyOn(Storage.prototype, 'removeItem');
    renderHook(() => useTimer());
    renderHook(() => useTimerStart());
    expect(set).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    set.mockRestore();
    remove.mockRestore();
  });
});
