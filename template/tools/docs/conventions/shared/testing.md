Copied from the mrzli-jslib meta repository by `.meta/bin/dev libs sync`. Edit it there, not in this library.

# Testing

## Where tests go

- Vitest runs the tests, through the library's `test` script.
- Tests that run in Node are type-checked with Node's types, so they may use
  Node's API, such as `node:vm`, which the source may not. The code style's
  [where the code runs](code-style.md#where-the-code-runs) says which
  TypeScript configuration checks which files.
- Tests are in `test/`, in one folder per kind of test: unit tests in
  `test/unit/`, benchmarks in `test/bench/`, and later kinds such as
  `test/integration/`. Benchmarks need no Vitest project, because Vitest's
  benchmark mode separates them by itself. A library gets a Vitest project
  for another kind only when that kind must run separately, not before.
- A source file's runtime behavior is tested in exactly one test file, named
  after it, at the same path under its kind's folder as the source file under
  `src/`: `src/parse-float.ts` is tested in `test/unit/parse-float.test.ts`,
  and `src/parsing/scan.ts` in `test/unit/parsing/scan.test.ts`.
- Its type behavior, such as the type that a function narrows to or a type
  helper's result, is tested with Vitest's `expectTypeOf` in exactly one
  `.test-d.ts` file at the same place, such as
  `test/unit/object/set-property-types.test-d.ts`. Every library runs Vitest
  in its typecheck mode, enabled in `vitest.config.ts`, so `test` checks them
  along with the other tests.
- A test file tests only its own source file. A helper's cases are never
  tested through another file's tests.
- A helper with cases of its own, such as branches, edge cases or errors, or
  with more than one caller, gets its own tests in its own test file. A
  trivial helper, whose cases its caller fully determines, is covered by its
  caller's tests, which do not target it.
- A file without behavior, such as an `index.ts` or a file of plain
  constants, has no test file. A file of types has one only for type
  behavior, such as the result of a type helper.
- Code in `src/` gains no code, parameter, optional input or export that
  exists only for tests. Make it testable by passing in what it uses, such as
  a random number source.

## Scripts

- `test` runs the unit tests and is the only kind that `verify` runs. A kind
  that runs separately gets one script, `test:<kind>`, named after its
  folder, such as `test:bench` for `test/bench/`. There are no scripts for
  combinations of kinds.

## Benchmarks

- Benchmarks use Vitest's benchmark mode: the `bench` fixture from the test
  context, with `bench.compare()`, in files named `*.bench.ts`. They are in
  `test/bench/`, in the same folders as in `src/`: `src/parse-float.ts` is
  benchmarked in `test/bench/parse-float.bench.ts`.
- The `test:bench` script, `vitest bench`, runs them on demand. They have no
  thresholds and are not part of `verify`. Only a library with benchmarks has
  the script. The script passes `--reporter=default`, because Vitest's
  reporter for agents, which it picks in an agent's shell, prints no
  benchmark tables. With it, `test:bench` prints the result tables. Run one
  file with `bun run test:bench <name>`.
- Every exported function gets a benchmark with typical inputs, in one
  `describe('functionName()')` under a `describe` named after the source
  file, as in tests.
- Where a plain built-in does the same work without the checks, add it as a
  comparison in the same `bench.compare()`, so the table shows the cost of
  the checks, such as `Math.round(value * 100) / 100` against `round`.
- Read the inputs of both sides of a comparison from a non-constant source,
  such as a field of a local `input` object, so the engine cannot fold them
  into a constant.
- Assign each imported function to a local constant, such as
  `const clampLocal = clamp;`, and time that. Vitest's module runner turns
  imports into getters, and calling through them adds overhead to the timed
  loop and triggers a warning.
- Run each benchmark only as long as a stable measurement needs, which for
  small functions is a fraction of a second. Pass the `time` and
  `warmupTime` options, in milliseconds, as the last argument of
  `bench.compare()`, from one shared constant in `test/bench/`, and raise them
  only for a benchmark whose error margin (`rme`) stays high. Shorter times,
  such as 5 ms or 1 ms, give unreliable results.
- Read the results for large differences, such as a function many times
  slower than its built-in. A difference under about 10% is noise between
  runs.

## What a test covers

- Every exported function and type gets tests, and so does meaningful logic
  behind them.
- Tests check what a caller sees, through the library's exports or the
  module's exports, not how the code works. They do not restate the
  implementation. Expected results come from the requirements or known
  examples.
- A bug fix comes with a test that fails without the fix.
- Cover the edge cases a caller can reach: empty input, bounds, invalid input
  and the errors it throws.

## How tests are written

- Name the outer `describe` after the source file under test, without
  `.ts`, such as `describe('parse-float')` for `src/parse-float.ts`. This
  also holds in a type test. Nest one `describe('functionName()')` per
  function under test. Name each case `it('<what it does>')` in plain words.
- For a type under test, such as a type helper, nest `describe('TypeName')`,
  without parentheses, in place of `describe('functionName()')`, and name the
  resulting type before checking it: `type Actual = SetPropertyTypes<...>;`
  and then `expectTypeOf<Actual>()...`. A `.test-d.ts` file that tests
  functions keeps `describe('fn()')`.
- Cases that share their setup, action and check, and differ only in inputs,
  conditions or expected results, form a table: a readonly list of typed
  cases with `input` and `expected` fields. Run the table in a loop, with one
  `it` per case. A table's case type is `Example` and its list is
  `EXAMPLES`, declared in the test file. A table of throwing cases is
  `InvalidExample` and `INVALID_EXAMPLES`. A table shared by several
  `describe` blocks takes a prefix that says what it holds, such as
  `DefinedValueExample` and `DEFINED_VALUE_EXAMPLES`.
- Name each table case with an explicit `description` field in plain words,
  and use it as the `it` title. Do not build names with `JSON.stringify`,
  which breaks on `Infinity`, `-0` and `NaN`.
- Write tests for different scenarios as individually named tests, without
  asking. Never force materially different scenarios into a table.
- When a function has both outcomes, group its tests in `describe('valid')`
  and `describe('throws')`. A function that returns `undefined` for invalid
  input groups its tests as `valid` and `invalid`.
- Write the action as `const actual = fn(...)` and then check `actual`. For
  an error, write `const call = () => { fn(...); };` and then compare the
  exact message with `expect(call).toThrow(new Error(message))`. Oxlint's
  `unicorn/consistent-function-scoping` is off in `test/`, because such a
  lambda stays local even when it captures nothing.
- A test passes in what the code would read from outside, such as a fixed
  value in place of a random one.
- A test's helpers sit in its file. Helpers that several test files share go
  in a file of their own in the kind's folder, such as `test/unit/`.

```ts
import { parseFloatOrThrow } from '../../src/parse-float';

describe('parse-float', () => {
  describe('parseFloatOrThrow()', () => {
    describe('valid', () => {
      interface Example {
        readonly description: string;
        readonly input: string;
        readonly expected: number;
      }
      const EXAMPLES: readonly Example[] = [
        { description: 'a decimal', input: '1.5', expected: 1.5 },
        { description: 'a negative integer', input: '-5', expected: -5 },
      ];
      for (const { description, input, expected } of EXAMPLES) {
        it(description, () => {
          const actual = parseFloatOrThrow(input);
          expect(actual).toBe(expected);
        });
      }
    });
    describe('throws', () => {
      it('rejects text', () => {
        const call = () => {
          parseFloatOrThrow('abc');
        };
        const message = `'input' must be a decimal number, got "abc"`;
        expect(call).toThrow(new Error(message));
      });
    });
  });
});
```
