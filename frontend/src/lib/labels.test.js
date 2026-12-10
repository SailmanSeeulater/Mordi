import { describe, expect, it } from 'vitest';
import {
  LABEL_COLORS,
  LABEL_COLOR_NAMES,
  LABEL_HEX,
  MAX_LABELS,
  MAX_LABEL_NAME,
  cleanLabels,
  currentLabel,
  isLabel,
  labelError,
  labelHex,
  nextLabelColor,
  sortLabels,
} from './labels';

const work = { id: 12, name: 'Work', color: 'blue' };
const health = { id: 3, name: 'health', color: 'green' };

describe('labels', () => {
  it('has the nine colours the API accepts, with the values the Mac app shares', () => {
    expect(LABEL_COLORS).toEqual(['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'gray']);
    expect(LABEL_HEX).toEqual({
      red: '#D9534F',
      orange: '#E08A3C',
      yellow: '#C9A227',
      green: '#4E9F6B',
      teal: '#2F9E9E',
      blue: '#4A7FD6',
      purple: '#8B6BD1',
      pink: '#D563A0',
      gray: '#7A7F87',
    });
    expect(Object.keys(LABEL_COLOR_NAMES)).toEqual(LABEL_COLORS);
    expect(MAX_LABELS).toBe(30);
    expect(MAX_LABEL_NAME).toBe(24);
  });

  it('draws a colour it does not know as gray rather than as nothing', () => {
    expect(labelHex('blue')).toBe('#4A7FD6');
    expect(labelHex('magenta')).toBe('#7A7F87');
    expect(labelHex(undefined)).toBe('#7A7F87');
  });

  it('knows a label from anything else an answer might hold', () => {
    expect(isLabel(work)).toBe(true);
    expect(isLabel(null)).toBe(false);
    expect(isLabel({ id: 1, text: 'A to-do' })).toBe(false);
    expect(isLabel({ id: 1, name: '  ', color: 'blue' })).toBe(false);
    expect(isLabel({ name: 'Work', color: 'blue' })).toBe(false);
  });

  it('orders by name whatever its case, then by id, as the API does', () => {
    const b = { id: 9, name: 'beta', color: 'red' };
    const b2 = { id: 2, name: 'Beta', color: 'red' };
    expect(sortLabels([work, b, health, b2]).map((l) => l.id)).toEqual([2, 9, 3, 12]);
  });

  it('keeps only the labels in what the server answered', () => {
    expect(cleanLabels([work, { id: 1, note: 'An entry' }, health])).toEqual([health, work]);
    expect(cleanLabels('<html>')).toEqual([]);
    expect(cleanLabels(undefined)).toEqual([]);
  });

  it('shows an item’s label as the list has it now', () => {
    // Until the list is in hand, the copy the item came with.
    expect(currentLabel(work, null)).toBe(work);
    // Renamed and recoloured since.
    const renamed = { id: 12, name: 'Job', color: 'red' };
    expect(currentLabel(work, [health, renamed])).toBe(renamed);
    // Deleted since.
    expect(currentLabel(work, [health])).toBeNull();
    // No label at all.
    expect(currentLabel(null, [work])).toBeNull();
    expect(currentLabel(undefined, null)).toBeNull();
  });

  it('starts a new label on a colour not in use yet', () => {
    expect(nextLabelColor([])).toBe('red');
    expect(nextLabelColor([{ ...work, color: 'red' }, { ...health, color: 'orange' }])).toBe('yellow');
    expect(nextLabelColor(LABEL_COLORS.map((color, id) => ({ id, name: color, color })))).toBe('red');
  });

  it('shows the server’s own words for a refused label, and a fallback otherwise', () => {
    const refused = { response: { status: 400, data: { error: 'You already have a label called Work' } } };
    expect(labelError(refused, 'Fallback')).toBe('You already have a label called Work');
    expect(labelError({ response: { status: 400, data: { error: 'Invalid request' } } }, 'Fallback')).toBe('Fallback');
    expect(labelError({ response: { status: 500 } }, 'Fallback')).toBe('Fallback');
    expect(labelError(new Error('Network Error'), 'Fallback')).toBe('Fallback');
  });
});
