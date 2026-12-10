import { useCallback, useEffect, useState } from 'react';
import client from '../api/client';
import { cleanLabels, isLabel, sortLabels } from '../lib/labels';

/** Fired after the person's labels change, here or in another mounted copy of the hook. */
export const LABELS_CHANGED = 'mordi:labels-changed';

/* The labels as last loaded or changed, kept for the session and shared by
   every hook on the page, so the Entry field, a to-do's menu, Lately and the
   log form all list the same ones: a label made in one is in the others at
   once. It belongs to one account: signing in as someone else in the same tab
   never shows the last person's labels, even for a moment. */
let cache = null; // { owner, list }
// The request in flight. Several pickers mount with the dashboard; they share
// one request rather than each asking for the same list.
let loading = null;

function signedInAs() {
  try {
    return JSON.parse(localStorage.getItem('user') ?? 'null')?.email ?? null;
  } catch {
    return null;
  }
}

function cachedList() {
  return cache && cache.owner === signedInAs() ? cache.list : null;
}

function store(list) {
  cache = { owner: signedInAs(), list: sortLabels(list) };
  window.dispatchEvent(new Event(LABELS_CHANGED));
  return cache.list;
}

/** One list changed for another, from what is there now rather than a copy taken earlier. */
function change(apply) {
  return store(apply(cachedList() ?? []));
}

function load() {
  if (!loading) {
    const owner = signedInAs();
    loading = Promise.resolve()
      .then(() => client.get('/api/labels'))
      .then((res) => {
        if (!Array.isArray(res?.data)) throw new Error('Unexpected answer');
        // An answer for whoever was signed in when it was asked for.
        if (owner === signedInAs()) store(cleanLabels(res.data));
      })
      .finally(() => {
        loading = null;
      });
  }
  return loading;
}

/** For tests: forget what the last one loaded. */
export function resetLabelsCache() {
  cache = null;
  loading = null;
}

/**
 * The person's labels, with create, update and remove. Every mounted copy
 * holds the same list.
 *
 * Renaming, recolouring and deleting change the list first and send the
 * request after, like ticking a to-do; if the request fails, that one change
 * is undone (only the fields it touched, so another change made meanwhile
 * stays) and the error is thrown for the caller to show. Creating waits for
 * the server: a new label is no use to a picker until it has its id.
 */
export default function useLabels() {
  const [labels, setLabels] = useState(() => cachedList() ?? []);
  const [loadState, setLoadState] = useState(() => (cachedList() ? 'ready' : 'loading'));
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    load()
      .then(() => {
        if (!cancelled) setLoadState('ready');
      })
      .catch(() => {
        // A list already on screen stays usable; only a first load fails.
        if (!cancelled) setLoadState((s) => (s === 'ready' ? s : 'error'));
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  useEffect(() => {
    const sync = () => {
      const list = cachedList();
      if (list) setLabels(list);
    };
    window.addEventListener(LABELS_CHANGED, sync);
    return () => window.removeEventListener(LABELS_CHANGED, sync);
  }, []);

  const retry = useCallback(() => {
    setLoadState('loading');
    setReloadKey((k) => k + 1);
  }, []);

  /** Resolves to the new label, so a picker can select it. Throws if refused. */
  const create = useCallback(async ({ name, color }) => {
    const res = await client.post('/api/labels', { name: name.trim(), color });
    const made = res?.data;
    if (!isLabel(made)) throw new Error('Unexpected answer');
    change((list) => [...list.filter((l) => l.id !== made.id), made]);
    return made;
  }, []);

  /** A new name, a new colour, or both. Throws if refused, with the label put back as it was. */
  const update = useCallback(async (id, fields) => {
    const before = (cachedList() ?? []).find((l) => l.id === id);
    if (!before) return null;
    const body = {};
    if (fields.name !== undefined) body.name = fields.name.trim();
    if (fields.color !== undefined) body.color = fields.color;
    change((list) => list.map((l) => (l.id === id ? { ...l, ...body } : l)));
    try {
      const res = await client.put(`/api/labels/${id}`, body);
      const saved = res?.data;
      if (isLabel(saved)) change((list) => list.map((l) => (l.id === id ? saved : l)));
      return saved ?? null;
    } catch (err) {
      const undo = Object.fromEntries(Object.keys(body).map((key) => [key, before[key]]));
      change((list) => list.map((l) => (l.id === id ? { ...l, ...undo } : l)));
      throw err;
    }
  }, []);

  /** Gone from the list at once; the server takes it off the items that carried it. */
  const remove = useCallback(async (id) => {
    const before = (cachedList() ?? []).find((l) => l.id === id);
    if (!before) return;
    change((list) => list.filter((l) => l.id !== id));
    try {
      await client.delete(`/api/labels/${id}`);
    } catch (err) {
      change((list) => (list.some((l) => l.id === id) ? list : [...list, before]));
      throw err;
    }
  }, []);

  return { labels, loadState, retry, create, update, remove };
}
