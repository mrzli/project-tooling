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
- Status: integrated. update-deps also moved Oxlint 1.95.0 → 1.96.0.
  Synced: trading-app and trading-lab (verify passed, branch
  `sync-project-tooling-012bbea` left to merge); `.meta` failed: its check
  that the tools' Oxfmt equals its library templates' (0.80.0) fails, so its
  synced files stay uncommitted in `/tmp/sync-.meta-d1AssE/.meta`.
- Commits: 012bbea, e2a2f0e.
- Times: started 2026-12-10 01:35, integrated 2026-12-10 01:46, 11 min
  (implementer about 9.4 min).
- Measurements: Haiku; no restarts, stalls or takeovers; Sonnet review: no
  findings; Opus review: 1 nit (sync's generated commit message omits
  `tools/bun.lock`; no change), nothing the Sonnet review missed beyond that
  nit; no fix rounds; first verify passed; implementer about 58k tokens,
  Sonnet review about 56k, Opus review about 58k.

## 2. Hand off the sync branches to their projects

- Decision: once item 1 is integrated, write handoffs (with the `handoff`
  skill, saved in `/tmp`, never committed): one per project whose sync
  branch passed verify, asking its session to review and fast-forward that
  branch into its main branch under its own rules; and one per project whose
  sync failed, with the failure details and the left worktree's path. Do not
  merge anything in other projects from here. Done in the main session.
- Footprint: none in this repository.
- Depends on: 1.
- `.meta` handoff: finish the sync in the left worktree together with moving
  its library templates' (`templates/universal`, `templates/react`) Oxfmt
  to 0.81.0, since its verify needs both equal.
- Status: done. Handoffs in /tmp: handoff-trading-app-, handoff-trading-lab-
  and handoff-.meta-from-project-tooling-oxfmt-0-81.md.
- Commits: none.
- Times: started 2026-12-10 01:46, done 2026-12-10 01:46.
- Measurements: —
