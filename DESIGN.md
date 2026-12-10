# Design

Written from the built app, not from intentions. Tokens live in
`frontend/src/index.css` (type, structural roles) and `frontend/src/themes.css`
(the twenty-six color combinations) and `frontend/src/lib/customTheme.js`
(the three the person mixes themselves).

## World

Matte. A goal is a card you carry and the week is the face of it, but nothing
shines: no gradients, no gloss, no translucency, no background wash or texture.
Depth is a surface one step off the ground, a hairline edge, and one soft
shadow. The landing page and the signed-in app share the same tokens and the
same active theme.

## Color

Twenty-six combinations, sixteen light and ten dark, picked by the person and
saved per browser, plus three custom slots. **Sorbet is the default.**

- Light: paper, sorbet, mint, lagoon, lilac, sand, linen, slate, sage, clover,
  harbor, cobalt, orchid, rose, clay, marigold.
- Dark: graphite, midnight, forest, ember, dusk, ocean, cocoa, ink, moss,
  swiss (Apple Wallet: a black sheet, cards a step up, white type, one red,
  and the week card a white pass on the black).

Each sets eleven roles:

| Token | Role |
|---|---|
| `--color-bg` | the ground |
| `--color-surface` | cards, panels, inputs, menus |
| `--color-text` | primary ink |
| `--color-accent` | filled controls, rings, dots, selected states |
| `--color-accent-700` | the accent at text strength |
| `--color-on-accent` | ink on an accent fill |
| `--color-pass` | the week card's field |
| `--color-on-pass` | ink on the week card |
| `--color-signal` | errors |
| `--color-divider` | hairlines |

`--color-text-muted` is derived: 70% ink mixed with the ground.

**Three themes are the person's own.** In Settings, under "Your themes", each
custom slot is mixed with a colour wheel from four picks: background, cards,
text and accent. Every other role is derived from those four in
`lib/customTheme.js` and pushed toward the ink until it clears the same WCAG
minimums as the built-in themes, so a hand-picked pair that would fail still
ends up legible. A custom theme is written out as an ordinary `[data-theme]`
block, so it paints everything a built-in one does, swatches included.

**The week card is not always the accent.** On light themes it is. On dark
themes it is a deep, accent-tinted field with light ink, because a large light
block on a dark ground was what made the earlier dark themes read as harsh.

**The palettes are generated, not picked.** Every light theme sits on one OKLCH
lightness ladder and every dark theme on another; only hue and chroma differ.
Lightness is then tuned until each pair clears its WCAG minimum with headroom
(4.8 against a 4.5 requirement). Dark themes use a lifted charcoal ground
(≈ L 0.23) and off-white ink rather than near-black and white, and soft
mid-chroma accents rather than neon.

**Contrast is verified, not estimated.** `frontend/scripts/check-theme-contrast.mjs`
re-parses `themes.css` as written and asserts 13 pairs per theme — 338 checks across the 26 —
including on-pass ink over the pass field. A test (`theme.test.jsx`) fails if
the picker's list and the CSS blocks ever disagree.

## Type

- Apple's own pairing. The interface is the platform's sans, **San
  Francisco** on Apple devices (`-apple-system`), with **Inter** standing in
  on Windows and Android. Titles, the landing headline and the notes reading
  view take the platform's serif, **New York** (`ui-serif`), with **Source
  Serif 4** standing in. Both stand-ins are self-hosted in `public/fonts`
  (no font host is called for them), and Inter is preloaded in `index.html`
  so the body face arrives with the stylesheet. Serif titles are semibold (600) and tracked a touch
  tighter; every number, label and control stays in the sans, and the week
  card's figure is the sans at 700 with tabular numerals.
- Small word labels beside the data ("4× weekly", a day's name, "Edited
  Sep 20", the `dt` of a fact pair) are the serif at 12px, medium weight, in
  sentence case: no uppercase, no tracking.
- No third face. Digits, dates, counts, the clock and code are the sans with
  tabular numerals (turned on for the whole page), so columns of numbers still
  align without a mono.
- One scale in `index.css`: display clamp, 21 / 18 / 15 / 14 / 13 / 11px.
- No kicker or eyebrow above a heading, anywhere.

## Form

Corners: `--r-pass` 14px (the week card, goal passes, dialogs), `--r-panel`
10px, `--r-control` 8px (buttons, inputs), `--r-chip` 6px (mood and category
chips, segments). `--r-pill` only on things that are genuinely circular: rings,
dots, the colour chip, and the two small tags a row can carry (a to-do's
priority and a label's pill), which are capsules.

Elevation: `--lift-1/2/3`, each an offset plus a soft blur tinted by the ink,
paired with `--edge`, a 1px inset hairline. No lit top edge, no inner highlight.

Button labels never wrap. Dropdowns and scrolling panels never draw a scrollbar;
where content can overflow, the edges fade instead.

## Motion

`--ease-out: cubic-bezier(0.16, 1, 0.3, 1)` for interaction,
`--ease-pop: cubic-bezier(0.22, 1, 0.36, 1)` for anything opening over the
page. Transform and opacity only.

- **Page arrival:** blocks inside `<main>` fade and rise in, staggered.
- **Segmented control:** one thumb slides between options.
- **Theme change:** a view-transition crossfade. `ThemeContext` wraps the
  switch in `document.startViewTransition`, the browser snapshots the old and
  new page and fades between them for 280ms on the compositor, so nothing is
  restyled frame by frame. Without view transitions, or under reduced motion,
  the switch is instant. Editing a custom theme does not crossfade: it runs
  on every drag frame.
- **Week report:** bars grow from their baseline and grid cells settle in,
  staggered, once on arrival. Nothing loops.
- **Places:** the map is centred once and then moved with `panTo`, so a new
  pin or a chosen place glides into view rather than cutting to it.
- **Lately:** a fixed window that drifts upward when there is more than fits.
  Driven by `requestAnimationFrame` on a transform, handed back to native
  scroll the moment it stops, so a paused feed scrolls normally from where it
  stopped. Stops on click, wheel, touch, keyboard focus, or its pause button.

Under `prefers-reduced-motion` there are two mechanisms. In the signed-in app,
`components/app.css` collapses every animation and transition duration to 1ms
(and `index.css` turns off the theme crossfade), and the feed never moves. On
the landing page, `pages/landing.css` disables animation and transition
outright and shows every revealed block in its final position.

## Components

**Focused first, grown with use.** A new browser starts *Focused*: goal rings,
the week card, the Entry field and Lately, with a rail of Today, Goals, Report
and Settings. Everything else is a module (`lib/modules.js`): Entry (on from
the start), Calendar, To do, Timer, Notes, Activity, Clock & weather, Places,
Together, History. The dashboard ends with
"Add to this page", a list (not a card grid) of what is not on yet, which goes
away when nothing is left. Together, History and Activity turn themselves on
when there is something to show. A browser with two weeks or more of logging
starts on *Everything*, today's full layout. Settings opens with "What Mordi
shows": the Focused/Everything segments and a switch per module. The page you
are on always shows in the rail, whatever the modules say.

- **Shell** (`.app`) — 76px labelled rail on desktop, bottom tab bar under
  860px (at most five tabs: Today, Goals and Report stay, the first other
  section that is on joins them, and the rest sit behind a More sheet, which
  is the marked tab when the page you are on is in it), a solid top bar with the page title, rearrange toggle, primary action,
  the clock (hidden under 560px), colour button and the account, which opens
  Settings. Log out lives in Settings only.
- **Week card** (`.pass`) — the count against the target ("8 of 24"), which
  counts up on arrival and again to its new total whenever an entry is logged,
  popping once as it goes, and a pace line for today ("On pace", "Ahead by
  2", "3 behind for Thursday"), with the range and percent small beside it.
  Two facts: goals on target, best day. A Mon–Sun strip of day chips, each a
  bar of its day filled to the share of the week's busiest day, with the
  count written on it; a missed day is dashed, a day ahead is faint, today
  has a ring; each opens the month calendar. One action: Log today. The
  weather chip sits on its own row along the card's top edge, right-aligned,
  so it never sits over the facts beside it; the clock lives in the top bar.
- **Goal icons** — every goal shows one: its own, else its category's, else a
  thumbtack. One drawn set in `lib/categories.jsx` (twenty-one marks, 24 grid,
  1.9 stroke, never emoji), picked from a radio-group grid in the goal form
  behind "Choose an icon". People add their own categories (a name and an
  icon) from the goal form or the Goals page's Categories dialog.
- **Goal rings** — conic progress per goal, dashed when nothing is logged, the
  goal's icon above the count; draggable, arrow keys to move.
- **Goal cards** — matte cards on the Goals page: the goal's icon on an accent
  tile, title, category, usual place, target, and the week as seven dots.
- **Timer** — the Clock app's timer in Mordi's materials: a ring that fills
  over an hour with a dot orbiting each minute, large tabular digits, and two
  round buttons that keep their places (quiet action left, forward action
  right). Start, pause, resume, finish, then save or discard. Lives under To do
  in the side card. Stored as timestamps (`accumulatedMs`, `resumedAt`), so it
  survives reloads and sleeping tabs. No discard while on the clock. Its
  two state colours and the nine label colours are the only fixed colours
  outside the theme tokens: `--go`
  (#2f9e55, running) and `--pause` (#d9861a, paused), the same in every theme
  so a running timer always reads the same, and each mixed 50/50 with the ink
  for its label so it clears 4.5:1 on all twenty-six themes.
- **Activity** — a year of logging, one square per day, weeks led by the
  person's week start. Four
  accent steps mixed into the surface: one to four logs map straight to a step,
  and only a heavier day stretches the scale. Clicking a day opens the calendar.
  Scrolls sideways natively on touch and trackpads, drags with a mouse, and
  takes arrow keys when focused; a drag never counts as a click on a day.
  A Year / Month switch (remembered per browser) swaps in one month as a
  calendar of the same squares, rows led by the week start, the
  day number in each, today ringed. The month is one tab stop with arrow keys
  between days, each day named ("2 logs on Fri, Oct 16"), and the month
  summarised once. Paging stays inside the loaded year.
- **Notes** — up to five, pinned first. Markdown with Obsidian's habits:
  `[[Note]]` links, `#tags`, task lists, tables, backlinks. Opening a note shows
  a reading view (a page set at 16.5px on a 64ch measure, with a line of facts
  above and backlinks below); editing is one framed editor with the mode switch
  and drawn formatting icons inside the frame.
- **Calendar** — day, week and month. Drag on the hours to block out time, drag
  an event to move it, drag its edge to resize; all snap to 15 minutes and
  commit on release. Seven named colours, each mixed against the theme's own
  surface and ink. Month is a six-week grid, dots on a phone. Weeks start on
  Monday by default, or Sunday: a Sun | Mon switch in the calendar's toolbar
  (week and month views) and the same choice in Settings → Appearance, saved
  to the account, `lib/weekStart.js`. It is the week everywhere, not only in
  the calendar: weekly targets, pace, the week card, Goals, shared goals,
  reports and reminders all count from it. `.ics` files from
  Google, Apple or Outlook import after a preview, repeating events expanded.
  A Google Calendar can also be connected by its secret iCal address (the
  "Google Calendar" button beside Import, shown only when the server has
  `MORDI_FEED_KEY`): its events sit in the grid in the colour picked for it,
  with a small link mark, and never drag, resize or open the form; they open
  a read-only card that says where they came from.
- **History** — archived goals with what they amounted to; restore or delete.
- **Together** — shared goals. A list of shared goals beside one room that fills
  the window: the week as one row per person and one square per day (filled for
  done, with the count as text beside it), then the goal's thread and a
  composer that grows with the text. People are initials in a disc, never
  photos. The thread fades at its edges instead of drawing a scrollbar; a
  message's Delete shows on hover, or when the message is tapped or tabbed to.
  The room's one motion: a message that arrives while you are there rises in.
  On desktop it opens straight into a goal (unread first); on phones the list
  is the index and a room is its own screen. Invite links land on `/join#code`,
  which says whose goal it is and exactly what joining shares before anything
  happens.
- **Week report** (`/reports/:week`) — a headline sentence on the week-card
  field, then a goal × day table heatmap, entries per day against last week,
  the mood mix and mood by day, tracked time against planned time, and places.
  Every chart has a visually hidden data table.
- **Directions** — A over B on a rail with a swap button, pick either end on
  the map, and all four travel modes asked at once so each shows its time.
- **To do + Lately** — one card: one-line to-dos above (Enter to add, tick,
  clear done), the entry feed below, grouped by day with a gap between days.
- **Entry** — a card of its own at the top of that column (before To do on a
  phone): the heading and one field, styled as the to-do add field, no Add
  button. Enter saves, the field clears and keeps focus. The placeholder is one
  of fifty phrases picked by the clock (`lib/entryPrompts.js`), the same for a
  whole half hour and the same in the Mac and iPhone apps. Two quiet icon
  buttons sit inside the field at its start: a stopwatch ("Time this", only
  while the Timer is on the page with nothing on its clock) and a tag that
  opens the label picker and becomes the chosen label's pill.
- **Labels** — a pill the shape and size of the priority tag, in the label's
  own colour: the colour at 16% over whatever it sits on, and for the words
  the colour mixed 44% toward black on a light theme, 45% toward white on a
  dark one (`light-dark()`, from each theme's `color-scheme`), which clears
  4.5:1 for all nine colours on all twenty-six themes, on a card and on the
  ground; `scripts/check-theme-contrast.mjs` checks every pair. Never the
  accent, so it cannot be mistaken for a priority. The nine colours are fixed
  values in `lib/labels.js`, shared with the Mac app. The picker is the
  priority menu's popover (`hooks/usePopover.js`: portalled into the themed
  root, placed from its button): the labels with a dot and a tick on the one in
  use, None, a rule, "New label…", which turns the same panel into a name
  field and a radio group of nine round swatches.
- **Dialogs** — centred on desktop, bottom sheets under 860px, focus trap,
  scroll lock, Escape, focus restored. The landing page's Sign in / Create
  account uses the same dialog, fields and segmented switch as the app.
- **Select** — a listbox portalled into the themed root, opaque, no scrollbar.
- **Colour picker** — one shared `ThemeGrid`: twenty-six swatches grouped
  Light then Dark, then "Your themes" for the three custom slots. The same
  component is the top bar menu, the Appearance panel in Settings and the
  landing page's picker, so they cannot disagree about order or grouping. The
  top bar button opens it as a group (not a menu).
- **Empty and first-run states** — one centred block at a 40rem measure
  (`.onboard` / `.app-status` directly in `.app-main`): a title, a line, the
  action. Loading, error and first run share the placement, so nothing jumps as
  one becomes the next.
- **Landing** — the same tokens and the active theme as the app. From 1000px
  the hero is two columns, left-aligned: the headline and its actions beside
  the week card, with Lately under the card. Below that it is one centred
  column with the demo under the actions.

## Accessibility

One `h1` per page, regions labelled by `h2`. Every control has an accessible
name. 44px targets on coarse pointers. Focus rings are never suppressed. Moving
content can be stopped from the keyboard. The activity grid is described as a
whole rather than as 371 tab stops. Colour never carries meaning alone.
