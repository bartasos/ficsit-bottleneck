# Comments

Applies to every language in the repo: TypeScript, Svelte, CSS, config. This
doc is about **whether and when** to comment.

## Sparingly

Git tracks history; comments don't. Don't narrate what changed or restate
what the code already says. Reserve comments for the non-obvious:

- a rationale that isn't readable from the code,
- a warning about behaviour a change would break,
- a subtle gotcha or non-local consequence,
- a game mechanic the code models (with the source if it is not obvious).

When in doubt, leave it out. A comment that repeats the code is worse than
none — it rots independently and misleads.

## Don't narrate the change

A comment explains the code as it stands, for the next reader — not the edit
you just made. "Changed X to Y", "added handling for Z", "was previously …"
belong in the commit message ([git-commits.md](git-commits.md)).

## Doc comments

A `/** … */` doc comment states the **contract**: what it does, what it
returns, the non-obvious precondition, units. Usually one or two lines; a
complex function gets as much as a caller must know (side effects, failure
modes), never less. It doesn't restate the signature or describe how the body
works — that is an inline comment next to the line it concerns.

## Known shortcuts

A deliberate simplification with a known ceiling gets a `ponytail:` comment
naming the ceiling and the upgrade path:

```ts
// ponytail: linear scan over recipes, index by output item if imports grow past ~10k recipes
```
