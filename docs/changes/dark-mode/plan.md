# Plan: dark mode

Builds what `intent.md` asks for. Frontend and docs only: no backend, database or API change, and no new dependencies.

## How it works

- **The mode is a class on `<html>`.** Dark mode adds `class="dark"` to `<html>`. Light mode is the page with no class, so today's light styles stay the default.
- **Tokens do the switching.** Tailwind v4 turns each `@theme` token into a CSS variable, and its classes (`bg-page`, `text-ink` and the rest) read those variables. One `.dark { … }` block in `index.css` gives every token its dark value. Components use tokens only, with no `dark:` classes and no hex values, so colors stay in one place.
- **Charts use the same tokens.** Recharts draws SVG, and SVG `fill` and `stroke` accept `var(--color-ink)`. The charts pass token names in place of hex, so they switch with the page and need no re-render.
- **The choice is saved in the browser.** `localStorage` key `accountable-theme`, value `light` or `dark`. A few lines of script at the top of `index.html` read it and set the class before React starts, so a dark-mode page never shows white first. If storage can't be read, the page stays light.

## Tokens

The light values are the ones in the code today. Dark values follow the brand skill: page `#04232E`, black panels, Sea Mist ink, and the brand's darker small-text colors swapped for lighter ones.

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
| `green-text` | `#047A5C` | `#06D6A0` | Small Sea Green text |
| `qualified-text` (new) | `#8A5D00` | `#FFC145` | Small Marigold text (the Qualified stage) |
| `proposal-text` (new) | `#A8411F` | `#F78C6B` | Small Coral text (the Proposal stage) |
| `qualified-on-tint` (new) | `#6B4800` | `#FFC145` | The Qualified contact status badge on its Marigold tint |
| `lost` (new) | `#CDD8DB` | `#3E5761` | The Lost stage fill, the note dot in timelines |
| `sea-green`, `marigold`, `coral`, `cerulean`, `raspberry`, `sea-mist` | unchanged | unchanged | Brand fills, the same in both modes |
| `shadow-soft`, `shadow-lift`, `shadow-pill` (new), `shadow-segment` (new) | today's Midnight shadows | black shadows | The four shadows in use today |

- **Stage colors:** New Sea Green, Qualified Marigold, Proposal Coral, Negotiation Cerulean, Won `ink`, Lost `lost`. Text on Won uses `on-ink`, and text on Lost uses `ink`, so the Lost badge reads Midnight on Sea Mist in light mode and Sea Mist on slate in dark mode.
- **Contrast in dark mode,** worked out for these values on page and panel: ink 11.2 and 14.4, muted text 6.4 and 8.2, info text 7.2 and 9.2, alert text 6.0 and 7.7, alert text on its tint 6.0, Sea Mist on Lost 5.3, Midnight on Sea Mist 8.3. The contrast test in step 6 confirms them, and any value that fails is adjusted there.
- **shadcn/ui's names** (`--background`, `--card`, `--border` and the rest) stop holding their own hex values and point at the brand tokens instead, such as `--background: var(--color-page)`. They then follow the mode with nothing more to do, and the light values don't change.

## Steps

1. **Tokens: `frontend/src/styles/index.css`.**
   - Add the new tokens to `@theme`, with their light values.
   - Point the shadcn names at the brand tokens.
   - Add the `.dark` block with every dark value, and `color-scheme: dark`, so scrollbars and form controls turn dark too.
2. **Stages: `frontend/src/lib/stages.ts`.** The `color`, `ink` and `text` of each stage become `var(--color-…)` strings for the tokens above, in place of hex.
3. **Components: hex and fixed white/black replaced with tokens.**
   - `dashboard/Charts.tsx`:
     - the `INK`, `MUTED`, `LINES` and `SEA_GREEN` constants become token variables;
     - the white fills on the hollow point and on the hatch background become `panel`;
     - the legend's Cerulean becomes the token;
     - the hover label uses `bg-ink text-on-ink`.
   - `components/Timeline.tsx`: the dot colors become tokens (stage change `ink`, call `marigold`, email `cerulean`, note `lost`). Icons on the dots use `on-ink`, `on-bright` or `ink`, depending on their fill.
   - `pipeline/DealCard.tsx`: the initials' tint is built today by adding `2E` to a hex value, which can't work with a token. It becomes `color-mix(in srgb, <stage color> 18%, transparent)`, which gives the same tint.
   - `components/TopBar.tsx`: the active pill uses `text-on-ink`, and the pill's shadow uses `shadow-pill`.
   - `components/Segmented.tsx`: `shadow-segment`.
   - `components/Badges.tsx`: the Qualified status uses `qualified-on-tint`, and "Late" uses `bg-alert-badge`.
   - `dashboard/FollowUps.tsx`: `border-subtle bg-panel`.
   - `dashboard/Funnel.tsx`: `disabled:text-subtle`.
   - `dashboard/RecentActivity.tsx`: `border-panel`.
   - Kept as they are: `text-white` on Raspberry and Cerulean fills (the brand's pairing in both modes), and the dialogs' `bg-black/50` backdrop.
4. **Mode helpers: `frontend/src/lib/theme.ts` (new).** `readTheme()` returns the current mode from the `<html>` class. `setTheme(theme)` sets the class and saves the choice, and if storage fails it still switches for this visit. The storage key is a named constant. The script in `index.html` also uses it, and a comment in each place points to the other.
5. **Toggle: `frontend/src/components/ThemeToggle.tsx` (new), placed in `TopBar.tsx`.**
   - An icon button on the right, before "Recently deleted": a moon in light mode and a sun in dark mode, with `muted-text` turning `ink` on hover like the links beside it.
   - Its accessible name is "Switch to dark mode" or "Switch to light mode", and it works from the keyboard.
   - The right-hand cell of the top bar becomes a small row holding both items. In light mode, nothing else in the top bar moves.
6. **Unit tests (Vitest).**
   - `lib/theme.test.ts`: reading the mode, switching it, saving it, and staying light when storage throws.
   - `components/ThemeToggle.test.tsx`: the button's name changes with the mode, clicking switches it, and the choice is saved.
   - `styles/contrast.test.ts`:
     - reads `index.css` and takes the light values from `@theme` and the dark values from `.dark`, so the colors still live in one place;
     - checks a list of text and background pairs in both modes, at 4.5:1 for small text and 3:1 for large text and text on Cerulean.
   - Update `components/Badges.test.tsx`, `lib/stages.test.ts` and `components/TopBar.test.tsx` so they expect tokens in place of hex values.
7. **End-to-end test: `e2e/theme.spec.ts` (new).**
   - The app opens in light mode.
   - The toggle switches to dark mode, and the page background becomes `#04232E`.
   - After a reload it's still dark.
   - The toggle is there and works on every route in the spec.
   - Switching back to light also survives a reload.
   - There are no console errors (the existing fixture checks this).
8. **Script that runs before the page appears: `frontend/index.html`.** It reads the saved mode inside a `try`, adds the `dark` class to `<html>` when the saved value is `dark`, and does nothing else.
9. **Docs.**
   - In `docs/spec.md`:
     - R24 becomes "Light mode by default, with a dark mode the user turns on in the top bar. The choice is remembered in the browser."
     - Remove dark mode from "Not in Accountable yet".
     - Visual design no longer says "Light mode only".
     - The Colors table gets a Dark column and the new tokens.
     - The Top bar description adds the toggle.
     - Stage colors note what Won and Lost become in dark mode.
     - The Testing table adds the contrast and mode tests.
   - Update `docs/STATUS.md`.

## Verification

- `npm run check` passes.
- **Light mode unchanged:** before step 1, take a Playwright screenshot of every route in light mode into the scratchpad (not committed). After the change, take them again and compare them pixel by pixel. The only difference allowed is the toggle in the top bar.
- **Dark mode by eye in Chrome:** every page, the dialogs, toasts, the delete dialog, dragging on the board, and each chart's hover label, checked against the brand. No console errors.
