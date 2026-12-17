# Review policy

Every change is reviewed against this policy before it merges. The reviewer reports its findings and doesn't change any code.

## Passes

Make a separate pass over every change for each of these:

- **Bugs:** the code does what it's meant to, including when something goes wrong. For a call to an outside service, list the ways it can refuse. A refusal that trying again can't fix must not say "Try again".
- **Security:** no secrets or personal data are exposed, and nobody can do what they shouldn't. Include what they could do by calling an outside service directly, not only through Accountable.
- **Matches spec.md and plan.md:** the change does what `docs/spec.md` and its own `plan.md`, in `docs/changes/<branch name>/`, say, with nothing missing and nothing extra.
- **Described by spec.md:** flag any code that does something `docs/spec.md` doesn't describe, whether it's new in this change or the change leaves the spec behind.
- **The guide can be followed:** if the change touches the setup, deploy or recovery steps in `docs/STATUS.md`, walk through each as a newcomer would. Look for a step that's missing, out of order or can't be undone.
- **Follows STANDARDS.md:** the code follows the coding standards in `docs/STANDARDS.md`.

## Important

An Important finding must be fixed before the change merges. A finding is Important if the change breaks behavior that should work, leaks data or breaks a rule in AGENTS.md.

The spec is updated before the build, so partway through a change it describes things the code doesn't do yet. Report that as Important only when the branch is put forward to merge, or when the plan has no step that builds them.

## Nits

A nit is a small point, such as style or naming, that doesn't block the merge. Report at most five per review.
