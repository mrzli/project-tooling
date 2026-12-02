# Queue: build the project tooling template

Source: the handoff "build the project tooling template", from `.meta`
(2026-12-02). Decisions: `~/projects/personal/mrzli-jslib/.meta`,
`.scratch/backlog.md` item 23 (all its dated sections), and
`.scratch/investigations/tooling-template-comparison.md` (sections 1 to 4
and 7). Both are read-only from here.

Work branch: `template`. The main branch is `master` (no commits yet).

## Shared decisions

- Layout (choice taken in this session, mirroring `.meta`'s
  `templates/library/`): the template lives in `template/`, with every owned
  and starting file at the path it gets in a project (`template/bin/dev`,
  `template/tools/...`), and a manifest `template/sync.json` listing the owned
  files, owned folders, and owned `tools/package.json` fields and objects, in
  the shape of `.meta`'s `templates/library/sync.json`. This repository's own
  `bin/dev` and `tools/` are a project of the template: its owned files are
  identical copies, its marker file `tools/project-tooling.json` exists, and
  its starting files have become its own (its commands are `verify`, then
  `init`, `sync`, `update-deps`). Until `sync` exists, `bin/dev verify`
  checks that the owned copies equal the template; `sync --check` on this
  repository replaces that check in item 3.
- Everything else is as item 23 and the comparison decide.

## Items

### 1. The template's owned and starting files, and this repository's own tooling

- Decision: build `template/` with T1 to T18 of the comparison's section 1,
  each from the copy and with the changes that sections 1 to 4 propose, as
  item 23's sections of 2026-12-02 settle them (`run-dev.ts` with
  `runDev(input)`, `bootstrap/` from trading-lab's `install.ts` and
  `install-effects.ts`, restart after install with a loop guard, strict
  compiler options, `exact = true`, the extra Oxlint rules, bare `bin/dev`
  gives help with exit 2, `tools/docs/conventions/shared/` copied from
  `.meta`'s `templates/library/docs/conventions/shared/`, project specifics in
  `tools/docs/conventions/project.md`). Build this repository's own `bin/dev`
  and `tools/` from it as the layout says, with the `@mrzli-jslib/cli` link,
  and the repository's `AGENTS.md`, README and `.gitignore`. `bin/dev verify`
  passes.
- Model: Opus. It sets the foundation the other items and every project
  copy, and it writes `tools/AGENTS.md` from three sources.
- Footprint: `template/`, `bin/`, `tools/`, `AGENTS.md`, `README.md`,
  `.gitignore`.
- Depends on: none.
- Status: integrated.
- Commits: 3dec047, 508b6df, ed71d08, 275cca4, 357bf25, a231d86.
- Times: started 03:08, integrated about 03:55 (about 47 min); implementer
  18.5 min, second fix round 2.7 min, reviews 1 min and 0.5 min.
- Measurements: Opus, no restarts or takeovers; implementer's own Opus review
  5 minor, 3 nits; review of its fixes 2 minor, 2 nits; second follow-up 2
  nits (applied as suggested); two fix rounds, none escalated; first run of
  the checks failed (format, lint, two type errors); about 270k tokens.
- Note: this repository's marker `tools/project-tooling.json` records b50ba82
  until item 3's `sync` writes it.

### 2. `bin/dev init <path>`

- Decision: as item 23 says, mirroring `.meta`'s `libs create`: refuse if
  the target has `bin/dev` or `tools/`; copy the template's owned and starting
  files; fill in derived values (such as the package name); write
  `tools/project-tooling.json` with this repository's commit; install from
  the lockfile; run the target's `bin/dev verify`. No commit. Tried on a
  scratch project in `.scratch/temp/`.
- Model: Sonnet.
- Footprint: `tools/src/`, `tools/test/`, `tools/AGENTS.md` or project docs,
  README.
- Depends on: 1.
- Status: integrated.
- Commits: b69de44 to e271a30 (9 commits).
- Times: started 03:56, integrated about 04:40 (about 45 min); implementer
  5.5 min, Opus fixes 3.5 and 1.8 min, reviews 0.9 and 0.3 min.
- Measurements: Sonnet, no restarts or takeovers; its own Opus review 1
  major, 3 minor, 2 nits; the major fixed on Opus; review of the fixes 1
  major (bytes, not text), 1 minor, 2 nits, fixed on Opus; last review 1 nit
  (applied as suggested); first run of the checks failed (format, lint,
  types); about 126k tokens.

### 3. `bin/dev sync` and `bin/dev update-deps`

- Decision: mirror `.meta`'s `libs sync` and `libs update-deps`, as item 23
  says. `sync`: copies the owned files and folders and the owned
  `package.json` fields over the project's, copies
  `tools/docs/conventions/shared/` from `.meta`'s library template (fails
  clearly when `.meta` is missing), writes the marker; finds projects through
  `arc projects local` by the marker file, or takes explicit paths; one, several
  (`--only`) or all; `--check`; each project gets its own branch, `verify` and
  commit. `update-deps`: updates the template's pins to the newest versions
  (honoring the three-day `minimumReleaseAge`) as `libs update-deps` does,
  then each project's copy, with its `verify`. This repository's `verify`
  uses `sync --check` on itself instead of item 1's equality check.
- Model: Sonnet.
- Footprint: `tools/src/`, `tools/test/`, `template/`, docs.
- Depends on: 2.
- Status: integrated.
- Commits: d293286 to 3397ed8 (11 commits).
- Times: started 04:41, integrated about 06:05 (about 85 min); implementer
  16.5 min, Opus fix rounds 10.8, 4.1 and 1 min, reviews 1.5, 1 and 0.3 min.
- Measurements: Sonnet, no restarts or takeovers; its own Opus review 2
  major, 4 minor, 2 nits; the majors and minors fixed on Opus (three
  rounds: 3 minor and 2 nits, then 1 minor and 2 nits, then 2 nits, the
  last applied as suggested or as the comment alternative); first run of
  the checks failed (format, lint); about 258k tokens.
