# Queue: pin Oxfmt 0.82.0

From the handoff `/tmp/handoff-project-tooling-from-mrzli-jslib-oxfmt-0-82.md`
(the `@mrzli-jslib` libraries wait on it to move their Oxfmt to 0.82.0).

## 1. Update the template's pins with `update-deps`

- Decision: run `bin/dev update-deps` (no `--only`) on branch `oxfmt-0-82`,
  so the template pins Oxfmt 0.82.0 (from 0.81.0), with any configuration
  change 0.82.0 needs. Other dev dependencies move as `update-deps` decides.
  It commits the new pins and `template/tools/bun.lock`, then syncs the
  projects, this repository always among them. If Oxfmt 0.82.0 is not yet
  allowed by the three-day `minimumReleaseAge`, stop and report. Model:
  Haiku (cheapest): one fixed command and its checks, no design question.
- Footprint: `template/tools/package.json`, `template/tools/bun.lock`,
  `tools/package.json`, `tools/bun.lock`, `tools/project-tooling.json`; sync
  branches in the managed projects.
- Depends on: none.
- Status: in progress.
- Commits: —
- Times: started 2026-12-10 22:58.
- Measurements: —

## 2. Hand off the sync branches to their projects

- Decision: once item 1 is integrated, write handoffs (with the `handoff`
  skill, saved in `/tmp`, never committed): one per project whose sync
  branch passed verify, asking its session to review and fast-forward that
  branch into its main branch under its own rules; and one per project whose
  sync failed, with the failure details and the left worktree's path. For
  `.meta`, its sync branch also moves its library templates'
  (`templates/universal`, `templates/react`) Oxfmt to 0.82.0, since its
  verify needs both equal. Do not merge anything in other projects from
  here. Done in the main session.
- Footprint: none in this repository.
- Depends on: 1.
- Status: agreed.
- Commits: —
- Times: —
- Measurements: —
