import type { Step } from './bootstrap';
import { isRecord, TEMPLATE_FOLDER } from './manifest';

// The commit of this repository that a project records in its marker file, and
// the checks that make the commit describe what init and sync copy. Pure,
// apart from readTemplateCommit, which runs the Git steps it is given.

// The marker file that records the project-tooling commit, relative to a
// project.
export const MARKER_PATH = 'tools/project-tooling.json';

// The commit that a Git step printed, or undefined when it is not a full
// commit hash.
export function parseCommit(stdout: string): string | undefined {
  const commit = stdout.trim();
  return /^[0-9a-f]{40}$/.test(commit) ? commit : undefined;
}

// The text of the marker file for a commit.
export function markerText(commit: string): string {
  return `{ "commit": "${commit}" }\n`;
}

// The commit that a marker file's text records, or undefined when the text is
// not a JSON object with a full commit hash in its commit field.
export function markerCommit(text: string): string | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  return isRecord(parsed) && typeof parsed['commit'] === 'string'
    ? parseCommit(parsed['commit'])
    : undefined;
}

export const MARKER_PROBLEMS = ['missing', 'invalid', 'behind'] as const;
export type MarkerProblem = (typeof MARKER_PROBLEMS)[number];

// What is wrong with a project's marker file, or undefined when nothing is.
// text is the file's text, or undefined when it is missing. commit is the
// commit that a sync records, or undefined for a check, which does not know
// it and so cannot find a marker behind.
export function markerProblem(
  text: string | undefined,
  commit: string | undefined,
): MarkerProblem | undefined {
  if (text === undefined) {
    return 'missing';
  }
  const recorded = markerCommit(text);
  if (recorded === undefined) {
    return 'invalid';
  }
  return commit !== undefined && recorded !== commit ? 'behind' : undefined;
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

// What readTemplateCommit uses of the outside world.
export interface TemplateCommitEffects {
  // Runs a step and returns its standard output, with its problem when it
  // failed.
  readonly runStepCaptured: (step: Step) => Promise<{
    readonly problem: string | undefined;
    readonly stdout: string;
  }>;
}

export const TEMPLATE_COMMIT_KINDS = ['commit', 'problem'] as const;
export type TemplateCommitKind = (typeof TEMPLATE_COMMIT_KINDS)[number];

export interface TemplateCommitBase {
  readonly kind: TemplateCommitKind;
}

export interface TemplateCommitCommit extends TemplateCommitBase {
  readonly kind: 'commit';
  readonly commit: string;
}

export interface TemplateCommitProblem extends TemplateCommitBase {
  readonly kind: 'problem';
  readonly message: string;
}

// The commit to record, or why there is none.
export type TemplateCommit = TemplateCommitCommit | TemplateCommitProblem;

// The newest commit of this repository that changed the template, after
// checking that the template has no uncommitted or ignored files, so that the
// commit's template equals the one that is copied. A commit that changes
// nothing under the template, such as a sync of this repository, does not
// move it. copier names what copies the template, such as "init".
export async function readTemplateCommit(
  repositoryFolder: string,
  copier: string,
  effects: TemplateCommitEffects,
): Promise<TemplateCommit> {
  const status = await effects.runStepCaptured({
    name: 'git status of the template',
    cwd: repositoryFolder,
    argv: [
      'git',
      'status',
      '--porcelain',
      '--untracked-files=all',
      '--ignored',
      '--',
      TEMPLATE_FOLDER,
    ],
  });
  if (status.problem !== undefined) {
    return { kind: 'problem', message: status.problem };
  }
  const changes = changesProblem(
    status.stdout,
    `This repository has uncommitted or ignored files under ${TEMPLATE_FOLDER}/, so its commit would not describe what ${copier} copies`,
  );
  if (changes !== undefined) {
    return { kind: 'problem', message: changes };
  }
  return readNewestTemplateCommit(repositoryFolder, effects);
}

// The newest commit of this repository that changed the template, whatever
// the template's uncommitted files.
export async function readNewestTemplateCommit(
  repositoryFolder: string,
  effects: TemplateCommitEffects,
): Promise<TemplateCommit> {
  const log = await effects.runStepCaptured({
    name: 'git log of the template',
    cwd: repositoryFolder,
    argv: ['git', 'log', '-1', '--format=%H', '--', `${TEMPLATE_FOLDER}/`],
  });
  const commit = log.problem === undefined ? parseCommit(log.stdout) : undefined;
  return commit === undefined
    ? {
        kind: 'problem',
        message: log.problem ?? `No commit of this repository changed ${TEMPLATE_FOLDER}/`,
      }
    : { kind: 'commit', commit };
}
