Copied from the mrzli-jslib meta repository by `.meta/bin/dev libs sync`. Edit it there, not in this library.

# Documentation

## What docs say

- Docs describe the library as it is. Git keeps its history, so a doc does
  not say what changed, when, or who decided it. Use no dates, status lines,
  or words such as "now", "no longer", "new" and "replaces".
- A change that makes a doc wrong updates it in the same change, or removes
  it when nothing in it still applies.
- State rules as rules, and reasons as reasons, without the story of how they
  came about.
- Write in US English, in plain, short sentences in the present tense.
- Put the most important parts first. Introduce a term or a concept before
  using it, and define a term of the library's own at its first use.

## Where things go

- `README.md` is for the library's users: what the library does, how to
  install it, how to use it, its API with an example for each export, and its
  license. A change to the exports of `src/index.ts` updates the README in the
  same change.
- `AGENTS.md` is for agents and contributors: what the library is and how to
  build and check it. It points to `docs/conventions/shared/` for the rules
  that all `@mrzli-jslib/*` libraries share, to the folder of the library's
  type, such as `docs/conventions/react/`, for the rules of its type, and to
  `docs/conventions/library.md` for the library's own rules.
- `docs/conventions/shared/` holds those shared rules, and the type's folder
  the rules of the type. They are copied from the meta repository and edited
  there.
- Code comments follow [the code style](code-style.md#comments). JSDoc
  comments on exports also follow the rules below.

## JSDoc on exports

Every public export, meaning everything that `src/index.ts` exports, has a
JSDoc comment, so that editors show it on hover. The README gives the
overview. The comment says:

- what the export does,
- each of its type parameters, with `@template`, when it is generic,
- its parameters, with `@param`,
- what it returns, with `@returns`,
- what it throws and when, with `@throws`,
- a short example, with `@example`.

Leave out a part that does not apply, such as `@throws` for a function that
never throws.

The tags come in the order of that list. One blank line separates the
description from the first tag, and one blank line comes before each
`@example`. A tag names what it describes and then describes it, without a
hyphen between, as in `@template TValue The type of the value.` and
`@param value The value to check.` Only `@throws` gives a type, in braces, as
in `@throws {Error} When …`, because TypeScript does not state what a
function throws. TypeScript states the other types, so the other tags have
none.

```ts
/**
 * Checks that a value is not `undefined`, and narrows its type to exclude
 * `undefined`.
 *
 * @template TValue The type of the value.
 * @param value The value to check.
 * @param name A short description of the value, used in the error message.
 * @returns The value, with its type narrowed to exclude `undefined`.
 * @throws {Error} When `value` is `undefined`.
 *
 * @example
 * const row = ensureNotUndefined(rows.get(id), 'deck row');
 */
```

Oxlint's `jsdoc` rules check the tags that a comment has: that each tag name
is valid and not one that TypeScript makes redundant, that `@param` names and
describes each parameter, that `@returns` describes the value of a function
that returns one, that `@throws` has a type and a description, that no block
is empty and that no tag gives a default value. They check only comments
that exist. These are review checks: that a public export has a comment,
its `@template` and `@example` tags, the layout, and that only `@throws`
gives a type.
