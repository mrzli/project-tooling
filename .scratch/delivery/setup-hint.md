# Queue: the hint for a library that is not set up

Source: the handoff "the hint for a library that is not set up names a folder,
not a library", from `.meta` (2026-12-02).

## Items

### 1. Name the library with --only in the set-up hint

- Decision: the install check's message for a linked library without
  `node_modules` says to run `<owner folder>/.meta/bin/dev libs setup --only
  <library>` instead of `... libs setup <library>`, because `.meta`'s
  `libs setup` reads positional words as folders. Change it in
  `template/tools/src/bootstrap/install.ts` (line 172) and its expected text in
  `template/tools/test/bootstrap/install.test.ts` (line 167), commit, then
  bring this repository's own copies in line with `bin/dev sync .`.
- Model: fork of the main session (a small change).
- Footprint: those two template files, their copies under `tools/`,
  `tools/project-tooling.json`.
- Depends on: none.
- Status: integrated.
- Commits: 674d75f, 5afa3a7.
- Times: fork 0.6 min, review about 1 min; about 5 min from start to
  integration.
- Measurements: fork on the session's model; Opus review found nothing;
  first run of the checks passed.
