# Queue: logged runs in the template

From the coordinating session's message of 2026-12-03. The owner approved the design
on 2026-12-03 (`.scratch/design/logged-runs.md`, with the change that every project
declares its logged commands in `loggedCommands`, and with trading-lab's parts kept
as its own).

## 1. The owned `logged-runs/` folder, and its use in the starting files

- Status: integrated
- Commits: d5cc7e2 to 2acdd21 (template commits up to e92ab45)
- Times: implementer 7m30s plus fix rounds; about 1h50m from start to integration
- Measurements: Sonnet implementer, Opus fixer for the blocking and major findings. Reviews: first 1 blocking, 3 minor, 3 nits; second 2 major, 2 minor, 2 nits; third 2 major (one an owner decision, kept with its reliance named), 2 nits; fourth 1 minor, 1 nit; all fixed. Verify passed at each step after the fixes.
- Depends on: none
- Model: Sonnet (a feature across several units: child processes, IPC, signals, files;
  the design is settled); review on Opus.
- Footprint: new `template/tools/src/logged-runs/` and `template/tools/test/logged-runs/`,
  `template/sync.json`, `template/tools/AGENTS.md`, the starting
  `template/tools/src/{commands,run-dev}.ts` and their tests, their synced copies in
  `tools/`, `tools/project-tooling.json`, this repository's own `tools/src/commands.ts`
  and `run-dev.ts` if the sync or the template check needs them.

Decision: as in `.scratch/design/logged-runs.md`, section "Proposal".
