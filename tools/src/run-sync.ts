import { dirname, join, resolve } from 'node:path';

import type { ProgramEnd, Step } from './bootstrap';
import type { PathKind } from './effects';
import { loadManifest, type Manifest, TEMPLATE_FOLDER } from './manifest';
import {
  manifestCoverage,
  type OwnedChange,
  type OwnedPlan,
  planOwnedCopies,
} from './owned-copies';
import { type ProjectFilesEffects, readProjectFiles, type TemplateFile } from './project-files';
import {
  branchName,
  changeLines,
  commitMessage,
  failureLines,
  markerChanges,
  parseArcProjects,
  type Project,
  type ProjectFailure,
  projectReportLines,
  projectsOf,
  selectProjects,
  summaryLine,
  type SyncArgs,
  unknownProjectMessage,
} from './sync';
import {
  changesProblem,
  MARKER_PATH,
  markerProblem,
  markerText,
  readTemplateCommit,
  type TemplateCommitEffects,
} from './template-commit';

// bin/dev sync: makes the files that the template owns in each project equal
// to the template's, as .meta's libs sync does for libraries, and gives each
// project its own branch, its verify and a commit. This repository is a
// project too: it is synced on its current branch. With --check it writes
// nothing and runs nothing but Git's reading steps.

// The folder of the owned conventions that .meta, not the template, is the
// source of, relative to a project and to the template.
export const SHARED_CONVENTIONS = 'tools/docs/conventions/shared';

// The same folder in .meta, relative to the owner folder.
const metaSharedConventions = '.meta/templates/library/docs/conventions/shared';

// What sync uses of the outside world.
export interface SyncEffects extends ProjectFilesEffects, TemplateCommitEffects {
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
  readonly readText: (path: string) => Promise<string | undefined>;
  // Reads a file's bytes, or returns undefined when it is missing.
  readonly readBytes: (path: string) => Promise<Uint8Array | undefined>;
  // Writes a file with its permission bits, with the folders it needs.
  readonly writeFile: (path: string, bytes: Uint8Array, mode: number) => Promise<void>;
  // Writes a file, with the folders it needs.
  readonly writeText: (path: string, content: string) => Promise<void>;
  // Removes a file.
  readonly removeFile: (path: string) => Promise<void>;
  // What is at a path, following links.
  readonly pathKind: (path: string) => Promise<PathKind>;
  // Runs a step with its output on the terminal.
  readonly runStep: (step: Step) => Promise<ProgramEnd>;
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

// Syncs the projects that args names, or all that arc finds, and returns the
// exit code: 1 when any failed, or for a check, when any differs. A failure
// does not stop the rest. Nothing is written before the template and the
// projects are known.
export async function runSync(
  places: SyncPlaces,
  args: SyncArgs,
  effects: SyncEffects,
): Promise<number> {
  const read = await loadManifest(places.repositoryFolder, effects.readText);
  if (read.kind === 'problem') {
    effects.err(read.message);
    return 1;
  }
  const found = await findProjects(places, args, effects);
  if (found.kind === 'problem') {
    effects.err(found.message);
    return found.exitCode;
  }
  const sourceRead = await readSource(places, read.manifest, effects);
  if (sourceRead.kind === 'problems') {
    sourceRead.problems.forEach(effects.err);
    return 1;
  }
  let commit: string | undefined;
  if (!args.check) {
    const templateCommit = await readTemplateCommit(places.repositoryFolder, 'sync', effects);
    if (templateCommit.kind === 'problem') {
      effects.err(templateCommit.message);
      return 1;
    }
    ({ commit } = templateCommit);
  }
  const failures: ProjectFailure[] = [];
  let changed = 0;
  for (const project of found.projects) {
    let result: ProjectResult;
    try {
      result = await syncProject(project, sourceRead.source, commit, places, effects);
    } catch (error) {
      result = { kind: 'failed', reason: error instanceof Error ? error.message : String(error) };
    }
    if (result.kind === 'failed') {
      failures.push({ name: project.name, reason: result.reason });
    } else if (result.kind === 'changed') {
      changed += 1;
    }
  }
  if (failures.length > 0) {
    failureLines(found.projects.length, failures).forEach(effects.err);
    return 1;
  }
  effects.out(summaryLine(found.projects.length, changed, args.check));
  return args.check && changed > 0 ? 1 : 0;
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
// finds with the marker file, limited by args.only.
export async function findProjects(
  places: SyncPlaces,
  args: SyncArgs,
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
    args.paths.length > 0
      ? await explicitFolders(places, args.paths, effects)
      : await arcFolders(places, effects);
  if (folders.kind === 'problem') {
    return problem(folders.message);
  }
  const projects = projectsOf(folders.folders, places.repositoryFolder, mainCheckout);
  const unknown = unknownProjectMessage(args.only, projects);
  if (unknown !== undefined) {
    return { kind: 'problem', message: unknown, exitCode: usageExitCode };
  }
  const selected = selectProjects(projects, args.only);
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
// shared conventions from .meta instead, and its package.json. A problem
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
  const planned = await readProjectFiles(templateFolder, manifest, 'project', effects);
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
  for (const { path, bytes, mode } of planned.files) {
    if (!starting.has(path) && !path.startsWith(`${SHARED_CONVENTIONS}/`)) {
      owned.set(path, { bytes, mode });
    }
  }
  for (const [path, file] of shared) {
    owned.set(join(SHARED_CONVENTIONS, path), file);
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

// The project's files among the owned files and below the owned folders.
async function readProjectOwned(
  folder: string,
  manifest: Manifest,
  effects: SyncEffects,
): Promise<ReadonlyMap<string, Uint8Array>> {
  const paths = [...manifest.files];
  for (const owned of manifest.folders) {
    paths.push(...(await effects.listFiles(join(folder, owned))).map((file) => join(owned, file)));
  }
  const files = new Map<string, Uint8Array>();
  for (const path of paths) {
    const bytes = await effects.readBytes(join(folder, path));
    if (bytes !== undefined) {
      files.set(path, bytes);
    }
  }
  return files;
}

// The paths that a sync of the project writes, removes and stages, relative
// to the project: the plan's, the marker and the lockfile when the package
// changes.
function touchedPaths(plan: OwnedPlan, manifest: Manifest, writesMarker: boolean): string[] {
  return [
    ...plan.writes.map(({ path }) => path),
    ...plan.removals,
    ...(writesMarker ? [MARKER_PATH] : []),
    ...(plan.packageChanged ? [lockfilePath(manifest)] : []),
  ];
}

// The lockfile next to the package.json, which bun install updates.
function lockfilePath(manifest: Manifest): string {
  return join(dirname(manifest.package.path), 'bun.lock');
}

// Syncs one project: plans it, and unless this is a check, makes its branch
// (not for this repository), writes the files, brings the lockfile in line,
// runs its verify and commits. A failure after the writes leaves the files
// where they are, on the new branch, for the person to fix.
async function syncProject(
  project: Project,
  source: Source,
  commit: string | undefined,
  places: SyncPlaces,
  effects: SyncEffects,
): Promise<ProjectResult> {
  const { manifest } = source;
  const check = commit === undefined;
  const planned = planOwnedCopies({
    manifest,
    owned: source.owned,
    templatePackage: source.templatePackage,
    projectFiles: await readProjectOwned(project.folder, manifest, effects),
    projectPackage: await effects.readText(join(project.folder, manifest.package.path)),
    packageMode: source.packageMode,
  });
  if (planned.kind === 'problems') {
    return { kind: 'failed', reason: planned.problems.join(' ') };
  }
  const { plan } = planned;
  const marker = markerProblem(await effects.readText(join(project.folder, MARKER_PATH)), commit);
  const changes: readonly OwnedChange[] = [...plan.changes, ...markerChanges(marker, commit)];
  if (check || changes.length === 0) {
    projectReportLines(project.name, changes, check).forEach(effects.out);
    return changes.length === 0 ? { kind: 'same' } : { kind: 'changed' };
  }
  const touched = touchedPaths(plan, manifest, marker !== undefined);
  const dirty = await dirtyProblem(project, touched, effects);
  if (dirty !== undefined) {
    return { kind: 'failed', reason: dirty };
  }
  const branch = project.self ? undefined : branchName(commit);
  if (branch !== undefined) {
    const made = await effects.runStepCaptured({
      name: `git switch -c ${branch}`,
      cwd: project.folder,
      argv: ['git', 'switch', '-c', branch],
    });
    if (made.problem !== undefined) {
      return { kind: 'failed', reason: made.problem };
    }
  }
  const where = branch === undefined ? '' : ` on the new branch ${branch}`;
  effects.out(`== ${project.name}`);
  await writeChanges(project, plan, marker !== undefined, commit, effects);
  changeLines(changes, false).forEach(effects.out);
  if (plan.packageChanged) {
    const install = await effects.runStep({
      name: 'bun install',
      cwd: join(project.folder, dirname(manifest.package.path)),
      argv: [places.bun, 'install'],
    });
    if (install.problem !== undefined) {
      return { kind: 'failed', reason: `bun install failed${where}: ${install.problem}` };
    }
  }
  const verify = await effects.runStep({
    name: "the project's bin/dev verify",
    cwd: project.folder,
    argv: [join(project.folder, 'bin/dev'), 'verify'],
  });
  if (verify.problem !== undefined) {
    return {
      kind: 'failed',
      reason: `verify failed${where}: ${verify.problem}. The synced files stay uncommitted${branch === undefined ? '' : ' on that branch'}.`,
    };
  }
  const committed = await commitTouched(project, touched, commitMessage(commit, changes), effects);
  if (committed !== undefined) {
    return { kind: 'failed', reason: `${committed}${where}` };
  }
  effects.out(`  committed${where}`);
  return { kind: 'changed' };
}

// The problem with uncommitted changes that sync would mix with its own, or
// undefined when there are none. A project is wholly clean, so that its
// branch holds only the sync. This repository is synced on its current branch
// with its own work in progress, so only the paths that sync touches must be
// clean.
async function dirtyProblem(
  project: Project,
  touched: readonly string[],
  effects: SyncEffects,
): Promise<string | undefined> {
  const status = await effects.runStepCaptured({
    name: 'git status',
    cwd: project.folder,
    argv: [
      'git',
      'status',
      '--porcelain',
      '--untracked-files=all',
      ...(project.self ? ['--', ...touched] : []),
    ],
  });
  if (status.problem !== undefined) {
    return status.problem;
  }
  return changesProblem(
    status.stdout,
    project.self
      ? 'It has uncommitted changes in the paths that sync writes'
      : 'It has uncommitted changes',
  );
}

// Writes the changes.
async function writeChanges(
  project: Project,
  plan: OwnedPlan,
  writesMarker: boolean,
  commit: string,
  effects: SyncEffects,
): Promise<void> {
  // Removals first, so that a file can take the place of a folder.
  for (const path of plan.removals) {
    await effects.removeFile(join(project.folder, path));
  }
  for (const { path, bytes, mode } of plan.writes) {
    await effects.writeFile(join(project.folder, path), bytes, mode);
  }
  if (writesMarker) {
    await effects.writeText(join(project.folder, MARKER_PATH), markerText(commit));
  }
}

// Stages the paths and commits only them. Returns what went wrong, or
// undefined.
async function commitTouched(
  project: Project,
  touched: readonly string[],
  message: string,
  effects: SyncEffects,
): Promise<string | undefined> {
  const steps: readonly Step[] = [
    {
      name: 'git add',
      cwd: project.folder,
      argv: ['git', 'add', '--all', '--', ...touched],
    },
    {
      name: 'git commit',
      cwd: project.folder,
      argv: ['git', 'commit', '--quiet', '-m', message, '--', ...touched],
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
