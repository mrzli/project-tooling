import { join, resolve } from 'node:path';

import type { ProgramEnd, Step } from './bootstrap';
import type { PathKind } from './effects';
import {
  changesProblem,
  leftoverPlaceholder,
  MARKER_PATH,
  markerText,
  parseCommit,
  TOOLING_PATHS,
  targetName,
  targetProblems,
} from './init';
import { loadManifest, TEMPLATE_FOLDER } from './manifest';
import { copiedFiles, fillPlaceholders, listFolderFiles } from './template-copy';

// bin/dev init <path>: sets up the template's tooling in an existing Git
// repository. It copies the template's owned and starting files, fills in the
// project's name, records this repository's commit in the marker file, then
// runs the target's own bin/dev verify, which installs the packages from the
// lockfile first. It commits nothing.

// What init uses of the outside world.
export interface InitEffects {
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
  readonly readText: (path: string) => Promise<string | undefined>;
  // Writes a file, with the folders it needs.
  readonly writeText: (path: string, content: string) => Promise<void>;
  // Copies a file with its mode, with the folders it needs.
  readonly copyFile: (from: string, to: string) => Promise<void>;
  // The paths of the files below a folder, relative to it, or none when the
  // folder is missing.
  readonly listFiles: (folder: string) => Promise<readonly string[]>;
  // What is at a path, following links.
  readonly pathKind: (path: string) => Promise<PathKind>;
  // Runs a step and returns its standard output, with its problem when it
  // failed.
  readonly runStepCaptured: (step: Step) => Promise<{
    readonly problem: string | undefined;
    readonly stdout: string;
  }>;
  // Runs a step with its output on the terminal.
  readonly runStep: (step: Step) => Promise<ProgramEnd>;
}

// Sets up the target, which pathArgument names relative to workingFolder, from
// the template in repositoryFolder. Returns the exit code: 1 when it refuses
// or fails before verify, otherwise verify's. It writes nothing before all its
// checks have passed.
export async function runInit(
  repositoryFolder: string,
  workingFolder: string,
  pathArgument: string,
  effects: InitEffects,
): Promise<number> {
  const read = await loadManifest(repositoryFolder, effects.readText);
  if (read.kind === 'problem') {
    return refuse(effects, [read.message]);
  }
  const { manifest } = read;
  const target = resolve(workingFolder, pathArgument);
  const problems = targetProblems({
    path: target,
    kind: await effects.pathKind(target),
    hasGit: (await effects.pathKind(join(target, '.git'))) !== 'missing',
    existingToolingPaths: await existingToolingPaths(target, effects),
  });
  if (problems.length > 0) {
    return refuse(effects, problems);
  }

  const templateFolder = join(repositoryFolder, TEMPLATE_FOLDER);
  const folderFiles = await listFolderFiles(templateFolder, manifest, effects.listFiles);
  const files = copiedFiles(manifest, folderFiles);

  const templateStatus = await effects.runStepCaptured({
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
  if (templateStatus.problem !== undefined) {
    return refuse(effects, [templateStatus.problem]);
  }
  const templateChanges = changesProblem(
    templateStatus.stdout,
    `This repository has uncommitted changes under ${TEMPLATE_FOLDER}/, so its commit would not describe what init copies`,
  );
  if (templateChanges !== undefined) {
    return refuse(effects, [templateChanges]);
  }
  const head = await effects.runStepCaptured({
    name: 'git rev-parse HEAD',
    cwd: repositoryFolder,
    argv: ['git', 'rev-parse', 'HEAD'],
  });
  const commit = head.problem === undefined ? parseCommit(head.stdout) : undefined;
  if (commit === undefined) {
    return refuse(effects, [head.problem ?? 'git rev-parse HEAD printed no commit']);
  }

  const written = [...files.map(({ path }) => path), MARKER_PATH];
  const targetStatus = await effects.runStepCaptured({
    name: 'git status of the target',
    cwd: target,
    argv: ['git', 'status', '--porcelain', '--untracked-files=all', '--', ...written],
  });
  if (targetStatus.problem !== undefined) {
    return refuse(effects, [targetStatus.problem]);
  }
  const targetChanges = changesProblem(
    targetStatus.stdout,
    `${target} has uncommitted changes in the paths init writes`,
  );
  if (targetChanges !== undefined) {
    return refuse(effects, [targetChanges]);
  }

  const filled = new Map<string, string>();
  for (const { path, fill } of files) {
    if (!fill) {
      continue;
    }
    const text = await effects.readText(join(templateFolder, path));
    if (text === undefined) {
      return refuse(effects, [`${TEMPLATE_FOLDER}/${path} is missing`]);
    }
    const result = fillPlaceholders(text, targetName(target));
    const leftover = leftoverPlaceholder(result);
    if (leftover !== undefined) {
      return refuse(effects, [
        `${TEMPLATE_FOLDER}/${path} has an unknown placeholder: ${leftover}`,
      ]);
    }
    filled.set(path, result);
  }

  for (const { path } of files) {
    const text = filled.get(path);
    if (text === undefined) {
      await effects.copyFile(join(templateFolder, path), join(target, path));
    } else {
      await effects.writeText(join(target, path), text);
    }
  }
  await effects.writeText(join(target, MARKER_PATH), markerText(commit));
  effects.out(`Copied ${String(written.length)} files of the template at ${commit} to ${target}.`);

  const verify: Step = {
    name: "the target's bin/dev verify",
    cwd: target,
    argv: [join(target, 'bin/dev'), 'verify'],
  };
  effects.out(`== ${verify.name}, which installs the packages first`);
  const end = await effects.runStep(verify);
  if (end.problem !== undefined) {
    effects.err(`${verify.name} failed: ${end.problem}`);
  }
  return end.status;
}

function refuse(effects: InitEffects, problems: readonly string[]): number {
  for (const problem of problems) {
    effects.err(problem);
  }
  effects.err('init failed; nothing was written');
  return 1;
}

async function existingToolingPaths(target: string, effects: InitEffects): Promise<string[]> {
  const existing: string[] = [];
  for (const path of TOOLING_PATHS) {
    if ((await effects.pathKind(join(target, path))) !== 'missing') {
      existing.push(path);
    }
  }
  return existing;
}
