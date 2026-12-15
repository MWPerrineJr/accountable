# Spec: Accountable

This spec describes Accountable as it stands today: what it does, and how it's built and designed. It's the authority on the product. Code that does something this spec doesn't describe is either a bug or a spec that's out of date, and a change that alters what Accountable does updates this spec in the same change.

## The product

### The problem

A small business keeps track of its customers and sales in spreadsheets, inboxes and people's heads. Nobody can see at a glance which companies we deal with, who our contacts are, what's in the sales pipeline, what happened last with a customer or what needs doing next.

### What Accountable is

Accountable is a business management system: a sales CRM that will grow into a full Business OS, including ERP. Today it's a complete sales CRM for a small B2B team selling SaaS products: a private Salesforce that does the everyday CRM essentials really well. The team shares one Accountable on the web. Everyone signs in and works on the same organizations, contacts and deals. It feels sharp, modern and professional, and instant.

What matters most to the person using it: it does what they need, it's easy to use, and it's fast. A tool that works but is slow or awkward is a failure. The sales funnel is the heart of the product: the view a salesperson at a live SaaS business checks every morning.

It has five sections (Dashboard, Pipeline, Deals, Contacts and Organizations), a Recently deleted page, and four kinds of record: organizations, contacts, deals and activities. Two outside services are involved: Supabase, for the database and sign-in, and Render, which runs the app.

Accountable runs in one of two modes:
- **Shared mode** is what the team uses: signed in through Supabase, with the data in Supabase. It's how Render runs it, and how `npm start` runs it on a computer.
- **Local mode** is for building and testing: `npm run dev` and the tests, on one computer, with a SQLite file and a made-up signed-in user. It needs no internet and never touches Supabase (Concern 14).

## Concerns

Each concern is a question the requirements alone don't answer, and the way Accountable answers it. The requirements below refer to them by number.

1. **Deleting a contact who is a deal's main contact.** Every deal needs a main contact, so the deal can't be left without one. Those deals go with the contact (with their activities), and the confirm dialog names them. Undo and Recently deleted bring them all back.
2. **The main contact works at the deal's organization.** When a deal is saved, its main contact must belong to its organization, and the contact picker only offers that organization's contacts. If a contact later moves to another organization, their existing deals keep them and nothing breaks.
3. **Won and Lost columns would grow forever.** After a year there are hundreds of closed deals, which would make the board slow and hard to scan. The Won and Lost columns show deals closed in the last 90 days, with a "View all in Deals" link under them. The board's totals are for open deals anyway.
4. **Stage-change entries in a timeline.** Activities can be edited and deleted, but stage changes are a record of what happened. Stage-change entries can't be edited or deleted by hand. They go when their deal is deleted.
5. **Restoring a record whose parent was deleted later.** Example: a contact is deleted, then a day later its organization is deleted. Restoring the contact alone would leave it without an organization, so the restore is refused with a message naming the parent to restore first, such as "Restore Northwind Ltd first".
6. **What "within 200 milliseconds" measures.** From the user's action (a click, a keystroke, a drop) to the finished screen in Chrome, with the app already open and the year's worth of data loaded. It covers moving between pages, searching, sorting, saving, deleting, undoing and dragging. Starting the app and the browser's first load of it aren't counted, but the first load must be under 1 second. Both figures are for local mode. The app on Render is an exception (Concern 15).
7. **Brand colors and small text.** With white text, Raspberry (`#EF476F`) reaches a contrast of 3.6:1 and Cerulean (`#118AB2`) 4.0:1. Both are under the 4.5:1 that small text needs to be easy to read. They're used at full strength for fills, chart marks and large text, and the darker versions in [Colors](#colors) are used for small text and small badges. In dark mode the small-text versions are lighter instead, as the brand asks, and are listed in the same table. These places fall short of 4.5:1 today and are kept as they are, so that light mode doesn't change. They're left for a later change:
   - white text on the Cerulean Negotiation badge (4.0:1), in both modes;
   - white text on Raspberry delete buttons (3.6:1), in both modes;
   - in light mode only, Information text on any background but Panel, where it reaches 4.6:1. In dark mode it reaches 4.5:1 on all of them:
     - on Page (4.1:1), such as the links in Upcoming follow-ups;
     - on the Alert tint (4.1:1), the links in overdue follow-up rows;
     - on a late row of the Deals table (4.4:1), whose tint is lighter;
     - on a table row under the mouse (4.3:1);
     - the initials on Negotiation cards, on the Cerulean tint (3.7:1). The organization's name is written out beside them.
8. **Six stages, five brand colors.** The brand gives an order of five colors for series, and Raspberry is also the alert color. The four open stages take Sea Green, Marigold, Coral and Cerulean in order. Won is Midnight and Lost is a muted grey. Raspberry stays for late deals and overdue follow-ups only, so red always means "needs attention". In dark mode, Midnight would disappear against the dark page, so Won takes Sea Mist, the brand's ink on dark backgrounds, and Lost turns a darker slate, so the two closed stages still look different.
9. **Where the light or dark choice is kept.** The choice is saved in the browser, not in the database, so it needs no change to the backend. Another browser on the same computer opens in light mode until it's switched there too. Other tabs open in the same browser follow a switch straight away. The page reads the saved choice before it first draws, so a dark-mode user never sees a flash of light mode.
10. **Chart marks and contrast.** On a white panel, Sea Green, Marigold, Coral and Sea Mist reach less than 3:1, the contrast usually asked of chart marks. Raising them would change light mode and the brand's look, so chart marks keep their brand colors in both modes, and every bar and point has its figure beside it or on hover. The contrast rules apply to text: at least 4.5:1 for small text and 3:1 for large text, in both modes, apart from the places listed in Concern 7.
11. **Whose "today" it is.** Render's clock runs on UTC, so in an American evening the server is already on tomorrow. "Today", and with it late deals, overdue follow-ups, months, the board's 90 days and default dates, is the date in the browser of the person looking. The browser sends its time zone with every request, and the server works out the date from that. Teammates in different time zones can briefly see different figures.
12. **Two people editing the same record.** If someone else changed a record after you opened it to edit, your save is refused with a message and their change is kept. This covers the Edit forms for organizations, contacts, deals and activities. It doesn't cover single clicks and drags, where the last one wins: moving a card, ticking a follow-up, deleting and restoring. Moving a deal to another stage counts as changing it, but moving it up or down its column doesn't.
13. **Seeing a teammate's change.** Each open page asks every 3 seconds whether anything has changed, and reloads its data only if something has. It stops asking while its tab is hidden and asks at once when the tab is shown again. An open form keeps what it opened with, so nothing arriving changes what someone is typing, and the board holds still while a card is being dragged. The one exception: if a teammate deletes the record whose page you're on, the page says the record was deleted, and a form open on that page closes with it.
14. **The made-up user must never reach the web.** Shared mode is the default, and it refuses to start without its Supabase settings. Local mode has to be asked for, answers only on this computer, and refuses to start on Render. It always uses the SQLite file, even when the Supabase settings are there, and so does `npm run seed`.
15. **Speed on Render.** The free plan stops the app after 15 minutes with no visits, and the next visit waits about a minute while it starts. Every action also crosses the internet. So the targets in R23 and Concern 6 are measured in local mode, and the app on Render has no target.
16. **Who can sign in.** The publishable key is public, so anyone could use it to create an account if Supabase allowed that. New sign-ups are therefore turned off in Supabase, and people are added in its dashboard. Someone removed there can't sign in again, but a page they already have open can keep working for up to an hour, until its token runs out.
17. **Keeping the shared data safe.** On Supabase's free plan, a project that's hardly used for a week is paused, and Accountable can't start until someone resumes it in Supabase's dashboard, within 90 days. The free plan has no backups to restore from either, so a copy has to be taken by hand with Supabase's command-line tool. Recently deleted brings back a delete from the last 30 days, but not an edit. Supabase's paid plan has daily backups and doesn't pause.
18. **Room in the top bar.** With Sign out added, the labels no longer fit at 1024 px: the menu is pushed 73 px off centre. So below 1280 px wide, Recently deleted and Sign out show their icons only. Their names are still there for screen readers, and as a tooltip. From 1280 px up, both labels show and the menu stays centred.

## Requirements

Requirements are numbered so plans, code and tests can point at them. A change adds new numbers rather than reusing old ones.

### Records

**R1. Organization.** Name (required), website, industry (up to 100 characters) and notes. It has many contacts and many deals.

**R2. Contact.** Name (required), email, phone (up to 50 characters), job title, organization (required) and status: Lead, Qualified or Customer (required, Lead by default). A contact can't be saved without an organization.

**R3. Deal.** Name, organization, main contact, stage, value, contract term, probability and close date are all required. The main contact must work at the deal's organization when the deal is saved (Concern 2).
- **Stage** is one of New, Qualified, Proposal, Negotiation, Won and Lost.
- **Value** is the annual contract value (ACV) in whole US dollars, from 0 to 2,000,000,000. ACV is the value shown everywhere: in tables, on the pipeline, in the funnel and on the dashboard.
- **Contract term** is a number of months from 1 to 120, 12 by default.
- **TCV** (total contract value) is ACV × term ÷ 12. It's worked out, never stored, and shown on the deal's page and in the Deals table.
- **Probability of close** is a whole percentage from 0 to 100. Each stage has a default: New 10, Qualified 25, Proposal 50, Negotiation 75, Won 100, Lost 0. A new deal takes its stage's default. When the stage changes, the probability goes back to the new stage's default, even if it was set by hand.
- **Close date** is a calendar date, 30 days from today by default. When a deal moves to Won or Lost and its close date is in the future, the close date becomes today.
- **Furthest stage** is the furthest point the deal has reached in the order New → Qualified → Proposal → Negotiation → Won. It's set when the deal is created and never goes down. Moving to Lost doesn't change it, and neither does moving back to an earlier stage.
- **Late:** a deal is late when it's still open (not Won or Lost) and its close date is before today.

**R4. Activity.** Type (Note, Call or Email), description (required), date and time it happened (now by default), an optional follow-up date, and whether the follow-up is done. Each activity is logged on exactly one contact or one deal.
- The time it happened shows in each person's own time zone, so a call logged at 14:00 in New York shows as 19:00 in London.
- An activity logged on a deal also shows on the timeline of the deal's current main contact. If the main contact changes, its activities show on the new contact's timeline.
- When a deal changes stage, a stage-change entry such as "Moved from Proposal to Negotiation" is added to its timeline by itself, including moves to Won and Lost. It can't be edited or deleted by hand.

### Tables

**R5.** The Organizations, Contacts and Deals tables each have:
- a search box that filters as you type, matching any text column;
- columns you can sort by clicking their headings, with a second click reversing the order;
- an Add button;
- Edit and Delete on each row;
- clicking a row opens the record's page.

Tables show 50 rows per page. Search and sort apply to every record, not just the visible page.

**R6.** Columns:
- **Organizations:** Name, Industry, Website, Contacts (count), Open deals (count), Open pipeline (sum of ACV).
- **Contacts:** Name, Organization, Job title, Email, Phone, Status. A status filter offers All, Leads, Qualified and Customers.
- **Deals:** Name, Organization, Main contact, Stage, ACV, Term, TCV, Probability, Close date. A late deal's close date shows in red with a "Late" badge. A stage filter offers All stages and each stage, and is kept in the address (`/deals?stage=won`), so the pipeline's "View all in Deals" links open the table filtered. Until a heading is clicked, the newest deals come first.

### Record pages

**R7.**
- **Organization page:** its details, its contacts and its deals.
- **Contact page:** their details, a link to their organization, their deals, and their timeline.
- **Deal page:** its details (with TCV), links to its organization and main contact, and its timeline.

**R8.** On the contact and deal pages, you can log an activity, edit or delete one, and mark a follow-up as done. Timelines show the newest entry first.

### Pipeline

**R9.** The pipeline is a board with one column per stage. Each card shows the deal's name, organization, ACV, probability, close date and a Late badge if it's late.

**R10.** Dragging a card to another column changes its stage, and with it the probability and possibly the close date (R3). Dragging within a column changes its place. A card can be dropped at any place in a column and stays there after a refresh.

**R11.** The board header shows the total ACV and expected revenue (ACV × probability) of all open deals. Each column shows its count, total ACV and expected revenue. Every figure updates the moment a card is dropped, before the save finishes. If the save fails, the card goes back to where it was and a message says so.

**R12.** Each column has an "Add deal" button that opens the deal form with that stage already chosen. The new deal goes at the top of the column.

**R13.** The Won and Lost columns show deals closed in the last 90 days (Concern 3).

### Dashboard

**R14.** The dashboard is the landing page. It shows:
- **Tiles:**
  - revenue won this month so far;
  - revenue won in the last 12 months;
  - open pipeline (total ACV of open deals);
  - expected revenue (the sum of ACV × probability over open deals);
  - win rate (won ÷ (won + lost) for deals closed in the last 90 days);
  - overdue follow-ups.
- **Revenue won by month**, a line chart of the last 12 months, the current month included and marked "In progress".
- **Deals won by month**, a bar chart over the same months, with the current month drawn as in progress.
- **Open pipeline by stage**, a bar for each open stage showing its ACV and its expected revenue.
- **The sales funnel** (R15).
- **Follow-ups:** follow-ups that aren't done yet, in two groups. Overdue (follow-up date before today) and Upcoming (today and the next 14 days). Each one has a checkbox to mark it done and a link to its contact or deal.
- **Recent activity:** the 10 newest activities, stage changes included.

Revenue won in a month is the total ACV of deals won with a close date in that month.

**R15. The sales funnel.**
- **Which deals:** the deals created in the chosen period. There's one row each for New, Qualified, Proposal, Negotiation and Won.
- **What each row shows:**
  - The number of deals whose furthest stage is that stage or later, so a deal now in Negotiation counts in New, Qualified and Proposal too.
  - Their total ACV.
  - The share that went on to the next row.
  - A lost deal counts at every stage up to its furthest stage. A line under the funnel gives the number of lost deals and their total ACV.
- **Period:**
  - The current calendar quarter by default. Month, Half-year and Year are the other choices.
  - Previous and Next buttons step by one period of the same length. Next stops at the current period.
  - A Rolling switch changes the choices to the last 30, 90, 180 and 365 days, ending today. In rolling mode there's no stepping.
  - The period's dates are shown in words, such as "1 October – 31 December 2026".

### Deleting and restoring

**R16.** Delete always asks first. The confirm dialog names the record and lists what goes with it, with counts and the first few names, such as "Also deletes 4 contacts, 2 deals and 31 activities".
- An organization takes its contacts, its deals and all their activities. It never touches another organization's deals. If one of its contacts is still the main contact on a deal at another organization (a contact who moved, Concern 2), the delete is blocked with a message such as "Jane Doe is the main contact on 1 deal at Contoso. Give it a new main contact first."
- A contact takes their activities, plus the deals where they're the main contact and those deals' activities (Concern 1).
- A deal takes its activities.
- An activity goes alone.

**R17.** After a delete, a message with an Undo button shows for 8 seconds. Undo brings back everything the delete took.

**R18.** A Recently deleted page lists each delete from the last 30 days, newest first. Each one shows the main record, its type, what went with it, when it was deleted and how many days it has left. Restore brings them all back, with their links, stage history and places on the board as they were. A restore is refused if its parent has been deleted since (Concern 5): the page shows the reason, such as "Restore Northwind Ltd first", in place of that row's Restore button.

**R19.** Deletes older than 30 days are removed for good when the app starts and each time Recently deleted is opened.

### Data, commands and speed

**R20.** Every change is saved straight away, for everyone, and is still there after a refresh and a restart.

**R21.** The commands work the same on Mac, Linux and Windows. All but `npm start` use local mode, need no internet and never touch Supabase:
- `npm run dev` starts the app in local mode;
- `npm start` builds the frontend and runs the app in shared mode, the way Render does;
- `npm test` runs every test;
- `npm run check` runs the formatting, lint, complexity, type, secret and coverage checks, then every test, and `npm run check:quick` does the same without the end-to-end tests;
- `npm run format` fixes the formatting;
- `npm run seed` asks for `yes`, then resets the local SQLite file to the sample data, which also empties Recently deleted. It can't reach the shared database.

A database, local or shared, is filled with the sample data once, when its tables are first created.

**R22.** The sample data is the book of one B2B SaaS salesperson:
- about 60 organizations across 8 or more industries, and about 200 contacts with all three statuses;
- about 150 deals in every stage, with ACVs from $6,000 to $250,000 and terms of 12, 24 and 36 months;
- deals won and lost in each of the last 12 months, open deals due in the next six months, and about 8 late deals;
- about 600 activities, with about 6 overdue follow-ups and about 10 due in the next week.

Every date is set relative to the day the data is made, and the same seed gives the same data.

**R23.** Every page and action responds within 200 ms, measured as in Concern 6, with 300 organizations, 1,000 contacts, 400 deals and 3,000 activities. This is for local mode. The app on Render is an exception (Concern 15).

**R24.** It's designed for laptop and desktop screens from 1280 px wide. It still works, without looking broken, down to 1024 px, where the Deals table scrolls sideways inside its own panel and the page itself doesn't.

### Light and dark mode

**R25.** A button in the top bar switches every page between light and dark mode, charts included. Light mode is the default. The choice is remembered in this browser after a reload or a restart, and after signing out, and other open tabs follow it (Concern 9). The sign-in screen has no mode button and uses the saved choice. Text is easy to read in both modes: at least 4.5:1 for small text and 3:1 for large text (Concern 10), apart from the places kept as they were before dark mode (Concern 7).

### Signing in

**R26.** Signed out, every page shows the sign-in screen in place of the page, and every route under `/api` refuses with a 401. Signing in with an email and password opens the page that was asked for. Spaces around the email are ignored. If signing in fails, what was typed stays and a message says why:
- a wrong email or password: "Wrong email or password.", without saying which;
- no connection: "Couldn't reach the sign-in service. Check your connection and try again.";
- anything else: "Couldn't sign in. Try again in a moment."

If a sign-in ends while someone is working, because they signed out in another tab or were removed, the sign-in screen takes over and anything typed but not saved is lost. There's no sign-up page and no password reset: people are added, and passwords changed, in Supabase's dashboard (Concern 16).

**R27.** A Sign out button sits in the top bar. It signs out this browser, its other tabs included, and not the person's other devices. Signing out clears the data the page was holding. A signed-in person stays signed in after a reload or a restart of the browser. Signing out works without a connection too, because the sign-in is removed from the browser before Supabase is told.

**R28.** The backend checks the sign-in token on every request under `/api`. The publishable key is the only Supabase key the browser ever gets, and the app won't start with a key of any other kind in its place. Besides that it holds Supabase's address and the person's own sign-in, which Supabase's library keeps in local storage. The database's address and password stay on the server. If the server can't check a token because Supabase doesn't answer, the person stays signed in and a message says "Couldn't check your sign-in. Try again in a moment."

**R29.** In local mode a made-up user is already signed in. Sign out shows the sign-in screen, which says it's local mode and takes any email and password. A reload signs the made-up user in again.

### Working at the same time

**R30.** A teammate's change appears on every open page within 5 seconds, without a refresh. A page that couldn't load because the server or the connection failed loads by itself within 5 seconds of it coming back. It never changes what someone is typing in an open form, apart from a form on the page of a record that's just been deleted, and never moves a card out of the hand of someone dragging it (Concern 13).

**R31.** Saving an Edit form is refused if someone else changed the record after the form was opened (Concern 12). The form stays open with what was typed, and says "Someone else changed this deal while you had it open. Copy anything you need, then close this and open it again.", with the record's own type.

### Running on the web

**R32.** The app runs on Render's free plan as one web service at its `onrender.com` address, described in `render.yaml`. FastAPI serves the built frontend and the API. The tables are set up when it starts. Render deploys a new version only once CI passes, and the Supabase settings are entered in Render, never written in a file that git keeps.

### Not in Accountable yet

A sign-up page, a password reset, Google sign-in or magic links; roles and permissions (everyone can do everything); a record of who did what; moving local data to the shared database; following the device's own light or dark setting; phone layouts; AI features; email, calendar or phone integrations; currencies other than US dollars; reports beyond the dashboard; tags or custom fields; changing the stages; importing or exporting data.

## Design

### Architecture

Shared mode, on Render or with `npm start`:

```
Browser ── React app ──▶ FastAPI (the built frontend and /api) ──▶ Postgres on Supabase
   └── email and password ──▶ Supabase Auth ── token ──▶ back to the browser, sent with every /api request
```

Local mode, with `npm run dev`:

```
Browser ── React app (Vite, port 5173) ── /api proxy ──▶ FastAPI (port 8000) ──▶ SQLite file
```

- **`frontend/`** is React with TypeScript and Vite, an npm workspace of the root `package.json`. In local mode, Vite sends `/api` and `/config.json` to the backend, so the browser only talks to one address. In shared mode, FastAPI serves the built files from `frontend/dist`, and answers any page address with `index.html`.
- **`backend/`** is FastAPI on Python 3.12, run with uv. `pyproject.toml` and `uv.lock` sit at the repo root. It uses SQLAlchemy Core with no raw SQL and Alembic for the database's structure, so later changes can be added as migrations. The one exception is the statement in a migration that turns on row-level security, which SQLAlchemy has no function for.
- **Database:** in shared mode, Postgres on Supabase, reached through the session pooler, because Render has no IPv6 and Supabase's direct address needs it. In local mode, `data/accountable.db`, which git ignores. Its path comes from `ACCOUNTABLE_DB_PATH`, so the tests use a database of their own.
- **Modes:** `python -m backend.run` starts shared mode and `python -m backend.run --local` starts local mode (Concern 14).
- **`render.yaml`** describes the service on Render: the free plan, how to build and start it, a 3.12 release in `PYTHON_VERSION`, and deploys only once CI passes. It names the three settings below without their values, which are entered in Render. Render's health check asks for `/`, since every route under `/api` needs a sign-in.
- **Settings for shared mode:** `DATABASE_URL`, `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`, from the git-ignored `.env` on a computer and from Render's own settings there. `.env.example` lists them.
- **Sign-in token:** the backend checks each token's signature against the public keys Supabase publishes, along with its issuer, audience and expiry, and refuses anonymous users. If it can't fetch the keys it answers 503, not 401, so a network fault doesn't sign anyone out.
- **The root `package.json`:**
  - `dev` starts both servers in local mode with `concurrently`;
  - `start` builds the frontend, then runs the backend in shared mode;
  - `seed` runs `uv run python -m backend.seed`;
  - `test` runs pytest, then Vitest, then Playwright, and fails if any of them fails.

#### Libraries

Popular, well-supported libraries do the heavy lifting:

| Need | Library |
| --- | --- |
| Routing | React Router |
| Server data, caching, optimistic updates | TanStack Query |
| Tables (sort, filter, pagination) | TanStack Table |
| Charts | Recharts |
| Drag and drop | dnd-kit (`@dnd-kit/core`, `@dnd-kit/sortable`) |
| Components (dialogs, menus, combobox, switch) | shadcn/ui on Radix, styled with Tailwind CSS |
| Toasts with Undo | Sonner |
| Forms | React Hook Form, with validation in the backend only, so each rule lives in one place |
| Dates | date-fns |
| Icons | lucide-react |
| Fonts, bundled for offline use | `@fontsource/instrument-sans`, `@fontsource/instrument-serif`, `@fontsource/jetbrains-mono` |
| Sample data | Faker (Python), with a fixed seed |
| Sign-in in the browser | `@supabase/supabase-js`, loaded only in shared mode |
| Checking sign-in tokens | PyJWT with `cryptography` |
| Postgres driver | psycopg 3 |
| Reading `.env` | python-dotenv |

### Data model

All tables but `deletions` and `changes` have `id` (integer key), `created_at` and `updated_at` (UTC timestamps), and `deleted_at` and `deletion_id` (both empty unless deleted).

| Table | Columns |
| --- | --- |
| `organizations` | `name`, `website`, `industry`, `notes` |
| `contacts` | `organization_id` → organizations, `name`, `email`, `phone`, `job_title`, `status` (`lead`, `qualified`, `customer`) |
| `deals` | `organization_id`, `contact_id` → contacts, `name`, `stage`, `furthest_stage`, `value_usd` (integer), `term_months`, `probability`, `close_date` (date), `position` (integer, place in its column) |
| `activities` | `contact_id` or `deal_id` (exactly one), `type` (`note`, `call`, `email`, `stage_change`), `description`, `occurred_at`, `follow_up_date` (date), `done`, `from_stage`, `to_stage` |
| `deletions` | `id`, `record_type`, `record_id`, `label`, `summary`, `deleted_at` |
| `changes` | `id`, `version`: one row, whose number goes up with every save |

- **Indexes:** every foreign key, `deals.stage` with `position`, `deals.created_at`, `deals.close_date`, `activities.follow_up_date` with `done`, `activities.occurred_at`, and `deleted_at` on each table.
- **Soft delete:** a delete creates one `deletions` row and stamps its id on every record it takes. Undo and Restore clear the stamp on every record with that `deletion_id`. Every normal query leaves out rows with `deleted_at` set. Purging removes the stamped rows and the `deletions` row.
- **Dates and time zone:** dates with no time, such as close and follow-up dates, are stored as plain dates. Moments, such as when an activity happened, are stored in UTC. "Today", months and quarters use the browser's time zone, which it sends with every request as `X-Time-Zone` (Concern 11). Without that header, the server's own time zone is used. The frontend works out period start and end dates and sends them to the API.
- **Row-level security** is on for every table in the shared database, Alembic's own included, with no policies. That shuts out Supabase's public data API, which the publishable key could otherwise reach. The backend connects as the tables' owner, so it isn't affected.
- **Saves:** every save first adds one to the number in `changes`, in the same transaction. Open pages watch that number (Concern 13). It also makes saves wait their turn, so two people dragging at once can't scramble a column. A save is finished before the API answers.

### API

The API is JSON under `/api`. Money is whole dollars, dates are `YYYY-MM-DD` and timestamps are ISO 8601.

| Method and path | Purpose |
| --- | --- |
| `GET /health` | Says the API is up, to someone signed in |
| `GET /changes` | The number that goes up with every save |
| `GET/POST /organizations`, `GET/PATCH/DELETE /organizations/{id}` | List with counts and open pipeline, create, read with contacts and deals, update, delete |
| `GET/POST /contacts`, `GET/PATCH/DELETE /contacts/{id}` | Same pattern; read includes organization, deals and timeline |
| `GET/POST /deals`, `GET/PATCH/DELETE /deals/{id}` | Same pattern; read includes TCV and timeline |
| `POST /deals/{id}/move` | Body `{stage, index}`; changes stage and/or place, renumbers the column, applies R3's stage rules and adds a stage-change entry, all in one transaction |
| `POST /activities`, `PATCH/DELETE /activities/{id}` | Log, edit, mark done, delete |
| `GET /deletions/preview/{type}/{id}` | What a delete would take, for the confirm dialog, or why it's blocked |
| `GET /deletions`, `POST /deletions/{id}/restore` | Recently deleted and restore (also used by Undo) |
| `GET /dashboard` | Tiles, 12 months of wins, open pipeline by stage, follow-ups, recent activity |
| `GET /funnel?from=&to=` | Funnel rows for deals created in the range |

- **Lists:** the list endpoints return every record in one response. With 1,000 contacts that's about 200 KB, and it makes search and sort instant in the browser.
- **Errors:** validation errors return 422 with a message for each field, which the form shows under that field. A missing or refused token returns 401, and the browser goes back to the sign-in screen.
- **Refused saves:** organizations, contacts, deals and activities are sent with their `updated_at`. An Edit form sends it back as `seen_updated_at`, and a save whose value is out of date returns 409 (Concern 12).
- **`GET /config.json`** sits outside `/api` and needs no sign-in, because the sign-in screen needs it. It says whether this is local mode and, in shared mode, gives Supabase's address and the publishable key, and nothing else.
- **Business rules:** R3's stage rules, the furthest stage, deletes and restores all live in the backend, in plain functions in each feature's module, never in the frontend.

### Frontend structure

- **Routes:** `/` (Dashboard), `/pipeline`, `/deals`, `/deals/:id`, `/contacts`, `/contacts/:id`, `/organizations`, `/organizations/:id`, `/deleted`.
- **Sign-in:** the sign-in screen takes the place of the whole app, at the same address, until someone signs in. It has no address of its own. Until the app knows whether someone is signed in, only the page background shows, so neither screen flashes up by mistake.
- **Top bar**, on the page background with no rule under it:
  - The Accountable wordmark on the left.
  - In the centre, the links Dashboard, Pipeline, Deals, Contacts and Organizations, in a rounded pill on Panel. The current page's link is filled Ink with On ink text: Midnight with white text in light mode, Sea Mist with Midnight text in dark mode.
  - On the right, the mode button, a "Recently deleted" icon link, then the Sign out button: a "log out" icon and "Sign out", in the same Muted text as the link beside it, turning Ink under the mouse. Below 1280 px both show their icons only (Concern 18). The mode button shows a moon in light mode and a sun in dark mode, and is named "Switch to dark mode" or "Switch to light mode".
- **Light and dark mode:** dark mode is a `dark` class on `<html>`. The choice is saved in the browser's local storage under `accountable-theme`, and a short script in `index.html` sets the class before the app draws (Concern 9). If local storage can't be read, the page opens in light mode. A switch saved in one tab reaches the others through the browser's `storage` event.
- **Add and Edit** open a dialog over the current page. The organization and contact fields are searchable comboboxes. The contact list only shows contacts at the chosen organization.
- **Optimistic updates:** dragging, marking a follow-up done and Undo update TanStack Query's cache at once, then save. On an error, they roll back and show a message. The board and column totals are worked out from the cached deals, which is why they change the moment a card drops.
- **After a change,** the related queries refresh, so the dashboard reflects a deal marked Won or a new follow-up the next time it's shown.
- **Teammates' changes** arrive the same way: when the number from `GET /changes` goes up, the queries on the open page refresh. That waits while a card is being dragged or a drop, a ticked follow-up or an Undo is still being saved.

### Visual design

The brand skill comes first. Light mode is the default, and dark mode uses the brand's dark surfaces. Mockup D shows light mode. Dark mode is the same layout with the dark colors below.

#### Chosen mockup

The design follows **mockup D** (`docs/mockups/mockup-d.html` and `.png`). It combines the strongest parts of the three earlier directions:

| Part | Taken from |
| --- | --- |
| Six figure tiles, the revenue won chart and the sales funnel | A, Clean grid |
| The deals won chart and the open pipeline by stage chart | B, Midnight headline |
| The top bar, follow-ups, recent activity and the pipeline board | C, Calm editorial |

**Why:** each of the first three mockups had parts that worked well, and D brings those parts together. Each one is clean and practical and can be read at a glance. Together they guide the eye in a natural order: from the headline figures, to how revenue is trending, to where deals stand, to what needs doing today. The pipeline keeps the same calm, uncluttered style, so moving between the two screens feels consistent.

Where this section and mockup D differ in a detail, this section wins. One adjustment to the mockup: the open pipeline by stage chart is shortened, so its panel ends level with the sales funnel beside it.

#### Type

| Use | Font | Size and weight |
| --- | --- | --- |
| Page titles, and "Sign in" on the sign-in screen | Instrument Sans | 28 px, semibold |
| Panel titles | Instrument Sans | 16 px, semibold |
| Body, tables, forms | Instrument Sans | 14 px, regular |
| Labels, table headings | Instrument Sans | 12 px, medium, Muted text |
| Money, counts, percentages, dates in tables | JetBrains Mono | Same size as the text around it, tabular figures |
| Big figures in tiles | JetBrains Mono | 28 px, medium |
| The line under each page title (today's date, or "39 open deals"), and the line in empty states | Instrument Serif | 20 px, italic |

#### Colors

Each color is a token with a light and a dark value. The tokens live in one place, `frontend/src/styles/index.css`, with the dark values in a single `.dark` block. Components and charts use the tokens and never a color of their own, with two exceptions that are the same in both modes: white text on the Cerulean, Raspberry and Late badge fills, as the table gives, and the black backdrop at 50% behind dialogs. The contrast figures are for text on Page, the harder of the two backgrounds in both modes. On Panel they're higher.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| Page | `#F0F4F5` | `#04232E` | Page background |
| Panel | `#FFFFFF` white | `#000000` black | Panels, cards, dialogs, tables |
| Ink | `#073B4C` Midnight | `#CDD8DB` Sea Mist | Text, the Won stage, the main chart line and bars, the current page's link |
| On ink | `#FFFFFF` | `#073B4C` Midnight | Text on an Ink fill |
| Muted text | `#4E6973` (5.3:1) | `#8FA6AD` (6.4:1) | Labels, secondary text |
| Subtle | `#9DB0B6` | `#5E7A84` | Checkbox outlines, disabled arrows |
| Primary | `#06D6A0` Sea Green, Midnight text | Same | Primary buttons, the New stage |
| Secondary | `#FFC145` Marigold, Midnight text | Same | The Qualified stage |
| Tertiary | `#F78C6B` Coral, Midnight text | Same | The Proposal stage |
| Information | `#118AB2` Cerulean, white text | Same | The Negotiation stage, links in large text |
| Information text | `#0B7FA5` (4.1:1, see Concern 7) | `#4FB8DC` (7.2:1) | Links and small Cerulean text |
| Alert | `#EF476F` Raspberry, white text | Same | Late and overdue fills, delete buttons |
| Alert text | `#C9204A` (5.0:1) | `#FF6B8D` (6.0:1) | Small red text |
| Late badge | `#C9204A`, white text | Same | The "Late" badge |
| Alert tint | `#FDEEF2` | `#3B1220` | Late close dates, overdue follow-up rows |
| Green text | `#047A5C` (4.8:1) | `#51E2BC` (10.1:1) | Small Sea Green text, such as "Won" |
| Qualified text | `#8A5D00` | `#FFD47D` | Small Marigold text |
| Proposal text | `#A8411F` | `#F78C6B` | Small Coral text |
| Qualified status text | `#6B4800` | `#FFD47D` | The Qualified contact status, on its Marigold tint |
| Lost | `#CDD8DB` Sea Mist, Midnight text | `#3E5761` slate, Sea Mist text | The Lost stage, note dots in timelines |
| Lines | `#E2E9EB` | `#1C3B46` | Table row dividers, chart gridlines only |
| Lift edge | none | `#3E5761` slate, the Lost value | The edge of a card being dragged |

#### Surfaces and shape

- Panels are Panel (white in light mode, black in dark mode), with 14 px rounded corners and no outline. Cards are Panel too, with 12 px corners. The one outline: in dark mode, where the lift shadow hardly shows, a card being dragged gets a thin Lift edge.
- A very soft shadow lifts the cards on the pipeline board, the menu pill and the dialogs, and nothing else. It's tinted Midnight in light mode and black in dark mode.
- Spacing comes from a 4 px scale: 24 px between panels and 24 px inside them, 16 px between tiles.
- No border along one edge of a panel, no rule across the top of the page, and no gradient fills. The only exception is one faint fill under the revenue line.

#### Stage colors

New Sea Green, Qualified Marigold, Proposal Coral, Negotiation Cerulean, Won the Ink token, Lost the Lost token. In light mode Won is Midnight and Lost is Sea Mist. In dark mode Won is Sea Mist and Lost is slate (Concern 8).

They're used for the stage badges, the header of each pipeline column, the initials on each card, the funnel bars and the open pipeline chart. Badges are pills that use the stage color as their fill, with the text color the brand gives that color.

#### Late and overdue

Late and overdue use Raspberry:
- A late deal's card and table row get a small "Late" badge, and the close date shows in Alert text on the Alert tint.
- Overdue follow-ups sit under an "Overdue · 6" heading in Alert text. Each one is a row on the Alert tint, with "7 days late" in Alert text.

#### Tone

- Plain, short labels: "Add deal", "Log activity", "Restore", "Undo".
- No exclamation marks or jargon.
- Money always appears in US dollars, such as `$48,000`. On axes and tiles it's shortened, such as `$1.2M`, with the full amount on hover.
- Empty states say what to do next, such as "No deals in this stage yet. Add one or drag one here."

### Screens

**Sign in**
- **Layout:** one panel in the middle of the window, 400 px wide, on the Page background, with the Accountable wordmark centred above it as it looks in the top bar. There's no top bar, tagline, picture or gradient.
- **The panel** is like any other: Panel fill, 14 px corners, 24 px inside, and no outline or shadow. So it's white on pale grey in light mode, and black on deep blue in dark mode.
- **In the panel, from the top:**
  - the title "Sign in" in Ink;
  - Email and Password, with the same labels and boxes as the app's other forms. Password managers can fill them in;
  - a Primary button across the panel's width, Sea Green with Midnight text, that says "Sign in", or "Signing in…" while it works;
  - when something goes wrong, the message (R26) between the fields and the button, in Alert text at 14 px, medium. Screen readers read it out.
- **In local mode,** a line under the title says "Local mode: any email and password will do.", in Muted text at 12 px, medium.
- **If Accountable doesn't answer,** the same panel says "Couldn't reach Accountable. Check your connection." with a "Try again" button, in place of the form.

**Dashboard**
- **Header:** the title "Dashboard", with today's date under it in Instrument Serif.
- **Row 1:** six tiles (R14), each with a big figure and a short label. The overdue follow-ups tile turns its figure red when it's above zero.
- **Row 2:** "Revenue won" (2/3 width) and "Deals won" (1/3 width).
  - **Revenue won** is an Ink line with a faint Sea Green fill under it, a little stronger in dark mode so it still shows on black. The current month's point is hollow and its segment dashed, with an "In progress" label under it, or beside it when the point is low, so the label stays clear of the month names. Hovering over a month shows its name and full amount in a small Ink label with On ink text above the point.
  - **Deals won** is an Ink bar for each month, with its count above it. The current month's bar is hatched with a dashed outline, to show it's still in progress.
- **Row 3:** "Sales funnel" (2/3 width) and "Open pipeline by stage" (1/3 width).
  - **The funnel** is a stack of horizontal bars, centred, each one's width set by its count and colored by its stage, with the count inside it. Each row has the stage name and count on the left and the ACV on the right. Between rows, a line gives the share that went on, such as "65% went on to Qualified". The period controls sit at the top right of the panel: Month, Quarter, Half-year and Year as a segmented control, Previous and Next arrows, and the Rolling switch. Under the bars, the lost-deals line is on the left and "7 of 48 won so far" on the right.
  - **Open pipeline by stage** is a pair of vertical bars for each open stage, in its stage color: a pale bar for its ACV and a solid bar for its expected revenue (less pale in dark mode, where a pale color on black turns muddy), each with its amount above it. A legend says which is which.
- **Row 4:** "Follow-ups" (1/2 width) and "Recent activity" (1/2 width).
  - **Follow-ups:** the Overdue group comes first, then Upcoming. Each follow-up is a rounded row with a checkbox, the task, its contact or deal as a link, and how late it is or when it's due. Overdue rows are on the Alert tint and Upcoming rows on Page.
  - **Recent activity** is a timeline: a thin vertical line with a dot for each entry, colored by type (stage change Ink, call Marigold, email Cerulean, note Lost). Each entry has its type, its text, the related record as a link, and the time on the right.

**Pipeline**
- **Header:** the title "Pipeline" with the number of open deals under it, and the open pipeline and expected revenue in large figures on the right.
- **Columns:** six columns side by side, scrolling sideways below 1440 px.
  - Each column's header is a rounded bar filled with the stage color, with the stage name on the left and the count on the right.
  - Under the header: the column's value and expected revenue (for Won and Lost, "Last 90 days" and their value), then an "+ Add deal" button.
  - The cards stack under that, every card in the column, so a card can be dropped at any place. Won and Lost end with a "View all in Deals" link to the Deals table filtered to that stage.
- **Cards:** the organization's initials in a small rounded square tinted with the stage color, the deal name and organization, the ACV in large figures, and small chips for the probability and close date. A late deal has a Raspberry "Late" chip and its close date in Alert text.
- **Dragging:** the card lifts with a slight tilt and a deeper shadow, and a Cerulean line shows where it will land.

**Tables (Organizations, Contacts, Deals)**
- **Header:** the page title, then a search box, any filter, and the Add button on the right.
- **Rows:** the table sits in one panel, with rows divided by Lines. Each row has an actions menu (Edit, Delete) at its end.
- **Headings:** a sortable heading shows an arrow when it's in use.
- **Pagination:** under the table, with "Showing 1–50 of 1,000".

**Record pages**
- **Layout:** a two-column page.
  - **On the left:** a details panel with an Edit button, and panels of the linked records.
  - **On the right:** for contacts and deals, the timeline.
- **The deal page's header** shows the stage badge, ACV, TCV, probability and close date as a row of small figures.
- **The timeline** starts with a "Log activity" form: type, description, date, and an optional follow-up date. The entries are under it, newest first. A stage-change entry has its own icon and no Edit or Delete.

**Recently deleted**
- A table with Record, Type, What went with it, Deleted, Days left and a Restore button.
- **When it's empty:** "Nothing deleted in the last 30 days."

### Testing

| Layer | Tool | Covers |
| --- | --- | --- |
| Backend unit | pytest, on a temporary database | Data still there when the database is opened again (a restart), stage rules (probability, close date, furthest stage), TCV, stage-change entries, the move endpoint's ordering, validation (required organization and main contact, contact at the deal's organization), what each delete takes, undo and restore, refusing a restore whose parent is gone, purging after 30 days, the funnel's counts and shares (lost deals included), dashboard figures, sample data dates staying relative, every API route refusing without a good token, shared mode refusing to start without its settings and local mode refusing to start on Render, dates following the browser's time zone, refused saves, the number in `changes` going up with every save |
| Frontend unit | Vitest with Testing Library | Period maths (quarters, halves, stepping back, rolling ranges), money formatting, the optimistic totals after a drop, the delete dialog's wording, the mode button and saving its choice, the sign-in screen, an open form keeping what was typed when its record changes, the contrast of every text and background token pair in both modes, read from `index.css` |
| End to end | Playwright Test in the installed Google Chrome, in `e2e/` | Every section and action in this spec, as a salesperson uses it: add, search, sort, edit and delete in each table; refresh keeps changes; the delete dialog, Undo and restore; the status filter; dragging between and within columns, and the totals changing on drop; adding a deal in a column; timelines; follow-ups on the dashboard; funnel periods; light mode by default, switching to dark mode on every page and the choice surviving a reload, other open tabs following a switch, light mode when local storage can't be read; signed out, every page showing the sign-in screen, with Supabase's answers made up by the test; two browsers seeing each other's changes and a refused save; no errors in the console |
| Speed | Playwright and pytest, on a database with the year's worth of data | Each page and action in R23 measured against 200 ms |

The Playwright config starts its own backend and frontend on their own ports, with a test database filled with the year's worth of data, so `npm test` needs nothing else running and never touches your data.

No test touches Supabase, and CI needs no secrets. The backend tests can also be run against a throwaway Postgres on this computer, which is how the differences between SQLite and Postgres are checked. `docs/STATUS.md` says how.

### When a change is done

All of `npm run check` passes. A change to the database, sign-in or how the app starts is also checked with `npm start`, signed in against Supabase. Then someone uses the app end to end in Chrome as a salesperson would: every section and action in this spec, each screen checked by eye against the brand in light and dark mode, with no errors in the console.
