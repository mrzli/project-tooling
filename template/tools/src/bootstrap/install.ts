// Copied from mrzli/project-tooling by its sync. Edit it there.
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';

import { isRecord } from './is-record';
import type { Step, StepEnd } from './steps';

// The install of the tools' own packages (tools/package.json), which bin/dev
// does before its commands, because a new checkout or worktree has none. The
// policy is pure: ensureToolPackages works through the effects it is given,
// and effects.ts has the real ones.

// The file that records what the installed packages came from, relative to
// the tools' folder. It is in node_modules, so that removing the packages
// removes it too.
const installStampFile = 'node_modules/.installed-from';

// The folder of links to the libraries, relative to the tools' folder, through
// which package.json links them, as link:.links/mrzli-jslib/<name>. It is a
// real folder that holds one symbolic link per linked library, each to the
// library's folder in the owner folder, and nothing else. It does not link the
// whole owner folder, because that holds the libraries, and a walk that follows
// symbolic links would then never end. It lies inside the tools, so that the
// same relative path works in the main checkout and in every worktree, however
// deep it sits. Git ignores it.
export const linksFolder = '.links/mrzli-jslib';

// The fields of a package.json that list dependencies.
const dependencyFields = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'peerDependencies',
] as const;

export const INSTALLED_KINDS = ['unchanged', 'installed', 'failed'] as const;
export type InstalledKind = (typeof INSTALLED_KINDS)[number];

export interface InstalledBase {
  readonly kind: InstalledKind;
}

// The packages were installed already.
export interface InstalledUnchanged extends InstalledBase {
  readonly kind: 'unchanged';
}

// ensureToolPackages installed them.
export interface InstalledInstalled extends InstalledBase {
  readonly kind: 'installed';
}

// It could not, for the reason in problem.
export interface InstalledFailed extends InstalledBase {
  readonly kind: 'failed';
  readonly problem: string;
}

// How ensureToolPackages ended.
export type Installed = InstalledUnchanged | InstalledInstalled | InstalledFailed;

// What linkLibraries uses of the outside world.
export interface LinkEffects {
  // Whether something is at the path, a link counting as itself.
  readonly pathExists: (path: string) => Promise<boolean>;
  // The target of the symbolic link at the path, or undefined when the path
  // is missing or is not a symbolic link.
  readonly readLink: (path: string) => Promise<string | undefined>;
  // Makes the path a symbolic link to the target, with the folders it needs,
  // replacing a symbolic link that is there.
  readonly replaceLink: (path: string, target: string) => Promise<void>;
  // The names of what a folder holds, or undefined when the path is missing
  // or is not a folder, a symbolic link to a folder counting as not a folder.
  readonly listFolder: (path: string) => Promise<readonly string[] | undefined>;
  // Removes the symbolic link at the path, never anything else.
  readonly removeLink: (path: string) => Promise<void>;
  // Removes an empty folder, never anything else.
  readonly removeEmptyFolder: (path: string) => Promise<void>;
}

// What ensureToolPackages uses of the outside world.
export interface InstallEffects extends LinkEffects {
  readonly err: (line: string) => void;
  // Reads a text file, or returns undefined when it is missing.
  readonly readText: (path: string) => Promise<string | undefined>;
  readonly writeText: (path: string, content: string) => Promise<void>;
  // Runs a step with its standard output on the standard error output, so
  // that the output of the command that follows stays clean.
  readonly runStepToStderr: (step: Step) => Promise<StepEnd>;
}

// Links the libraries and installs the tools' packages from the lockfile
// when they are missing or were installed from another lockfile, manifest or
// place, with bun, the path of the Bun that runs bin/dev. Says whether it
// installed them, or what went wrong.
export async function ensureToolPackages(
  toolsFolder: string,
  ownerFolder: string,
  bun: string,
  effects: InstallEffects,
): Promise<Installed> {
  const lockfile = await effects.readText(join(toolsFolder, 'bun.lock'));
  const manifest = await effects.readText(join(toolsFolder, 'package.json'));
  if (lockfile === undefined || manifest === undefined) {
    const missing = lockfile === undefined ? 'bun.lock' : 'package.json';
    return { kind: 'failed', problem: `${missing} is missing in ${toolsFolder}` };
  }
  const libraries = linkedLibraries(manifest);
  if (typeof libraries === 'string') {
    return { kind: 'failed', problem: `${join(toolsFolder, 'package.json')} ${libraries}` };
  }
  const notSetUp = await setUpProblem(ownerFolder, libraries, effects);
  if (notSetUp !== undefined) {
    return { kind: 'failed', problem: notSetUp };
  }
  const linkProblem = await linkLibraries(toolsFolder, libraries, ownerFolder, effects);
  if (linkProblem !== undefined) {
    return { kind: 'failed', problem: linkProblem };
  }
  const wanted = installStamp(toolsFolder, lockfile, manifest);
  const stampPath = join(toolsFolder, installStampFile);
  if ((await effects.readText(stampPath)) === wanted) {
    return { kind: 'unchanged' };
  }
  effects.err("Installing the tools' packages from bun.lock.");
  const end = await effects.runStepToStderr(installStep(toolsFolder, bun));
  if (end.problem !== undefined) {
    return { kind: 'failed', problem: `could not install the tools' packages: ${end.problem}` };
  }
  await effects.writeText(stampPath, wanted);
  return { kind: 'installed' };
}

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
  const prefix = `link:${linksFolder}/`;
  return dependencyFields.flatMap((field) => {
    const dependencies = parsed[field];
    return isRecord(dependencies)
      ? Object.values(dependencies)
          .filter((spec): spec is string => typeof spec === 'string' && spec.startsWith(prefix))
          .map((spec) => spec.slice(prefix.length))
      : [];
  });
}

// What an install came from: a hash of the tools' folder, the lockfile and
// the manifest. Bun links a library by the relative path of its real folder,
// which differs in every checkout, so packages copied from another checkout
// must install again, which only relinks them.
export function installStamp(toolsFolder: string, lockfile: string, manifest: string): string {
  return createHash('sha256')
    .update(toolsFolder)
    .update('\0')
    .update(lockfile)
    .update('\0')
    .update(manifest)
    .digest('hex');
}

// Why a linked library that is in the owner folder is not set up, or
// undefined when all are. The tools read a library's source, which imports the
// library's own dependencies, so a library needs its packages installed. A
// library that is missing, or has no valid name, is left for linkLibraries to
// report.
async function setUpProblem(
  ownerFolder: string,
  libraries: readonly string[],
  effects: LinkEffects,
): Promise<string | undefined> {
  for (const library of libraries) {
    if (!isLibraryName(library)) {
      continue;
    }
    const libraryFolder = join(ownerFolder, library);
    if (
      (await effects.pathExists(libraryFolder)) &&
      !(await effects.pathExists(join(libraryFolder, 'node_modules')))
    ) {
      return `the library ${library} in ${libraryFolder} is not set up (it has no node_modules): set it up with ${join(ownerFolder, '.meta/bin/dev')} libs setup --only ${library}`;
    }
  }
  return undefined;
}

// Whether a name from a manifest is one folder in the owner folder.
function isLibraryName(name: string): boolean {
  return name !== '' && name !== '.' && name !== '..' && !name.includes('/');
}

// Makes linksFolder in the tools' folder a real folder that holds one symbolic
// link to each of the libraries, each to the library's folder in the owner
// folder, and nothing else, after checking that the owner folder and each
// library are there. An old link at linksFolder, such as one to the whole
// owner folder, is replaced by the folder. A missing or wrong link in the
// folder is made right, and a link to a library that is no longer linked is
// removed. A package that links no library gets no folder. It changes nothing, and returns the
// problem, when the path is neither a folder nor a symbolic link or the folder
// holds anything other than symbolic links.
export async function linkLibraries(
  toolsFolder: string,
  libraries: readonly string[],
  ownerFolder: string,
  effects: LinkEffects,
): Promise<string | undefined> {
  if (!(await effects.pathExists(ownerFolder))) {
    return `the folder of the mrzli-jslib libraries, ${ownerFolder}, is missing`;
  }
  const wanted = [...new Set(libraries)].toSorted();
  for (const library of wanted) {
    if (!isLibraryName(library)) {
      return `package.json links "${library}", which is not the folder of a library`;
    }
    if (!(await effects.pathExists(join(ownerFolder, library)))) {
      return `the library ${library} is missing in ${ownerFolder}`;
    }
  }
  const folderPath = join(toolsFolder, linksFolder);
  const oldLink = await effects.readLink(folderPath);
  const entries = oldLink === undefined ? await effects.listFolder(folderPath) : undefined;
  if (oldLink === undefined && entries === undefined && (await effects.pathExists(folderPath))) {
    return `${folderPath} is neither a symbolic link nor a folder; remove it, so that it can hold the links to the libraries`;
  }
  const present = new Map<string, string>();
  for (const entry of entries ?? []) {
    const target = await effects.readLink(join(folderPath, entry));
    if (target === undefined) {
      return `${join(folderPath, entry)} is not a symbolic link; the folder ${folderPath} may hold only the links to the libraries, so move it away`;
    }
    present.set(entry, target);
  }
  if (oldLink !== undefined) {
    await effects.removeLink(folderPath);
  }
  for (const entry of present.keys()) {
    if (!wanted.includes(entry)) {
      await effects.removeLink(join(folderPath, entry));
    }
  }
  for (const library of wanted) {
    const target = join(ownerFolder, library);
    if (present.get(library) !== target) {
      await effects.replaceLink(join(folderPath, library), target);
    }
  }
  if (wanted.length === 0) {
    if (entries !== undefined) {
      await effects.removeEmptyFolder(folderPath);
    }
    const linksParent = dirname(folderPath);
    if ((await effects.listFolder(linksParent))?.length === 0) {
      await effects.removeEmptyFolder(linksParent);
    }
  }
  return undefined;
}

// Bun's install of the packages from the lockfile. --frozen-lockfile keeps
// the lockfile as it is, so that the install gets only the reviewed versions,
// which the minimum release age of bunfig.toml admitted.
function installStep(toolsFolder: string, bun: string): Step {
  return { name: 'install', cwd: toolsFolder, argv: [bun, 'install', '--frozen-lockfile'] };
}
