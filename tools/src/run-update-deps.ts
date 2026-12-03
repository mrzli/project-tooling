import { dirname, join } from 'node:path';

import { linkManifestLibraries, type Step } from './bootstrap';
import { loadManifest, TEMPLATE_FOLDER } from './manifest';
import {
  prepareSync,
  selfSyncProblem,
  sourcePackage,
  type SyncEffects,
  syncProjects,
  type SyncPlaces,
} from './run-sync';
import type { ProjectQuery } from './sync';
import {
  depsCommitMessage,
  depsReportLines,
  depsSummaryLine,
  fillName,
  type PinChange,
  packageName,
  pinChanges,
  readPins,
  type Resolved,
  resolutionManifest,
  type Unfilled,
  unfillName,
  type UpdateDepsArgs,
  type Versions,
  withPins,
} from './update-deps';

// bin/dev update-deps: moves the template's pinned dev dependencies to the
// newest versions that the template's bunfig.toml allows, as .meta's libs
// update-deps does, regenerates the template's lockfile, commits both on the
// current branch, and then syncs the projects, this repository always among
// them, which takes the pins into each project with its verify.

// What update-deps uses of the outside world, beyond what sync uses.
export interface UpdateDepsEffects extends SyncEffects {
  // Makes a new, empty folder, calls use with its path, and removes the folder
  // afterward.
  readonly withScratchFolder: <Result>(use: (folder: string) => Promise<Result>) => Promise<Result>;
}

// The template's own package.json and the files beside it, relative to the
// template: the lockfile and bunfig.toml.
const lockfileName = 'bun.lock';
const bunfigName = 'bunfig.toml';

// Updates the template's pins, then syncs the projects. Returns the exit code:
// 1 when anything failed, or for a check, when any newer version exists.
// Every check that can refuse the sync runs before the template's new pins
// are committed.
export async function runUpdateDeps(
  places: SyncPlaces,
  args: UpdateDepsArgs,
  effects: UpdateDepsEffects,
): Promise<number> {
  const read = await loadManifest(places.repositoryFolder, effects.readText);
  if (read.kind === 'problem') {
    effects.err(read.message);
    return 1;
  }
  const templateFolder = join(places.repositoryFolder, TEMPLATE_FOLDER);
  const packagePath = join(templateFolder, read.manifest.package.path);
  const toolsFolder = dirname(packagePath);
  const bunfigPath = join(toolsFolder, bunfigName);
  const lockPath = join(toolsFolder, lockfileName);
  const packageText = await effects.readText(packagePath);
  const bunfigText = await effects.readText(bunfigPath);
  const lockText = await effects.readText(lockPath);
  if (packageText === undefined || bunfigText === undefined || lockText === undefined) {
    effects.err(
      `Could not read the template's ${read.manifest.package.path}, ${bunfigName} and ${lockfileName}.`,
    );
    return 1;
  }
  const pins = readPins(packageText, `${TEMPLATE_FOLDER}/${read.manifest.package.path}`);
  if (pins.kind === 'problem') {
    effects.err(pins.message);
    return 1;
  }
  const changes = await resolvePins(pins.pins, bunfigText, places, effects);
  if (changes.kind === 'problem') {
    effects.err(`Could not resolve the template's versions: ${changes.message}`);
    return 1;
  }
  depsReportLines(changes.changes, args.check).forEach(effects.out);
  effects.out(depsSummaryLine(changes.changes.length, args.check));
  if (changes.changes.length === 0) {
    return 0;
  }
  if (args.check) {
    return 1;
  }
  // This repository is always synced, so that its own verify keeps passing.
  const query: ProjectQuery = { paths: [], only: args.only, withSelf: true };
  const prepared = await prepareSync(places, query, false, effects);
  if (prepared.kind === 'problem') {
    prepared.problems.forEach(effects.err);
    return prepared.exitCode;
  }
  const newPackage = withPins(packageText, changes.changes);
  const self = await selfSyncProblem(places, prepared.prepared, sourcePackage(newPackage), effects);
  if (self !== undefined) {
    effects.err(self);
    return 1;
  }
  const newLock = await regenerateLock(newPackage, bunfigText, lockText, places, effects);
  if (newLock.kind === 'problem') {
    effects.err(`Could not update the template's ${lockfileName}: ${newLock.message}`);
    return 1;
  }
  await effects.writeText(packagePath, newPackage);
  await effects.writeText(lockPath, newLock.text);
  const committed = await commitTemplate(
    places.repositoryFolder,
    [packagePath, lockPath],
    changes.changes,
    effects,
  );
  if (committed !== undefined) {
    effects.err(committed);
    return 1;
  }
  effects.out("Committed the template's new pins on the current branch. Syncing the projects.");
  return syncProjects(places, query, false, effects);
}

// The changes that move the registry pins to the newest versions that the
// bunfig.toml text allows: Bun updates a throwaway package.json that holds
// only the pins, with exact pins and its release age, and writes only its
// lockfile, so nothing is installed.
async function resolvePins(
  pins: Versions,
  bunfigText: string,
  places: SyncPlaces,
  effects: UpdateDepsEffects,
): Promise<Resolved> {
  const manifest = resolutionManifest(pins);
  if (manifest === undefined) {
    return { kind: 'changes', changes: [] };
  }
  return effects.withScratchFolder(async (folder) => {
    await effects.writeText(join(folder, 'package.json'), manifest);
    await effects.writeText(join(folder, bunfigName), bunfigText);
    const end = await effects.runStepCaptured({
      name: 'bun update --latest',
      cwd: folder,
      argv: [places.bun, 'update', '--latest', '--lockfile-only', '--silent'],
    });
    if (end.problem !== undefined) {
      return { kind: 'problem', message: `bun update --latest failed: ${end.problem}` };
    }
    const resolved = await effects.readText(join(folder, 'package.json'));
    if (resolved === undefined) {
      return { kind: 'problem', message: 'Bun removed the resolved package.json.' };
    }
    return pinChanges(pins, resolved);
  });
}

// The template's lockfile for its new package.json, which Bun regenerates in a
// throwaway folder with a stand-in project name for the placeholder, and the
// link to the libraries that the package.json needs.
async function regenerateLock(
  packageText: string,
  bunfigText: string,
  lockText: string,
  places: SyncPlaces,
  effects: UpdateDepsEffects,
): Promise<Unfilled> {
  const name = packageName(packageText);
  if (name === undefined) {
    return { kind: 'problem', message: 'The template package.json has no name.' };
  }
  return effects.withScratchFolder(async (folder) => {
    await effects.writeText(join(folder, 'package.json'), fillName(packageText));
    await effects.writeText(join(folder, bunfigName), bunfigText);
    await effects.writeText(join(folder, lockfileName), fillName(lockText));
    const linkProblem = await linkManifestLibraries(
      folder,
      fillName(packageText),
      places.ownerFolder,
      effects.link,
    );
    if (linkProblem !== undefined) {
      return { kind: 'problem', message: `Could not link the libraries: ${linkProblem}` };
    }
    const end = await effects.runStepCaptured({
      name: 'bun install --lockfile-only',
      cwd: folder,
      argv: [places.bun, 'install', '--lockfile-only'],
    });
    if (end.problem !== undefined) {
      return { kind: 'problem', message: `bun install --lockfile-only failed: ${end.problem}` };
    }
    const written = await effects.readText(join(folder, lockfileName));
    if (written === undefined) {
      return { kind: 'problem', message: 'Bun wrote no lockfile.' };
    }
    return unfillName(written, name);
  });
}

// Commits only the paths, absolute, in this repository. Returns what went
// wrong, or undefined.
async function commitTemplate(
  repositoryFolder: string,
  paths: readonly string[],
  changes: readonly PinChange[],
  effects: UpdateDepsEffects,
): Promise<string | undefined> {
  const steps: readonly Step[] = [
    { name: 'git add', cwd: repositoryFolder, argv: ['git', 'add', '--', ...paths] },
    {
      name: 'git commit',
      cwd: repositoryFolder,
      argv: ['git', 'commit', '--quiet', '-m', depsCommitMessage(changes), '--', ...paths],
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
