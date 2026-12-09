# Intent: the Accountable MVP

## Problem

A small business keeps track of its customers and sales in spreadsheets, inboxes and people's heads. Nobody can see at a glance which companies we deal with, who our contacts are, what's in the sales pipeline, what happened last with a customer or what needs doing next.

## Proposed outcome

Accountable is a business management system: a sales CRM that will grow into a full Business OS, including ERP. This first version, the MVP, is a complete sales CRM for one B2B salesperson selling SaaS products, running on their own computer. Think of it as a private Salesforce that does the everyday CRM essentials really well. It should feel sharp, modern and professional, be a pleasure to use, and feel instant.

The sales funnel is the heart of the product. It should be the most realistic and useful part of the app: the view a salesperson at a live SaaS business would check every morning.

### Five sections

- **Dashboard**, the landing page: how sales are going at a glance. Deals won and revenue won month by month over the last 12 months, with the current month marked as still in progress; the open pipeline and its expected revenue (each deal's value times its probability of close); the sales funnel; recent activity; and the follow-ups that are coming up or overdue. It should be visually stunning, with at least a line chart, a bar chart and a visual of the pipeline. Which figures each one shows, and how, is the designer's call, except for the funnel, below.
- **The sales funnel**, on the dashboard: the deals created in a chosen period, and how far they got. The period is the current calendar quarter by default, with a calendar month, half-year and year as the other choices, and a way to step back to the previous period of the same length. A switch changes the periods to rolling ones that end today: the last 30, 90, 180 or 365 days. Each stage shows how many deals reached it and their value, and the share that went on to the next stage. A deal counts at every stage it reached, so a deal now in Negotiation counts in New, Qualified and Proposal too. A lost deal counts at every stage it reached before it was lost, so the funnel never makes conversion look better than it is. To make this possible, every deal remembers the furthest stage it reached.
- **Organizations**: the companies we do business with. Open one to see its contacts and deals.
- **Contacts**: the people we deal with, including leads and customers, with a filter by status. Open one to see their organization and a timeline of everything that has happened with them.
- **Deals**: the potential sales, with each one's stage, value and close date. Open one to see its details and its timeline. A deal still open after its expected close date stands out, in the table and on its pipeline card.
- **Pipeline**: the deals as cards on a board, one column per stage. Drag a card to another column to change the deal's stage, or within a column to change its place; a card can be dropped anywhere in a column, and it stays where it was dropped. A new deal can be added straight into a column, at that stage. The board shows the total value and expected revenue of the deals still open, each column shows its own, and the figures change the moment a card is dropped, without waiting for the save.

Every table has a search box, columns you can sort by clicking their headings, a way to add a new record, and edit and delete on each row. That's how we add a new deal, a new lead or a new customer.

### Deleting and getting records back

Deleting asks first, and says which linked records go with it. Nothing is lost by mistake:

- Deleting an organization also deletes its contacts and deals, and deleting a contact or deal also deletes its activities. They are deleted together, and restored together.
- Right after a delete, an **Undo** button shows for a few seconds and puts everything back.
- Deleted records go to a **Recently deleted** page for 30 days, where any of them can be restored with the records that went with it. After 30 days they are removed for good.

### Activities

From any contact or deal you can log an activity (a note, call or email) and give it a follow-up date. An activity logged on a deal also belongs to the deal's main contact, so it shows on both timelines. A follow-up shows on the dashboard as a task until it's marked done. Activities can be edited and deleted too. When a deal moves to another stage, including Won or Lost, an entry such as "Moved from Proposal to Negotiation" appears in its timeline and in the dashboard's recent activity by itself.

### Four kinds of record

- **Organization**: a company we do business with. Name, website, industry and notes. An organization has many contacts and many deals.
- **Contact**: a person we deal with. Name, email, phone, job title, the organization they belong to (required: every contact works at a company), and a status (lead, qualified or customer). A lead is a contact with the lead status, so there's no separate list of leads.
- **Deal**: a potential sale. Name, the organization and the main contact it is with (both required), its stage (New, Qualified, Proposal, Negotiation, Won or Lost), its value, its contract term, its probability of close, and its expected or actual close date.
  - **Value** is the annual contract value (ACV) in US dollars, and it's the value used everywhere: tables, pipeline, funnel and dashboard figures.
  - **Contract term** is the length of the contract in months, 12 by default. A deal's total contract value (TCV) is its ACV times its term in years, and it's shown on the deal's page and as a column in the Deals table.
  - **Probability of close**: each stage has a usual probability (New 10%, Qualified 25%, Proposal 50%, Negotiation 75%, Won 100%, Lost 0%), and a deal takes its new stage's probability when it moves; a probability set by hand is kept until the stage changes.
  - **Close date**: when a deal moves to Won or Lost and its close date is in the future, the close date becomes today, so revenue won lands in the right month.
- **Activity**: something that happened, or needs to happen, with a contact or deal. Type (note, call or email), the contact or deal it relates to, a description and when it happened, and optionally a follow-up date and whether it's done.

### Sample data

Accountable comes with realistic sample data, so every screen looks alive the first time it starts. It's the book of a B2B SaaS salesperson: organizations across several industries buying software, contacts at every status, deals at every stage with realistic annual contract values and terms (including deals won and lost over the past 12 months, deals expected to close in the months ahead and a few running late), and activities with some follow-ups due soon and some overdue. Its dates are set relative to the day the data is created, so "overdue" and "late" stay true whenever it's reset.

### Look and feel

The look follows Accountable's brand guidelines, which take priority over any general design guidance. The MVP is light mode, designed for a laptop or desktop screen.

## Affected users and systems

- One B2B salesperson selling SaaS, using Accountable on their own computer every day. The rest of the sales team joins later.
- What matters most to them: it does what they need, it's easy to use, and it's fast. A tool that works but is slow or awkward is a failure.
- No other systems are involved yet.

## Constraints

- The technology in `docs/TECH_STACK.md`.
- It runs locally with one documented command that works on Mac, Linux and Windows, and needs no internet connection to use. That includes the brand's fonts, which ship with the app. Node.js and uv are installed once beforehand, as documented.
- Every change is kept: it's still there after a browser refresh, and every time the app starts it shows every change made before.
- One documented command resets the data to the sample data, to start again from scratch, and empties Recently deleted.
- Speed: every page and every action responds within 200 milliseconds on a laptop, with a year's worth of one salesperson's data (about 300 organizations, 1,000 contacts, 400 deals and 3,000 activities).
- Not in the MVP: sign-in, user accounts or several users; a dark mode or a layout for phones; AI features; email, calendar or phone integrations; currencies other than US dollars; reports beyond the dashboard; tags or custom fields; changing the pipeline stages; importing or exporting data.

## Success criteria

1. Someone non-technical can start Accountable with the one documented command, open it in a browser and land on the dashboard, with sample data on every screen.
2. Organizations, contacts (leads, qualified contacts and customers) and deals can each be added, found by searching, sorted, edited and deleted from their tables, and every change is still there after a refresh and after a restart. A contact can't be saved without an organization, nor a deal without an organization and a main contact. The reset command brings back the sample data.
3. Deleting asks first and names the linked records that go with it. Undo, right after the delete, brings everything back. Anything deleted in the last 30 days can be restored from Recently deleted, with its linked records, and is still there after a restart.
4. Contacts can be filtered by status, and each record's page shows the records it's linked to.
5. Dragging a deal to another column on the pipeline changes its stage and its probability of close, and the deals list shows both. A card dropped anywhere in a column, including higher or lower in its own column, stays there after a refresh. The board's and the columns' totals and expected revenue change the moment the card is dropped. A deal added in a column starts at that stage, and late deals stand out. A deal moved to Won or Lost with a future close date gets today's date.
6. A deal shows its ACV everywhere, and its TCV on its page and in the Deals table, worked out from its term.
7. An activity or follow-up logged on a contact or deal appears in its timeline, newest first; one logged on a deal also appears on its main contact's timeline. An entry for each change of stage appears too. Follow-ups show on the dashboard as upcoming or overdue until they're marked done.
8. The dashboard's figures match the data, and they reflect a deal marked won or a new follow-up. The funnel counts each deal at every stage it reached, lost deals included, for the chosen period, and its stage-to-stage percentages are right. It opens on the current calendar quarter; the calendar month, half-year and year, the previous period, and the rolling 30, 90, 180 and 365 days each show the right deals.
9. Every page and action responds within 200 milliseconds with a year's worth of data, as set out in Constraints.
10. Every screen is sharp, modern and professional, and follows the brand. The dashboard is visually stunning, with a line chart, a bar chart and a visual of the pipeline.
11. Before it's called done, someone has used it end to end in a real browser, the way a salesperson would: every section and every action above, each screen checked by eye, with no errors in the browser's console. Passing tests is necessary, but it isn't enough.

## Open questions

- Sign-in, several people sharing the same data, and a record of who did what are for a later intent.
- Making Accountable available to people beyond the computer it runs on is for later too.
