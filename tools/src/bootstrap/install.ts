// Copied from mrzli/project-tooling by its sync. Edit it there.
import { createHash } from 'node:crypto';
import { join } from 'node:path';

import type { Step, StepEnd } from './steps';

// The install of the tools' own packages (tools/package.json), which bin/dev
// does before its commands, because a new checkout or worktree has none. The
// policy is pure: ensureToolPackages works through the effects it is given,
// and effects.ts has the real ones.

// The file that records what the installed packages came from, relative to
// the tools' folder. It is in node_modules, so that removing the packages
// removes it too.
const installStampFile = 'node_modules/.installed-from';

// The link to the owner folder, relative to the tools' folder, through which
// package.json links the libraries, as link:.links/mrzli-jslib/<name>. It lies
// inside the tools, so that the same relative path works in the main checkout
// and in every worktree, however deep it sits. Git ignores it.
const ownerLinkFile = '.links/mrzli-jslib';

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

// What ensureToolPackages uses of the outside world.
export interface InstallEffects {
  readonly err: (line: string) => void;
  // Reads a text file, or returns undefined when it is missing.
  readonly readText: (path: string) => Promise<string | undefined>;
  readonly writeText: (path: string, content: string) => Promise<void>;
  // Whether something is at the path, a link counting as itself.
  readonly pathExists: (path: string) => Promise<boolean>;
  // The target of the symbolic link at the path, or undefined when the path
  // is missing or is not a symbolic link.
  readonly readLink: (path: string) => Promise<string | undefined>;
  // Makes the path a symbolic link to the target, with the folders it needs,
  // replacing a symbolic link that is there.
  readonly replaceLink: (path: string, target: string) => Promise<void>;
  // Runs a step with its standard output on the standard error output, so
  // that the output of the command that follows stays clean.
  readonly runStepToStderr: (step: Step) => Promise<StepEnd>;
}

// Links the owner folder and installs the tools' packages from the lockfile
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
  const linkProblem = await ensureOwnerLink(toolsFolder, ownerFolder, libraries, effects);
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

// The names of the libraries that the manifest links through the owner link,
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
  const prefix = `link:${ownerLinkFile}/`;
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

// Makes the owner link point at the owner folder, after checking that the
// folder is there and that each linked library is there and set up. A
// missing, wrong or dangling link is replaced; anything else at its path is
// left and reported.
async function ensureOwnerLink(
  toolsFolder: string,
  ownerFolder: string,
  libraries: readonly string[],
  effects: InstallEffects,
): Promise<string | undefined> {
  if (!(await effects.pathExists(ownerFolder))) {
    return `the folder of the mrzli-jslib libraries, ${ownerFolder}, is missing`;
  }
  for (const library of libraries) {
    const libraryFolder = join(ownerFolder, library);
    if (!(await effects.pathExists(libraryFolder))) {
      return `the library ${library} is missing in ${ownerFolder}`;
    }
    // The tools read a library's source, which imports the library's own
    // dependencies, so the library needs its packages installed.
    if (!(await effects.pathExists(join(libraryFolder, 'node_modules')))) {
      return `the library ${library} in ${libraryFolder} is not set up (it has no node_modules): set it up with ${join(ownerFolder, '.meta/bin/dev')} libs setup --only ${library}`;
    }
  }
  const linkPath = join(toolsFolder, ownerLinkFile);
  const target = await effects.readLink(linkPath);
  if (target === ownerFolder) {
    return undefined;
  }
  if (target === undefined && (await effects.pathExists(linkPath))) {
    return `${linkPath} is not a symbolic link; remove it, so that it can link ${ownerFolder}`;
  }
  await effects.replaceLink(linkPath, ownerFolder);
  return undefined;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Bun's install of the packages from the lockfile. --frozen-lockfile keeps
// the lockfile as it is, so that the install gets only the reviewed versions,
// which the minimum release age of bunfig.toml admitted.
function installStep(toolsFolder: string, bun: string): Step {
  return { name: 'install', cwd: toolsFolder, argv: [bun, 'install', '--frozen-lockfile'] };
}
