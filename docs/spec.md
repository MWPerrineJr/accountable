# Spec: Accountable

This spec describes Accountable as it stands today: what it does, and how it's built and designed. It's the authority on the product. Code that does something this spec doesn't describe is either a bug or a spec that's out of date, and a change that alters what Accountable does updates this spec in the same change.

## The product

### The problem

A small business keeps track of its customers and sales in spreadsheets, inboxes and people's heads. Nobody can see at a glance which companies we deal with, who our contacts are, what's in the sales pipeline, what happened last with a customer or what needs doing next.

### What Accountable is

Accountable is a business management system: a sales CRM that will grow into a full Business OS, including ERP. Today it's a complete sales CRM for a small B2B team selling SaaS products: a private Salesforce that does the everyday CRM essentials really well. The team shares one Accountable on the web. Everyone signs in and works on the same organizations, contacts and deals. It feels sharp, modern and professional, and instant.

What matters most to the person using it: it does what they need, it's easy to use, and it's fast. A tool that works but is slow or awkward is a failure. The sales funnel is the heart of the product: the view a salesperson at a live SaaS business checks every morning.

It has five sections (Dashboard, Pipeline, Deals, Contacts and Organizations), a Recently deleted page, a People page for managers, and four kinds of record: organizations, contacts, deals and activities. Two outside services are involved: Supabase, for the database and sign-in, and Render, which runs the app.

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
16. **Who can sign in.** The publishable key is public, so anyone could use it to create an account if Supabase allowed that. New sign-ups are therefore turned off in Supabase, and managers add people on the People page (R34), where the server creates the sign-in with the secret key. Someone removed there can't sign in again, and the server looks the person up on every request, so a page they already have open is refused at once and doesn't keep working until its token runs out. Supabase's "Require current password when changing password" setting must be on, so a signed-in laptop can't change a password by calling Supabase directly (R36). So must "Secure email change", which has a change of a sign-in's email confirmed at the old address as well as the new one, so the laptop can't move the sign-in to a thief's mailbox. Two more must be off. One is the authenticator app (TOTP) in Supabase's multi-factor settings, which every project starts with on: a signed-in laptop could add an app to the sign-in without the password, and Supabase would then refuse its owner's changes of password (R36). The other is "Require reauthentication when changing password": it asks for a code that Accountable can't send, so a change of password more than 24 hours after signing in would fail. Someone who already has a sign-in in Supabase, such as one made in its dashboard, keeps it and becomes a sales rep the first time they open Accountable.
17. **Keeping the shared data safe.** On Supabase's free plan, a project that's hardly used for a week is paused, and Accountable can't start until someone resumes it in Supabase's dashboard, within 90 days. The free plan has no backups to restore from either, so a copy has to be taken by hand with Supabase's command-line tool. Recently deleted brings back a delete from the last 30 days, but not an edit. Supabase's paid plan has daily backups and doesn't pause.
18. **Room in the top bar.** With Sign out, and for managers People, added, the labels no longer fit at narrower widths: they push the menu off centre. So below 1440 px wide, People, Recently deleted and Sign out show their icons only, for everyone. Their names are still there for screen readers, and as a tooltip. From 1440 px up, every label shows and the menu stays centred.
19. **MANAGER_EMAIL only counts while there's no manager.** While the people table has no manager, whoever signs in with that email, ignoring capitals, becomes a manager, whether or not they were already listed as a sales rep. After that the setting does nothing, and roles change on the People page only. It's also the way back in if the shared data is ever emptied, or if the only manager's sign-in has to be made again in Supabase. The new sign-in is a sales rep while the old row still counts as a manager. Once the old row is given a `removed_at` by hand, the next request with that email makes a manager. `docs/STATUS.md` has the steps.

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
- **Each of them** says who added the record and who last changed it (R37).

**R8.** On the contact and deal pages, you can log an activity, edit or delete one, and mark a follow-up as done. Timelines show the newest entry first, and each entry says who logged it (R37).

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

**R18.** A Recently deleted page lists each delete from the last 30 days, newest first. Each one shows the main record, its type, what went with it, when it was deleted, who deleted it and how many days it has left. Restore brings them all back, with their links, stage history and places on the board as they were. A restore is refused if its parent has been deleted since (Concern 5): the page shows the reason, such as "Restore Northwind Ltd first", in place of that row's Restore button.

**R19.** Deletes older than 30 days are removed for good when the app starts and each time Recently deleted is opened.

### Data, commands and speed

**R20.** Every change is saved straight away, for everyone, and is still there after a refresh and a restart.

**R21.** The commands work the same on Mac, Linux and Windows. All but `npm start` use local mode, need no internet and never touch Supabase:
- `npm run dev` starts the app in local mode, at `http://localhost:5173`. `ACCOUNTABLE_WEB_PORT` and `ACCOUNTABLE_API_PORT` move the app and its backend to other ports, so a second copy can run beside it, and it stops if a port is taken;
- `npm start` builds the frontend and runs the app in shared mode, the way Render does;
- `npm test` runs every test;
- `npm run check` runs the formatting, lint, complexity, type, secret and coverage checks, then every test, and `npm run check:quick` does the same without the tests that need a browser. Both can run in several worktrees at once;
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

**R25.** A button in the top bar switches every page between light and dark mode, charts included. Light mode is the default. The choice is remembered in this browser after a reload or a restart, and after signing out, and other open tabs follow it (Concern 9). The sign-in and Choose your password screens have no mode button and use the saved choice. Text is easy to read in both modes: at least 4.5:1 for small text and 3:1 for large text (Concern 10), apart from the places kept as they were before dark mode (Concern 7).

### Signing in

**R26.** Signed out, every page shows the sign-in screen in place of the page, and every route under `/api` refuses with a 401. Signing in with an email and password opens the page that was asked for. Spaces around the email are ignored. If signing in fails, what was typed stays and a message says why:
- a wrong email or password: "Wrong email or password.", without saying which;
- no connection: "Couldn't reach the sign-in service. Check your connection and try again.";
- anything else: "Couldn't sign in. Try again in a moment."

If a sign-in ends while someone is working, because they signed out in another tab or were removed, the sign-in screen takes over and anything typed but not saved is lost. There's no sign-up page and no "forgot password": managers add people and reset passwords on the People page (R34, Concern 16). A removed person can't sign in, and their open pages are refused at once with a 401, so the sign-in screen takes over.

**R27.** A Sign out button sits in the top bar. It signs out this browser, its other tabs included, and not the person's other devices. Signing out clears the data the page was holding. A signed-in person stays signed in after a reload or a restart of the browser. Signing out works without a connection too, because the sign-in is removed from the browser before Supabase is told.

**R28.** The backend checks the sign-in token on every request under `/api`. The publishable key is the only Supabase key the browser ever gets, and the app won't start with a key of any other kind in its place. Besides that it holds Supabase's address and the person's own sign-in, which Supabase's library keeps in local storage. The database's address and password stay on the server, and so does Supabase's secret key, which the server uses to create and remove sign-ins and to check passwords. The secret key is never in the browser, a log, an answer or a file git keeps. The server also looks up who the person is and what they may do on every request (R33). If the server can't check a token because Supabase doesn't answer, the person stays signed in and a message says "Couldn't check your sign-in. Try again in a moment."

**R29.** In local mode a made-up user is already signed in. Sign out shows the sign-in screen, which says it's local mode and takes any email and password. A reload signs the made-up user in again. The made-up user is a manager, so the People page can be tried. Adding, resetting and removing people there make no request to Supabase, and any password is accepted except `wrong`, so a refusal can be tried too.

### Working at the same time

**R30.** A teammate's change appears on every open page within 5 seconds, without a refresh. A page that couldn't load because the server or the connection failed loads by itself within 5 seconds of it coming back. It never changes what someone is typing in an open form, apart from a form on the page of a record that's just been deleted, and never moves a card out of the hand of someone dragging it (Concern 13).

**R31.** Saving an Edit form is refused if someone else changed the record after the form was opened (Concern 12). The form stays open with what was typed, and says "Someone else changed this deal while you had it open. Copy anything you need, then close this and open it again.", with the record's own type.

### Running on the web

**R32.** The app runs on Render's free plan as one web service at its `onrender.com` address, described in `render.yaml`. FastAPI serves the built frontend and the API. The tables are set up when it starts. Render deploys a new version only once CI passes, and the Supabase settings are entered in Render, never written in a file that git keeps.

### Roles and people

**R33. Roles.** Everyone is a manager or a sales rep, shown as "Manager" and "Sales rep". Only managers can see or change people, and the server refuses anyone else with a 403 and "Only a manager can do this." Everything else is open to both. The server looks the person up on every request under `/api`, so a removal, a reset or a new role counts on their very next request. Someone with a sign-in but no row yet becomes a sales rep when they first open Accountable, apart from the first manager (Concern 19). A rep opening `/people` sees "Only managers can see this page."

**R34. People page.** Managers have a People link in the top bar and a page that lists everyone who hasn't been removed, by name and then email, with their name, email and role. "You" shows beside the name on their own row, and a person who hasn't set a name yet shows their email in its place. A person who still has to choose a password shows "Hasn't signed in yet". A removed or missing person is a 404 "Person not found".
- **Add person:** name (required), email and role (Sales rep by default). The server makes a temporary password like `Kf7m-Qz3p-Wn8x` and shows it once, with a Copy button, to pass on. Once the dialog is closed it can't be seen again, and no email is sent. Accountable never stores or logs it.
- **Edit:** changes a person's name or role. Someone with no name yet can be given another role without one, but a name that's there can't be cleared. On their own row, a manager can change the name only: Role can't be changed there.
- **Reset password:** gives a new temporary password, shown once in the same way, and signs the person out everywhere (R36). They choose their own at their next sign-in (R35).
- **Remove:** not offered on a manager's own row. The person loses access at once and their sign-in is deleted. The records they worked on stay. To come back, they're added again, and their email can be used again.
- **Change password:** only on a manager's own row. They give their current password and the new one twice, and are told "Password changed. Your other devices are signed out." Every other device they're signed in on is signed out, and this browser stays signed in.
- **Email:** spaces around it are ignored and it's kept in lower case. Someone's email can't be used twice.
- **Never without a manager:** a manager can't remove themselves, change their own role or reset their own password (they use Change password), and the last manager can't be taken away, even by two managers acting at the same moment.
- **Messages,** shown under the field they're about where there is one:
  - an email that isn't valid, under Email: "Enter an email address.";
  - an email already in use, under Email: "Someone with this email already has a sign-in. If they're not listed here, they will be once they sign in.";
  - a blank name: "Required.";
  - a name with a hidden NUL character, which the database can't store: "Use letters, numbers and symbols only.";
  - resetting yourself, 409: "Use Change password for your own.";
  - removing yourself or changing your own role, 409: "You can't remove yourself or change your own role. Another manager can.";
  - taking away the last manager, 409: "Accountable needs at least one manager.";
  - a new password under 8 characters, or of only spaces, under the new password: "Use at least 8 characters.";
  - a new password too long for Supabase, under the new password: "Use at most 72 characters." Supabase counts bytes, so an accented letter counts as two and an emoji as four or more;
  - a new password Supabase finds too weak, under the new password: "Choose a longer or less common password.";
  - a new password the same as the one in use: "Choose a different password from the one you have now.";
  - resetting someone whose sign-in was deleted in Supabase, 503, with nothing saved: "This person's sign-in is gone. Remove them, then add them again." Removing them works, because a sign-in that's already gone counts as removed;
  - choosing or changing a password when the sign-in has an authenticator app, 503, with nothing saved: "An authenticator app was added to this sign-in, so the password can't be changed. Ask a manager to remove you and add you again. If you're the only manager, see docs/STATUS.md." (R36);
  - Supabase not answering, 503, with nothing saved: "Couldn't reach the sign-in service. Try again in a moment."

**R35. Choosing a password.** After being added or reset, a person sees only the "Choose your password" screen until they've chosen one. They give the temporary password and a new one of 8 to 72 characters, different from it, typed twice. If the two don't match, "The passwords don't match." shows and nothing is sent. The server refuses every other `/api` route but `GET /me` and `POST /me/password` with a 403 and "Choose your own password first.", so the screen can't be skipped by calling the API. Once chosen, this browser stays signed in and opens the page that was asked for. So does a screen that didn't hear of it, because the answer was lost or the password was chosen in another tab: it asks `GET /me` again after a refused or failed save and when someone comes back to the tab, and what's typed stays if they still have to choose. A manager's own password, and that of anyone who already had a sign-in, is theirs from the start.

**R36. A lost or stolen laptop.** Someone holding a laptop that's still signed in must not be able to reset or change anyone's password, or add themselves a way back in. Four rules:
- **Every change to people asks for the manager's own password,** each time: adding, editing, resetting and removing. Being signed in isn't enough.
- **Choosing or changing a password asks for the current one** (the temporary one, for someone new or reset).
- **Five wrong passwords in a row sign that person out everywhere,** and the fifth answers 401. A blank one isn't counted, and a right one sets the count back to 0.
- **A reset cuts the laptop off at once.** Its open pages are refused with a 401 and show the sign-in screen, never the Choose your password screen, and only someone who knows the temporary password can sign in. Renewing the sign-in doesn't help: it still counts as from when the password was given, where the token says when that was.

The server checks the password with Supabase each time, so the checks can't be skipped by calling it directly. A wrong password is a 422 with "Wrong password.", and a missing or blank one "Required.", under the field the password was typed in: `your_password` on the people routes and `current_password` on `POST /me/password`. Problems with the new password (too short, too long, too weak, the same as the one in use) are under `password`. One that's too short or too long is refused before the current password is checked, so it doesn't count as a wrong one. If the current password is changed elsewhere just after it was checked, Supabase refuses the new one: that's "Wrong password." too, and isn't counted. A typed password is never stored, logged or repeated in an answer. The app asks browsers not to fill in a saved password under "Your password", or under "Current password" in Change password, because it would fill it in for a thief too. That's only a request: a browser may still offer to. The Choose your password screen does let it fill in the temporary one. Until a manager resets the password, a laptop that's still signed in can see and edit records, as its owner could, so the sooner it's reported, the better.

An authenticator app is a way to block a change of password. While Supabase's setting for it is on, someone at a signed-in laptop can add one to the sign-in without giving the password. Supabase then refuses every change of password from an ordinary sign-in, so a manager couldn't cut the laptop off with Change password, and a rep who was reset couldn't get past Choose your password. So the setting must be off (Concern 16). Turning it off doesn't take away an app that's already there: the person is told so (R34), and has to be removed and added again, because a new sign-in has none. Five wrong passwords in a row still sign them out everywhere, so a manager can cut the laptop off that way first. A reset cuts it off too.

A recovery link from Supabase is a way round all of this, and Accountable can't prevent it: whoever opens one can set a new password without the current one. Supabase's built-in email goes only to members of the project's Supabase organization, so a sales rep can't be sent one, but the project's owner can, and a lost laptop may have their mailbox open. Adding an email service to Supabase would let anyone be sent one. `docs/STATUS.md` says what to do about it, and about a lost laptop.

### Who added and changed a record

**R37. Who added and last changed a record.** Each organization, contact and deal page has one line under its details, such as "Added 3 Dec 2026 by Dana Lee · Last changed 2 hours ago by Sam Ortiz". A record nobody has changed since it was added shows only the first half. In a timeline, each entry says who logged it, such as "Call · Sam Ortiz", and a stage change says who moved the deal. Recently deleted says who made each delete. Everyone signed in sees these names, sales reps included.
- **What counts as a change:** saving an Edit form, moving a deal to another stage, and ticking or unticking a follow-up, which changes the activity.
- **What doesn't:** moving a deal up or down its column, logging an activity on a record, and Undo or Restore, which bring records back just as they were.
- **Who it was** comes from the sign-in. Nothing sent with a save can say otherwise.
- **Someone's name** is the one they have now. If they have none it's their email, as on the People page, and it still shows after they're removed.
- **When it isn't known who it was,** the name is left out: "Added 3 Dec 2026". That's so for records from before this was recorded, and for the sample data.

### Not in Accountable yet

A sign-up page, a "forgot password" link, Google sign-in or magic links; deal owners, or records only some people can see; a history of every change, or what a field said before (R37 names only the first and the latest person); emailed invitations; a Change password button for sales reps (a manager resets theirs); signing people out after a time without use; restoring a removed person (they're added again instead); moving local data to the shared database; following the device's own light or dark setting; phone layouts; AI features; email, calendar or phone integrations; currencies other than US dollars; reports beyond the dashboard; tags or custom fields; changing the stages; importing or exporting data.

## Design

### Architecture

Shared mode, on Render or with `npm start`:

```
Browser ── React app ──▶ FastAPI (the built frontend and /api) ──▶ Postgres on Supabase
   └── email and password ──▶ Supabase Auth ── token ──▶ back to the browser, sent with every /api request
FastAPI ── secret key, to add and remove people and check passwords ──▶ Supabase Auth
```

Local mode, with `npm run dev`:

```
Browser ── React app (Vite, port 5173) ── /api proxy ──▶ FastAPI (port 8000) ──▶ SQLite file
```

Those are the usual ports (R21).

In local mode nothing reaches Supabase: a stand-in takes the place of Supabase's Auth API and makes no request.

- **`frontend/`** is React with TypeScript and Vite, an npm workspace of the root `package.json`. In local mode, Vite sends `/api` and `/config.json` to the backend, so the browser only talks to one address. In shared mode, FastAPI serves the built files from `frontend/dist`, and answers any page address with `index.html`.
- **`backend/`** is FastAPI on Python 3.12, run with uv. `pyproject.toml` and `uv.lock` sit at the repo root. It uses SQLAlchemy Core with no raw SQL and Alembic for the database's structure, so later changes can be added as migrations. The one exception is the statement in the migrations that turns on row-level security, which SQLAlchemy has no function for.
- **Database:** in shared mode, Postgres on Supabase, reached through the session pooler, because Render has no IPv6 and Supabase's direct address needs it. In local mode, `data/accountable.db`, which git ignores. Its path comes from `ACCOUNTABLE_DB_PATH`, so the tests use a database of their own.
- **Modes:** `python -m backend.run` starts shared mode and `python -m backend.run --local` starts local mode (Concern 14).
- **`render.yaml`** describes the service on Render: the free plan, how to build and start it, a 3.12 release in `PYTHON_VERSION`, and deploys only once CI passes. It names the five settings below without their values, which are entered in Render. Render's health check asks for `/`, since every route under `/api` needs a sign-in.
- **Settings for shared mode:** `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` and `MANAGER_EMAIL`, from the git-ignored `.env` on a computer and from Render's own settings there. `.env.example` lists them. The app won't start if one is missing, if `SUPABASE_URL` doesn't start with `https://`, because the secret key is sent there, or if `MANAGER_EMAIL` isn't an email address. The secret key starts with `sb_secret_`, and the app won't start with a key of another kind in its place. It goes to Supabase in the `apikey` header only, never in `Authorization: Bearer`. `MANAGER_EMAIL` names the first manager (Concern 19).
- **Sign-in token:** the backend checks each token's signature against the public keys Supabase publishes, along with its issuer, audience and expiry, and refuses anonymous users and a token whose time of issue isn't a number. If it can't fetch the keys it answers 503, not 401, so a network fault doesn't sign anyone out. It then looks the person up in `people` (R33): a removed person, and a token from before `signed_out_at` that isn't from `kept_session`, are refused with a 401. A token's time is the earliest of when it was issued (`iat`) and the sign-in times in its `amr` claim, because a renewed token has a new `iat`. Supabase may leave `amr` out, and without a usable time in it `iat` alone decides. The server's clock and Supabase's are compared as they are. If Supabase's is ahead, a token from the last moments before a sign-out still passes until it runs out, which takes up to an hour.
- **Sign-ins:** `backend/sign_ins.py` is the only file that calls Supabase's Auth API, with `urllib` from the standard library. It creates and removes sign-ins with the secret key, where removing one that's already gone counts as done, and checks a person's password by signing in with it using the publishable key and then closing that extra session.
- **Order in a route:** a person's own password is checked before the route reads or writes the database, so a slow answer doesn't hold up other people's saves. Once it's the request's turn to save, and before it changes anything, it looks that person up again: a 401 if they've been removed or signed out meanwhile, and on the people routes a 403 if they're no longer a manager. Otherwise a change of password already under way could undo a reset. Where Supabase is then asked to change something, it's asked last, so if it fails the database change is undone. Adding someone is the one exception: the row needs the id Supabase gives, so the route checks everything it can, creates the sign-in, then inserts the row.
- **The root `package.json`:**
  - `dev` starts both servers in local mode with `concurrently`;
  - `start` builds the frontend, then runs the backend in shared mode;
  - `seed` runs `uv run python -m backend.seed`;
  - `test` runs pytest, then Vitest, then Playwright, and fails if any of them fails.

#### How the code is laid out

Accountable will grow into more than a CRM, so each business area has a folder of its own in the backend and in the frontend. Today there's one area, the CRM: organizations, contacts, deals and activities, with the dashboard, the pipeline and Recently deleted. Code that any area would need is outside those folders, at the top level.

| | The CRM's own | Shared, at the top level |
| --- | --- | --- |
| **Backend** | `backend/crm/`: a file for each feature, `stages.py`, `tables.py`, `schemas.py` and `sample_data.py` | `backend/`: the database (`db.py`), sign-in and people, the settings, dates in the browser's time zone (`clock.py`), refusing a save over someone else's change (`edits.py`), the number that goes up with every save (`changes.py`), who added and last changed a record (`who.py`), the checks on text, money, emails and passwords, with the error that carries a message for each field (`schemas.py`), and the tables and columns every area shares (`tables.py`) |
| **Frontend** | `frontend/src/crm/`: its `pages/`, `forms/`, `components/`, `dashboard/`, `pipeline/` and `lib/`, and its calls to the API and their types (`api.ts`) | `frontend/src/`: one call to the API and its errors (`api.ts`), the form dialog that shows a save's errors beside its fields (`forms/FormDialog.tsx`), the tables, page headers, pickers and other components, the line that says who added and last changed a record (`components/WhoLine.tsx`), the top bar, sign-in and People, refreshing for teammates' changes (`lib/live.ts`), and dates, money and the theme (`lib/`) |

- **Shared code never imports an area, and no area imports another.** Something a second area needs moves to the top level first.
- **Only the files that put the app together import the areas:** `main.py`, `seed.py` and `migrations/env.py` in the backend, and `App.tsx` in the frontend. The top bar names the CRM's pages by their addresses, and imports nothing from it.
- **An area is a folder with a `tables.py`** in the backend, or an `api.ts` in the frontend. The layout tests find areas that way, so a new one is held to these rules from the start.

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
| Adding and removing sign-ins in Supabase | `urllib`, from the standard library |
| Postgres driver | psycopg 3 |
| Reading `.env` | python-dotenv |

### Data model

All tables but `deletions`, `changes` and `people` have `id` (integer key), `created_at` and `updated_at` (UTC timestamps), `created_by_id` and `updated_by_id` → people (empty when it isn't known who it was), and `deleted_at` and `deletion_id` (both empty unless deleted). `people` has `id`, `created_at` and `updated_at` too, but no `deleted_at`.

| Table | Columns |
| --- | --- |
| `organizations` | `name`, `website`, `industry`, `notes` |
| `contacts` | `organization_id` → organizations, `name`, `email`, `phone`, `job_title`, `status` (`lead`, `qualified`, `customer`) |
| `deals` | `organization_id`, `contact_id` → contacts, `name`, `stage`, `furthest_stage`, `value_usd` (integer), `term_months`, `probability`, `close_date` (date), `position` (integer, place in its column) |
| `activities` | `contact_id` or `deal_id` (exactly one), `type` (`note`, `call`, `email`, `stage_change`), `description`, `occurred_at`, `follow_up_date` (date), `done`, `from_stage`, `to_stage` |
| `deletions` | `id`, `record_type`, `record_id`, `label`, `summary`, `deleted_at`, `deleted_by_id` → people (empty when it isn't known) |
| `changes` | `id`, `version`: one row, whose number goes up with every save |
| `people` | `auth_id` (Supabase's id for the sign-in, unique), `name`, `email`, `role` (`manager`, `rep`), `must_change_password`, `wrong_passwords` (in a row), `signed_out_at`, `kept_session`, `removed_at` |

- **Indexes:** every foreign key but the ones to `people` (nothing searches by them, and a person's row is never deleted), `deals.stage` with `position`, `deals.created_at`, `deals.close_date`, `activities.follow_up_date` with `done`, `activities.occurred_at`, and `deleted_at` on each table.
- **Soft delete:** a delete creates one `deletions` row and stamps its id on every record it takes. Undo and Restore clear the stamp on every record with that `deletion_id`. Every normal query leaves out rows with `deleted_at` set. Purging removes the stamped rows and the `deletions` row.
- **People:** a removal sets `removed_at` and keeps the row, and deletes the Supabase sign-in. Removed people are left out of the People page and the email checks, and aren't in Recently deleted. A person's row is made, with role `rep`, the first time their token is seen. Signing someone out everywhere sets `signed_out_at` to now, and a token issued before it, or renewed from a sign-in before it, is refused, unless it belongs to `kept_session`: the session of the browser that has just changed its own password. Five wrong passwords in a row, a reset and a removal all sign the person out everywhere. A reset also sets `must_change_password`, and choosing a password clears it.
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
| `GET /me` | Who is signed in: id, name, email, role, and whether they must choose a password first. Open to a person who must still choose a password, like the next row |
| `POST /me/password` | Body `{current_password, password}`; chooses or changes the person's own password, and answers 204. Open to a person who must still choose a password, like the row above |
| `GET /people`, `POST /people` | Managers only. List, and add a person with `{name, email, role}`. Adding answers with the person and their `temporary_password` |
| `PATCH /people/{id}` | Managers only. Change a person's name or role |
| `POST /people/{id}/reset` | Managers only. New temporary password: answers with the person and their `temporary_password` |
| `POST /people/{id}/remove` | Managers only. Remove a person, and answer 204 |

- **Lists:** the list endpoints return every record in one response. With 1,000 contacts that's about 200 KB, and it makes search and sort instant in the browser.
- **Errors:** validation errors return 422 with a message for each field, which the form shows under that field. A missing or refused token returns 401, and the browser goes back to the sign-in screen. So does a token from a removed person, or one from before the person was signed out everywhere, even if it has been renewed since (R36).
- **People routes:** every change takes the person's own `your_password` (R36). A rep gets 403 (R33), and someone who must still choose a password gets 403 (R35). An id that's missing or removed is a 404 "Person not found". Other refusals are 409 and 503, with the messages in R34.
- **Refused saves:** organizations, contacts, deals and activities are sent with their `updated_at`. An Edit form sends it back as `seen_updated_at`, and a save whose value is out of date returns 409 (Concern 12).
- **`GET /config.json`** sits outside `/api` and needs no sign-in, because the sign-in screen needs it. It says whether this is local mode and, in shared mode, gives Supabase's address and the publishable key, and nothing else.
- **Business rules:** R3's stage rules, the furthest stage, deletes and restores all live in the backend, in plain functions in each feature's module, never in the frontend.

### Frontend structure

- **Routes:** `/` (Dashboard), `/pipeline`, `/deals`, `/deals/:id`, `/contacts`, `/contacts/:id`, `/organizations`, `/organizations/:id`, `/deleted`, `/people`.
- **Sign-in:** the sign-in screen takes the place of the whole app, at the same address, until someone signs in. It has no address of its own. Until the app knows whether someone is signed in, only the page background shows, so neither screen flashes up by mistake. After sign-in the app asks `GET /me` before it draws a page, and in the same way shows only the page background until the answer is in. If there's no answer, the sign-in screen's panel says "Couldn't reach Accountable. Check your connection." with a "Try again" button, or the message in R28 if the server couldn't check the sign-in, and the page opens by itself once the server is back (R30). A person who must choose a password sees the Choose your password screen in place of the whole app, at the same address, until they have.
- **Top bar**, on the page background with no rule under it:
  - The Accountable wordmark on the left.
  - In the centre, the links Dashboard, Pipeline, Deals, Contacts and Organizations, in a rounded pill on Panel. The current page's link is filled Ink with On ink text: Midnight with white text in light mode, Sea Mist with Midnight text in dark mode.
  - On the right, the mode button, for managers a "People" icon link, a "Recently deleted" icon link, then the Sign out button: a "log out" icon and "Sign out", in the same Muted text as the links beside it, turning Ink under the mouse. Below 1440 px all three show their icons only (Concern 18). The mode button shows a moon in light mode and a sun in dark mode, and is named "Switch to dark mode" or "Switch to light mode".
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
  - **At the foot of the details panel:** who added the record and who last changed it (R37), in small Muted text.
- **The deal page's header** shows the stage badge, ACV, TCV, probability and close date as a row of small figures.
- **The timeline** starts with a "Log activity" form: type, description, date, and an optional follow-up date. The entries are under it, newest first, each with its type and who logged it above its text. A stage-change entry has its own icon and no Edit or Delete.

**Choose your password**
- **Layout:** the same as Sign in: one panel, 400 px wide, in the middle of the window on the Page background, with the wordmark above it and no top bar.
- **In the panel, from the top:** the title "Choose your password" in Ink; three fields with the same labels and boxes as the app's other forms: "Temporary password", then the new password twice; the line "At least 8 characters."; a Primary button across the panel's width that says "Save password"; and a Sign out link under it, so someone can leave without choosing. If the two new passwords differ, "The passwords don't match." shows and nothing is sent. Messages from the server (R34, R36) show under their fields, and what was typed stays.

**People** (managers only)
- **Header:** the title "People", with the Add person button on the right.
- **Table:** one panel with rows divided by Lines. The columns are Name, Email and Role ("Manager" or "Sales rep"), and each row ends with its actions as text buttons: Edit, then Change password on a manager's own row (marked "You") or Reset password and Remove on everyone else's.
- **Dialogs:** each change opens a dialog like the app's other forms. Add person has Name, Email and Role. Edit has Name and Role, and Role can't be changed on your own row. Reset password and Remove ask first and name the person: Remove says "Sam Ortiz won't be able to sign in. The records they worked on stay.", with a Remove button styled as the other delete buttons. Change password has Current password and the new password twice, as on the Choose your password screen. Every one but Change password also has "Your password" with "To make sure it's you." under it (R36). It's empty every time a dialog opens, "Wrong password." shows under it, and the other fields keep what was typed. While a change is being saved its dialog can't be closed, and the browser's Back button doesn't leave for another page of the app, so nothing is sent twice. Once a save succeeds, the error messages from earlier tries go.
- **A temporary password** replaces the form after Add person or Reset password: the password in JetBrains Mono, "Pass this on to Sam Ortiz. It won't be shown again." (with the person's name), a Copy button, which says "Copied.", and Done. Escape, a click outside and going Back to another page of the app don't close it: only Done does. Closing the tab, reloading or leaving the app would lose it, so the browser asks first, both while it's showing and while the add or reset is being saved. It's gone if the manager leaves anyway, is signed out meanwhile, or is made a sales rep while the add or reset is being saved and then leaves the page. Reset password gives a new one. If the browser refuses the clipboard, the password is selected and the message says "Press Ctrl or Cmd and C to copy."
- **A rep** who opens `/people` sees "Only managers can see this page." in place of the table.

**Recently deleted**
- A table with Record, Type, What went with it, Deleted, Deleted by ("–" when it isn't known), Days left and a Restore button.
- **When it's empty:** "Nothing deleted in the last 30 days."

### Testing

| Layer | Tool | Covers |
| --- | --- | --- |
| Backend unit | pytest, on a temporary database | Data still there when the database is opened again (a restart), stage rules (probability, close date, furthest stage), TCV, stage-change entries, the move endpoint's ordering, validation (required organization and main contact, contact at the deal's organization), what each delete takes, undo and restore, refusing a restore whose parent is gone, purging after 30 days, the funnel's counts and shares (lost deals included), dashboard figures, sample data dates staying relative, every API route refusing without a good token, shared mode refusing to start without its settings, or with one of the wrong kind, and local mode refusing to start on Render, dates following the browser's time zone, refused saves, the number in `changes` going up with every save, roles (every people route refusing a rep and someone who must still choose a password, the last manager, taking the first manager from `MANAGER_EMAIL`, two requests on a first visit making one row), the password checks (a wrong, blank or right password, five wrong ones in a row, a reset or removal refusing an open token at once, `kept_session`), and Supabase not answering halfway through an add, a reset or a removal, with the Supabase calls made up by the test, who each way of adding, changing, moving and deleting a record names, the upgrade that added those columns keeping every record and link, and the layout rules (no shared file or other area importing an area) |
| Frontend unit | Vitest with Testing Library | Period maths (quarters, halves, stepping back, rolling ranges), money formatting, the optimistic totals after a drop, the delete dialog's wording, the mode button and saving its choice, the sign-in screen, the People page and its dialogs, the Choose your password screen, an open form keeping what was typed when its record changes, the contrast of every text and background token pair in both modes, read from `index.css`, the line that says who added and last changed a record, and the layout rules, as in the backend |
| End to end | Playwright Test in the installed Google Chrome, in `e2e/` | Every section and action in this spec, as a salesperson uses it: add, search, sort, edit and delete in each table; refresh keeps changes; the delete dialog, Undo and restore; the status filter; dragging between and within columns, and the totals changing on drop; adding a deal in a column; timelines; follow-ups on the dashboard; funnel periods; light mode by default, switching to dark mode on every page and the choice surviving a reload, other open tabs following a switch, light mode when local storage can't be read; signed out, every page showing the sign-in screen, with Supabase's answers made up by the test; two browsers seeing each other's changes and a refused save; a manager adding, editing, resetting and removing a person, and changing their own password, in local mode; no errors in the console |
| Speed | Playwright and pytest, on a database with the year's worth of data | Each page and action in R23 measured against 200 ms |

The Playwright config starts its own backend and frontend on their own ports, with a test database filled with the year's worth of data, so `npm test` needs nothing else running and never touches your data.

Test runs on one computer share it, such as `npm run check` in two worktrees at once, with nothing to set (`scripts/test-runs.mjs`):

- **Ports:** each step of a run holds one of 16 numbered slots, by listening on a port from 20001 up. The slot gives it the ports for its own servers, and one whose ports are taken is passed over. The slot is free again when the step ends, even in a crash.
- **Speed tests:** they come last, and take a turn by listening on port 20000. They start once no other run holds a slot, and the other runs wait before their next step until the turn is over. So a run can wait for another's longest step, the end-to-end tests. Their limits are the same as when a run has the computer to itself. They can't tell when some other program is keeping the computer busy.

No test touches Supabase, and CI needs no secrets. The backend tests can also be run against a throwaway Postgres on this computer, which is how the differences between SQLite and Postgres are checked. `docs/STATUS.md` says how.

### When a change is done

All of `npm run check` passes. A change to the database, sign-in, people or how the app starts is also checked with `npm start`, signed in against Supabase. Then someone uses the app end to end in Chrome as a salesperson would: every section and action in this spec, each screen checked by eye against the brand in light and dark mode, with no errors in the console.
