/**
 * Labels: a name and a colour the person makes ("Work" in blue), put on an
 * entry or a to-do. One label per item, or none.
 *
 * The API sends a label as { id, name, color }, where color is one of nine
 * keys. The values behind the keys live here and in the Mac app, which uses
 * the same table, so a label is the same colour on every device.
 */

/** As the swatches list them. The keys are the API's own. */
export const LABEL_COLORS = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'gray'];

/** Shared with the Mac app: change one and change the other. */
export const LABEL_HEX = {
  red: '#D9534F',
  orange: '#E08A3C',
  yellow: '#C9A227',
  green: '#4E9F6B',
  teal: '#2F9E9E',
  blue: '#4A7FD6',
  purple: '#8B6BD1',
  pink: '#D563A0',
  gray: '#7A7F87',
};

/** What a swatch is called, since a colour alone can't be read out. */
export const LABEL_COLOR_NAMES = {
  red: 'Red',
  orange: 'Orange',
  yellow: 'Yellow',
  green: 'Green',
  teal: 'Teal',
  blue: 'Blue',
  purple: 'Purple',
  pink: 'Pink',
  gray: 'Gray',
};

/** Matches LabelService.MAX_LABELS. */
export const MAX_LABELS = 30;

/** Matches LabelService.MAX_NAME. */
export const MAX_LABEL_NAME = 24;

/** The colour's value; gray for a key this app doesn't know, so a newer one still draws. */
export function labelHex(color) {
  return LABEL_HEX[color] ?? LABEL_HEX.gray;
}

/** Whether this is a label as the API sends one. */
export function isLabel(value) {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    value.id != null &&
    typeof value.name === 'string' &&
    value.name.trim() !== '' &&
    typeof value.color === 'string'
  );
}

/** By name whatever its case, then oldest first: the order the API lists them in. */
export function sortLabels(labels) {
  return [...labels].sort(
    (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || Number(a.id) - Number(b.id),
  );
}

/**
 * The labels in what the API answered, in order. Anything that isn't a label
 * is left out: a 200 carrying something else (a proxy's error page, another
 * list) must not reach the pickers as labels.
 */
export function cleanLabels(list) {
  return Array.isArray(list) ? sortLabels(list.filter(isLabel)) : [];
}

/**
 * The label an item carries, as it is now. An entry or a to-do holds a copy
 * of its label from when it was loaded; once the person's labels are in hand
 * (`labels`, or null while they aren't), the copy gives way to the list, so a
 * rename or a new colour shows on what is already on screen, and a deleted
 * label is gone from it.
 */
export function currentLabel(label, labels) {
  if (!isLabel(label)) return null;
  if (!labels) return label;
  return labels.find((l) => String(l.id) === String(label.id)) ?? null;
}

/** The first colour none of the labels uses yet, so a new one starts out different. */
export function nextLabelColor(labels) {
  const used = new Set(labels.map((l) => l.color));
  return LABEL_COLORS.find((c) => !used.has(c)) ?? LABEL_COLORS[0];
}

/** The server's message for a refused label, written to be shown as-is. */
export function labelError(err, fallback) {
  const status = err?.response?.status;
  const message = err?.response?.data?.error;
  if (status === 400 && typeof message === 'string' && message !== 'Invalid request') return message;
  if (status === 409) return 'You already have a label with that name.';
  return fallback;
}
