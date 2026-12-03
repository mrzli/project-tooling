import { dirname, join, resolve } from 'node:path';

import { type LinkEffects, linkManifestLibraries, type ProgramEnd, type Step } from './bootstrap';
import type { PathKind } from './effects';
import { loadManifest, type Manifest, TEMPLATE_FOLDER } from './manifest';
import {
  type FilesPlan,
  manifestCoverage,
  type OwnedChange,
  type OwnedPlan,
  planFileCopies,
  planOwnedCopies,
} from './owned-copies';
import {
  fillPlaceholders,
  type ProjectFilesEffects,
  readProjectFiles,
  type TemplateFile,
} from './project-files';
import {
  type BaseRead,
  branchName,
  branchRef,
  branchRefs,
  changeLines,
  commitMessage,
  currentBranchProblem,
  failureLines,
  markerChanges,
  parseArcProjects,
  type Project,
  type ProjectFailure,
  type ProjectQuery,
  parseTree,
  projectReportLines,
  projectsOf,
  selectProjects,
  sharedCommitMessage,
  summaryLine,
  type SyncArgs,
  syncBase,
  unknownProjectMessage,
} from './sync';
import {
  changesProblem,
  MARKER_PATH,
  markerProblem,
  markerText,
  readNewestTemplateCommit,
  readTemplateCommit,
  type TemplateCommit,
  type TemplateCommitEffects,
} from './template-commit';

// bin/dev sync: makes the files that the template owns in each project equal
// to the template's, as .meta's libs sync does for libraries. Each other
// project is synced in a new Git worktree, in a temporary folder, on its own
// branch from its main branch, with its verify and a commit, so that its own
// checkout stays as it is. This repository is a project too: it is synced in
// the checkout that runs, on its current branch. With --check it writes
// nothing, and runs only Git's reading steps and `arc projects local`.

// The folder of the owned conventions that .meta, not the template, is the
// source of, relative to a project and to the template.
export const SHARED_CONVENTIONS = 'tools/docs/conventions/shared';

// The same folder in .meta, relative to the owner folder.
const metaSharedConventions = '.meta/templates/base/docs/conventions/shared';

// What sync uses of the outside world.
export interface SyncEffects extends ProjectFilesEffects, TemplateCommitEffects {
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
  readonly readText: (path: string) => Promise<string | undefined>;
  // Writes a file with its permission bits, with the folders it needs.
  readonly writeFile: (path: string, bytes: Uint8Array, mode: number) => Promise<void>;
  // Writes a file, with the folders it needs.
  readonly writeText: (path: string, content: string) => Promise<void>;
  // Removes a file.
  readonly removeFile: (path: string) => Promise<void>;
  // Removes a folder with its contents, if it is there.
  readonly removeFolder: (path: string) => Promise<void>;
  // Makes a new, empty folder in the system's temporary folder, its name
  // starting with prefix, and returns its path. It stays until removed.
  readonly makeTemporaryFolder: (prefix: string) => Promise<string>;
  // Reads a file of a commit in the Git repository at folder, as bytes.
  // object names it as <commit>:<path>. Throws when Git fails.
  readonly readCommittedFile: (folder: string, object: string) => Promise<Uint8Array>;
  // What linking the libraries in a tools folder uses, as the bootstrap does.
  readonly link: LinkEffects;
  // What is at a path, following links.
  readonly pathKind: (path: string) => Promise<PathKind>;
  // Runs a step with its output on the terminal.
  readonly runStep: (step: Step) => Promise<ProgramEnd>;
}

// The project name that fills the template's placeholders in what every
// project is synced to. They sit only in what each project owns, such as its
// package name, so the name it fills in never reaches a project.
const sourceName = 'project';

// The template's package.json text as every project is synced to it, with
// the placeholders filled in.
export function sourcePackage(text: string): string {
  return fillPlaceholders(text, sourceName);
}

// What sync takes from the process, which src/dev.ts read.
export interface SyncPlaces {
  // The checkout of this repository that runs, the main one or a worktree.
  readonly repositoryFolder: string;
  readonly ownerFolder: string;
  readonly workingFolder: string;
  // The path of the Bun that runs bin/dev.
  readonly bun: string;
}

// What every project is synced to.
interface Source {
  readonly manifest: Manifest;
  // The owned files and the files of the owned folders.
  readonly owned: ReadonlyMap<string, TemplateFile>;
  // The template's package.json, with the placeholders filled in.
  readonly templatePackage: string;
  readonly packageMode: number;
  // What makes the template's copy of the shared conventions equal to .meta's,
  // by path relative to this repository.
  readonly templateShared: FilesPlan;
}

export const SOURCE_KINDS = ['source', 'problems'] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

interface SourceReadBase {
  readonly kind: SourceKind;
}

interface SourceReadSource extends SourceReadBase {
  readonly kind: 'source';
  readonly source: Source;
}

interface SourceReadProblems extends SourceReadBase {
  readonly kind: 'problems';
  readonly problems: readonly string[];
}

type SourceRead = SourceReadSource | SourceReadProblems;

// What syncing one project came to.
export const PROJECT_RESULT_KINDS = ['same', 'changed', 'failed'] as const;
export type ProjectResultKind = (typeof PROJECT_RESULT_KINDS)[number];

interface ProjectResultBase {
  readonly kind: ProjectResultKind;
}

interface ProjectResultSame extends ProjectResultBase {
  readonly kind: 'same';
}

interface ProjectResultChanged extends ProjectResultBase {
  readonly kind: 'changed';
}

interface ProjectResultFailed extends ProjectResultBase {
  readonly kind: 'failed';
  readonly reason: string;
}

type ProjectResult = ProjectResultSame | ProjectResultChanged | ProjectResultFailed;

// A run that may start: its projects, what they are synced to, and the
// template commit, which a sync records in the markers and which names the
// sync branches.
export interface Prepared {
  readonly projects: readonly Project[];
  readonly source: Source;
  readonly commit: string;
}

export const PREPARED_READ_KINDS = ['prepared', 'problem'] as const;
export type PreparedReadKind = (typeof PREPARED_READ_KINDS)[number];

interface PreparedReadBase {
  readonly kind: PreparedReadKind;
}

interface PreparedReadPrepared extends PreparedReadBase {
  readonly kind: 'prepared';
  readonly prepared: Prepared;
}

interface PreparedReadProblem extends PreparedReadBase {
  readonly kind: 'problem';
  readonly problems: readonly string[];
  // 2 for a usage problem, otherwise 1.
  readonly exitCode: number;
}

export type PreparedRead = PreparedReadPrepared | PreparedReadProblem;

// Syncs the projects that args names, or all that arc finds, and returns the
// exit code: 1 when any failed, or for a check, when any differs.
export function runSync(places: SyncPlaces, args: SyncArgs, effects: SyncEffects): Promise<number> {
  return syncProjects(
    places,
    { paths: args.paths, only: args.only, withSelf: false },
    args.check,
    effects,
  );
}

// Syncs the projects of the query, or with check, reports those that differ.
// Returns the exit code: 1 when any failed, or for a check, when any differs.
// A failure does not stop the rest. Nothing is written before every check of
// prepareSync has passed. When the template's copy of the shared conventions
// differs from .meta's, a sync first refreshes and commits it, so that the
// commit the markers record describes what they get.
export async function syncProjects(
  places: SyncPlaces,
  query: ProjectQuery,
  check: boolean,
  effects: SyncEffects,
): Promise<number> {
  const read = await prepareSync(places, query, check, effects);
  if (read.kind === 'problem') {
    read.problems.forEach(effects.err);
    return read.exitCode;
  }
  const { projects, source } = read.prepared;
  let { commit } = read.prepared;
  if (!check && source.templateShared.changes.length > 0) {
    const refreshed = await refreshTemplateShared(places, source.templateShared, effects);
    if (refreshed.kind === 'problem') {
      effects.err(refreshed.message);
      return 1;
    }
    ({ commit } = refreshed);
  }
  const failures: ProjectFailure[] = [];
  let changed = 0;
  for (const project of projects) {
    let result: ProjectResult;
    try {
      result = await syncProject(project, source, check, commit, places, effects);
    } catch (error) {
      result = { kind: 'failed', reason: errorMessage(error) };
    }
    if (result.kind === 'failed') {
      failures.push({ name: project.name, reason: result.reason });
    } else if (result.kind === 'changed') {
      changed += 1;
    }
  }
  if (failures.length > 0) {
    failureLines(projects.length, failures).forEach(effects.err);
    return 1;
  }
  effects.out(summaryLine(projects.length, changed, check));
  return check && changed > 0 ? 1 : 0;
}

// Runs every check that can refuse a run before it writes anything: the
// manifest, the projects, the template and .meta, the template commit, and
// for a sync, that the template is committed, and that this repository is
// among the projects when the template's copy of the shared conventions needs
// a refresh.
export async function prepareSync(
  places: SyncPlaces,
  query: ProjectQuery,
  check: boolean,
  effects: SyncEffects,
): Promise<PreparedRead> {
  const read = await loadManifest(places.repositoryFolder, effects.readText);
  if (read.kind === 'problem') {
    return prepareProblem([read.message]);
  }
  const found = await findProjects(places, query, effects);
  if (found.kind === 'problem') {
    return { kind: 'problem', problems: [found.message], exitCode: found.exitCode };
  }
  const sourceRead = await readSource(places, read.manifest, effects);
  if (sourceRead.kind === 'problems') {
    return prepareProblem(sourceRead.problems);
  }
  const { source } = sourceRead;
  // A check does not need the template committed: it only names the branch
  // that a sync would make.
  const templateCommit = check
    ? await readNewestTemplateCommit(places.repositoryFolder, effects)
    : await readTemplateCommit(places.repositoryFolder, 'sync', effects);
  if (templateCommit.kind === 'problem') {
    return prepareProblem([templateCommit.message]);
  }
  const prepared = { projects: found.projects, source, commit: templateCommit.commit };
  if (check) {
    return { kind: 'prepared', prepared };
  }
  if (source.templateShared.changes.length > 0 && !found.projects.some(({ self }) => self)) {
    return prepareProblem([
      `The template's ${SHARED_CONVENTIONS}/ differs from .meta's, so a sync must refresh it, which happens only when this repository is among the projects. Sync it too, such as with bin/dev sync ${places.repositoryFolder}.`,
    ]);
  }
  return { kind: 'prepared', prepared };
}

function prepareProblem(problems: readonly string[]): PreparedReadProblem {
  return { kind: 'problem', problems, exitCode: 1 };
}

// The problem that would stop the sync of this repository, when it is among
// the prepared projects, once the template's package.json is templatePackage
// and the template has a new commit: its current branch, or uncommitted or
// ignored changes in the paths that the sync would write. update-deps checks
// it before it commits the template's new pins.
export async function selfSyncProblem(
  places: SyncPlaces,
  prepared: Prepared,
  templatePackage: string,
  effects: SyncEffects,
): Promise<string | undefined> {
  const self = prepared.projects.find((project) => project.self);
  if (self === undefined) {
    return undefined;
  }
  const branch = await selfBranchProblem(places.repositoryFolder, effects);
  if (branch !== undefined) {
    return branch;
  }
  const source = { ...prepared.source, templatePackage };
  const read = await planProject(checkoutFiles(self.folder, effects), source, undefined);
  if (read.kind === 'problem') {
    return read.message;
  }
  // A new template commit always moves the marker.
  const touched = touchedPaths({ ...read.plan, writesMarker: true }, source.manifest);
  return selfDirtyProblem(self.folder, touched, effects);
}

// The problem with uncommitted or ignored changes in the paths, relative to
// this repository's checkout in folder, or undefined when there are none.
async function selfDirtyProblem(
  folder: string,
  paths: readonly string[],
  effects: SyncEffects,
): Promise<string | undefined> {
  const status = await effects.runStepCaptured({
    name: 'git status',
    cwd: folder,
    argv: ['git', 'status', '--porcelain', '--untracked-files=all', '--ignored', '--', ...paths],
  });
  return (
    status.problem ??
    changesProblem(
      status.stdout,
      'This repository has uncommitted or ignored changes in the paths that sync writes',
    )
  );
}

// The problem with committing in this repository on its current branch, or
// undefined when there is none.
async function selfBranchProblem(
  repositoryFolder: string,
  effects: SyncEffects,
): Promise<string | undefined> {
  const current = await effects.runStepCaptured({
    name: 'git branch --show-current',
    cwd: repositoryFolder,
    argv: ['git', 'branch', '--show-current'],
  });
  return current.problem ?? currentBranchProblem(current.stdout);
}

export const PROJECTS_FOUND_KINDS = ['projects', 'problem'] as const;
export type ProjectsFoundKind = (typeof PROJECTS_FOUND_KINDS)[number];

interface ProjectsFoundBase {
  readonly kind: ProjectsFoundKind;
}

interface ProjectsFoundProjects extends ProjectsFoundBase {
  readonly kind: 'projects';
  readonly projects: readonly Project[];
}

interface ProjectsFoundProblem extends ProjectsFoundBase {
  readonly kind: 'problem';
  readonly message: string;
  // 2 for a usage problem, otherwise 1.
  readonly exitCode: number;
}

export type ProjectsFound = ProjectsFoundProjects | ProjectsFoundProblem;

// The usage exit code, as @mrzli-jslib/cli uses it.
const usageExitCode = 2;

// The projects to sync: the explicit paths, or the local repositories that arc
// finds with the marker file, limited by query.only, and this repository when
// query.withSelf says so.
async function findProjects(
  places: SyncPlaces,
  query: ProjectQuery,
  effects: SyncEffects,
): Promise<ProjectsFound> {
  const common = await effects.runStepCaptured({
    name: 'git rev-parse',
    cwd: places.repositoryFolder,
    argv: ['git', 'rev-parse', '--path-format=absolute', '--git-common-dir'],
  });
  if (common.problem !== undefined) {
    return problem(`Could not find the main checkout of this repository: ${common.problem}`);
  }
  const mainCheckout = dirname(common.stdout.trim());
  const folders =
    query.paths.length > 0
      ? await explicitFolders(places, query.paths, effects)
      : await arcFolders(places, effects);
  if (folders.kind === 'problem') {
    return problem(folders.message);
  }
  const projects = projectsOf(
    [...folders.folders, ...(query.withSelf ? [places.repositoryFolder] : [])],
    places.repositoryFolder,
    mainCheckout,
  );
  const unknown = unknownProjectMessage(query.only, projects);
  if (unknown !== undefined) {
    return { kind: 'problem', message: unknown, exitCode: usageExitCode };
  }
  const selected = selectProjects(projects, query.only, query.withSelf);
  return selected.length === 0
    ? problem('No project has the marker file tools/project-tooling.json.')
    : { kind: 'projects', projects: selected };
}

function problem(message: string): ProjectsFoundProblem {
  return { kind: 'problem', message, exitCode: 1 };
}

export const FOLDERS_FOUND_KINDS = ['folders', 'problem'] as const;
export type FoldersFoundKind = (typeof FOLDERS_FOUND_KINDS)[number];

interface FoldersFoundBase {
  readonly kind: FoldersFoundKind;
}

interface FoldersFoundFolders extends FoldersFoundBase {
  readonly kind: 'folders';
  readonly folders: readonly string[];
}

interface FoldersFoundProblem extends FoldersFoundBase {
  readonly kind: 'problem';
  readonly message: string;
}

type FoldersFound = FoldersFoundFolders | FoldersFoundProblem;

// The explicit paths as folders, each checked to be the top folder of a Git
// repository. They need no marker file, so that a project moved by hand gets
// its first one.
async function explicitFolders(
  places: SyncPlaces,
  paths: readonly string[],
  effects: SyncEffects,
): Promise<FoldersFound> {
  const folders = paths.map((path) => resolve(places.workingFolder, path));
  for (const folder of folders) {
    if ((await effects.pathKind(folder)) !== 'folder') {
      return { kind: 'problem', message: `${folder} is not an existing folder` };
    }
    if ((await effects.pathKind(join(folder, '.git'))) === 'missing') {
      return { kind: 'problem', message: `${folder} is not a Git repository: it has no .git` };
    }
  }
  return { kind: 'folders', folders };
}

// The local repositories that arc lists and that have the marker file.
async function arcFolders(places: SyncPlaces, effects: SyncEffects): Promise<FoldersFound> {
  const listed = await effects.runStepCaptured({
    name: 'arc projects local',
    cwd: places.workingFolder,
    argv: ['arc', 'projects', 'local'],
  });
  if (listed.problem !== undefined) {
    return {
      kind: 'problem',
      message: `Could not list the projects: ${listed.problem}`,
    };
  }
  const folders: string[] = [];
  for (const folder of parseArcProjects(listed.stdout)) {
    if ((await effects.readText(join(folder, MARKER_PATH))) !== undefined) {
      folders.push(folder);
    }
  }
  return { kind: 'folders', folders };
}

// Reads what every project is synced to: the template's owned files, with the
// shared conventions from .meta instead, and its package.json, and compares
// the template's own copy of the shared conventions with .meta's. A problem
// with the template, or a missing .meta, ends the run before any project.
async function readSource(
  places: SyncPlaces,
  manifest: Manifest,
  effects: SyncEffects,
): Promise<SourceRead> {
  const templateFolder = join(places.repositoryFolder, TEMPLATE_FOLDER);
  const coverage = manifestCoverage(await effects.listFiles(templateFolder), manifest);
  if (coverage.length > 0) {
    return { kind: 'problems', problems: coverage };
  }
  if (!manifest.folders.includes(SHARED_CONVENTIONS)) {
    return {
      kind: 'problems',
      problems: [`${TEMPLATE_FOLDER}/sync.json does not list the folder ${SHARED_CONVENTIONS}`],
    };
  }
  const planned = await readProjectFiles(templateFolder, manifest, sourceName, effects);
  if (planned.kind === 'problems') {
    return { kind: 'problems', problems: planned.problems };
  }
  const meta = join(places.ownerFolder, metaSharedConventions);
  const shared = await readSharedConventions(meta, effects);
  if (shared === undefined) {
    return {
      kind: 'problems',
      problems: [
        `${meta} is missing or empty. sync copies ${SHARED_CONVENTIONS}/ from .meta, the meta repository in the owner folder ${places.ownerFolder}; check it out there.`,
      ],
    };
  }
  const starting = new Set(manifest.starting);
  const owned = new Map<string, TemplateFile>();
  const templateCopy = new Map<string, TemplateFile>();
  for (const { path, bytes, mode } of planned.files) {
    if (path.startsWith(`${SHARED_CONVENTIONS}/`)) {
      templateCopy.set(join(TEMPLATE_FOLDER, path), { bytes, mode });
    } else if (!starting.has(path)) {
      owned.set(path, { bytes, mode });
    }
  }
  const metaCopy = new Map<string, TemplateFile>();
  for (const [path, file] of shared) {
    owned.set(join(SHARED_CONVENTIONS, path), file);
    metaCopy.set(join(TEMPLATE_FOLDER, SHARED_CONVENTIONS, path), file);
  }
  const templatePackage = planned.files.find(({ path }) => path === manifest.package.path);
  if (templatePackage === undefined) {
    return { kind: 'problems', problems: [`${manifest.package.path} is missing`] };
  }
  return {
    kind: 'source',
    source: {
      manifest,
      owned,
      templatePackage: new TextDecoder().decode(templatePackage.bytes),
      packageMode: templatePackage.mode,
      templateShared: planFileCopies(metaCopy, templateCopy),
    },
  };
}

// The files of .meta's shared conventions, relative to their folder, or
// undefined when the folder is missing or empty.
async function readSharedConventions(
  folder: string,
  effects: SyncEffects,
): Promise<ReadonlyMap<string, TemplateFile> | undefined> {
  const paths = await effects.listFiles(folder);
  const files = new Map<string, TemplateFile>();
  for (const path of paths) {
    const file = await effects.readTemplateFile(join(folder, path));
    if (file !== undefined) {
      files.set(path, file);
    }
  }
  return files.size === 0 ? undefined : files;
}

// Where a project's files are read from: a checkout, or a branch's commit.
interface FileSource {
  // The paths of the files below a folder of the project, relative to it.
  readonly listFiles: (folder: string) => Promise<readonly string[]>;
  // A file of the project, or undefined when it is missing.
  readonly readFile: (path: string) => Promise<TemplateFile | undefined>;
}

// The files of the checkout or worktree in folder.
function checkoutFiles(folder: string, effects: SyncEffects): FileSource {
  return {
    listFiles: (path) => effects.listFiles(join(folder, path)),
    readFile: (path) => effects.readTemplateFile(join(folder, path)),
  };
}

export const FILE_SOURCE_READ_KINDS = ['files', 'problem'] as const;
export type FileSourceReadKind = (typeof FILE_SOURCE_READ_KINDS)[number];

interface FileSourceReadBase {
  readonly kind: FileSourceReadKind;
}

interface FileSourceReadFiles extends FileSourceReadBase {
  readonly kind: 'files';
  readonly files: FileSource;
}

interface FileSourceReadProblem extends FileSourceReadBase {
  readonly kind: 'problem';
  readonly message: string;
}

type FileSourceRead = FileSourceReadFiles | FileSourceReadProblem;

// The files committed on a branch, given by its full name, of the Git
// repository in folder: `git ls-tree` lists them, and `git show` reads them.
async function branchFiles(
  folder: string,
  ref: string,
  effects: SyncEffects,
): Promise<FileSourceRead> {
  const listed = await effects.runStepCaptured({
    name: 'git ls-tree',
    cwd: folder,
    argv: ['git', 'ls-tree', '-r', '-z', '--full-tree', ref],
  });
  if (listed.problem !== undefined) {
    return { kind: 'problem', message: listed.problem };
  }
  const tree = parseTree(listed.stdout);
  return {
    kind: 'files',
    files: {
      listFiles: (path) =>
        Promise.resolve(
          [...tree.keys()]
            .filter((file) => file.startsWith(`${path}/`))
            .map((file) => file.slice(path.length + 1))
            .toSorted(),
        ),
      readFile: async (path): Promise<TemplateFile | undefined> => {
        const mode = tree.get(path);
        return mode === undefined
          ? undefined
          : { bytes: await effects.readCommittedFile(folder, `${ref}:${path}`), mode };
      },
    },
  };
}

// The text of a project's file, or undefined when it is missing.
async function readProjectText(files: FileSource, path: string): Promise<string | undefined> {
  const file = await files.readFile(path);
  return file === undefined ? undefined : new TextDecoder().decode(file.bytes);
}

// The project's files among the owned files and below the owned folders.
async function readProjectOwned(
  files: FileSource,
  manifest: Manifest,
): Promise<ReadonlyMap<string, TemplateFile>> {
  const paths = [...manifest.files];
  for (const owned of manifest.folders) {
    paths.push(...(await files.listFiles(owned)).map((file) => join(owned, file)));
  }
  const found = new Map<string, TemplateFile>();
  for (const path of paths) {
    const file = await files.readFile(path);
    if (file !== undefined) {
      found.set(path, file);
    }
  }
  return found;
}

// What a project's sync must do, as planned in the folder it is synced in.
interface ProjectPlan {
  readonly plan: OwnedPlan;
  // Every change, the marker's included, for the report and the commit.
  readonly changes: readonly OwnedChange[];
  readonly writesMarker: boolean;
}

export const PROJECT_PLAN_READ_KINDS = ['plan', 'problem'] as const;
export type ProjectPlanReadKind = (typeof PROJECT_PLAN_READ_KINDS)[number];

interface ProjectPlanReadBase {
  readonly kind: ProjectPlanReadKind;
}

interface ProjectPlanReadPlan extends ProjectPlanReadBase {
  readonly kind: 'plan';
  readonly plan: ProjectPlan;
}

interface ProjectPlanReadProblem extends ProjectPlanReadBase {
  readonly kind: 'problem';
  readonly message: string;
}

type ProjectPlanRead = ProjectPlanReadPlan | ProjectPlanReadProblem;

// Reads the project's files and plans its sync to commit, or for a check,
// with commit undefined, finds its differences.
async function planProject(
  files: FileSource,
  source: Source,
  commit: string | undefined,
): Promise<ProjectPlanRead> {
  const { manifest } = source;
  const planned = planOwnedCopies({
    manifest,
    owned: source.owned,
    templatePackage: source.templatePackage,
    projectFiles: await readProjectOwned(files, manifest),
    projectPackage: await readProjectText(files, manifest.package.path),
    packageMode: source.packageMode,
  });
  if (planned.kind === 'problems') {
    return { kind: 'problem', message: planned.problems.join(' ') };
  }
  const marker = markerProblem(await readProjectText(files, MARKER_PATH), commit);
  return {
    kind: 'plan',
    plan: {
      plan: planned.plan,
      changes: [...planned.plan.changes, ...markerChanges(marker, commit)],
      writesMarker: marker !== undefined,
    },
  };
}

// The paths that a sync of the project writes, removes and stages, relative
// to the project: the plan's, the marker and the lockfile when the package
// changes.
function touchedPaths(planned: ProjectPlan, manifest: Manifest): string[] {
  const { plan } = planned;
  return [
    ...plan.writes.map(({ path }) => path),
    ...plan.removals,
    ...(planned.writesMarker ? [MARKER_PATH] : []),
    ...(plan.packageChanged ? [lockfilePath(manifest)] : []),
  ];
}

// The lockfile next to the package.json, which bun install updates.
function lockfilePath(manifest: Manifest): string {
  return join(dirname(manifest.package.path), 'bun.lock');
}

// Syncs one project to commit, or with check, reports its differences.
function syncProject(
  project: Project,
  source: Source,
  check: boolean,
  commit: string,
  places: SyncPlaces,
  effects: SyncEffects,
): Promise<ProjectResult> {
  if (check) {
    return project.self
      ? checkSelf(project, source, effects)
      : checkOther(project, source, commit, effects);
  }
  return project.self
    ? syncSelf(project, source, commit, places, effects)
    : syncOther(project, source, commit, places, effects);
}

// Reports the differences of this repository in the checkout that runs, as
// verify needs, with the template's copy of the shared conventions when it
// differs from .meta's.
async function checkSelf(
  project: Project,
  source: Source,
  effects: SyncEffects,
): Promise<ProjectResult> {
  const read = await planProject(checkoutFiles(project.folder, effects), source, undefined);
  if (read.kind === 'problem') {
    return { kind: 'failed', reason: read.message };
  }
  return reportCheck(project, [...source.templateShared.changes, ...read.plan.changes], effects);
}

// Reports the differences of another project as a sync would find them: on
// its main branch's commit, with the same refusals as a sync.
async function checkOther(
  project: Project,
  source: Source,
  commit: string,
  effects: SyncEffects,
): Promise<ProjectResult> {
  const base = await findBase(project, branchName(commit), effects);
  if (base.kind === 'problem') {
    return { kind: 'failed', reason: base.message };
  }
  const files = await branchFiles(project.folder, branchRef(base.base), effects);
  if (files.kind === 'problem') {
    return { kind: 'failed', reason: files.message };
  }
  const read = await planProject(files.files, source, undefined);
  if (read.kind === 'problem') {
    return { kind: 'failed', reason: read.message };
  }
  return reportCheck(project, read.plan.changes, effects);
}

function reportCheck(
  project: Project,
  changes: readonly OwnedChange[],
  effects: SyncEffects,
): ProjectResult {
  projectReportLines(project.name, changes, true).forEach(effects.out);
  return changes.length === 0 ? { kind: 'same' } : { kind: 'changed' };
}

// The main branch that the sync branch of a project starts from, or why there
// is none, as syncBase decides from the project's branches.
async function findBase(project: Project, branch: string, effects: SyncEffects): Promise<BaseRead> {
  const refs = await effects.runStepCaptured({
    name: 'git for-each-ref',
    cwd: project.folder,
    argv: ['git', 'for-each-ref', '--format=%(refname)', ...branchRefs(branch)],
  });
  return refs.problem === undefined
    ? syncBase(refs.stdout, branch)
    : { kind: 'problem', message: refs.problem };
}

// Syncs this repository in the checkout that runs, on its current branch,
// which must not be its main branch. Its own uncommitted work stays: only the
// paths that the sync writes must be clean, ignored files included.
async function syncSelf(
  project: Project,
  source: Source,
  commit: string,
  places: SyncPlaces,
  effects: SyncEffects,
): Promise<ProjectResult> {
  const read = await planProject(checkoutFiles(project.folder, effects), source, commit);
  if (read.kind === 'problem') {
    return { kind: 'failed', reason: read.message };
  }
  const planned = read.plan;
  if (planned.changes.length === 0) {
    projectReportLines(project.name, [], false).forEach(effects.out);
    return { kind: 'same' };
  }
  const branch = await selfBranchProblem(project.folder, effects);
  if (branch !== undefined) {
    return { kind: 'failed', reason: branch };
  }
  const touched = touchedPaths(planned, source.manifest);
  const dirty = await selfDirtyProblem(project.folder, touched, effects);
  if (dirty !== undefined) {
    return { kind: 'failed', reason: dirty };
  }
  effects.out(`== ${project.name}`);
  const failure = await applySync(project.folder, planned, commit, source, places, effects);
  if (failure !== undefined) {
    return { kind: 'failed', reason: `${failure}. The synced files stay uncommitted.` };
  }
  effects.out('  committed on the current branch');
  return { kind: 'changed' };
}

// Syncs another project without touching its checkout: in a new worktree in a
// temporary folder, on a new branch from its main branch. On success the
// worktree goes and the branch stays. A failure after the worktree has the
// branch keeps the worktree, with whatever the sync wrote, for someone to fix.
async function syncOther(
  project: Project,
  source: Source,
  commit: string,
  places: SyncPlaces,
  effects: SyncEffects,
): Promise<ProjectResult> {
  const branch = branchName(commit);
  const base = await findBase(project, branch, effects);
  if (base.kind === 'problem') {
    return { kind: 'failed', reason: base.message };
  }
  const temporary = await effects.makeTemporaryFolder(`sync-${project.name}-`);
  const worktree = join(temporary, project.name);
  const added = await effects.runStepCaptured({
    name: 'git worktree add',
    cwd: project.folder,
    argv: ['git', 'worktree', 'add', '--quiet', '--detach', worktree, branchRef(base.base)],
  });
  if (added.problem !== undefined) {
    await effects.removeFolder(temporary);
    return { kind: 'failed', reason: added.problem };
  }
  let branchMade = false;
  try {
    const read = await planProject(checkoutFiles(worktree, effects), source, commit);
    if (read.kind === 'problem') {
      return failedAfter(read.message, await removeWorktree(project, worktree, temporary, effects));
    }
    const planned = read.plan;
    if (planned.changes.length === 0) {
      projectReportLines(project.name, [], false).forEach(effects.out);
      const left = await removeWorktree(project, worktree, temporary, effects);
      return left === undefined ? { kind: 'same' } : { kind: 'failed', reason: left };
    }
    const switched = await effects.runStepCaptured({
      name: `git switch -c ${branch}`,
      cwd: worktree,
      argv: ['git', 'switch', '--quiet', '-c', branch],
    });
    if (switched.problem !== undefined) {
      return failedAfter(
        switched.problem,
        await removeWorktree(project, worktree, temporary, effects),
      );
    }
    branchMade = true;
    effects.out(`== ${project.name}`);
    const failure = await applySync(worktree, planned, commit, source, places, effects);
    if (failure !== undefined) {
      return {
        kind: 'failed',
        reason: `${failure}. The synced files stay uncommitted in the worktree ${worktree}, on the branch ${branch}. ${keptWorktreeNote(project)}`,
      };
    }
  } catch (error) {
    return {
      kind: 'failed',
      reason: `${errorMessage(error)}. The worktree ${worktree} stays as it is${branchMade ? `, on the branch ${branch}` : ''}. ${keptWorktreeNote(project)}`,
    };
  }
  const left = await removeWorktree(project, worktree, temporary, effects);
  if (left !== undefined) {
    return { kind: 'failed', reason: `Committed on the new branch ${branch}, but ${left}` };
  }
  effects.out(`  committed on the new branch ${branch}`);
  return { kind: 'changed' };
}

// What to know about a worktree that a failed sync keeps in the system's
// temporary folder.
function keptWorktreeNote(project: Project): string {
  return `Clearing the temporary folder loses its files; git worktree prune in ${project.folder} then removes the stale worktree entry.`;
}

// A failure, and when the worktree could not be removed after it, that too.
function failedAfter(reason: string, left: string | undefined): ProjectResultFailed {
  return { kind: 'failed', reason: left === undefined ? reason : `${reason}. Then ${left}` };
}

// Removes the worktree of a project and its temporary folder. Returns what
// went wrong, also when it threw, or undefined.
async function removeWorktree(
  project: Project,
  worktree: string,
  temporary: string,
  effects: SyncEffects,
): Promise<string | undefined> {
  try {
    const removed = await effects.runStepCaptured({
      name: 'git worktree remove',
      cwd: project.folder,
      argv: ['git', 'worktree', 'remove', '--force', worktree],
    });
    if (removed.problem !== undefined) {
      return `could not remove the worktree ${worktree}: ${removed.problem}`;
    }
    await effects.removeFolder(temporary);
    return undefined;
  } catch (error) {
    return `could not remove the worktree ${worktree}: ${errorMessage(error)}`;
  }
}

// Writes the planned changes in folder, brings the lockfile in line when the
// package changed, runs the project's verify, and commits the paths written.
// Returns what went wrong, or undefined.
async function applySync(
  folder: string,
  planned: ProjectPlan,
  commit: string,
  source: Source,
  places: SyncPlaces,
  effects: SyncEffects,
): Promise<string | undefined> {
  const { manifest } = source;
  await writeFiles(folder, planned.plan, effects);
  if (planned.writesMarker) {
    await effects.writeText(join(folder, MARKER_PATH), markerText(commit));
  }
  changeLines(planned.changes, false).forEach(effects.out);
  const toolsFolder = join(folder, dirname(manifest.package.path));
  // The worktree lacks the links to the libraries (Git ignores them), which
  // bun resolves before it installs. The synced package.json decides which.
  const packageText = await effects.readText(join(toolsFolder, 'package.json'));
  if (packageText === undefined) {
    return `${join(toolsFolder, 'package.json')} is missing`;
  }
  const linkProblem = await linkManifestLibraries(
    toolsFolder,
    packageText,
    places.ownerFolder,
    effects.link,
  );
  if (linkProblem !== undefined) {
    return `could not link the libraries: ${linkProblem}`;
  }
  if (planned.plan.packageChanged) {
    const install = await effects.runStep({
      name: 'bun install',
      cwd: toolsFolder,
      argv: [places.bun, 'install'],
    });
    if (install.problem !== undefined) {
      return `bun install failed: ${install.problem}`;
    }
  }
  const verify = await effects.runStep({
    name: "the project's bin/dev verify",
    cwd: folder,
    argv: [join(folder, 'bin/dev'), 'verify'],
  });
  if (verify.problem !== undefined) {
    return `verify failed: ${verify.problem}`;
  }
  return commitPaths(
    folder,
    touchedPaths(planned, manifest),
    commitMessage(commit, planned.changes),
    effects,
  );
}

// Makes the template's copy of the shared conventions equal to .meta's, and
// commits it on this repository's current branch. Returns the newest commit
// of the template then, which the markers record.
async function refreshTemplateShared(
  places: SyncPlaces,
  plan: FilesPlan,
  effects: SyncEffects,
): Promise<TemplateCommit> {
  const branch = await selfBranchProblem(places.repositoryFolder, effects);
  if (branch !== undefined) {
    return { kind: 'problem', message: branch };
  }
  effects.out(`== ${TEMPLATE_FOLDER}/${SHARED_CONVENTIONS}/, from .meta`);
  await writeFiles(places.repositoryFolder, plan, effects);
  changeLines(plan.changes, false).forEach(effects.out);
  const committed = await commitPaths(
    places.repositoryFolder,
    [...plan.writes.map(({ path }) => path), ...plan.removals],
    sharedCommitMessage(plan.changes),
    effects,
  );
  if (committed !== undefined) {
    return {
      kind: 'problem',
      message: `${committed}. The refreshed files stay uncommitted under ${TEMPLATE_FOLDER}/.`,
    };
  }
  effects.out('  committed on the current branch');
  return readTemplateCommit(places.repositoryFolder, 'sync', effects);
}

// Writes and removes the files of a plan in folder.
async function writeFiles(folder: string, plan: FilesPlan, effects: SyncEffects): Promise<void> {
  // Removals first, so that a file can take the place of a folder.
  for (const path of plan.removals) {
    await effects.removeFile(join(folder, path));
  }
  for (const { path, bytes, mode } of plan.writes) {
    await effects.writeFile(join(folder, path), bytes, mode);
  }
}

// Stages the paths and commits only them. Returns what went wrong, or
// undefined.
async function commitPaths(
  folder: string,
  paths: readonly string[],
  message: string,
  effects: SyncEffects,
): Promise<string | undefined> {
  const steps: readonly Step[] = [
    {
      name: 'git add',
      cwd: folder,
      argv: ['git', 'add', '--all', '--', ...paths],
    },
    {
      name: 'git commit',
      cwd: folder,
      argv: ['git', 'commit', '--quiet', '-m', message, '--', ...paths],
    },
  ];
  for (const step of steps) {
    const end = await effects.runStepCaptured(step);
    if (end.problem !== undefined) {
      return `${step.name} failed: ${end.problem}`;
    }
  }
  return undefined;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
