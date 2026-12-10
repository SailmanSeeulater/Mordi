import { afterEach, describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import {
  ENTRY_INTRODUCED_KEY,
  MODULES,
  MODULE_IDS,
  enableModule,
  initialPrefs,
  isOn,
  savePrefs,
  setMode,
  setModule,
  useModules,
} from './modules';

const stored = () => JSON.parse(localStorage.getItem('mordi-modules'));
const days = (n) => Array.from({ length: n }, (_, i) => ({ logDate: `2026-09-${String(i + 1).padStart(2, '0')}` }));

afterEach(() => localStorage.clear());

describe('modules', () => {
  it('undecided shows everything, so nothing vanishes before the dashboard decides', () => {
    expect(isOn(null, 'notes')).toBe(true);
  });

  it('a new account starts focused; weeks of logging start with everything', () => {
    // Focused, with the Entry field: the one-line way to log is part of the loop.
    expect(initialPrefs(days(3))).toEqual({ mode: 'focused', on: ['entry'] });
    // Several entries on one day are still one day.
    expect(initialPrefs([...days(5), ...days(5)]).mode).toBe('focused');
    expect(initialPrefs(days(14)).mode).toBe('everything');
  });

  it('adding and removing modules by hand', () => {
    savePrefs({ mode: 'focused', on: [] });
    setModule('todo', true);
    expect(stored()).toEqual({ mode: 'focused', on: ['todo'] });
    expect(isOn(stored(), 'todo')).toBe(true);
    expect(isOn(stored(), 'notes')).toBe(false);
    setModule('todo', false);
    expect(stored().on).toEqual([]);
  });

  it('turning one off from everything keeps the rest', () => {
    savePrefs({ mode: 'everything', on: [...MODULE_IDS] });
    setModule('activity', false);
    expect(stored().mode).toBe('focused');
    expect(stored().on).toHaveLength(MODULE_IDS.length - 1);
    expect(stored().on).not.toContain('activity');
  });

  it('switching to focused from everything starts clean; to everything turns all on', () => {
    savePrefs({ mode: 'everything', on: [...MODULE_IDS] });
    setMode('focused');
    expect(stored()).toEqual({ mode: 'focused', on: [] });
    setMode('everything');
    expect(stored().on).toHaveLength(MODULE_IDS.length);
  });

  it('turning itself on never overrides an undecided browser, and never turns anything off', () => {
    enableModule('together');
    expect(localStorage.getItem('mordi-modules')).toBeNull();
    savePrefs({ mode: 'focused', on: ['todo'] });
    enableModule('together');
    expect(stored().on).toEqual(['todo', 'together']);
  });

  it('lists Entry as a dashboard block that can be switched in Settings', () => {
    expect(MODULES.find((m) => m.id === 'entry')).toEqual({
      id: 'entry',
      label: 'Entry',
      blurb: 'Write down what you just did, in one line.',
      block: true,
    });
  });
});

describe('introducing Entry to a choice saved before it existed', () => {
  const marker = () => localStorage.getItem(ENTRY_INTRODUCED_KEY);
  const save = (prefs) => localStorage.setItem('mordi-modules', JSON.stringify(prefs));

  it('uses the key the Mac app shares', () => {
    expect(ENTRY_INTRODUCED_KEY).toBe('mordi-entry-introduced');
  });

  it('switches Entry on, once, for someone in focused mode who has never had it', () => {
    save({ mode: 'focused', on: ['todo'] });
    const { result } = renderHook(() => useModules());
    expect(isOn(result.current, 'entry')).toBe(true);
    expect(result.current.on).toEqual(['entry', 'todo']);
    // Saved, and marked so it never happens again.
    expect(stored()).toEqual({ mode: 'focused', on: ['entry', 'todo'] });
    expect(marker()).toBe('1');
  });

  it('gives the same choice back on every read, so nothing re-renders in a loop', () => {
    save({ mode: 'focused', on: [] });
    const { result, rerender } = renderHook(() => useModules());
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
    expect(first.on).toEqual(['entry']);
  });

  it('after that, switching Entry off sticks', () => {
    save({ mode: 'focused', on: ['todo'] });
    const { result } = renderHook(() => useModules());
    expect(isOn(result.current, 'entry')).toBe(true);

    act(() => setModule('entry', false));
    expect(isOn(result.current, 'entry')).toBe(false);
    expect(stored()).toEqual({ mode: 'focused', on: ['todo'] });

    // A fresh read, as after a reload: still off.
    const again = renderHook(() => useModules());
    expect(isOn(again.result.current, 'entry')).toBe(false);
    expect(stored().on).toEqual(['todo']);
  });

  it('leaves a choice alone once the marker is there', () => {
    localStorage.setItem(ENTRY_INTRODUCED_KEY, '1');
    save({ mode: 'focused', on: ['notes'] });
    const { result } = renderHook(() => useModules());
    expect(result.current.on).toEqual(['notes']);
    expect(stored().on).toEqual(['notes']);
  });

  it('has nothing to do for everything mode, where Entry is already on, or for an undecided browser', () => {
    save({ mode: 'everything', on: ['todo', 'timer'] });
    const everything = renderHook(() => useModules());
    expect(isOn(everything.result.current, 'entry')).toBe(true);
    expect(stored().on).toEqual(['todo', 'timer']);
    expect(marker()).toBeNull();
    everything.unmount();

    localStorage.clear();
    const undecided = renderHook(() => useModules());
    expect(undecided.result.current).toBeNull();
    expect(marker()).toBeNull();
  });

  it('marks a new account when its first choice is saved, so Entry switched off there sticks too', () => {
    savePrefs(initialPrefs([]));
    expect(marker()).toBe('1');
    expect(stored()).toEqual({ mode: 'focused', on: ['entry'] });

    setModule('entry', false);
    const { result } = renderHook(() => useModules());
    expect(isOn(result.current, 'entry')).toBe(false);
    expect(stored().on).toEqual([]);
  });

  it('switching Entry off from everything sticks as well', () => {
    save({ mode: 'everything', on: [...MODULE_IDS] });
    setModule('entry', false);
    expect(marker()).toBe('1');
    const { result } = renderHook(() => useModules());
    expect(result.current.mode).toBe('focused');
    expect(isOn(result.current, 'entry')).toBe(false);
  });
});
