# Queue: shared program runners and checkout facts

From trading-lab's handoffs "the program runners projects write for
themselves" and "the main checkout and the worktree list for projects",
2026-12-03. Base: `master` at `ca4f410`.

## 1. Program runners in the bootstrap

- **Decision:** the owned bootstrap exports, beside `runInherited` and
  `runStepCaptured`, runners built on `startProgram` with its not-found and
  signal handling (a missing program gives the bootstrap's problem and status
  127, never a thrown error):
  - `runCaptured(step, environment)`: no input; gives
    `CapturedEnd = { kind: 'ended', status, output, errors } | { kind:
    'not-started', status, problem }`.
  - `runPiped(step, environment, input: string)`: the text as standard
    input, same `CapturedEnd`.
  - `runToFile(step, environment, file)`: no input, standard output and
    error into the file, which it replaces; the file holds the problem of a
    program that cannot start; gives `InheritedEnd`.
  - Export the `InheritedEnd` type from the index.
  - Reference: trading-lab's `tools/src/effects.ts` (`runCaptured`,
    `runPiped`, `runToFile`); `runTogether` stays trading-lab's.
  - Place them in a new file of `bootstrap/` if `effects.ts` grows too mixed;
    document them in `template/tools/AGENTS.md` where the bootstrap's runners
    are described, so projects use them instead of `Bun.spawn`.
- **Footprint:** `template/tools/src/bootstrap/{effects,index}.ts` (or a new
  file there), its tests, `template/tools/AGENTS.md`; then `bin/dev sync .`.
- **Depends on:** nothing.
- **Status:** integrated (master 3f9841f, pushed). Commits 8e6e929,
  981b76c, 819bfe9.

## 2. The main checkout in DevInput, and a worktree list parser

- **Decision:**
  - `DevInput` gets `mainCheckout: string`, the main checkout's folder,
    beside `ownerFolder`. `findOwnerFolder` already runs
    `git rev-parse --git-common-dir`; it becomes one lookup that gives both
    (the main checkout is the common folder's parent, the owner folder is
    derived from it as today). Rename it to fit (such as `findCheckout`), and
    update `dev.ts`, the starting `test/fake-input.ts`, and this repository's
    own tools.
  - The bootstrap exports a pure `parseWorktreeList(listing)` of
    `git worktree list --porcelain` (main worktree first, as git-worktree(1)
    documents), giving `readonly Worktree[]` with `path`, `branch` (without
    `refs/heads/`, undefined when detached) and `locked` (the reason, empty
    when none; undefined when not locked), as trading-lab's
    `tools/src/checkouts.ts` `parseCheckouts` does. Running git stays the
    project's.
  - Update `template/tools/AGENTS.md` (the process-state rule's list of
    DevInput fields).
- **Effect on projects:** each project's starting `test/fake-input.ts` must
  set `mainCheckout`, so their verify fails right after the sync until it
  does; tell them through handoffs.
- **Footprint:** `template/tools/src/bootstrap/{dev-input,owner-folder,index}.ts`,
  `template/tools/src/dev.ts`, `template/tools/test/fake-input.ts`, tests,
  `template/tools/AGENTS.md`, this repository's `tools/test` fakes; then
  `bin/dev sync .`.
- **Depends on:** 1 (same index, AGENTS.md and sync).
- **Status:** integrated (master 3f9841f, pushed). Commits 2fbcee6,
  d94fca8, 1adb27c; review fixes 8041eaf (the parser reads the -z form),
  6b0d537 (CapturedEnd's exitCode, one not-started helper), 3f9841f.

- **Model (both):** Sonnet, one agent in order; the design is settled and
  the change spans several units. Review on Opus.
- **Times:** started and integrated 2026-12-03; implementer about 4 minutes,
  fixes about 2.5 minutes.
- **Measurements:** Sonnet implementer; Opus review found no blocking, 1
  major (newline form of the worktree list), 3 minor, 3 nits; one Opus fix
  round, whose review left one nit; first checks failed on lint and format.
