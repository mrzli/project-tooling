# Queue: one link per linked library in tools/.links/mrzli-jslib

From `.meta`'s handoff of 2026-12-03 (the loop of links through the owner
folder). Base: `master` at `bb185a2`.

## 1. A folder of links, one per linked library

- **Decision:**
  - The owned install check (`template/tools/src/bootstrap/install.ts`,
    `ensureToolPackages`) makes `tools/.links/mrzli-jslib` a real folder
    holding exactly one symbolic link per library that `tools/package.json`
    links (`link:.links/mrzli-jslib/<name>` in any dependency field), each to
    `<owner folder>/<name>`, absolute.
    - An old link to the whole owner folder is replaced by the folder.
    - Missing links are added, wrong ones corrected, and links to libraries
      no longer linked removed.
    - When the folder holds anything other than symbolic links (or the path is
      something other than a folder or that old link), it reports a problem
      and deletes nothing.
    - A package that links no library gets no `.links` folder.
    - The `link:` values stay as they are.
  - This repository's own `tools/src/sync.ts` (`OWNER_LINK`) makes the same
    link in a sync worktree and in `update-deps`' scratch copy. It gets the
    same per-library folder by calling the bootstrap's code, not a second
    copy of it.
  - Rename the concept as `.meta` did: "owner link" becomes the folder of
    links (`linksFolder`).
  - Update the docs and comments that describe the link: `template/tools/AGENTS.md`,
    `tools/docs/conventions/project.md`, comments, and any other mention.
  - Reference: `.meta`'s `linkLibraries` in `tools/src/setup.ts` and
    `linksFolder` in `tools/src/packages.ts`, with their tests, commits
    27e6542, b79b5ba, caedaec, cda3dd3 and the review fixes, and the
    `.links` bullets in `.meta/docs/libraries.md`.
- **Model:** Sonnet. The change spans several units (the bootstrap, its
  effects, this repository's sync and update-deps) and needs judgment at
  each, with no open design question. Review on Opus.
- **Footprint:** `template/tools/src/bootstrap/{install,effects}.ts` and
  their tests, `template/tools/AGENTS.md`; this repository's `tools/src/sync.ts`,
  `run-sync.ts`, `run-update-deps.ts` and their tests,
  `tools/docs/conventions/project.md`; then `bin/dev sync .`.
- **Depends on:** nothing.
- **Status:** integrated (master 1f5f65e, pushed). Reworked after review: a
  pure `planLinks` in `bootstrap/links.ts` with one entry point,
  `linkManifestLibraries`; no owner folder needed when nothing is linked.
- **Commits:** eca8b7e..1f5f65e (template commits eca8b7e, 197497f, 0caa4aa,
  d4779f8, c0c64ec, c7a8b22, 62430b2, 8979b8f).
- **Times:** started and integrated 2026-12-03; implementer about 9 minutes,
  rework about 8 minutes plus fix rounds.
- **Measurements:** Sonnet implementer; Opus reviews found no blocking, 2
  major (missing effect tests, mixed policy), minor and nits; 3 fix rounds
  (Opus for the major tests, Sonnet for the rework and minors); first checks
  failed on format and lint.
