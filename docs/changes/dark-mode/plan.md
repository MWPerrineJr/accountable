# Plan: dark mode

Builds what `intent.md` asks for. Frontend and docs only: no backend, database or API change, and no new dependencies.

**Every step is done.** The spec was updated first; the code now matches it.

## How it works

- **The mode is a class on `<html>`.** Dark mode adds `class="dark"` to `<html>`. Light mode is the page with no class, so today's light styles stay the default.
- **Tokens do the switching.** Tailwind v4 turns each `@theme` token into a CSS variable, and its classes (`bg-page`, `text-ink` and the rest) read those variables. One `.dark { … }` block in `index.css` gives every token its dark value. Components use tokens only, with no `dark:` classes and no hex values, so colors stay in one place.
- **Charts use the same tokens.** Recharts draws SVG, and SVG `fill` and `stroke` accept `var(--color-ink)`. The charts pass token names in place of hex, so they switch with the page and need no re-render.
- **The choice is saved in the browser.** `localStorage` key `accountable-theme`, value `light` or `dark`. A few lines of script at the top of `index.html` read it and set the class before React starts, so a dark-mode page never shows white first. If storage can't be read, the page stays light.

## Tokens

The light values are the ones in the code today. Dark values follow the brand skill: page `#04232E`, black panels, Sea Mist ink, and the brand's darker small-text colors swapped for lighter ones. Sea Green and Marigold small text are lightened, not used at full strength, as the brand asks. These values match the Colors table in `docs/spec.md`.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `page` | `#F0F4F5` | `#04232E` | Page background |
| `panel` | `#FFFFFF` | `#000000` | Panels, cards, dialogs, tables |
| `ink` | `#073B4C` | `#CDD8DB` | Text, the Won stage, the main chart marks, the active nav pill |
| `on-ink` (new) | `#FFFFFF` | `#073B4C` | Text on an `ink` fill: the active nav pill, the Won badge, the chart hover label |
| `on-bright` (new) | `#073B4C` | `#073B4C` | Text on Sea Green, Marigold and Coral, which stay Midnight in both modes |
| `muted-text` | `#4E6973` | `#8FA6AD` | Labels, secondary text |
| `lines` | `#E2E9EB` | `#1C3B46` | Row dividers, gridlines |
| `subtle` (new) | `#9DB0B6` | `#5E7A84` | The follow-up checkbox outline, disabled funnel arrows |
| `info-text` | `#0B7FA5` | `#4FB8DC` | Links, small Cerulean text |
| `alert-text` | `#C9204A` | `#FF6B8D` | Small red text |
| `alert-badge` (new) | `#C9204A` | `#C9204A` | The fill of the "Late" badge, with white text in both modes |
| `alert-tint` | `#FDEEF2` | `#3B1220` | Late and overdue rows |
| `green-text` | `#047A5C` | `#51E2BC` | Small Sea Green text |
| `qualified-text` (new) | `#8A5D00` | `#FFD47D` | Small Marigold text (the Qualified stage) |
| `proposal-text` (new) | `#A8411F` | `#F78C6B` | Small Coral text (the Proposal stage) |
| `qualified-on-tint` (new) | `#6B4800` | `#FFD47D` | The Qualified contact status badge on its Marigold tint |
| `lost` (new) | `#CDD8DB` | `#3E5761` | The Lost stage fill, the note dot in timelines |
| `sea-green`, `marigold`, `coral`, `cerulean`, `raspberry`, `sea-mist` | unchanged | unchanged | Brand fills, the same in both modes |
| `shadow-soft`, `shadow-lift`, `shadow-pill` (new), `shadow-segment` (new) | today's Midnight shadows | black shadows | The four shadows in use today |
| `lift-edge` (new, after the review) | `transparent` | `lost` (`#3E5761`) | A thin ring on a card being dragged, whose shadow hardly shows in dark mode |

- **Stage colors:** New Sea Green, Qualified Marigold, Proposal Coral, Negotiation Cerulean, Won `ink`, Lost `lost`. Text on Won uses `on-ink`, and text on Lost uses `ink`, so the Lost badge reads Midnight on Sea Mist in light mode and Sea Mist on slate in dark mode.
- **Contrast in dark mode,** worked out for these values on page and panel: ink 11.2 and 14.4, muted text 6.4 and 8.2, info text 7.2 and 9.2, alert text 6.0 and 7.7, green text 10.1 and 13.0, Marigold text 11.7 and 15.0, alert text on its tint 6.0, Sea Mist on Lost 5.3, Midnight on Sea Mist 8.3. The contrast test in step 6 confirms them, and any value that fails is adjusted there.
- **shadcn/ui's names** (`--background`, `--card`, `--border` and the rest) stop holding their own hex values and point at the brand tokens instead, such as `--background: var(--color-page)`. They then follow the mode with nothing more to do, and the light values don't change.

## Steps

Work in this order, with two stops:

- **Before step 1: light-mode baseline. Done.** Screenshots of the 9 routes are in `tmp/dark-mode-baseline/screens/`, which git ignores. `tmp/dark-mode-baseline/screens.spec.ts` takes them on the e2e servers and seeded data, with the browser clock frozen at 23:59 today so the time fields don't change. A second run, a minute later and after a fresh seed, matched to the pixel. The sample data is dated from the day it's made, so the baseline only compares on the day it was taken, 10 Dec 2026. On a later day, take it again from the commit before this change (`a6253c3`) in a git worktree, then compare. The baseline and its script stay on this machine and aren't committed: font rendering differs from one machine to another, so the screenshots would fail in CI or on another computer.
- **After step 3: dark-mode checkpoint. Done.** The user kept black panels and the Lost slate, and asked for the two faint chart fills to be stronger in dark mode: the revenue area (12% in light, 22% in dark) and the Value bars of Open pipeline by stage (35% and 60%). Their strength is a variable in `index.css`, `--chart-area-opacity` and `--chart-value-opacity`, set in `:root` and `.dark`. Turn on dark mode by adding the `dark` class in the browser (the toggle comes in step 5). Take dark screenshots of the Dashboard and the Pipeline and check them with the user before any tests are written. Things to look at:
  - whether black cards stand out enough from the `#04232E` page, now that the shadows hardly show;
  - the Lost slate;
  - the charts.

  If black panels are too hard to tell apart, a lighter panel would depart from the brand, so the user decides. Any color changed here is updated in the Tokens table and the spec's Colors table.

1. **Tokens: `frontend/src/styles/index.css`. Done.** Two things the build found:
   - Tailwind 4.3 only emits the tokens a class uses, so `var(--color-coral)` in `stages.ts` pointed at nothing. The tokens are in `@theme static`, which emits them all.
   - Tailwind copies a shadow's color into its class, so a `.dark` value for `--shadow-soft` would do nothing. Each shadow takes its color from a variable (`--shade-soft` and so on), set in `:root` and in `.dark`.
   - shadcn's `--input` points at the `lost` token: Sea Mist in light mode, as before, and slate in dark mode.
   - Add the new tokens to `@theme`, with their light values.
   - Point the shadcn names at the brand tokens.
   - Add the `.dark` block with every dark value, and `color-scheme: dark`, so scrollbars and form controls turn dark too.
   - **Done, as a review fix:** add `@custom-variant dark (&:where(.dark, .dark *));`. The shadcn/ui files (`button`, `checkbox`, `dropdown-menu`, `input`, `select`, `switch`, `textarea`) use 19 `dark:` classes, and Tailwind v4 applies those when the device is set to dark, not when the page has the `dark` class. Without this line they'd ignore the toggle, and a device set to dark would darken form controls in light mode, as it already does today. With it, they follow the toggle and need no other change.
2. **Stages: `frontend/src/lib/stages.ts`. Done.** The `color`, `ink` and `text` of each stage become `var(--color-…)` strings for the tokens above, in place of hex.
3. **Components: hex and fixed white/black replaced with tokens. Done.** The initials' tint uses 18.04%, the exact share the `2E` suffix gave, so light mode stays the same to the pixel. Light mode matches the baseline on all 9 routes.
   - `dashboard/Charts.tsx`:
     - the `INK`, `MUTED`, `LINES` and `SEA_GREEN` constants become token variables;
     - the white fills on the hollow point and on the hatch background become `panel`;
     - the legend's Cerulean becomes the token;
     - the hover label uses `bg-ink text-on-ink`.
   - `components/Timeline.tsx`: the dot colors become tokens (stage change `ink`, call `marigold`, email `cerulean`, note `lost`). Icons on the dots use `on-ink`, `on-bright` or `ink`, depending on their fill.
   - `pipeline/DealCard.tsx`: the initials' tint is built today by adding `2E` to a hex value, which can't work with a token. It becomes `color-mix(in srgb, <stage color> 18%, transparent)`, which gives the same tint. **Done, after the review:** the card being dragged also has `ring-1 ring-lift-edge`, which shows only in dark mode.
   - `components/TopBar.tsx`: the active pill uses `text-on-ink`, and the pill's shadow uses `shadow-pill`.
   - `components/Segmented.tsx`: `shadow-segment`.
   - `components/Badges.tsx`: the Qualified status uses `qualified-on-tint`, and "Late" uses `bg-alert-badge`.
   - `dashboard/FollowUps.tsx`: `border-subtle bg-panel`. In dark mode the checkbox's own `dark:bg-input/30` (shadcn/ui) wins over `bg-panel`, so it shows a faint slate like every other field in dark mode. Kept: forcing `bg-panel` would also cover the Sea Green fill when it's ticked.
   - `dashboard/Funnel.tsx`: `disabled:text-subtle`.
   - `dashboard/RecentActivity.tsx`: `border-panel`.
   - Kept as they are: `text-white` on Raspberry and Cerulean fills (the brand's pairing in both modes), and the dialogs' `bg-black/50` backdrop.
4. **Mode helpers: `frontend/src/lib/theme.ts` (new). Done.**
   - `readTheme()` returns the current mode from the `<html>` class.
   - `setTheme(theme)` sets the class, saves the choice and tells any listeners. If storage fails, it still switches for this visit.
   - `useTheme()` is a hook built on React's `useSyncExternalStore`, so every component that reads the mode updates the moment it changes. The toggle and the toasts both use it.
   - **Done, after the review:** while anything reads the mode, the page listens for the browser's `storage` event, so a switch saved in another tab applies here too.
   - The storage key is a named constant. The script in `index.html` also uses it, and a comment in each place points to the other.
5. **Toggle: `frontend/src/components/ThemeToggle.tsx` (new), placed in `TopBar.tsx`. Done.**
   - An icon button on the right, before "Recently deleted": a moon in light mode and a sun in dark mode, with `muted-text` turning `ink` on hover like the links beside it.
   - Its accessible name is "Switch to dark mode" or "Switch to light mode", and it works from the keyboard.
   - The right-hand cell of the top bar becomes a small row holding both items. In light mode, nothing else in the top bar moves.
   - Toasts: in `components/ui/sonner.tsx`, `theme="light"` becomes the mode from `useTheme()` (step 4), so Sonner's own styles for the Undo toast switch too. The comment "Light mode only (R24)" is removed.
6. **Unit tests (Vitest). Done.** The toaster test is `components/ui/sonner.test.tsx`. What the build found:
   - Vitest's `css: false` empties every CSS import, `?raw` included, so the contrast test read nothing. `vite.config.ts` now has `css: { include: [/index\.css/] }`, which leaves only `index.css` alone.
   - The contrast test also checks text on tints: the status badges and the card initials on their 18% stage tint. The light-mode initials on Negotiation cards reach 3.7:1, a fourth exception that's been there since the MVP. The spec's Concern 7 now lists it, and the test holds it to 3:1 with the other three.
   - Breaking a dark color on purpose made the test fail, so it does catch a regression.
   - `lib/theme.test.ts`: reading the mode, switching it and saving it, still switching when saving throws, following a choice saved in another tab, and no longer listening once nothing reads the mode.
   - `components/ThemeToggle.test.tsx`: the button's name changes with the mode, clicking switches it, and the choice is saved.
   - A test that the toaster gets the current mode and follows a switch.
   - `styles/contrast.test.ts`:
     - reads `index.css` and takes the light values from `@theme` and the dark values from `.dark`, so the colors still live in one place;
     - checks a list of text and background pairs in both modes, at 4.5:1 for small text and 3:1 for large text;
     - holds the exceptions in the spec's Concern 7 to 3:1 in a separate, named list, so nothing else can slip under 4.5:1 and they can't get worse: white on Cerulean and on Raspberry in both modes, and, in light mode only, `info-text` on every background but `panel` (Page, the Cerulean initials tint, the Alert tint, a late Deals row, a table row under the mouse). In dark mode those `info-text` pairs must reach 4.5:1.
   - Update `components/Badges.test.tsx`, `lib/stages.test.ts` and `components/TopBar.test.tsx` so they expect tokens in place of hex values. **Done** for the first two, with steps 1–3, so the checks stay green. `TopBar.test.tsx` asserts no colors, so it needs no change.
7. **End-to-end test: `e2e/theme.spec.ts` (new). Done.** Three more tests than listed: a saved dark choice is dark before React runs, with the app's script replaced by an empty one, which checks step 8 on its own; the page opens light when storage can't be read; and a second tab follows a switch. The last two came from the review.
   - The app opens in light mode.
   - The toggle switches to dark mode, and the page background becomes `#04232E`.
   - After a reload it's still dark.
   - The toggle is there and works on every route in the spec.
   - Switching back to light also survives a reload.
   - With the device set to dark (`page.emulateMedia({ colorScheme: 'dark' })`) and the app in light mode, a form input has the same background as with the device set to light. This checks the `@custom-variant` line from step 1.
   - There are no console errors (the existing fixture checks this).
8. **Script that runs before the page appears: `frontend/index.html`. Done.** It reads the saved mode inside a `try`, adds the `dark` class to `<html>` when the saved value is `dark`, and does nothing else.
9. **Docs. Done.**
   - In `docs/spec.md`:
     - Already done, before the build: R24 drops "light mode only", and the new R25 covers the mode (the spec adds numbers rather than reusing them). Concerns 7 and 8 cover dark mode, and the new Concerns 9 and 10 cover where the choice is kept and chart contrast. The Colors table has a Dark column. The top bar, the visual sections, the Testing table and "When a change is done" all cover both modes.
     - At the end: check that the spec still matches what was built, and fix any detail that changed during the build, such as a color adjusted at the checkpoint. Done: Concern 7 lists every exception, Concern 10 and R25 point to it without a count, and the chart descriptions say the two faint fills are stronger in dark mode. After the review, the spec also covers other tabs following a switch, the Lift edge, and the two fixed colors components keep.
   - Update `docs/STATUS.md`.

## Verification

- `npm run check` passes.
- **Light mode unchanged:** run `npx playwright test -c tmp/dark-mode-baseline/screens.config.ts`, which compares every route with the baseline pixel by pixel (see the baseline stop above for when it has to be taken again). The only difference allowed is the toggle in the top bar, so the run hides it with `tmp/dark-mode-baseline/hide-toggle.css` (it keeps its space). A mask would paint a box the baseline doesn't have. Done: all 9 routes match.
- **Dark mode by eye in Chrome:** every page, the dialogs, toasts, the delete dialog, dragging on the board, and each chart's hover label, checked against the brand. No console errors.
