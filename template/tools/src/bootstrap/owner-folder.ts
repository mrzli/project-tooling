// Copied from mrzli/project-tooling by its sync. Edit it there.
import { dirname, join } from 'node:path';

import type { Step, StepEnd } from './steps';

// Where the owner folder is, relative to the main checkout: the folder that
// holds the mrzli-jslib libraries. Every repository sits at
// ~/projects/personal/<owner>/<repository>, so the libraries are two levels
// above the main checkout, in ~/projects/personal/mrzli-jslib.
const ownerFolderFromMainCheckout = '../../mrzli-jslib';

export const OWNER_FOLDER_RESULT_KINDS = ['found', 'problem'] as const;
export type OwnerFolderResultKind = (typeof OWNER_FOLDER_RESULT_KINDS)[number];

export interface OwnerFolderResultBase {
  readonly kind: OwnerFolderResultKind;
}

export interface OwnerFolderResultFound extends OwnerFolderResultBase {
  readonly kind: 'found';
  readonly path: string;
}

export interface OwnerFolderResultProblem extends OwnerFolderResultBase {
  readonly kind: 'problem';
  readonly message: string;
}

// The owner folder, or why it could not be found.
export type OwnerFolderResult = OwnerFolderResultFound | OwnerFolderResultProblem;

// Finds the owner folder of the project in projectFolder, the main checkout or
// a worktree, through Git's common folder, which is the main checkout's .git
// in every worktree. runStepCaptured runs a program and returns its standard
// output. It does not check that the folder exists: the install check does.
export async function findOwnerFolder(
  projectFolder: string,
  runStepCaptured: (step: Step) => Promise<StepEnd>,
): Promise<OwnerFolderResult> {
  const common = await runStepCaptured({
    name: 'git rev-parse',
    cwd: projectFolder,
    argv: ['git', 'rev-parse', '--path-format=absolute', '--git-common-dir'],
  });
  if (common.problem !== undefined) {
    return {
      kind: 'problem',
      message: `could not find the main checkout of ${projectFolder}: ${common.problem}`,
    };
  }
  return { kind: 'found', path: ownerFolderOf(common.stdout.trim()) };
}

// The folder that holds the libraries, from Git's common folder, the main
// checkout's .git.
export function ownerFolderOf(gitCommonFolder: string): string {
  return join(dirname(gitCommonFolder), ownerFolderFromMainCheckout);
}
