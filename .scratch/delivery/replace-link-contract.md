# Queue: replaceLink replaces only a symbolic link

From `.meta`'s review finding in the coordinated links-per-library effort,
2026-12-03. Base: `master` at `cd5497e`.

## 1. The real replaceLink keeps its contract

- **Decision:** the real `replaceLink` in
  `template/tools/src/bootstrap/effects.ts` removes what is at the path only
  when it is a symbolic link (dangling ones included); when the path is
  missing it just makes the link; anything else (a file, a folder) makes it
  throw and stay as it is. Today it runs `rm(path, { force: true })`, which
  would delete a file. The `LinkEffects` comment in `links.ts` states this.
  Test it against a temporary folder in `effects.test.ts`.
- **Model:** a fork of the main session (small, settled).
- **Footprint:** `template/tools/src/bootstrap/{effects,links}.ts`,
  `template/tools/test/bootstrap/effects.test.ts`, then `bin/dev sync .`.
- **Depends on:** nothing.
- **Status:** integrated (master a95bd08, pushed).
- **Commits:** 84972a8, 92f2a98 (review fix: fakes follow the contract),
  db0823b (direct pathExists tests, from .meta's review), with sync commits
  dd774d3, 3e7c170, a95bd08.
- **Times:** started and integrated 2026-12-03; fork runs under a minute
  each, reviews about 30 seconds and 1 minute.
- **Measurements:** fork on the session's model; Opus reviews found no
  blocking or major, 1 minor (fixed as suggested), 2 nits left; first checks
  passed each time.
