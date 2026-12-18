# Intent: record who added and last changed each record

## Problem

The team shares every record, but Accountable doesn't say who added one or who changed it last. If a deal's value looks wrong, or a call was logged with no detail, nobody can tell who to ask. The next two areas, products and company settings, need the same thing.

## Proposed outcome

Each organization, contact and deal page has one quiet line under its details:

```
Added 3 Dec 2026 by Dana Lee · Last changed 2 hours ago by Sam Ortiz
```

- **A record nobody has changed** shows only the first half.
- **In a timeline,** each entry says who logged it, such as "Call · Sam Ortiz". A stage change says who moved the deal.
- **Recently deleted** gets a "Deleted by" column.
- **Records from before this change** show their dates without a name, because who it was isn't known.
- **Someone who has been removed** still shows by name on what they added or changed.
- **Someone with no name yet** shows by their email, as on the People page.

### What counts as a change

- **Counts:** saving an Edit form, moving a deal to another stage, and ticking a follow-up (on the activity).
- **Doesn't count:** moving a deal up or down its column, logging an activity on a record, and Undo or Restore, which bring records back just as they were.

These are the same rules the "last updated" time follows today.

## Constraints

- The server decides who it was, from the sign-in. Nothing the browser sends can say otherwise.
- The stamps and the line are shared code, so a new area uses them without importing the CRM.
- Adding the columns keeps every record and link, in SQLite and in Postgres.
- Every page and action still responds within 200 ms (R23).
- No new dependencies.

## Approaches considered

1. **Two columns on each record, filled in by each save (chosen).** Small, quick to read, and easy to follow in the code. It remembers only the first and the latest person.
2. **Fill the columns in automatically, behind every save.** Less to write, but hidden: it would also stamp deals that only shifted place when another was dropped above them.
3. **A history of every change.** Shows what changed as well as who, but it needs its own table, page and rules for how long to keep it. It can be added later without undoing this.

## Not in this change

- A history of every change, or what a field said before.
- Filtering, sorting or searching by person, or showing people in the tables or on the dashboard.
- Deal owners.

## Success criteria

1. Sam edits a deal Dana added, and its page names them both.
2. Every way of adding, changing, moving or deleting a record stores the signed-in person, and a test covers each one.
3. Dropping a card in a column doesn't mark the deals it pushes down as changed.
4. A database from before this change opens with every record and link kept, and its pages show dates without names.
5. After someone is removed, their name still shows on their records.
6. `npm run check` passes, and the backend tests pass on Postgres.
