// Copied from mrzli/project-tooling by its sync. Edit it there.
import { basename, dirname, join } from 'node:path';

import { isRecord } from './is-record';
import { ensureNever } from './never';

// The links to the libraries that a package.json links. The policy is pure:
// planLinks takes what linkLibraries saw and returns what to do, and
// linkLibraries gathers what it saw and does it through the effects it is
// given, and effects.ts has the real ones.

// The folder of links to the libraries, relative to the tools' folder, through
// which package.json links them, as link:.links/mrzli-jslib/<name>. It is a
// real folder that holds one symbolic link per linked library, each to the
// library's folder in the owner folder, and nothing else. It does not link the
// whole owner folder, because that holds the libraries, and a walk that follows
// symbolic links would then never end. It lies inside the tools, so that the
// same relative path works in the main checkout and in every worktree, however
// deep it sits. Git ignores it.
export const linksFolder = '.links/mrzli-jslib';

// The start of the link form in package.json, which is followed by a library's
// name: link:<linksFolder>/<name>.
const linkPrefix = `link:${linksFolder}/`;

// The link form in package.json for a library, as link:.links/mrzli-jslib/<name>.
export function libraryLink(name: string): string {
  return `${linkPrefix}${name}`;
}

// The fields of a package.json that list dependencies.
const dependencyFields = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'peerDependencies',
] as const;

// What linkLibraries uses of the outside world.
export interface LinkEffects {
  // Whether something is at the path, a link counting as itself.
  readonly pathExists: (path: string) => Promise<boolean>;
  // The target of the symbolic link at the path, or undefined when the path
  // is missing or is not a symbolic link.
  readonly readLink: (path: string) => Promise<string | undefined>;
  // Makes the path a symbolic link to the target, with the folders it needs,
  // replacing a symbolic link that is there, its target missing or not.
  // Throws for anything else at the path, such as a file or a folder, and
  // leaves it as it is.
  readonly replaceLink: (path: string, target: string) => Promise<void>;
  // The names of what a folder holds, or undefined when the path is missing
  // or is not a folder, a symbolic link to a folder counting as not a folder.
  readonly listFolder: (path: string) => Promise<readonly string[] | undefined>;
  // Removes the symbolic link at the path, never anything else.
  readonly removeLink: (path: string) => Promise<void>;
  // Removes an empty folder, never anything else.
  readonly removeEmptyFolder: (path: string) => Promise<void>;
}

// What is at the path of the folder of links.
export const FOLDER_SEEN_KINDS = ['missing', 'old-link', 'folder', 'other'] as const;
export type FolderSeenKind = (typeof FOLDER_SEEN_KINDS)[number];

export interface FolderSeenBase {
  readonly kind: FolderSeenKind;
}

// Nothing.
export interface FolderSeenMissing extends FolderSeenBase {
  readonly kind: 'missing';
}

// A symbolic link, such as the old one to the whole owner folder.
export interface FolderSeenOldLink extends FolderSeenBase {
  readonly kind: 'old-link';
}

// What one entry of the folder is.
export interface EntrySeen {
  readonly name: string;
  // The target when the entry is a symbolic link, or undefined when it is
  // anything else.
  readonly target: string | undefined;
}

// A real folder, with what it holds.
export interface FolderSeenFolder extends FolderSeenBase {
  readonly kind: 'folder';
  readonly entries: readonly EntrySeen[];
}

// A file, or anything else that is neither a folder nor a symbolic link.
export interface FolderSeenOther extends FolderSeenBase {
  readonly kind: 'other';
}

export type FolderSeen = FolderSeenMissing | FolderSeenOldLink | FolderSeenFolder | FolderSeenOther;

// How far a library in the owner folder is there: its folder is missing, is
// there without its packages installed (a node_modules folder), or has them.
export const LIBRARY_STATES = ['missing', 'not-set-up', 'ready'] as const;
export type LibraryState = (typeof LIBRARY_STATES)[number];

// What is in the owner folder for a library, by the library's name.
export interface LibrarySeen {
  readonly name: string;
  readonly state: LibraryState;
}

// What linkLibraries saw of the outside world.
export interface LinksSeen {
  readonly ownerExists: boolean;
  // What is there for each library to link, where the plan needs it. A
  // library missing from the list is taken as not being there.
  readonly libraries: readonly LibrarySeen[];
  readonly folder: FolderSeen;
  // The names of what the parent of the folder of links holds, or undefined
  // when it is missing or is not a folder.
  readonly parentEntries: readonly string[] | undefined;
}

export const LINK_ACTION_KINDS = ['remove-link', 'set-link', 'remove-folder'] as const;
export type LinkActionKind = (typeof LINK_ACTION_KINDS)[number];

export interface LinkActionBase {
  readonly kind: LinkActionKind;
  readonly path: string;
}

// Remove the symbolic link at path.
export interface LinkActionRemoveLink extends LinkActionBase {
  readonly kind: 'remove-link';
}

// Make path a symbolic link to target, replacing a link that is there.
export interface LinkActionSetLink extends LinkActionBase {
  readonly kind: 'set-link';
  readonly target: string;
}

// Remove the empty folder at path.
export interface LinkActionRemoveFolder extends LinkActionBase {
  readonly kind: 'remove-folder';
}

export type LinkAction = LinkActionRemoveLink | LinkActionSetLink | LinkActionRemoveFolder;

export const LINK_PLAN_KINDS = ['problem', 'actions'] as const;
export type LinkPlanKind = (typeof LINK_PLAN_KINDS)[number];

export interface LinkPlanBase {
  readonly kind: LinkPlanKind;
}

// Nothing can be done, for the reason in problem.
export interface LinkPlanProblem extends LinkPlanBase {
  readonly kind: 'problem';
  readonly problem: string;
}

// What to do, in order, which may be nothing.
export interface LinkPlanActions extends LinkPlanBase {
  readonly kind: 'actions';
  readonly actions: readonly LinkAction[];
}

export type LinkPlan = LinkPlanProblem | LinkPlanActions;

export const LINK_RESULT_KINDS = ['problem', 'linked'] as const;
export type LinkResultKind = (typeof LINK_RESULT_KINDS)[number];

export interface LinkResultBase {
  readonly kind: LinkResultKind;
}

// Nothing was changed, for the reason in problem.
export interface LinkResultProblem extends LinkResultBase {
  readonly kind: 'problem';
  readonly problem: string;
}

// The links are as package.json wants them, after the actions, which were
// done in order and may be none.
export interface LinkResultLinked extends LinkResultBase {
  readonly kind: 'linked';
  readonly actions: readonly LinkAction[];
}

// How linkLibraries and linkManifestLibraries ended.
export type LinkResult = LinkResultProblem | LinkResultLinked;

// The names of the libraries that the manifest links through the folder of links,
// or why it cannot be read.
export function linkedLibraries(manifest: string): readonly string[] | string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(manifest);
  } catch {
    return 'is not valid JSON';
  }
  if (!isRecord(parsed)) {
    return 'is not an object';
  }
  return dependencyFields.flatMap((field) => {
    const dependencies = parsed[field];
    return isRecord(dependencies)
      ? Object.values(dependencies)
          .filter((spec): spec is string => typeof spec === 'string' && spec.startsWith(linkPrefix))
          .map((spec) => spec.slice(linkPrefix.length))
      : [];
  });
}

// The libraries once each, in order.
function wantedLibraries(libraries: readonly string[]): string[] {
  return [...new Set(libraries)].toSorted();
}

// Whether a name from a manifest is one folder in the owner folder.
function isLibraryName(name: string): boolean {
  return name !== '' && name !== '.' && name !== '..' && !name.includes('/');
}

// What to do to make linksFolder in the tools' folder a real folder that holds
// one symbolic link to each of the libraries, each to the library's folder in
// the owner folder, and nothing else, given what was seen. When a library is
// linked, the owner folder and each library must be there, and each library
// must be set up: the tools read a library's source, which imports the
// library's own dependencies, so a library needs its packages installed. An old
// link at linksFolder, such as one to the whole owner folder, is replaced by
// the folder. A missing or wrong link in the folder is made right, and a link
// to a library that is no longer linked is removed. A package that links no
// library needs no owner folder and gets no folder, and what it had is
// removed, with the folder above it when that ends up empty. The plan is a
// problem, with no action, when the path is neither a folder nor a symbolic
// link or the folder holds anything other than symbolic links.
export function planLinks(
  toolsFolder: string,
  libraries: readonly string[],
  ownerFolder: string,
  seen: LinksSeen,
): LinkPlan {
  const wanted = wantedLibraries(libraries);
  const folderPath = join(toolsFolder, linksFolder);
  const problem =
    libraryProblem(wanted, ownerFolder, seen) ?? folderProblem(folderPath, seen.folder);
  if (problem !== undefined) {
    return { kind: 'problem', problem };
  }
  const present = new Map<string, string | undefined>(
    seen.folder.kind === 'folder'
      ? seen.folder.entries.map((entry) => [entry.name, entry.target])
      : [],
  );
  const actions: LinkAction[] = [];
  if (seen.folder.kind === 'old-link') {
    actions.push({ kind: 'remove-link', path: folderPath });
  }
  for (const name of present.keys()) {
    if (!wanted.includes(name)) {
      actions.push({ kind: 'remove-link', path: join(folderPath, name) });
    }
  }
  for (const library of wanted) {
    const target = join(ownerFolder, library);
    if (present.get(library) !== target) {
      actions.push({ kind: 'set-link', path: join(folderPath, library), target });
    }
  }
  if (wanted.length === 0) {
    if (seen.folder.kind === 'folder') {
      actions.push({ kind: 'remove-folder', path: folderPath });
    }
    const linksParent = dirname(folderPath);
    const left = seen.parentEntries?.filter((name) => name !== basename(folderPath));
    if (left?.length === 0) {
      actions.push({ kind: 'remove-folder', path: linksParent });
    }
  }
  return { kind: 'actions', actions };
}

// Why the libraries cannot be linked, or undefined when they can.
function libraryProblem(
  wanted: readonly string[],
  ownerFolder: string,
  seen: LinksSeen,
): string | undefined {
  if (wanted.length === 0) {
    return undefined;
  }
  if (!seen.ownerExists) {
    return `the folder of the mrzli-jslib libraries, ${ownerFolder}, is missing`;
  }
  for (const library of wanted) {
    if (!isLibraryName(library)) {
      return `package.json links "${library}", which is not the folder of a library`;
    }
    const found = seen.libraries.find(({ name }) => name === library);
    if (found === undefined || found.state === 'missing') {
      return `the library ${library} is missing in ${ownerFolder}`;
    }
    if (found.state === 'not-set-up') {
      const libraryFolder = join(ownerFolder, library);
      return `the library ${library} in ${libraryFolder} is not set up (it has no node_modules): set it up with ${join(ownerFolder, '.meta/bin/dev')} libs setup --only ${library}`;
    }
  }
  return undefined;
}

// Why the folder of links cannot be made right, or undefined when it can.
function folderProblem(folderPath: string, folder: FolderSeen): string | undefined {
  if (folder.kind === 'other') {
    return `${folderPath} is neither a symbolic link nor a folder; remove it, so that it can hold the links to the libraries`;
  }
  if (folder.kind === 'folder') {
    const stray = folder.entries.find(({ target }) => target === undefined);
    if (stray !== undefined) {
      return `${join(folderPath, stray.name)} is not a symbolic link; the folder ${folderPath} may hold only the links to the libraries, so move it away`;
    }
  }
  return undefined;
}

// Links the libraries as planLinks says, after seeing what is there through
// the effects, and returns the actions it did, or the problem when the plan is
// one. It changes nothing then.
export async function linkLibraries(
  toolsFolder: string,
  libraries: readonly string[],
  ownerFolder: string,
  effects: LinkEffects,
): Promise<LinkResult> {
  const seen = await seeLinks(toolsFolder, libraries, ownerFolder, effects);
  const plan = planLinks(toolsFolder, libraries, ownerFolder, seen);
  if (plan.kind === 'problem') {
    return { kind: 'problem', problem: plan.problem };
  }
  for (const action of plan.actions) {
    await applyAction(action, effects);
  }
  return { kind: 'linked', actions: plan.actions };
}

// Reads a package.json's text, finds the libraries it links and links them, as
// linkLibraries does, and returns what linkLibraries returns.
export async function linkManifestLibraries(
  toolsFolder: string,
  manifest: string,
  ownerFolder: string,
  effects: LinkEffects,
): Promise<LinkResult> {
  const libraries = linkedLibraries(manifest);
  return typeof libraries === 'string'
    ? { kind: 'problem', problem: `${join(toolsFolder, 'package.json')} ${libraries}` }
    : linkLibraries(toolsFolder, libraries, ownerFolder, effects);
}

async function seeLinks(
  toolsFolder: string,
  libraries: readonly string[],
  ownerFolder: string,
  effects: LinkEffects,
): Promise<LinksSeen> {
  const folderPath = join(toolsFolder, linksFolder);
  const seenLibraries: LibrarySeen[] = [];
  for (const name of wantedLibraries(libraries)) {
    const libraryFolder = join(ownerFolder, name);
    seenLibraries.push({ name, state: await seeLibrary(libraryFolder, effects) });
  }
  return {
    ownerExists: await effects.pathExists(ownerFolder),
    libraries: seenLibraries,
    folder: await seeFolder(folderPath, effects),
    parentEntries: await effects.listFolder(dirname(folderPath)),
  };
}

async function seeLibrary(folder: string, effects: LinkEffects): Promise<LibraryState> {
  if (!(await effects.pathExists(folder))) {
    return 'missing';
  }
  return (await effects.pathExists(join(folder, 'node_modules'))) ? 'ready' : 'not-set-up';
}

async function seeFolder(path: string, effects: LinkEffects): Promise<FolderSeen> {
  if ((await effects.readLink(path)) !== undefined) {
    return { kind: 'old-link' };
  }
  const names = await effects.listFolder(path);
  if (names === undefined) {
    return (await effects.pathExists(path)) ? { kind: 'other' } : { kind: 'missing' };
  }
  const entries: EntrySeen[] = [];
  for (const name of names) {
    entries.push({ name, target: await effects.readLink(join(path, name)) });
  }
  return { kind: 'folder', entries };
}

async function applyAction(action: LinkAction, effects: LinkEffects): Promise<void> {
  switch (action.kind) {
    case 'remove-link': {
      return effects.removeLink(action.path);
    }
    case 'set-link': {
      return effects.replaceLink(action.path, action.target);
    }
    case 'remove-folder': {
      return effects.removeEmptyFolder(action.path);
    }
    default: {
      return ensureNever(action);
    }
  }
}
