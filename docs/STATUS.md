# Status

The project has not yet started building.

## Plan

- `docs/intent.md` updated from the interview with the student, on the `mvp` branch: a B2B SaaS salesperson as the user, a realistic sales funnel as the centre of the dashboard, deleting with Undo and a 30-day Recently deleted page, required organization and main contact, ACV and contract term with TCV, default stage probabilities, and a 200 ms speed target.
- `docs/spec.md` written: requirements (R1–R24) and design for the MVP, following the brand skill. Eight concerns at the top, each with a proposed answer; all eight were accepted. 
- Three mockups of the dashboard and pipeline in `docs/mockups/` (A Clean grid, B Midnight headline, C Calm editorial), each with a Playwright screenshot beside it. Mockup D combines the parts the student liked from all three, and it's the chosen design. `docs/spec.md` records the choice, the reasons and D's details.
- `docs/plan.md` written, then simplified after a review for over-engineering: one backend file per feature (13 files plus Alembic), about 40 frontend files, validation in the backend only (no Zod), and one test app on a year's worth of data. Nine phases (each ending with `npm test` passing), 14 risks with an answer to each, four small choices the spec left open, and the proof: 9 backend test files, 5 frontend test files and 11 end-to-end specs mapped to the success criteria. `docs/spec.md` updated to match. Next: build from the plan in a fresh session.
