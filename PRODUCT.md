# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

People building and keeping everyday routines — habits, recurring tasks, and study or fitness goals — who have abandoned at least one task app before. They arrive as strangers, sign up themselves, and the app has to make sense on first run with no data in it. The daily use is short and repeated: open, see where the week stands, log one entry, leave.

## Product Purpose

Mordi tracks goals with a weekly target and the entries logged against them, so a person can see at a glance whether the week is on track. Success is a user who keeps logging past the first week, because the list maintains itself instead of asking to be maintained.

## Positioning

Goals carry a numeric weekly target (1–7 times per week), and every logged entry is attributed to a day. That pairing is what the product owns: progress is measured against a target the user set, not against a streak the app invented, and a day with nothing logged reads as missed only when the person said the goal was due that day: a goal meant to happen daily, or one planned for that weekday.

## Operating Context

- Web app, phone and desktop, used in short sessions at the edges of the day.
- Routes: landing (`/`), sign in and create account, forgot and reset password (`/forgot-password`, `/reset-password#token`), Terms and Privacy (`/terms`, `/privacy`), dashboard (`/dashboard`), goals (`/goals`), locations (`/locations`), weekly report (`/reports`), settings (`/settings`).
- Auth is email plus password; addresses are case-insensitive. A 15-minute access token is kept in `localStorage`; a 30-day refresh token, rotated on every use, lives in an httpOnly cookie, so a session survives from one day to the next. The frontend calls a same-origin Spring Boot API.
- A forgotten password is reset by a one-time link emailed through Resend: valid for 30 minutes, usable once, only the latest one sent. Setting a new password, by link or from Settings, signs every device out. The forgot form answers the same whether or not the address has an account.
- Deleting an account (Settings, password required) is immediate and total: goals, entries, places, notes, to-dos, events, connected calendars, reports, their own categories and labels, sessions and the person's shared-goal messages all go. A shared goal with other members passes to whoever joined it first; entries others logged against a goal that goes with its owner stay theirs, unattached. A confirmation email is sent once the deletion commits. Nightly backups roll over within 7 days.
- Sign-in tokens carry the account id and are checked against a live account on every request, so a deleted account's token stops working at once.
- The Terms (California law, 13+) and Privacy Policy live at `/terms` and `/privacy`; their facts sit in `frontend/src/lib/legal.js`. Sign-up says that creating an account agrees to both, and the agreed version is stored on the account. When a feature starts collecting something new or calling a new service, the Privacy Policy and the version change with it.
- A companion Locations feature saves places with a map, sharing the same shell.

## Capabilities and Constraints

- Goals: title, optional category (fitness / sleep / productivity / health, or one of up to 20 of the person’s own, each a name and an icon), an optional icon of its own, `targetPerWeek` 1–7, optional planned weekdays (`plannedDays`, a Monday-first 7-bit mask; when set, the target is the number of days picked, and the server keeps the two equal), optional usual place, soft-delete via an `active` flag, `createdAt`. Every goal shows an icon: its own, else its category’s, else a thumbtack. The icons are a fixed drawn set; the backend accepts only their keys.
- Notes: up to five per user, optional title, pinnable.
- To-dos: one line of text, done or not, no description or due date, with an optional label. Finishing one is part of the record: it is stamped with the moment and the person's own day (`completedOn`, sent by the browser), shows in Lately beside entries, and counts in that week's report (a "To-dos done" fact, a "To-dos finished" block, and a sentence in the written summary). To-dos sit beside goals, never inside their targets or percentages. "Clear done" takes finished items off the list but keeps them as history; deleting one removes it everywhere.
- Labels: a name (1 to 24 characters, unique per person whatever its case) and one of nine fixed colours (red, orange, yellow, green, teal, blue, purple, pink, gray), made by the person, up to 30. An entry or a to-do carries one label or none. Labels are private: nobody else sees them, on a shared goal or anywhere. They are set from the Entry field, the log form, an entry in Lately and a to-do's menu, and managed (renamed, recoloured, deleted) in Settings. Deleting a label takes it off what carried it and leaves the items themselves alone. Labels go into the account export, and each exported entry and to-do names its label.
- The week starts on Monday (the default) or Sunday, a choice kept on the account (`GET`/`PUT /api/account/preferences`). Every weekly count runs from it: targets, pace, the week card, Goals, shared goals (each person sees their own week), reports and reminders. Reports already written keep the dates they were written for. Any day of the current week up to today can be logged from the dashboard's day strip, through the month calendar; later days and earlier weeks cannot.
- Entries ("behaviors"): note, mood (great / good / neutral / bad / terrible), `completed` boolean, `logDate`, optional link to one goal, optional place, an optional label, and an optional `durationSeconds` for sessions saved from the time logger (0 to 7 days).
- Entry: one line on the dashboard for what you just did. Enter saves it as a done entry for today with no goal, mood or place; it lands in Lately like anything else logged, with the same Undo. It can carry a label, and can start the timer with what was typed instead of saving it. It is a module, on for a new account, and switched on once for anyone who chose their modules before it existed (the `mordi-entry-introduced` marker in the browser; switched off after that, it stays off).
- Entries are done-or-not; there is no partial state, and adding one would be a backend change.
- Weekly progress, streaks, and the goal × day grid are computed in the browser from `GET /api/goals` and `GET /api/behaviors/range`; the backend has no streak or per-goal aggregation.
- A `Report` entity exists (weekly totals, completion rate, most common mood) but no per-goal or per-day breakdown.
- Server timestamps are stored without a timezone, so times of day are not shown to users — dates only.
- Planned days repeat every week. A goal with them is due on those days: the week card's pace counts the planned days so far, an empty past planned day reads as missed, the calendar shows the goal on its days (filled once done), and the report outlines them. A done entry on another day still counts toward the target. Goals without planned days work as before: any days count.
- Connected Google Calendars: up to five per person, by the calendar's secret iCal address, read one way (Google to Mordi; no OAuth, nothing written back). The server stores the address encrypted (AES-256-GCM under `MORDI_FEED_KEY`; without the key the feature is off), copies events from 30 days back to 180 days ahead into the calendar as read-only events, and refreshes every 15 minutes for anyone active in the last 30 days; others catch up when they open the calendar. Copies never count toward goals, outcomes or the week report.
- Reminders: opt-in Web Push, once a day at the person's chosen hour, only when a goal still has days left. A goal with planned days is only mentioned on one of them, until it is done that day.
- Shared goals ("Together"): an owner shares a goal by invite link (7-day, revocable, hashed at rest); up to 8 people each log it themselves. Members see each other's names and which days each marked it done, never notes, moods, places or labels. Each shared goal has one message thread among its members; there is no messaging between arbitrary accounts, no user search, and no shared calendar or notes.

## Brand Commitments

- Name: Mordi. Apple's pairing: the platform's sans (San Francisco, Inter elsewhere) for the interface and every number; the platform's serif (New York, Source Serif 4 elsewhere) for titles and reading. No third face: numbers are the sans with tabular figures.
- The user has pinned a **matte** finish: no gradients, gloss, translucency, or background wash anywhere, on the app or the landing page.
- Twenty-six user-selectable color combinations, sixteen light and ten dark. The combination applies site-wide, landing page included, and **Sorbet** is the default. The cream-and-red `paper` combination remains one of them.

## Evidence on Hand

- Real, working API for goals, entries, locations, auth, and weekly reports.
- No customer, testimonial, benchmark, press, or usage numbers exist. Any figure shown in a screenshot or demo is illustrative and must be labeled as such.
- No screenshots of the built app are committed. The browser available in this workspace renders into the session rather than to disk, so design review here reads source plus live DOM measurements.

## Product Principles

1. The week is the unit. Every surface answers "where am I this week?" before anything else.
2. Measure against the user's own target. Never invent a goal, a streak rule, or a guilt mechanic they did not set.
3. Logging is one action. Anything that makes logging slower is a regression, whatever it adds.
4. Say only what the data supports. No fabricated insight, no trend claims the records cannot carry.
5. Empty is a first-run state, not an error. A new account should still show what the app is for.
6. Start focused and grow with use. A new account sees the goals and the week; the rest is added by the person or appears once it has something to show. Too much at once was the most common feedback.

## Accessibility & Inclusion

Keyboard operable throughout, visible focus, WCAG AA contrast for text (verified numerically, not by eye), and respects `prefers-reduced-motion`. Touch targets are at least 44px on coarse pointers; with a mouse, secondary controls may go to 36px with clear spacing. Color alone never carries meaning — progress states also read as text.
