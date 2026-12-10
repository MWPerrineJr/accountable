# Intent: dark mode

## Problem

Accountable only has a light mode, and some people prefer a dark screen.

## Proposed outcome

A toggle in the top bar switches every page between light and dark mode.

## Constraints

- Light mode stays the default, and the app remembers the choice after a reload.
- The choice is kept in this browser only (localStorage), with no backend or database change. The page loads straight into the saved mode, with no flash of the other one.
- Light mode looks exactly as it does today, apart from the toggle.
- Dark mode uses the brand's dark surfaces: page `#04232E`, black panels and cards, Sea Mist `#CDD8DB` ink.
- In dark mode, everything that is Midnight in light mode (the Won stage, the main chart line, the deals-won bars, the active nav pill) becomes Sea Mist. Lost becomes a dimmer slate grey, so Won and Lost stay distinct.
- Colors stay in one place, as tokens, with no scattered overrides.
- The charts follow the mode too.
- No new dependencies.

## Not in this change

- Following the device's own dark mode setting.

## Success criteria

1. npm run check passes.
2. The toggle works on every page, and the choice is remembered after a reload.
3. A test checks that the choice is remembered.
4. Text is easy to read in both modes: WCAG AA, meaning at least 4.5:1 for small text and 3:1 for large text, the same bar Concern 7 sets for light mode. A unit test checks every text and background token pair in both modes. Chart marks keep their brand colors in both modes and aren't held to a ratio, since raising them would change light mode.
