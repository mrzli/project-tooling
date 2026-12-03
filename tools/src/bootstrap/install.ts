// Copied from mrzli/project-tooling by its sync. Edit it there.
import { createHash } from 'node:crypto';
import { join } from 'node:path';

import { type LinkEffects, linkManifestLibraries } from './links';
import type { Step, StepEnd } from './steps';

// The install of the tools' own packages (tools/package.json), which bin/dev
// does before its commands, because a new checkout or worktree has none. The
// policy is pure: ensureToolPackages works through the effects it is given,
// and effects.ts has the real ones.

// The file that records what the installed packages came from, relative to
// the tools' folder. It is in node_modules, so that removing the packages
// removes it too.
const installStampFile = 'node_modules/.installed-from';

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
  const linkProblem = await linkManifestLibraries(toolsFolder, manifest, ownerFolder, effects);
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

// Bun's install of the packages from the lockfile. --frozen-lockfile keeps
// the lockfile as it is, so that the install gets only the reviewed versions,
// which the minimum release age of bunfig.toml admitted.
function installStep(toolsFolder: string, bun: string): Step {
  return { name: 'install', cwd: toolsFolder, argv: [bun, 'install', '--frozen-lockfile'] };
}
