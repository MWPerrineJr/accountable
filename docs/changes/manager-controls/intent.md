# Intent: managers add people

## Problem

Bringing on a sales rep means opening Supabase's dashboard and adding them by hand. Only someone with access to Supabase can do it. Accountable doesn't know who is a manager, so it can't let a manager do it and stop everyone else.

## Proposed outcome

Accountable has two roles: manager and sales rep. A manager gets a People page:

```
People                                              [Add person]
Name         Email               Role
Dana Lee     dana@example.com    Manager     Edit · Change password       (you)
Sam Ortiz    sam@example.com     Sales rep   Edit · Reset password · Remove
```

- **Add person:** the manager enters a name, email and role, and is shown a temporary password, once, to pass on. No email is sent.
- **First sign-in:** the new person must choose their own password before they can see anything else.
- **Edit:** changes a person's name or role.
- **Reset password:** gives a new temporary password and signs the person out everywhere. They choose their own again at the next sign-in.
- **Remove:** the person loses access straight away. The records they worked on stay.
- **Change password:** on the manager's own row. They give their current password and a new one, and every other device they're signed in on is signed out.

### If a laptop is lost or stolen

Someone holding a laptop that's still signed in must not be able to reset or change anyone's password, or add themselves a way back in:

- **Every change to people asks for the manager's own password,** each time: adding, editing, resetting and removing. Being signed in isn't enough.
- **Choosing or changing a password asks for the current one** (the temporary one, for someone new).
- **Five wrong passwords in a row** sign that person out everywhere, so it can't be guessed from the laptop.
- **A reset cuts the laptop off at once.** Its open pages stop working, and only someone who knows the temporary password can sign in.

Until a manager resets the password, a laptop that's still signed in can see and edit records, as its owner could. The sooner it's reported, the better.

A sales rep can do everything they can do today, except manage people.

## Constraints

- The server enforces the roles. Hiding the page isn't enough.
- Creating sign-ins needs Supabase's secret key. It stays on the server: never in the browser, a log, an answer or a file git keeps.
- A temporary password is never stored by Accountable or logged.
- The password checks are made on the server, so they can't be skipped by calling it directly. The same goes for calling Supabase directly: its "Require current password when changing password" setting must be on.
- A password someone types is never stored or logged either.
- There's always at least one manager. A manager can't remove themselves or change their own role.
- The first manager is named by email in the settings (`MANAGER_EMAIL`).
- Anyone who already has a sign-in in Supabase keeps it and becomes a sales rep the next time they open Accountable.
- `npm run dev` and the tests still never touch Supabase, and CI needs no secrets.
- No new dependencies.

## Approaches considered

What a rep's profile changes:

1. **Only their sign-in and role (chosen).** Everyone still shares every record. The smallest change, and the other two can build on it.
2. **Deals have an owner.** Each rep's pipeline could be filtered, but every deal, form and report changes.
3. **Reps see only their own deals.** The most private, and by far the biggest, because it affects every page and total.

How a new person gets in:

1. **A temporary password the manager passes on (chosen).** Nothing else to set up.
2. **An emailed invitation.** Smoother for the rep, but it needs an email service.

Where the roles are kept:

1. **A `people` table in Accountable's database (chosen).** Removing someone or changing their role works on their very next request.
2. **In Supabase's sign-in token.** No table, but a change waits up to an hour, until the token runs out.

## Not in this change

- Deal owners, or records only some people can see.
- A record of who did what.
- Emailed invitations and "Forgot password".
- A Change password button for sales reps. A manager resets theirs.
- Signing people out after a time without use.
- Restoring a removed person. They're added again instead.

## Success criteria

1. A manager adds a rep in Accountable, and the rep signs in with the temporary password, chooses their own, and gets to work, without anyone opening Supabase.
2. A rep sees no People link, and every route that manages people refuses them with a 403.
3. A removed person's next request is refused, and they can't sign in again.
4. After a reset, the old password and every page already open stop working.
5. There's no way to end up with no manager.
6. The secret key appears in nothing the browser receives.
7. From a signed-in laptop, nobody can reset, change or add a password without knowing the one that's in use, whether through Accountable or by calling Supabase directly.
8. `npm run check` passes and never touches Supabase.
