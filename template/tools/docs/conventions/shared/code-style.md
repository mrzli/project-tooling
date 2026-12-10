Copied from the mrzli-jslib meta repository by `.meta/bin/dev libs sync`. Edit it there, not in this library.

# Code style

These rules apply to the TypeScript code of every `@mrzli-jslib/*` library.
The compiler, Oxlint and oxfmt enforce some of them, as each section says. The
rest are review checks.

A unit is any code with its own interface, such as a module, a class or a
function. The rules are defaults for code that is maintained. A library's
`docs/conventions/library.md` may set a different rule for a clear reason,
and states it there.

A change that touches a unit also brings that unit's existing code in line
with these rules, unless the code departs from them for a clear reason.

## Design

- Judge a design by the quality of the result, not by how little code it
  takes. More types or files are no reason to choose a weaker design.
- A unit does one job. An option or parameter does not add a second job to
  it. When a caller needs two steps, such as parsing and then checking a
  range, it composes two units.
- Pass a unit what it uses, through its parameters. A unit does not reach for
  a global, a singleton, process state such as environment variables, or an
  effect such as reading the clock or `Math.random`. A library has no entry
  point of its own, so such values come from its caller. Before passing
  something in, check whether the unit needs it at all. Removing a dependency
  is better than passing it in.
- Pass the narrowest input that covers what a unit uses. When it only reads
  values, pass those values, not the object they come from.
- Move code that more than one unit repeats into a shared unit where it
  belongs.
- Inherit only to implement an interface. Do not inherit only to share code.
  Add optional behavior as separate objects that a unit composes, not through
  more inheritance or a growing set of flags.
- A variant from a closed set is a property: a `boolean` for a single on/off
  choice, or a union for several choices that exclude each other.
- Make code testable through its design, such as by passing dependencies in.
  Code under test gains no code, parameter, optional input or export that
  exists only for tests.
- Rely only on what a library, a runtime or a tool documents. When no
  documented way exists and the code must rely on other behavior, a comment
  names that behavior and a test covers it.
- An exported function checks each argument at runtime, also what its type
  already says, because callers may pass untyped data. It skips a check only
  when the check is unreasonably costly or complex, and its documentation then
  says what is not checked and why. For invalid input, it throws an `Error` at
  once, with the message `'<parameter>' must be <requirement>, got <value>`.
- A function returns `undefined` for invalid input only when its name ends in
  `OrUndefined`. A throwing function carries `OrThrow` only when it has such
  an `OrUndefined` twin, as `parseIntegerOrThrow` does. Other functions throw
  without a suffix.
- Express a constraint in the type when TypeScript can. The runtime check
  above still covers it, for untyped callers. A function that checks a value
  returns it
  with a narrowed type, or narrows it with `asserts`, rather than returning a
  `boolean` the caller must act on.

## Data and state

- Prefer immutable values and pure functions. Change a value by building a
  new one. Mutate in place only for a clear reason, such as measured
  performance, and say why in a comment. A mutable local value that leaves its
  function only once it is finished is fine.
- A function does not assign to its parameters or to their properties.
- Give data with a different role its own type, even when its fields match
  another type's. Values that may be left unset, such as options, are a
  different type from the complete input that a unit takes.
- Define defaults once. A public function that takes options fills the unset
  values from the library's defaults in one pure function, and passes the
  complete input on. Inner functions take complete input and do not fill in
  what their caller left out, not even with a default argument. A constant
  that is part of a unit's contract, such as a format's fixed value, is fine.
- A public function is the library's external interface, so it may give a
  trailing parameter a default argument, documented as part of its contract,
  as `round(value, precision = 0)` does.
- Use `undefined` for a missing value, not `null`. A function may accept
  `null` where its callers' values hold it, such as a function that checks
  for `null`.
- Name a magic number or text as a constant: a value whose meaning the
  literal does not show, or that must stay in step with another place. `0`
  and `1` often need no name.

Oxlint enforces `null` with `unicorn/no-null` and the parameters with
`no-param-reassign`.

## Types

- Give explicit types at a module's edges: the parameters and return types of
  exported functions, and exported constants whose type the value does not
  make clear.
- Give every function in `src/` an explicit return type, also an internal
  one. A lambda whose type comes from where it is used, such as a callback or
  a property of a typed object, may leave it out.
- Use `readonly` fields, and readonly arrays and tuples (`readonly T[]`,
  `ReadonlyArray<T>`, `ReadonlyMap<K, V>`, `ReadonlySet<T>`, `Readonly<T>`),
  for data that the code only reads and at functions' edges. Use `as const`
  for fixed values. Use mutable types only where the code changes the data,
  such as a local builder.
- Use an interface for an object shape, and let it extend another interface
  when it builds on it. Use a type alias where an interface cannot express
  the type: a union, a tuple, and a mapped or conditional type. Prefer a type
  alias for a function type too, which an interface could express only as an
  object with a call signature.
- Use no enums. A closed set is a constant list of its values, named in plural
  `SCREAMING_SNAKE_CASE`, with its union type derived right below it:

  ```ts
  export const ROUNDING_MODES = ['floor', 'ceil', 'nearest'] as const;
  export type RoundingMode = (typeof ROUNDING_MODES)[number];
  ```

- A discriminated union has a base interface named `<UnionName>Base`, with a
  discriminating field, usually `kind` or `type`. The values of that field are
  a closed set as above, so the field's type is derived from a constant list,
  never written as a union of literals. Each member interface extends the
  base and is named `<UnionName><PascalCaseValue>`. The union's alias comes
  after the base and its members:

  ```ts
  export const SHAPE_KINDS = ['circle', 'square'] as const;
  export type ShapeKind = (typeof SHAPE_KINDS)[number];

  export interface ShapeBase {
    readonly kind: ShapeKind;
  }

  export interface ShapeCircle extends ShapeBase {
    readonly kind: 'circle';
    readonly radius: number;
  }

  export interface ShapeSquare extends ShapeBase {
    readonly kind: 'square';
    readonly side: number;
  }

  export type Shape = ShapeCircle | ShapeSquare;
  ```

- Import what is used only as a type with `import type`, or with `type` on
  the imported name, and export a type with `export type`.

The compiler enforces three of these rules: `erasableSyntaxOnly` rejects
enums, `verbatimModuleSyntax` requires `import type` and `export type` for a
type, and `isolatedDeclarations` requires explicit types on what a module of
the source exports. Oxlint enforces interfaces over type aliases for object
shapes with `typescript/consistent-type-definitions`, the return types in `src/` with
`typescript/explicit-function-return-type`, and type-only exports, also
through `export *`, with `typescript/consistent-type-exports`.

## Where the code runs

Each part of a library is type-checked with the types of the place where it
runs, and no others. Each part has its own TypeScript configuration:

- `tsconfig.src.json`, the source. A `universal` library's source runs in
  browsers and on servers, so it has only ES2025's built-ins, and uses neither
  Node's API, such as `process` or `node:vm`, nor the DOM's. A `react`
  library's source runs in the browser and has the DOM's types.
- `tsconfig.node.json`, what runs in Node, with Node's types from
  `@types/node`: a `universal` library's tests, a `react` library's unit
  tests and Storybook's `main.ts`, and the `*.config.ts` files beside
  `package.json`. A test that runs in Node may use Node's API.
- `tsconfig.component.json`, in a `react` library, the component tests, which
  run in the browser, with the DOM's types and not Node's.
- `tsconfig.stories.json`, in a `react` library, the stories and Storybook's
  `preview.ts`, which run in the browser, with the DOM's types. Storybook's
  own declarations bring in Node's types too, so this configuration has
  them, and the stories still use no Node API.

How the configurations are built:

- `tsconfig.base.json` holds the compiler options that every configuration
  shares, and every configuration that names files extends it. It sets
  `"types": []`, so that TypeScript adds no installed `@types` package on its
  own, and `lib` to ES2025 without the DOM. A package's declarations can
  still bring one in, as Storybook's bring Node's. A configuration whose code
  runs in Node sets `"types": ["node"]`, which replaces the inherited empty
  list. A browser configuration keeps the empty list and gets the DOM's types
  through `lib`, with `"dom"`.
- In a `react` library, `tsconfig.react.base.json` sets React's JSX for every
  configuration, and `tsconfig.browser.base.json` adds the DOM's types for
  the source, the component tests and the stories. A configuration named
  `*.base.json` is only extended, never checked on its own.
- Each TypeScript file in the folders that the configurations include is in
  exactly one of them. The other configurations reference the source's and
  read the source through its declarations, so TypeScript checks each file
  once, with the types of the place where it runs. A file outside those
  folders is not checked, so a new place for code is added to the template's
  configurations first.
- The configurations differ by their role. Only `tsconfig.src.json`, the
  published source, is `composite` and sets `isolatedDeclarations` and
  declaration output. Every other part is only checked: it is not `composite`
  and sets `noEmit`. So the inferred types of a part's exports, such as a
  story's in CSF 4, need no annotation and no declaration check.
- `tsconfig.json` references the configurations that are not `composite`,
  though TypeScript's project references handbook says a referenced project
  must be composite. `tsc --build` accepts them anyway, and nothing builds on
  them, so the handbook's reason does not apply. A TypeScript that rejects it
  fails `typecheck`, and the fallback is checking those parts with a separate
  `tsc -p`.
- `tsconfig.json` names no files and references the configuration of each
  part. The `typecheck` script runs `tsc --build --force`, which checks every
  referenced configuration, writes the source's declarations and the build
  information to `.scratch/temp/tsc/`. Without `--force`, the build mode
  skips a configuration whose files are older than its build information,
  which can miss a changed dependency, because Bun installs a package's files
  with the time they entered its cache. An editor finds a file's
  configuration through these references, as TypeScript documents for a
  solution-style `tsconfig.json`. Vitest checks the type tests with
  `tsc --build` on `tsconfig.node.json`, and the build compiles the source
  with `tsconfig.src.json`.

## Names, files and order

- The value a function works on comes first, then what configures it. A
  range is `min, max`, and both bounds are inclusive. A name that echoes a
  platform function, such as `round`, keeps its meaning and only adds to it.
- Name a function so that it reads well where it is called, and never so
  that it misleads. A function that acts or has an effect, such as checking,
  asserting, throwing, writing or running other code, gets a verb, as in
  `checkCommand`. A function that returns a `boolean` reads as a question, as
  in `isOptionWord` or `hasOptions`. A pure function may take a verb or a
  noun, whichever reads best at the call site, as in `clamp(value, min, max)`
  or `help(command)`. A name established for its kind of function stays, such
  as `invariant`. A function that returns a new value is not named `set…`, and
  one that returns a message is not named as if it answered yes or no.
- Use no one-letter names, also for loop indexes, lambda parameters and type
  parameters. Name a type parameter `T` followed by what it holds, such as
  `TItem`. Type parameters that are only positions, such as the steps of a
  `compose`, are numbered: `T1`, `T2` and so on.
- A rename renames everything named after the old name in the same change:
  locals, parameters, tests, docs and comments. Inside a library, a rename
  updates every use and leaves no alias behind. The exports of `src/index.ts`
  are the library's public interface. Changing or removing one breaks its
  users, so it is the owner's decision, never a side effect of a tidy-up. A
  new export needs no approval first when it adds correctness, strictness or
  clarity over the platform, or removes code that callers would otherwise
  repeat. The owner reviews it afterward.
- Name files in kebab-case, such as `parse-float.ts`. Use named exports.
- Separate functions with an empty line. Order functions top-down by use: the
  exported entry point first, then the functions it calls.
- Match the style of the file you change. oxfmt formats the code and orders
  the imports.

## Folders and imports

- Each folder under `src/` is a unit, and its `index.ts` is the unit's
  interface. The `index.ts` exports only what code outside the folder uses,
  so that the rest stays internal to the folder.
- Code outside a folder imports the folder, which resolves to its
  `index.ts`, such as `'../scan'`. It never imports a file inside the folder,
  such as `'../scan/scan'`.
- Code inside a folder, also in its subfolders, imports its siblings and the
  files of the folders above it directly, such as `'./values'` or
  `'../check'`. It never imports the `index.ts` of its own folder or of a
  folder above it, such as `'.'`, `'./index'` or `'..'`.
- Every `index.ts` names each export, with `export { … } from` for values and
  `export type { … } from` for types. It has no `export *`, so that an export
  that only the folder's own files use stays internal.
- `src/index.ts` names exactly the library's public API.
- Imports form no cycle. A cycle through an `index.ts` can break loading,
  when a module reads a constant of a module that has not run yet.
- A test may import the file it tests directly.
- Use relative imports without file extensions, in `src/` and in `test/`.

Oxlint enforces these rules with `no-restricted-imports` for the import
paths, `import/no-cycle` for cycles, and `oxc/no-barrel-file` for
`export *` in every `index.ts`. That rule's message speaks of loading speed,
while the reason here is to keep internal exports internal. The compiler
requires a type to be exported as a type. These parts are review checks:

- That `src/index.ts` names exactly the public API, and that a folder's
  `index.ts` exports only what code outside the folder uses.
- That an `index.ts` exports types with `export type { … } from`, not with an
  inline `type`.
- The imports in `test/`, where Oxlint checks no folder rule.
- A path that leaves a folder and comes back into it, such as `'../scan'`
  inside `scan/`. Oxlint reports it only when the path forms a cycle.
- A cycle through imports of types only, which Oxlint's cycle check skips
  because the compiler removes such imports.

## Control flow and functions

- A condition is a real `boolean`. Compare explicitly, as in `name !== ''`,
  `items.length > 0`, `value !== undefined` or `flag === true` for an
  optional `boolean`, never by truthiness, as in `if (name)`,
  `if (items.length)` or `.filter(Boolean)`.
- Use braces for every branch and loop, and a block for every `switch` case.
- A `switch` over a union handles every member, as with
  `default: return ensureNever(value)` after the cases. A `switch` over
  another type, such as a `string`, has a `default` case.
- In `src/`, write a named function as a `function` declaration. Use an arrow
  function only for a lambda, such as a callback.
- Give a lambda that returns `void` or `Promise<void>` a block body. Do the
  same where a return value is ignored on purpose.

Oxlint enforces the conditions with `typescript/strict-boolean-expressions`,
which allows only `boolean` values, though not `.filter(Boolean)`, which is a
review check. It enforces the braces with `curly` and
`unicorn/switch-case-braces`, the `switch` with
`typescript/switch-exhaustiveness-check`, and the declarations with
`func-style`.

## Comments

A comment says what the code cannot: a contract, a reason, a constraint, a
unit of measure or an edge case. Leave out comments that restate the code,
and history. A JSDoc comment on an export follows
[the documentation rules](documentation.md#jsdoc-on-exports).

## Dependencies

Keep runtime dependencies minimal. Prefer the platform's own APIs when they
are enough. Add a dependency only with a stated reason, and prefer one that
is small and actively maintained. Tools that only the build, the checks or
the tests use are `devDependencies`.
