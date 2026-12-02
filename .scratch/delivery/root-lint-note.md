# Queue: a project's root lint and format leave tools/ out

Source: the handoff "say that a project's root lint and format leave `tools/`
out", from `.meta` (2026-12-02), from trading-lab's move (its commits
`c72b0c5` to `d5ee896`).

## Items

### 1. Document that root Oxlint and oxfmt configs exclude tools/

- Decision: say, in the README's `init` section and in the owned
  `template/tools/AGENTS.md`, that a project with its own Oxlint or oxfmt at
  its root must leave `tools/` out of the root's configs, because the owned
  `tools/.oxlintrc.json` is type-aware and a type-aware config nested in
  `tools/` makes an Oxlint run from the root fail; `bin/dev`'s own steps lint
  and format `tools/` with the owned configs. Then `bin/dev sync .` copies the
  owned file into this repository's `tools/`.
- Model: fork of the main session (a few lines of docs).
- Footprint: `README.md`, `template/tools/AGENTS.md`, `tools/AGENTS.md`,
  `tools/project-tooling.json`.
- Depends on: none.
- Status: integrated.
- Commits: e952d0e to 26da578 (7 commits).
- Times: about 40 min from start to merge, mostly waiting; fork 0.8, 0.7 min;
  reviews 0.7, 0.4 min.
- Measurements: fork; Opus review 1 major (placement), 1 minor, 2 nits;
  follow-up 1 minor (settled by backlog 23), 2 nits applied as suggested.

### 2. The clock, the parent channel and Ctrl+C in DevInput

Source: the handoff "the clock, the parent channel and Ctrl+C in DevInput",
from trading-lab (2026-12-02), whose `tools/src/run-dev.ts` and
`tools/src/lab.ts` read them today as recorded exceptions.

- Decision: the owned `DevInput` (`template/tools/src/bootstrap/dev-input.ts`)
  gains three effects that the owned `dev.ts` builds once, so a project's code
  never reads them:
  - `now: () => number`, the milliseconds since the epoch, from `Date.now`.
  - `sendToParent: ((message: unknown) => void) | undefined`: when `bin/dev`
    runs as a Bun child started with an IPC channel, sends a message to the
    parent through `process.send` (documented in Bun's child-process docs,
    "Inter-process communication"); `undefined` otherwise.
  - `ignoringInterrupts: <T>(action: () => Promise<T>) => Promise<T>`: runs the
    action while SIGINT is ignored by `bin/dev` (a no-op `SIGINT` listener,
    removed afterward, also on failure), so a child that gets the interrupt
    ends first and `bin/dev` ends cleanly.
  When `bin/dev` restarts after an install while it has a parent channel, the
  restart's child gets an IPC channel whose messages are forwarded to the
  parent, so `sendToParent` works there too. The owned `tools/AGENTS.md`
  rule "Only `src/dev.ts` reads process state" names the clock, the parent
  channel and interrupts. Put the implementations that can be tested in
  `bootstrap/` with tests; `dev.ts` only wires them. Then `bin/dev sync .`.
- Model: fork of the main session (contained in `bootstrap/` and `dev.ts`,
  shapes settled here).
- Footprint: `template/tools/src/bootstrap/`, `template/tools/src/dev.ts`,
  `template/tools/AGENTS.md`, their tests and copies, the marker.
- Depends on: 1 (the owned `AGENTS.md` and the marker).
- Status: integrated.
- Commits: be14548, c118210, 2968f4b, 6bf9429.
- Times: about 15 min from start to integration; fork 2.7 and 0.5 min;
  reviews 1.8 and under 1 min.
- Measurements: fork; Opus review 1 major (Ctrl+C on the restart path), 2
  minor, 2 nits; fixed in one round; follow-up found nothing new; first run
  of the checks failed (lint, types).
- Follow-up: trading-lab's own `tools/test/run-dev.test.ts` must add the three
  fields at its next sync (handoff written).
