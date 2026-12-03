import { basename, join } from 'node:path';

import { type LinkEffects, linkedLibraries, linkLibraries } from './bootstrap';
import type { OwnedChange } from './owned-copies';
import { normalMode } from './project-files';
import { MARKER_PATH, type MarkerProblem } from './template-commit';

// The policy of bin/dev sync, as .meta's libs sync has it: which projects it
// runs on, which branches it starts from and commits on, how a project's
// branch and commit are named, and how the changes are reported. Pure:
// run-sync.ts runs the effects.

export interface SyncArgs {
  // Explicit project folders, relative to the working folder, or none for the
  // projects that arc finds.
  readonly paths: readonly string[];
  // The project folder names to sync, or undefined for all of them.
  readonly only: readonly string[] | undefined;
  // Whether to only report the projects that differ.
  readonly check: boolean;
}

// Which projects a run takes.
export interface ProjectQuery {
  // Explicit project folders, relative to the working folder, or none for the
  // projects that arc finds.
  readonly paths: readonly string[];
  // The project folder names to sync, or undefined for all of them.
  readonly only: readonly string[] | undefined;
  // Whether this repository is taken too, whatever only says.
  readonly withSelf: boolean;
}

// A project to sync.
export interface Project {
  // The project's folder name, such as trading-app.
  readonly name: string;
  // Where the files are: the project's folder, or for this repository itself,
  // the checkout that runs, which may be a worktree.
  readonly folder: string;
  // Whether it is this repository, which is synced on its current branch.
  readonly self: boolean;
}

export const NAMES_READ_KINDS = ['names', 'problem'] as const;
export type NamesReadKind = (typeof NAMES_READ_KINDS)[number];

export interface NamesReadBase {
  readonly kind: NamesReadKind;
}

export interface NamesReadNames extends NamesReadBase {
  readonly kind: 'names';
  // The names, without repeats, or undefined when there is no --only.
  readonly names: readonly string[] | undefined;
}

export interface NamesReadProblem extends NamesReadBase {
  readonly kind: 'problem';
  readonly message: string;
}

// The names that --only gave, or why it is wrong.
export type NamesRead = NamesReadNames | NamesReadProblem;

// The names in the value of --only, which is comma-separated, or the usage
// problem for a value that holds an empty name.
export function onlyNames(value: string | undefined): NamesRead {
  if (value === undefined) {
    return { kind: 'names', names: undefined };
  }
  const names = value.split(',');
  return names.includes('')
    ? { kind: 'problem', message: '--only needs comma-separated project names.' }
    : { kind: 'names', names: [...new Set(names)] };
}

// The folders that `arc projects local` printed, one per line.
export function parseArcProjects(stdout: string): string[] {
  return stdout
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

// The usage problem for --only names that no project has, or undefined when
// every name is one.
export function unknownProjectMessage(
  only: readonly string[] | undefined,
  projects: readonly Project[],
): string | undefined {
  const names = new Set(projects.map(({ name }) => name));
  const unknown = (only ?? []).filter((name) => !names.has(name));
  return unknown.length === 0
    ? undefined
    : `Unknown project: ${unknown.join(', ')}. The projects are: ${[...names].join(', ')}`;
}

// The projects that only names, in their order, or all of them when only is
// undefined. withSelf keeps this repository too.
export function selectProjects(
  projects: readonly Project[],
  only: readonly string[] | undefined,
  withSelf: boolean,
): readonly Project[] {
  return only === undefined
    ? projects
    : projects.filter(({ name, self }) => only.includes(name) || (withSelf && self));
}

// The project for a folder: this repository itself when the folder is the
// running checkout or the main checkout, which the running checkout belongs
// to.
export function projectOf(folder: string, repositoryFolder: string, mainCheckout: string): Project {
  const self = folder === repositoryFolder || folder === mainCheckout;
  return self
    ? { name: basename(mainCheckout), folder: repositoryFolder, self }
    : { name: basename(folder), folder, self };
}

// The projects of folders, without a project twice.
export function projectsOf(
  folders: readonly string[],
  repositoryFolder: string,
  mainCheckout: string,
): Project[] {
  const projects = folders.map((folder) => projectOf(folder, repositoryFolder, mainCheckout));
  return projects.filter(
    (project, index) => projects.findIndex(({ folder }) => folder === project.folder) === index,
  );
}

// The names a project's main branch may have.
export const MAIN_BRANCHES = ['main', 'master'] as const;

// The problem with committing on the branch that `git branch --show-current`
// printed for this repository, or undefined when there is none: sync and
// update-deps commit on its current branch, but never on its main branch or
// with no branch.
export function currentBranchProblem(stdout: string): string | undefined {
  const branch = stdout.trim();
  if (branch === '') {
    return 'This repository has no current branch (its HEAD is detached), and sync and update-deps commit on the current branch. Switch to a branch other than main or master.';
  }
  return (MAIN_BRANCHES as readonly string[]).includes(branch)
    ? `This repository is on its main branch ${branch}, where sync and update-deps do not commit. Switch to another branch.`
    : undefined;
}

export const BASE_READ_KINDS = ['base', 'problem'] as const;
export type BaseReadKind = (typeof BASE_READ_KINDS)[number];

export interface BaseReadBase {
  readonly kind: BaseReadKind;
}

export interface BaseReadFound extends BaseReadBase {
  readonly kind: 'base';
  // The project's main branch, which the sync branch starts from.
  readonly base: string;
}

export interface BaseReadProblem extends BaseReadBase {
  readonly kind: 'problem';
  readonly message: string;
}

// The branch that a project's sync branch starts from, or why there is none.
export type BaseRead = BaseReadFound | BaseReadProblem;

// The full name of a branch, which no tag of the same name can stand for.
export function branchRef(name: string): string {
  return `refs/heads/${name}`;
}

// The full names of the branches that a project's sync needs to know, for
// `git for-each-ref`: its main branches and the sync branch.
export function branchRefs(branch: string): string[] {
  return [...MAIN_BRANCHES, branch].map(branchRef);
}

// The regular files of a tree that `git ls-tree -r -z` printed, by path, with
// their modes as normalMode gives them. Links and submodules are left out.
export function parseTree(stdout: string): ReadonlyMap<string, number> {
  const files = new Map<string, number>();
  for (const entry of stdout.split('\0')) {
    const match = /^(100644|100755) blob [0-9a-f]+\t(.+)$/s.exec(entry);
    if (match?.[1] !== undefined && match[2] !== undefined) {
      files.set(match[2], normalMode(Number.parseInt(match[1], 8)));
    }
  }
  return files;
}

// The branch that the sync branch starts from, given the full branch names
// that `git for-each-ref --format=%(refname)` printed for branchRefs: the
// project's one main branch. It is a problem when the sync branch exists
// already, or when the project has both main branches or neither.
export function syncBase(stdout: string, branch: string): BaseRead {
  const refs = new Set(stdout.split('\n').map((line) => line.trim()));
  if (refs.has(`refs/heads/${branch}`)) {
    return {
      kind: 'problem',
      message: `The branch ${branch} exists already. Merge or delete it, then sync again.`,
    };
  }
  const mains = MAIN_BRANCHES.filter((name) => refs.has(`refs/heads/${name}`));
  const [base] = mains;
  if (mains.length === 1 && base !== undefined) {
    return { kind: 'base', base };
  }
  return {
    kind: 'problem',
    message:
      mains.length === 0
        ? 'It has neither a main nor a master branch to start the sync branch from.'
        : 'It has both a main and a master branch, so the branch to start the sync branch from is unclear.',
  };
}

// The first characters of a commit, as Git shortens it.
export function shortCommit(commit: string): string {
  return commit.slice(0, 7);
}

// The branch that a sync of a project makes, from the commit it syncs from.
export function branchName(commit: string): string {
  return `sync-project-tooling-${shortCommit(commit)}`;
}

// The commit message of a sync.
export function commitMessage(commit: string, changes: readonly OwnedChange[]): string {
  return [
    `Sync the tooling with project-tooling at ${shortCommit(commit)}`,
    '',
    ...changeLines(changes, false).map((line) => line.trim()),
  ].join('\n');
}

// The commit message of a refresh of the template's copy of the shared
// conventions from .meta.
export function sharedCommitMessage(changes: readonly OwnedChange[]): string {
  return [
    "Refresh the template's shared conventions from .meta",
    '',
    ...changeLines(changes, false).map((line) => line.trim()),
  ].join('\n');
}

// Makes the folder of links in a package's folder hold one link to each
// library that the text of its package.json links, as the bootstrap does, so
// that bun can resolve them. Returns what went wrong, or undefined.
export function linkPackageLibraries(
  packageFolder: string,
  manifestText: string,
  ownerFolder: string,
  effects: LinkEffects,
): Promise<string | undefined> {
  const libraries = linkedLibraries(manifestText);
  return typeof libraries === 'string'
    ? Promise.resolve(`${join(packageFolder, 'package.json')} ${libraries}`)
    : linkLibraries(packageFolder, libraries, ownerFolder, effects);
}

// The marker file's change for a marker problem, or none when it has none.
// commit is the commit that a sync records, or undefined for a check.
export function markerChanges(
  problem: MarkerProblem | undefined,
  commit: string | undefined,
): OwnedChange[] {
  if (problem === undefined) {
    return [];
  }
  return [
    {
      kind: problem === 'missing' ? 'add' : 'update',
      path: MARKER_PATH,
      parts: commit === undefined ? [] : [`records ${shortCommit(commit)}`],
    },
  ];
}

const changeWords = {
  add: { done: 'added', found: 'missing' },
  update: { done: 'updated', found: 'differs' },
  remove: { done: 'removed', found: 'extra' },
} as const satisfies Record<OwnedChange['kind'], { readonly done: string; readonly found: string }>;

// The lines that report a project's changes: what was done, or for a check,
// what was found.
export function changeLines(changes: readonly OwnedChange[], check: boolean): string[] {
  return changes.map((change) => {
    const words = changeWords[change.kind];
    const parts = change.parts.length > 0 ? ` (${change.parts.join(', ')})` : '';
    return `  ${check ? words.found : words.done} ${change.path}${parts}`;
  });
}

// The lines that report one project: its name and its changes, or that it is
// up to date. A check shows only the projects that differ.
export function projectReportLines(
  name: string,
  changes: readonly OwnedChange[],
  check: boolean,
): string[] {
  if (changes.length === 0) {
    return check ? [] : [`== ${name}`, '  up to date'];
  }
  return [`== ${name}`, ...changeLines(changes, check)];
}

// The line that sums up a run over total projects, of which changed differed
// from the template.
export function summaryLine(total: number, changed: number, check: boolean): string {
  const projects = total === 1 ? 'project' : 'projects';
  if (changed === 0) {
    return total === 1
      ? 'The project matches the template.'
      : `All ${total} projects match the template.`;
  }
  return check
    ? `${changed} of ${total} ${projects} ${changed === 1 ? 'differs' : 'differ'} from the template.`
    : `Synced ${changed} of ${total} ${projects} with the template.`;
}

// A project that failed, and why.
export interface ProjectFailure {
  readonly name: string;
  readonly reason: string;
}

// The lines that report the failures of a run over total projects, or none
// when nothing failed.
export function failureLines(total: number, failures: readonly ProjectFailure[]): string[] {
  if (failures.length === 0) {
    return [];
  }
  return [
    `Failed in ${failures.length} of ${total} ${total === 1 ? 'project' : 'projects'}:`,
    ...failures.map(({ name, reason }) => `  ${name}: ${reason}`),
  ];
}
