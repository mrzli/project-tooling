# Queue: pin Oxfmt 0.81.0

From the handoff `/tmp/handoff-project-tooling-from-mrzli-jslib-oxfmt-0-81.md`
(the `@mrzli-jslib` libraries wait on it to move their Oxfmt to 0.81.0).

## 1. Update the template's pins with `update-deps`

- Decision: run `bin/dev update-deps` (no `--only`) on this branch, so the
  template pins Oxfmt 0.81.0 (from 0.80.0). Other dev dependencies move as
  `update-deps` decides. It commits the new pins and `template/tools/bun.lock`,
  then syncs the projects, this repository always among them. If Oxfmt
  0.81.0 is not yet allowed by the three-day `minimumReleaseAge`, stop and
  report. Model: Haiku (cheapest): one fixed command and its checks, no
  design question.
- Footprint: `template/tools/package.json`, `template/tools/bun.lock`,
  `tools/package.json`, `tools/bun.lock`, `tools/project-tooling.json`; sync
  branches in the managed projects.
- Depends on: none.
- Status: in progress.
- Commits: —
- Times: started 2026-12-10 01:35.
- Measurements: —
