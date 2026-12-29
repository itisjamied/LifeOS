# 2027 expansion checklist

- [x] Inspect architecture and persistence: TanStack React, Supabase/RLS, dated task completions, existing calendar recurrence.
- [x] Extend shared recurrence, variants, overrides and schema without replacing legacy cycle data.
- [x] Integrate editors, today, calendar, 28-day look ahead, home, history and statistics.
- [x] Add independently configurable top/bottom navigation with persistent settings and protected overflow access.
- [x] Add nutrition, hydration, editable target ranges, history/trends, cookbook, meal plans, groceries and optional wellness.
- [x] Add account-scoped idempotent 2027 import: 45 habits / 65 variants, cumulative goals, finite projects, hairstyle plans and quarterly curriculum.
- [x] Focused model/database tests pass. Final regression/build/lint results below.
- [x] Apply migration to the live app database (user confirmed).
- [x] Initialize the 2027 library (user confirmed new routines appear in the editor).
- [ ] Verify live desktop/tablet/mobile interactions after migration.

## Setup

Apply `supabase/migrations/20261228160000_expand_lifeos_2027.sql` to the database referenced by `.env`'s `VITE_SUPABASE_URL`. It is wrapped in a transaction and can be replayed safely to update functions if an earlier version was applied. The existing `supabase/config.toml` project identifier differs from the running app, so do not assume it identifies the app database.

For this existing database, the Supabase SQL editor can run the migration file directly. For a CLI-managed deployment with synchronized migration history, explicitly link the correct project, inspect `supabase db push --dry-run`, then apply the pending migration normally.

Run `npm run dev` (or rebuild/redeploy the app), sign in, and use the settings import action. The server derives ownership from `auth.uid()`; it does not accept another user's ID. Importing again adds missing items without updating previously imported records. Nutrition targets and curriculum settings also use insert-only initialization. No fabricated completions, food entries, appointments or financial transactions are created.

Live migration/import completion was not verified: browser attachment failed with a network-policy error, and native-browser input was unreliable (`noWindowsAvailable` and changing app state). A separate blank SQL query was opened; no successful schema execution was observed. The signed-in settings view and existing Today routines were readable, but the import click produced no verifiable result. Safe migration replay and the idempotent import action allow setup to resume without overwriting user data.

## Architecture and defaults

- Shared date-only recurrence uses actual local calendar days and Monday weeks. Short-month and leap-day dates that do not exist are skipped. The maintenance anchor is January 4, 2027; calendar rules start January 1.
- Calendar habits are read-time projections, not duplicate events. Stable identity is `(task_id, original occurrence date)`, including after a move. One completion RPC updates the original completion and clears an intentional-skip override atomically.
- Legacy 28-day schedules remain stored and editable. The grid now projects actual dates over an editable 28-day window so monthly and annual habits also appear.
- Small account-owned documents in `lifeos_records` hold nutrition, preferences, goals, projects, curriculum and occurrence overrides. Existing tasks, variants, schedules, calendar events, journal pages and completion tables remain their respective sources of truth. Date-range reads paginate completion and document records.
- Full/low-energy/recovery modes change required subsets for a day. Definitions remain intact; optional steps remain visible. Essential routines remain accessible, and individual optional routines can be intentionally skipped.
- Meal/water/photo-derived subtasks are computed from real records without writing synthetic completion history. A manually saved completion overrides automation for that occurrence.
- Weekly flexible defaults: movie night Saturday; curriculum Tuesday/Thursday; no fixed start times. Monthly home/life resets use the first Saturday. Edit these defaults or move individual occurrences.
- Existing equivalent names and recognized legacy aliases (`oral am/pm`, `skin am/pm`, `shave`, `shower`, `skincare`, `read`, `journal`; decorative characters are ignored) are reused by leaving them untouched. Their customized schedules are deliberately not replaced by seed defaults. Broader mixed legacy routines remain separate.

## Scope and limitations

- Habit occurrence editing supports date, time, duration, variant, skip/not-applicable, this-and-future rules, and entire-series editing through the existing routine editor. Unique occurrence subtasks use an existing variant; arbitrary occurrence-only subtask definitions are not added.
- Calendar events retain their existing occurrence/entire-series edit scopes; this-and-future splitting is implemented for habits.
- Project task dates are planning dates stored in the project, not invented calendar appointments. Goals and savings use editable period-specific cumulative progress, separate from routine completions and financial transactions.
- Curriculum activation enforces the configurable elective limit on the server. Finite license/closet projects are shown alongside their quarterly elective plans; previous subject sessions remain stored when parked.
- No reminder delivery system existed, so this change does not add notifications.
- Automated tests cover persistence and models. Live browser/responsive/theme verification remains pending because of the browser-control errors above.

## Validation

Validation: all 111 tests pass, including recurrence, overrides, calendar synchronization, nutrition, RLS, seed idempotency, migration replay and navigation persistence. Type checking and production build pass. Lint has zero errors and four existing warnings (three Fast Refresh warnings and the existing variant editor dependency warning). The build emits the existing Node 20.18 version warning; use a supported Node release for deployment. Commands: `npm run test:2027`, existing calendar/image/photo/database suites, `npm run typecheck`, `npm run lint`, `npm run build`.

## Follow-up: imported routines and Today

The user confirmed the SQL migration and import ran. New definitions intentionally start January 1, 2027 (maintenance anchor January 4), so they do not appear on December 28. The editor previously counted only legacy slot rows and misleadingly displayed zero scheduled days for recurrence-based routines. Fixed the list summary and replaced the empty legacy grid with a dated recurrence preview for these routines. Today now offers a preview button for upcoming routines. Existing habits retain their original names, including when matched by import aliases. No re-seed or database update is needed for this display fix. Live browser attachment remains unavailable; current live record contents were not directly inspected.

## Follow-up: warm-up rollover and mobile routine cards

- Emoji-leading habit names now place their emoji in the tile and show clean text beside it. User-selected custom variant symbols remain available.
- Today uses an ellipsis action button opening the existing occurrence dialog; category, completion and calendar filters have been removed. Time-of-day and intensity controls remain.
- The settings action is now **start my warm-up week**. It completes the full library without legacy alias reuse, then persists an account-owned transition in existing preferences. No additional SQL migration is needed. Repeating it preserves existing seeded routines and the original retirement snapshot.
- The transition retires the captured older task IDs starting December 28, 2026, without deleting definitions or completions. Historical dates still resolve to those routines; the editor can include retired routines explicitly.
- December 28–January 3 generates introductory daily/weekly routines from the current definitions. Infrequent resets and cycle treatments do not count as missed during that week. The 28-day maintenance anchor stays January 4. No hairstyle installation/removal appointment or completion is invented; the first default wash remains January 10 after the weekend rebraid.
- Activation requires the signed-in settings action. The browser connector still rejects attachment because its network policy is unavailable, so this account update could not be applied from this session.

Warm-up follow-up validation: all 100 tests pass; typecheck and production build pass; lint has no errors and the same four existing warnings. The routine editor, legacy schedule editing and generated-date preview remain present.

- [x] Simplify mobile habit cards and integrate emoji tiles.
- [x] Implement and test the dated warm-up/retirement transition without schema changes.
- [ ] Activate **settings → start my warm-up week** in the signed-in account (browser attachment remains blocked).

## Follow-up: compact calendar controls

- Removed the top navigation bar and its settings controls; bottom navigation, more, and settings remain accessible. Previously saved top preferences are retained without rendering another bar.
- Habit visibility and category selection are inside the Calendars dropdown. Photo mode uses a camera icon with its existing accessible toggle.
- Search starts as an icon, expands and focuses an input on demand, and closes/clears with its close button or Escape. On mobile, the expanded search occupies a full utility row.
- Calendar labels use 12-hour wall-clock times with hours and minutes only. Event and habit time editors trim database seconds for display and use minute steps. No database or seed changes are required.

Compact-calendar validation: 44 calendar tests pass, including 12-hour formatting and minute-only input values. Typecheck and production build pass; lint has zero errors and the same four existing warnings.

## Follow-up: independently packed calendar days

- Overview, horizontal and weekly views now render independent daily lists instead of shared event lanes. Each day stacks from the top; the tallest day determines the row height. Removed fixed minimum strip/weekly-footer heights that added empty space.
- One shared agenda comparator puts timed entries first, chronologically, then untimed events and flexible habits. The daily agenda uses the same ordering and group headings. This remains a list calendar, with no hourly grid or duration-sized time blocks.
- Multi-day entries appear on each covered date with continuation arrows and retain their original occurrence identity, editing behavior, posters and credits. Header highlights/birthdays and notes remain intact.

Agenda-layout validation: all 105 tests pass, including timed-first ordering, independent daily lists, and preserved multi-day occurrence identity. Typecheck and production build pass; lint has zero errors and the same four existing warnings. Monthly notes scroll within their assigned rows so they do not stretch quiet weeks.

Width follow-up: daily-stack entries explicitly stretch across the day column (with their existing edge gutters), overriding the legacy start alignment that made short entries shrink to their text width. Independent heights remain unchanged.

## Follow-up: connected multi-day bars

- Multi-day events again render as one connected bar across their covered date columns, in a dedicated band above daily entries. Overlapping multi-day events use separate compact lanes; cross-week continuations retain their original occurrence identity and continuation arrows.
- The lower daily lists contain only single-day entries, ordered timed-first, then flexible/all-day. Their full widths and independent heights are preserved. The daily agenda also puts multi-day events first.
- A shared entry renderer preserves posters, credits, opening/editing behavior and date-range tooltips without duplicating a spanning event into daily cards. No persisted data changes are needed.

Connected-bar validation: all 107 tests pass, including single spanning bars without duplicate daily cards and continuation across week boundaries. Typecheck and production build pass; lint has zero errors and the same four existing warnings.

## Follow-up: natural routine sequencing

- Added a shared qualitative flow for all 45 seeded routines. Morning prep precedes fitness; wash/body care follows; curriculum is later in the morning. Home/grocery/meal-prep tasks precede fine maintenance. Evening care/check-ins precede night reflection, reading and movie night. Lash/manicure removal variants move to evening.
- Today now groups the ordered routine into morning, midday, flexible, evening and night. Timed routines appear in their actual day part instead of a separate block before morning prep; explicit times stay chronological within each period.
- Calendar-visible flexible habits carry the same derived ordering, below continuous events and fixed-time appointments. No artificial start times, schedule changes, new records or re-seeding are required. Existing edited day parts and reorder indexes are respected; an untimed movie night stays last in its period.

Routine-flow validation: all 111 tests pass, including complete library coverage, workout/body-reset/curriculum sequencing, movie-night placement, matching calendar order and explicit-time overrides. Typecheck and build pass; lint has zero errors and the same four existing warnings.

## Follow-up: cleaner Today and flexible activities

- Today uses distinct sunrise, sun, sparkle, sunset and moon symbols. Day-part labels have no emojis; habit tiles retain theirs. The sparkle group is now **anytime**.
- Intensity is a compact, keyboard-accessible Recovery / Low / Full radio control with a sliding selection indicator. Existing daily persistence and required-step behavior remain.
- Reading, daily photos, creative journaling, curriculum, errands, resets and untimed maintenance use Anytime by default. Explicit occurrence times and edited day parts still take precedence. Morning/evening care and night-specific routines keep their anchors.
- **Daily movement** combines fitness and pre-workout prep. Class variants include snack/water/dressing/travel; an at-home deep-stretch alternative has no class prep, fixed time or calendar event. The at-home option is selected through the existing occurrence variant picker and belongs in Anytime. Existing class recurrence and times are unchanged.
- A one-time, account-scoped upgrade runs on the next routine load: it retains fitness task/variant IDs, renames the default fitness title, updates untouched imported step subsets, adds the home alternative and disables the separate prep task. Customized step subsets and schedules remain intact; existing completion rows are not modified. A persistent marker prevents repeating the upgrade. Stable home-variant identity makes retries and simultaneous tabs converge. New imports include the same definitions. No new SQL migration or re-import is required.

Validation: all 114 model/database tests, type checking and production build pass. Lint has no errors and the same four existing warnings. Live signed-in visual verification remains pending.

## Follow-up: app-wide sound and touch feedback

- Added three original Sound-generated effects: a soft navigation/tap pop, a brighter checkbox pop and a short completion chime. Mono MP3 exports total about 11 KB; trimmed silence, softened levels and checked decoding, duration and headroom. Original WAVs and matching private continuation files were saved separately from the shipped assets.
- A shared listener covers buttons, links, tabs, switches, checkboxes, radio buttons and selects across routes, including dialogs that stop event bubbling. Typing is silent. Today uses explicit feedback after completion saves succeed, with no duplicate generic sound or unmanaged vibration.
- Settings → **Sound & touch** provides independent sound/vibration switches, volume, and previews. Preferences persist on each device and synchronize between its tabs. Vibration controls reflect browser API support; no desktop/mouse/keyboard vibration is requested. Touch/pen interactions can use short pulses on supported phones/tablets; physical hardware and OS settings determine whether they are felt. Unsupported devices retain audio and visual behavior.
- Audio starts only after interaction. Hidden pages stop/suspend playback, stale requests are dropped, rapid interactions are throttled and clips do not stack. Muting immediately stops pending/active sound. Unsupported/denied audio, unavailable storage, bad asset responses and missing vibration APIs fail quietly.
- The PWA service worker includes versioned sound assets in its offline shell and no longer serves HTML as a missing audio fallback. Home-screen installation uses the same browser capability checks; it does not require a native app wrapper or database migration.

Validation: all 124 tests pass, including 10 feedback tests covering SSR, gesture unlocking, native controls, preference independence, touch-only vibration, visibility, stale decoding, muted requests, blocked capabilities, failed downloads and offline assets. Typecheck and production build pass; lint has no errors and the same four existing warnings. Real-device listening, vibration strength and signed-in visual verification remain pending. Use the two Settings previews to check the actual phone/tablet; browser API availability alone cannot confirm vibration hardware.

Sound refinement: routine navigation, opening/closing controls, selects and undo taps are now silent by default; their optional touch feedback remains. Checkoff bubble pops and completion chimes remain enabled. The sound-enable preview uses the checkoff pop. All 10 feedback tests and typecheck pass, including a regression check for silent navigation/disclosures.

Softer navigation feedback: restored opening/closing/navigation sounds using a new 180 ms bubble-pop edit of the existing checkoff effect. Lower pitch, a low-pass filter, reduced gain and a gentle fade make it softer than the original click. Checkoff/completion assets are unchanged. The versioned tap-v2 asset and PWA cache v5 deliver the new sound to installed apps. All 10 feedback tests and typecheck pass.

## Follow-up: launch into Today

- The root URL redirects to Today; the installed app start URL, Today shortcut and sign-in/signup destination also use `/today`. The manifest ID stays unchanged. The Home dashboard remains available at `/home`, and saved navigation entries pointing to the old Home URL resolve to the new dashboard path without changing the chosen menu items.
- Removed Today’s automation explanation and nutrition/photo-calendar/journal shortcut links. Existing routine tools and configurable bottom navigation remain; no nutrition item was added.
- Updated the PWA cache and included Today in the offline shell. Production build and typecheck pass; lint has no errors and the same four existing warnings.

## Follow-up: mobile routine editing and consistent navigation

- Routine list rows now fill the available width with consistent minimum height. Zero minimum widths on their flex containers, recurrence fieldsets and shared text inputs let long labels shrink instead of widening the page.
- Schedule previews use two columns on narrow phones, expanding with available screen sizes. Schedule/time fields stack on mobile. Legacy 28-day grids retain usable cell widths inside their own horizontal scroll area.
- Legacy day-variant menus now render in a body portal, avoiding clipping and fixed-position containment from blurred cards. Their placement chooses available space above/below the selected cell, clamps to the viewport and closes on page scroll/resize. Options use 44 px minimum tap targets.
- The shared bottom bar has an explicit viewport-relative width and 64 px height across every route. Links, More and Settings have 44 px minimum touch targets. More has a consistent 224 px panel width with viewport constraints and internal scrolling for short screens. Existing selected navigation items and brow habit definitions are unchanged.

Validation: production build, typecheck and all 124 existing tests pass; lint has zero errors and the same four existing warnings. Signed-in mobile visual verification could not be completed: browser attachment requires an unavailable network policy, and native Chrome screenshots returned a blank image.

Day-part icon consistency: Today and Edit routines now share one icon component (sunrise, sun, sparkles, sunset, moon). Edit filters use icon-only controls in the same order, with accessible names/tooltips and pressed states; All remains labeled. The editor’s When choices reuse those icons, and the former Other label is shown as midday. Existing stored day-part values and filtering behavior are preserved. Typecheck/build pass; lint has no errors and the same four existing warnings.

## Follow-up: remove routine intensity

- Removed Today’s intensity control, its daily state/read/write path and all intensity props. Completing a habit checks off its entire variant; required-step rollups always use the full list minus explicitly optional steps.
- Removed reduced-routine and recovery-accessibility controls from the editor, reduced-step definitions from new seeds, and reduced-step mutations from the movement upgrade. Completion RPC calls use the existing full-routine default.
- Derived completion signals no longer read daily intensity or recalculate saved completions using old mode metadata. Historical completion rows remain intact. Existing database columns/old payload keys are retained for compatibility but are not used to change habit requirements; no migration or data deletion is needed. Optional steps, individual skips, wellness and genuine rest/recovery movement variants remain available.

Validation: all 125 tests, typecheck and production build pass. Lint has no errors and the same four existing warnings. Regression coverage verifies legacy mode metadata cannot reduce requirements or mark partially logged routines complete, while historical completions are preserved.
