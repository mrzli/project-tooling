import { basename } from 'node:path';

import type { PathKind } from './effects';

// The policy of bin/dev init: which targets it accepts, and the values it
// writes. Pure: run-init.ts runs the effects.

// The marker file that records the project-tooling commit, relative to a
// project.
export const MARKER_PATH = 'tools/project-tooling.json';

// The paths in a project whose existence makes init refuse, because the
// project has tooling already.
export const TOOLING_PATHS = ['bin/dev', 'tools'] as const;

// What init finds out about the target before it writes anything.
export interface TargetFacts {
  // The target's absolute path.
  readonly path: string;
  readonly kind: PathKind;
  // Whether the target has a .git folder or file, so is a Git repository's
  // top folder.
  readonly hasGit: boolean;
  // Which of TOOLING_PATHS exist in the target.
  readonly existingToolingPaths: readonly string[];
}

// A project name that works in the package name <name>-tooling: lowercase
// letters, digits, and the dots, hyphens and underscores that npm allows
// inside, starting with a letter or digit.
const projectName = /^[a-z0-9][a-z0-9._-]*$/;

// The suffix that the package name adds to the project's name.
const packageSuffix = '-tooling';

// The longest package name that npm accepts.
const maxPackageNameLength = 214;

// The longest project name whose package name npm accepts.
const maxProjectNameLength = maxPackageNameLength - packageSuffix.length;

// The name that the template's {{name}} placeholder stands for: the target's
// folder name.
export function targetName(path: string): string {
  return basename(path);
}

// The problems that make init refuse the target, as lines to show: none when
// the target is acceptable. A target that is no folder has no further
// problems to report.
export function targetProblems(facts: TargetFacts): string[] {
  if (facts.kind !== 'folder') {
    return [`${facts.path} is not an existing folder`];
  }
  const name = targetName(facts.path);
  return [
    ...(projectName.test(name)
      ? []
      : [
          `The target's folder name must be lowercase letters, digits, dots, hyphens and underscores, starting with a letter or digit, because the package is named <folder>${packageSuffix}: ${name}`,
        ]),
    ...(name.length <= maxProjectNameLength
      ? []
      : [
          `The target's folder name must be at most ${String(maxProjectNameLength)} characters long, because npm allows at most ${String(maxPackageNameLength)} in the package name <folder>${packageSuffix}: ${name}`,
        ]),
    ...(facts.hasGit ? [] : [`${facts.path} is not a Git repository: it has no .git`]),
    ...facts.existingToolingPaths.map((path) => `${facts.path} has ${path} already`),
  ];
}

// The problem with the changes that Git reports, given `git status
// --porcelain` output, or undefined when there are none. what says where the
// changes are, such as "The target has uncommitted changes in the paths init
// writes".
export function changesProblem(porcelain: string, what: string): string | undefined {
  const lines = porcelain.split('\n').filter((line) => line.trim() !== '');
  return lines.length === 0
    ? undefined
    : `${what}:\n${lines.map((line) => `  ${line}`).join('\n')}`;
}

// The commit that `git rev-parse HEAD` printed, or undefined when it is not a
// full commit hash.
export function parseCommit(stdout: string): string | undefined {
  const commit = stdout.trim();
  return /^[0-9a-f]{40}$/.test(commit) ? commit : undefined;
}

// The text of the marker file for a commit.
export function markerText(commit: string): string {
  return `{ "commit": "${commit}" }\n`;
}
