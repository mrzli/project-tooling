# Queue: report the applied link actions

From `.meta`'s request in the coordinated links-per-library effort,
2026-12-03. Base: `master` at `dbcccf1`.

## 1. linkManifestLibraries returns the actions it applied

- **Decision:** `linkLibraries` and `linkManifestLibraries` in
  `template/tools/src/bootstrap/links.ts` return
  `{ kind: 'problem', problem } | { kind: 'linked', actions }` (a
  discriminated union with a kinds constant, as the file's other unions),
  where `actions` are the `LinkAction`s applied, in order. Export `LinkAction`
  (and the result type) from `bootstrap/index.ts`. `ensureToolPackages` and
  this repository's `run-sync.ts` and `run-update-deps.ts` ignore the
  actions. `planLinks` stays unexported. `.meta`'s `libs setup` will then
  print one line per action and drop its own `linkLibraries`.
- **Model:** a fork of the main session (small, settled).
- **Footprint:** `template/tools/src/bootstrap/{links,index,install}.ts`,
  `template/tools/test/bootstrap/{links,install}.test.ts`,
  `tools/src/{run-sync,run-update-deps}.ts`, then `bin/dev sync .`.
- **Depends on:** nothing.
- **Status:** integrated (master 59813b0, pushed).
- **Commits:** 4dacacc (template), 59813b0 (sync, with this repository's
  callers folded in so that every commit passes verify).
- **Times:** started and integrated 2026-12-03; fork about 1.5 minutes,
  review about 1 minute.
- **Measurements:** fork on the session's model; Opus review found no
  blocking or major, 2 minor (sync message format, a commit failing verify),
  fixed by folding; the first sync run failed because it ran the old
  bootstrap against the changed callers.
