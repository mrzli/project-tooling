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
- Status: in progress.
