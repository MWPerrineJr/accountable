# Improve the harness

Run this at Deploy, after the review fixes and before the merge. If the change goes through more than one review, run it after each round's fixes.

1. Look at what went wrong on this change. Sources:
   - the review's findings, and those of each task's review if the work was split between agents (their log is in the git-ignored `.superpowers/sdd/`, so read it before it's deleted);
   - what the person corrected, in the conversation and in the history of the change's `intent.md` and `plan.md` (`git log -p main.. -- docs/changes/<branch name>/`);
   - what the checks caught;
   - what the by-hand check and any screenshots found;
   - the "Seen once" list in `docs/STATUS.md`, which holds mistakes from earlier changes.
2. For a mistake that has happened twice, in this change or across changes, add the correction to AGENTS.md or docs/REVIEW.md, or suggest a change to docs/STANDARDS.md for the person to make. If a tool can catch it, add it to the checks instead. Take it off the "Seen once" list.
3. Add each mistake that has happened only once to "Seen once" in `docs/STATUS.md`, with the change's name and the lesson in one line.
4. Look at the rules added last time. If one didn't stop its mistake happening again, make it more specific about how to check, rather than repeating it louder.
5. Remove anything out of date, including rules that no longer match how changes are made.
6. Improve this file, so that the next round makes a better change. Keep this as the last step.
