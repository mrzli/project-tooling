# Queue: export the links folder and a library's link form

From trading-lab's handoff "export the links folder and a library's link form
from the bootstrap".

## 1. Export linksFolder and libraryLink from the bootstrap

- Decision: in `template/tools/src/bootstrap/links.ts`, add
  `export function libraryLink(name: string): string`, giving
  `link:.links/mrzli-jslib/<name>`, built from one module constant for the
  prefix `link:${linksFolder}/` that `linkedLibraries` also uses. Export
  `linksFolder` and `libraryLink` from `bootstrap/index.ts`. Test
  `libraryLink`, and that `linkedLibraries` reads what it writes. Mention
  both in `template/tools/AGENTS.md` where it describes the link form. No
  behavior changes. Then `bin/dev sync .` on the branch. Model: Haiku, a
  contained change in one unit.
- Footprint: `template/tools/src/bootstrap/{links,index}.ts`,
  `template/tools/test/bootstrap/links.test.ts`, `template/tools/AGENTS.md`,
  and their synced copies under `tools/`.
- Depends on: nothing.
- Status: integrated.
- Commits: 3d7b90b, 0cd776a, 381839c, 8b5437a.
- Base: 0348cd9.
