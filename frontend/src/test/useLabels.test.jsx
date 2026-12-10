import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import useLabels, { resetLabelsCache } from '../hooks/useLabels';
import client from '../api/client';

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

const work = { id: 12, name: 'Work', color: 'blue' };
const health = { id: 3, name: 'Health', color: 'green' };

const ready = async (hook) => waitFor(() => expect(hook.result.current.loadState).toBe('ready'));

describe('useLabels', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    resetLabelsCache();
    client.get.mockResolvedValue({ data: [work, health] });
  });

  it('loads the labels once for every copy on the page, in name order', async () => {
    const a = renderHook(() => useLabels());
    const b = renderHook(() => useLabels());
    await ready(a);
    await ready(b);

    expect(client.get).toHaveBeenCalledTimes(1);
    expect(client.get).toHaveBeenCalledWith('/api/labels');
    expect(a.result.current.labels.map((l) => l.name)).toEqual(['Health', 'Work']);
    expect(b.result.current.labels).toEqual(a.result.current.labels);
  });

  it('leaves out anything in the answer that is not a label', async () => {
    client.get.mockResolvedValue({ data: [work, { id: 1, text: 'A to-do' }] });
    const hook = renderHook(() => useLabels());
    await ready(hook);
    expect(hook.result.current.labels).toEqual([work]);
  });

  it('says so when the labels cannot be loaded, and loads them on retry', async () => {
    client.get.mockRejectedValueOnce(new Error('offline'));
    const hook = renderHook(() => useLabels());
    await waitFor(() => expect(hook.result.current.loadState).toBe('error'));

    act(() => hook.result.current.retry());
    await ready(hook);
    expect(hook.result.current.labels).toHaveLength(2);
  });

  it('a label made in one place is in every other at once', async () => {
    const picker = renderHook(() => useLabels());
    const settings = renderHook(() => useLabels());
    await ready(picker);
    await ready(settings);

    const errands = { id: 20, name: 'Errands', color: 'teal' };
    client.post.mockResolvedValue({ data: errands });
    let made;
    await act(async () => {
      made = await picker.result.current.create({ name: '  Errands ', color: 'teal' });
    });

    expect(client.post).toHaveBeenCalledWith('/api/labels', { name: 'Errands', color: 'teal' });
    expect(made).toEqual(errands);
    expect(settings.result.current.labels.map((l) => l.name)).toEqual(['Errands', 'Health', 'Work']);
  });

  it('throws what the server said when a label is refused, and adds nothing', async () => {
    const hook = renderHook(() => useLabels());
    await ready(hook);
    const refused = { response: { status: 400, data: { error: 'You already have a label called Work' } } };
    client.post.mockRejectedValue(refused);

    await expect(act(() => hook.result.current.create({ name: 'work', color: 'red' }))).rejects.toBe(refused);
    expect(hook.result.current.labels).toHaveLength(2);
  });

  it('renames at once, sending only what changed', async () => {
    const hook = renderHook(() => useLabels());
    const other = renderHook(() => useLabels());
    await ready(hook);
    let finish;
    client.put.mockReturnValue(new Promise((resolve) => (finish = resolve)));

    let saving;
    act(() => {
      saving = hook.result.current.update(12, { name: 'Job' });
    });
    // Before the server answers.
    expect(other.result.current.labels.find((l) => l.id === 12)).toEqual({ id: 12, name: 'Job', color: 'blue' });
    expect(client.put).toHaveBeenCalledWith('/api/labels/12', { name: 'Job' });

    await act(async () => {
      finish({ data: { id: 12, name: 'Job', color: 'blue' } });
      await saving;
    });
    expect(hook.result.current.labels.map((l) => l.name)).toEqual(['Health', 'Job']);
  });

  it('puts a label back as it was when the change is refused', async () => {
    const hook = renderHook(() => useLabels());
    await ready(hook);
    client.put.mockRejectedValue({ response: { status: 400, data: { error: 'Keep the name to 24 characters' } } });

    await expect(act(() => hook.result.current.update(12, { color: 'red' }))).rejects.toBeTruthy();
    expect(client.put).toHaveBeenCalledWith('/api/labels/12', { color: 'red' });
    expect(hook.result.current.labels.find((l) => l.id === 12)).toEqual(work);
  });

  it('deletes at once, and puts the label back if that fails', async () => {
    const hook = renderHook(() => useLabels());
    await ready(hook);

    client.delete.mockResolvedValue({});
    await act(() => hook.result.current.remove(12));
    expect(client.delete).toHaveBeenCalledWith('/api/labels/12');
    expect(hook.result.current.labels).toEqual([health]);

    client.delete.mockRejectedValue(new Error('offline'));
    await expect(act(() => hook.result.current.remove(3))).rejects.toBeTruthy();
    expect(hook.result.current.labels).toEqual([health]);
  });

  it('never shows one account’s labels to the next person signed in on the same tab', async () => {
    localStorage.setItem('user', JSON.stringify({ email: 'sam@example.test' }));
    const sam = renderHook(() => useLabels());
    await ready(sam);
    expect(sam.result.current.labels).toHaveLength(2);
    sam.unmount();

    localStorage.setItem('user', JSON.stringify({ email: 'alex@example.test' }));
    client.get.mockResolvedValue({ data: [] });
    const alex = renderHook(() => useLabels());
    // Nothing of Sam's, even before Alex's own have loaded.
    expect(alex.result.current.labels).toEqual([]);
    expect(alex.result.current.loadState).toBe('loading');
    await ready(alex);
    expect(alex.result.current.labels).toEqual([]);
  });
});
