import { describe, expect, it } from 'vitest';
import { ENTRY_PROMPTS, entryPrompt, msToNextPrompt, promptDay, promptIndex, promptSlot } from './entryPrompts';

const at = (y, m, d, h = 0, min = 0, s = 0, ms = 0) => new Date(y, m - 1, d, h, min, s, ms);

describe('entry prompts', () => {
  it('holds the fifty phrases, in the order the other apps share', () => {
    expect(ENTRY_PROMPTS).toHaveLength(50);
    expect(new Set(ENTRY_PROMPTS).size).toBe(50);
    expect(ENTRY_PROMPTS[0]).toBe('What’s up?');
    expect(ENTRY_PROMPTS[19]).toBe('Dear diary…');
    expect(ENTRY_PROMPTS[49]).toBe('Tell me something your mum would be proud of');
    // Every fifth one is the light-hearted one.
    expect([4, 9, 14, 19, 24, 29, 34, 39, 44, 49].map((i) => ENTRY_PROMPTS[i])).toEqual([
      'Touch any grass today?',
      'Survived a meeting?',
      'Did the thing? Brag here',
      'Dear diary…',
      'Plot twist of the day?',
      'Coffee count so far?',
      'Procrastinated productively?',
      'What are you avoiding?',
      'What would your to-do list say about you?',
      'Tell me something your mum would be proud of',
    ]);
    // Typographic apostrophes, as everywhere else in the app.
    expect(ENTRY_PROMPTS.join('')).not.toContain("'");
  });

  it('numbers the half hours of the local day from midnight', () => {
    expect(promptSlot(at(2026, 12, 10, 0, 0))).toBe(0);
    expect(promptSlot(at(2026, 12, 10, 0, 29, 59, 999))).toBe(0);
    expect(promptSlot(at(2026, 12, 10, 0, 30))).toBe(1);
    expect(promptSlot(at(2026, 12, 10, 9, 15))).toBe(18);
    expect(promptSlot(at(2026, 12, 10, 23, 59))).toBe(47);
  });

  it('counts whole days since 1970-01-01 by the local date', () => {
    expect(promptDay(at(1970, 1, 1))).toBe(0);
    expect(promptDay(at(1970, 1, 2, 23, 59))).toBe(1);
    // 2026-12-10 is 20797 days after 1970-01-01.
    expect(promptDay(at(2026, 12, 10))).toBe(20797);
    expect(promptDay(at(2026, 12, 10, 23, 59, 59))).toBe(20797);
    expect(promptDay(at(2026, 12, 11))).toBe(20798);
  });

  it('picks (day * 13 + slot * 7) % 50', () => {
    // 20797 * 13 = 270361; at 09:15 the slot is 18: (270361 + 126) % 50 = 37.
    expect(promptIndex(at(2026, 12, 10, 9, 15))).toBe(37);
    expect(entryPrompt(at(2026, 12, 10, 9, 15))).toBe('Been outside yet?');
    // Midnight: 270361 % 50 = 11.
    expect(promptIndex(at(2026, 12, 10))).toBe(11);
    expect(entryPrompt(at(2026, 12, 10))).toBe('What’s new?');
  });

  it('stays put within a half hour and changes when it turns over', () => {
    const first = entryPrompt(at(2026, 12, 10, 9, 0));
    expect(entryPrompt(at(2026, 12, 10, 9, 14, 30))).toBe(first);
    expect(entryPrompt(at(2026, 12, 10, 9, 29, 59, 999))).toBe(first);
    expect(entryPrompt(at(2026, 12, 10, 9, 30))).not.toBe(first);
    // The same half hour a day later is a different phrase too.
    expect(entryPrompt(at(2026, 12, 11, 9, 0))).not.toBe(first);
  });

  it('always lands inside the list, every half hour of a year', () => {
    const seen = new Set();
    for (let day = 0; day < 366; day += 1) {
      for (let slot = 0; slot < 48; slot += 1) {
        const index = promptIndex(at(2026, 1, 1 + day, 0, slot * 30));
        expect(Number.isInteger(index) && index >= 0 && index < 50).toBe(true);
        seen.add(index);
      }
    }
    // Nothing in the list is never shown.
    expect(seen.size).toBe(50);
  });

  it('says how long until the next half hour', () => {
    expect(msToNextPrompt(at(2026, 12, 10, 9, 0))).toBe(30 * 60_000);
    expect(msToNextPrompt(at(2026, 12, 10, 9, 29, 59, 0))).toBe(1000);
    expect(msToNextPrompt(at(2026, 12, 10, 9, 30))).toBe(30 * 60_000);
    expect(msToNextPrompt(at(2026, 12, 10, 9, 45, 30))).toBe(14 * 60_000 + 30_000);
    // Across midnight.
    expect(msToNextPrompt(at(2026, 12, 10, 23, 59, 59, 500))).toBe(500);
  });
});
