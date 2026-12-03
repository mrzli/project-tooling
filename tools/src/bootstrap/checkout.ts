// Copied from mrzli/project-tooling by its sync. Edit it there.
import { dirname, join } from 'node:path';

import type { Step, StepEnd } from './steps';

// Where the owner folder is, relative to the main checkout: the folder that
// holds the mrzli-jslib libraries. Every repository sits at
// ~/projects/personal/<owner>/<repository>, so the libraries are two levels
// above the main checkout, in ~/projects/personal/mrzli-jslib.
const ownerFolderFromMainCheckout = '../../mrzli-jslib';

export const CHECKOUT_RESULT_KINDS = ['found', 'problem'] as const;
export type CheckoutResultKind = (typeof CHECKOUT_RESULT_KINDS)[number];

export interface CheckoutResultBase {
  readonly kind: CheckoutResultKind;
}

export interface CheckoutResultFound extends CheckoutResultBase {
  readonly kind: 'found';
  // The folder of the project's main checkout.
  readonly mainCheckout: string;
  // The folder that holds the libraries, derived from the main checkout.
  readonly ownerFolder: string;
}

export interface CheckoutResultProblem extends CheckoutResultBase {
  readonly kind: 'problem';
  readonly message: string;
}

// The main checkout and the owner folder, or why they could not be found.
export type CheckoutResult = CheckoutResultFound | CheckoutResultProblem;

// Finds the main checkout of the project in projectFolder, the main checkout or
// a worktree, and the owner folder, through Git's common folder, which is the
// main checkout's .git in every worktree. runStepCaptured runs a program and
// returns its standard output. It does not check that the owner folder
// exists: the install check does.
export async function findCheckout(
  projectFolder: string,
  runStepCaptured: (step: Step) => Promise<StepEnd>,
): Promise<CheckoutResult> {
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
  const mainCheckout = mainCheckoutOf(common.stdout.trim());
  return { kind: 'found', mainCheckout, ownerFolder: ownerFolderOf(mainCheckout) };
}

// The main checkout, from Git's common folder, its .git.
export function mainCheckoutOf(gitCommonFolder: string): string {
  return dirname(gitCommonFolder);
}

// The folder that holds the libraries, from the main checkout.
export function ownerFolderOf(mainCheckout: string): string {
  return join(mainCheckout, ownerFolderFromMainCheckout);
}
