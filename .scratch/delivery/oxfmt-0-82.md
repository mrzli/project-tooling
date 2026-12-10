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
- Status: integrated. update-deps also moved Oxlint 1.96.0 → 1.97.0. No
  Oxfmt configuration change was needed. Synced: trading-app and
  trading-lab (verify passed, branch `sync-project-tooling-07c9905` left to
  merge); `.meta` failed as expected (its React library template still pins
  Oxfmt 0.81.0), so its synced files stay uncommitted in
  `/tmp/sync-.meta-9ZAsYF/.meta`.
- Commits: 07c9905, 424a5c5.
- Times: started 2026-12-10 22:58, integrated 2026-12-10 23:06, 8 min
  (implementer about 7.8 min).
- Measurements: Haiku; no restarts, stalls or takeovers; Sonnet review: no
  findings; Opus review: 1 nit (generated commit messages lack the
  Co-Authored-By trailer; outside this change, no fix), nothing else the
  Sonnet review missed; no fix rounds; first verify passed; implementer
  about 67k tokens, Sonnet review about 45k, Opus review about 56k.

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
- Delivery (user, 2026-12-10): send each handoff as a message to the
  project's live session; the `.meta` one goes to the parent session that
  sent this queue's handoff, not to `.meta`'s session. A project with no
  live session gets a handoff file in `/tmp`.
- Depends on: 1.
- Status: done. Sent to the sessions `Merge and push` (trading-app),
  `Breakout Replay help popup scroll issue` (trading-lab; `Claude3-1`, a
  design-only fork, declined it) and `Handoff mrzli-jslib from trading-lab
  story-playgrounds` (mrzli-jslib, for `.meta`); copies in /tmp as
  handoff-trading-app-, handoff-trading-lab- and
  handoff-mrzli-jslib-from-project-tooling-oxfmt-0-82.md.
- Commits: none.
- Times: started 2026-12-10 23:06, done 2026-12-10 23:08.
- Measurements: —
