/**
 * What the Entry field asks while it is empty. One of fifty, chosen by the
 * clock, so it changes through the day but is the same every time the page
 * is drawn within a half hour: a placeholder that changed on each render
 * would flicker under the cursor.
 *
 * The list and the arithmetic are shared with the Mac and iPhone apps, which
 * show the same phrase at the same moment. Keep the order: the index is
 * worked out from the date and time, so moving a line changes what everyone
 * sees. Every fifth one is the light-hearted one.
 */
export const ENTRY_PROMPTS = [
  'What’s up?',
  'How’s your day?',
  'What did you just do?',
  'What are you up to?',
  'Touch any grass today?',
  'What just happened?',
  'Anything worth noting?',
  'What’s on your mind?',
  'What did you get done?',
  'Survived a meeting?',
  'How’s it going?',
  'What’s new?',
  'Just finished something?',
  'What are you working on?',
  'Did the thing? Brag here',
  'Where did the last hour go?',
  'One line about right now',
  'What’s the latest?',
  'How are you feeling?',
  'Dear diary…',
  'What was the best part so far?',
  'Small win?',
  'What did you learn today?',
  'What moved forward?',
  'Plot twist of the day?',
  'Tell me about your day',
  'What’s happening?',
  'Quick note to self',
  'What are you proud of today?',
  'Coffee count so far?',
  'How did that go?',
  'What’s next?',
  'Done something? Write it down',
  'What made today different?',
  'Procrastinated productively?',
  'Anything to remember?',
  'Who did you see today?',
  'Been outside yet?',
  'What took the longest?',
  'What are you avoiding?',
  'What was harder than expected?',
  'What went well?',
  'Caught yourself doing something good?',
  'Say it before you forget it',
  'What would your to-do list say about you?',
  'What’s the headline?',
  'A sentence will do',
  'What did you eat?',
  'What did future you just get thanked for?',
  'Tell me something your mum would be proud of',
];

const HALF_HOUR = 30;
const DAY_MS = 86_400_000;

/** Which half hour of the person's own day it is: 0 at midnight, 47 at 11:30pm. */
export function promptSlot(date) {
  return Math.floor((date.getHours() * 60 + date.getMinutes()) / HALF_HOUR);
}

/**
 * Whole days from 1970-01-01 to the person's own date. The local year, month
 * and day are read as if they were UTC, so the count turns over at their
 * midnight, not Greenwich's, and a daylight-saving hour never splits a day.
 */
export function promptDay(date) {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
}

/** Where in the list this moment lands. 13 and 7 share no factor with 50, so neighbours differ. */
export function promptIndex(date) {
  return (promptDay(date) * 13 + promptSlot(date) * 7) % ENTRY_PROMPTS.length;
}

/** The phrase for this moment. */
export function entryPrompt(date) {
  return ENTRY_PROMPTS[promptIndex(date)];
}

/** Milliseconds until the half hour turns over and the phrase changes; never zero. */
export function msToNextPrompt(date) {
  const next = new Date(date);
  // Minutes past 59 roll into the next hour, and the next day after that.
  next.setMinutes(date.getMinutes() < HALF_HOUR ? HALF_HOUR : 60, 0, 0);
  return Math.max(1, next.getTime() - date.getTime());
}
