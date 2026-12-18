This project will use the following high level technical stack:

1. Node.js 26, the current LTS (24 or later works) / TypeScript for the frontend, using React and Vite, in `frontend/`
2. Python 3.12 for the backend using uv, with FastAPI, in `backend/`, with `pyproject.toml` and `uv.lock` at the repo root

The frontend gets its data from the backend's JSON API. The backend keeps the data in a database, using SQLAlchemy Core and Alembic, and fills it with the sample data when the database is new. There's no raw SQL, apart from turning on row-level security in the migrations.

Prefer popular, well-supported libraries to custom code, such as for the data tables, the charts and the drag-and-drop pipeline. Don't hand-roll what a mature library does well.

The app has two modes:

- **Shared mode**, the default, is what the team uses. Supabase provides sign-in (supabase-js in the browser) and the Postgres database (psycopg). The backend checks each request's token itself, with PyJWT and Supabase's public keys, and looks up the person's role in its own `people` table. It also adds and removes sign-ins and checks passwords through Supabase's Auth API, with `urllib` from the standard library and a secret key that only the server has. It runs on Render as one web service, described in `render.yaml`, where FastAPI serves the built frontend and the API.
- **Local mode**, asked for with `--local`, is for working on the code. It uses a SQLite file, a made-up user and a stand-in for Supabase's Auth API, and never touches Supabase. `npm run dev`, `npm run seed` and every test use it.

Shared mode reads its five settings from the environment, or from `.env` (python-dotenv). `.env.example` lists them.

Commands are npm scripts in a `package.json` at the repo root, with `frontend/` as an npm workspace, so they work the same on Mac, Linux and Windows:

- `npm run dev` starts the backend and the frontend together, in local mode
- `npm start` builds the frontend and runs the app in shared mode, the way Render does
- `npm test` runs all the tests and fails if any test fails
- `npm run check` runs every check (formatting, lint, complexity, types, secrets, coverage) and then the tests; `npm run check:quick` leaves out the tests that need a browser. Both can run in several worktrees at once
- `npm run format` fixes the formatting
- `npm run seed` resets the local database to the sample data. It never touches the shared one

`docs/STATUS.md` says how to run the app. `README.md` is the course's own guide, so leave it as it is.

Testing will cover:

1. Unit tests for the frontend, using Vitest
2. Unit tests for the backend, using pytest
3. End-to-end tests of the whole app in a browser, in `e2e/`, using Playwright Test (`@playwright/test`) with the installed Google Chrome. They start the app themselves, so `npm test` needs nothing else running.

The tests use a database of their own, so running them never changes your data. The backend tests can also run on a throwaway Postgres: `docs/STATUS.md` says how.
