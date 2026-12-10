import { useSyncExternalStore } from 'react';

/**
 * What the app shows, grown with use.
 *
 * A new account starts focused: the goal rings, the week, and what was
 * logged, which is the whole loop of the product, with the Entry field for
 * logging it in one line. Everything else is a module the person adds when
 * they want it, or that turns itself on once there is something for it to
 * show. Someone with weeks of history starts
 * with everything, exactly as before.
 *
 * Kept per browser, like the theme and the block order.
 *
 * A module can also be `unavailable` on this site, with a short reason: it
 * is then never on, the rail and "Add to this page" leave it out, and
 * Settings shows it switched off with the reason in place of its blurb.
 */

// Places needs a Google Maps key, which a build may not have been given.
// Read here rather than through lib/maps so the module list stays a plain
// list without pulling the Maps SDK in with it.
const MAPS_CONFIGURED = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY);

export const MODULES = [
  { id: 'entry', label: 'Entry', blurb: 'Write down what you just did, in one line.', block: true },
  { id: 'plan', label: 'Calendar', blurb: 'Plan the day in blocks, then mark each done or skipped.', page: '/calendar', block: true },
  { id: 'todo', label: 'To do', blurb: 'One-line to-dos, beside what you logged.', block: true },
  { id: 'timer', label: 'Timer', blurb: 'Time a session and save it as an entry.', block: true },
  { id: 'notes', label: 'Notes', blurb: 'Markdown notes, linked the way Obsidian links them.', page: '/notes', block: true },
  { id: 'activity', label: 'Activity', blurb: 'A year of logging, one square a day.', block: true },
  { id: 'clock', label: 'Clock & weather', blurb: 'The time and today’s weather on the week card.', block: true },
  {
    id: 'places',
    label: 'Places',
    blurb: 'A map of where you logged, with directions.',
    page: '/locations',
    unavailable: MAPS_CONFIGURED ? undefined : 'Maps isn’t set up on this site yet.',
  },
  { id: 'together', label: 'Together', blurb: 'Goals shared with friends, and their threads.', page: '/together' },
  { id: 'history', label: 'History', blurb: 'Goals you archived, and what they came to.', page: '/history' },
];

export const MODULE_IDS = MODULES.map((m) => m.id);
const UNAVAILABLE = new Set(MODULES.filter((m) => m.unavailable).map((m) => m.id));
const KEY = 'mordi-modules';
const EVENT = 'mordi:modules';

/**
 * Set to "1" once this browser has had the Entry field put in front of it,
 * or has saved a choice of its own since Entry existed. The Mac app keeps
 * the same marker under the same name.
 *
 * Entry arrived after people had already chosen their modules. Someone in
 * focused mode would never have met it, so the first time their saved choice
 * is read without it, it is switched on for them, once. The marker is what
 * makes it once: after that, switching Entry off in Settings sticks.
 */
export const ENTRY_INTRODUCED_KEY = 'mordi-entry-introduced';

function markEntryIntroduced() {
  try {
    localStorage.setItem(ENTRY_INTRODUCED_KEY, '1');
  } catch {
    // Storage blocked: there is no saved choice to introduce it to either.
  }
}

/** Days with something logged before a new browser starts with everything on. */
export const ESTABLISHED_DAYS = 14;

function parse(raw) {
  try {
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.mode !== 'focused' && parsed?.mode !== 'everything') return null;
    return { mode: parsed.mode, on: Array.isArray(parsed.on) ? parsed.on.filter((id) => MODULE_IDS.includes(id)) : [] };
  } catch {
    return null;
  }
}

/**
 * The saved choice as stored, with Entry switched on the one time it is due
 * (see ENTRY_INTRODUCED_KEY). Returns the choice and the text now in
 * storage, which the introduction rewrites.
 */
function read(raw) {
  const prefs = parse(raw);
  if (!prefs || prefs.mode !== 'focused' || prefs.on.includes('entry')) return { prefs, raw };
  try {
    if (localStorage.getItem(ENTRY_INTRODUCED_KEY) !== null) return { prefs, raw };
    const introduced = { mode: 'focused', on: ['entry', ...prefs.on] };
    const next = JSON.stringify(introduced);
    localStorage.setItem(KEY, next);
    localStorage.setItem(ENTRY_INTRODUCED_KEY, '1');
    // No event: this runs while the choice is being read, and whoever is
    // reading it gets the new one back.
    return { prefs: introduced, raw: next };
  } catch {
    return { prefs, raw };
  }
}

// useSyncExternalStore needs the same object back until something changes.
// "Something" is the stored text and whether the marker is there: both
// decide what a read gives.
let cache;
let cacheRaw;
let cacheMarked;
function snapshot() {
  let raw = null;
  let marked = true;
  try {
    raw = localStorage.getItem(KEY);
    marked = localStorage.getItem(ENTRY_INTRODUCED_KEY) !== null;
  } catch {
    // Blocked storage: behave as undecided.
  }
  if (raw !== cacheRaw || marked !== cacheMarked) {
    const now = read(raw);
    cacheRaw = now.raw;
    // An introduction just made leaves the marker behind it.
    cacheMarked = marked || now.raw !== raw;
    cache = now.prefs;
  }
  return cache;
}

function write(prefs) {
  // A choice saved from now on was made with Entry there to choose: it is
  // never switched on over it. This is also what marks a new account, whose
  // first choice is saved here.
  markEntryIntroduced();
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // Storage blocked: the choice lasts until the page reloads.
    cacheRaw = undefined;
    cache = prefs;
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(onChange) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

/**
 * The saved choice, or null while undecided. Undecided shows everything:
 * only the dashboard, with the person's history in hand, decides.
 */
export function useModules() {
  return useSyncExternalStore(subscribe, snapshot, () => null);
}

export function isOn(prefs, id) {
  if (UNAVAILABLE.has(id)) return false;
  return !prefs || prefs.mode === 'everything' || prefs.on.includes(id);
}

/** What a focused page starts with: the Entry field, and nothing else to add. */
const FOCUSED_START = ['entry'];

/** Focused for a new account; everything for one with weeks of logging. */
export function initialPrefs(behaviors) {
  const days = new Set(behaviors.map((b) => b.logDate));
  return days.size >= ESTABLISHED_DAYS
    ? { mode: 'everything', on: [...MODULE_IDS] }
    : { mode: 'focused', on: [...FOCUSED_START] };
}

export function savePrefs(prefs) {
  write(prefs);
}

export function setMode(mode) {
  const current = snapshot() ?? { mode: 'everything', on: [...MODULE_IDS] };
  // Switching to focused keeps what was switched on by hand; everything is everything.
  write({ mode, on: mode === 'everything' ? [...MODULE_IDS] : current.mode === 'everything' ? [] : current.on });
}

export function setModule(id, on) {
  const current = snapshot() ?? { mode: 'focused', on: [] };
  const set = new Set(current.mode === 'everything' ? MODULE_IDS : current.on);
  if (on) set.add(id);
  else set.delete(id);
  // Turning one off from everything is a step into choosing: focused, with the rest kept.
  const all = MODULE_IDS.every((m) => set.has(m));
  write({ mode: all ? 'everything' : 'focused', on: [...set] });
}

/** Turns a module on because there is now something for it; never turns one off. */
export function enableModule(id) {
  const current = snapshot();
  if (!current || isOn(current, id)) return;
  setModule(id, true);
}
