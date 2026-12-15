# Intent: sign-in and a shared database

## Problem

Accountable runs on one computer for one person. A team can't share it, and nobody signs in.

## Proposed outcome

A small team shares one Accountable on the web. Everyone signs in with an email and password and works on the same organizations, contacts and deals. A Sign out button sits in the top bar.

When people work at the same time:

- A teammate's changes appear on screen within seconds, without a refresh. They never overwrite what someone is typing in an open form.
- If someone else changed a record after you opened it to edit, your save is refused with a message saying so, and their change is kept.

## Constraints

- The data lives in Postgres on Supabase, still through SQLAlchemy Core.
- Sign-in uses Supabase Auth with an email and password. The browser holds only the publishable key. The backend checks the token on every request.
- There's no sign-up page. People are added in Supabase's dashboard.
- The settings live in .env as DATABASE_URL, SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.
- Row-level security is on for every table.
- npm run dev and the tests keep running on this computer with SQLite and a made-up signed-in user, and never touch Supabase. The made-up user works only on this computer, never on Render. CI needs no secrets.
- npm start builds the frontend and runs the app the way Render does, against Supabase.
- The app deploys to Render's free plan as one web service: FastAPI serves the built frontend and the API, the tables are set up when it starts, and it answers at its onrender.com address. A render.yaml describes it, with the Supabase settings entered in Render, not written in the file. It sets PYTHON_VERSION to a 3.12 release, and Render deploys only once CI passes.
- "Today" is the date in each person's browser, not on the server, because Render's clock runs on UTC. Late deals, overdue follow-ups, months and default dates all follow it. Teammates in different time zones can briefly see different figures.
- The speed targets (R23, and the first load in Concern 6) are for the app running on this computer. The app on Render is an exception: the free plan sleeps when idle, so the first load after that can take about a minute, and every action crosses the internet. The spec says so.
- No new dependencies unless the plan makes the case for one.

## Not in this change

- Roles and permissions: everyone can do everything.
- Moving the data in the local SQLite file to Supabase. Supabase starts with the sample data.
- Signing in with Google, magic links or a password reset.

## Success criteria

1. npm run check passes and never touches Supabase.
2. Signed out, every page shows the sign-in screen and every API route refuses. Signed in, everything works as before, apart from the live updates and refused saves above.
3. npm start runs the app on this computer the way Render runs it, signed in against Supabase.
4. With two people signed in, one person's change appears on the other's screen within seconds, and saving over a teammate's newer change is refused.
5. With the server on UTC and the browser in another time zone, late deals, overdue follow-ups and months follow the browser's date.
