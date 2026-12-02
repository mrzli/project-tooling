import { join } from 'node:path';

import type { ProgramEnd, Step } from './bootstrap';
import { type Manifest, TEMPLATE_FOLDER } from './manifest';
import { type ProjectFilesEffects, readProjectFiles, writeProjectFiles } from './project-files';

// The check that the template works as a project: bin/dev verify copies the
// template's files into a new project under .scratch/temp/ and runs that
// project's own bin/dev verify. The copy sits in the folder layout of a real
// project, ~/projects/personal/<owner>/<repository> beside mrzli-jslib, with
// mrzli-jslib a link to the real owner folder, and is a Git repository of its
// own.

// The folder of the copy and its owner folder, relative to this repository.
const checkFolder = '.scratch/temp/template-check';

// The copy's repository name, and its owner's folder name.
const copyName = 'project';
const copyOwner = 'owner';

// What the check uses of the outside world.
export interface TemplateCopyEffects extends ProjectFilesEffects {
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
  // Writes a file with its permission bits, with the folders it needs.
  readonly writeFile: (path: string, bytes: Uint8Array, mode: number) => Promise<void>;
  // Removes a folder with its contents, if it is there.
  readonly removeFolder: (path: string) => Promise<void>;
  // Makes the path a symbolic link to the target, with the folders it needs.
  readonly makeLink: (path: string, target: string) => Promise<void>;
  // Runs a step with its output on the terminal.
  readonly runStep: (step: Step) => Promise<ProgramEnd>;
}

// Makes the copy and runs its verify. Returns the exit code: the status of
// the step that failed, or 0.
export async function checkTemplateCopy(
  repositoryFolder: string,
  ownerFolder: string,
  manifest: Manifest,
  effects: TemplateCopyEffects,
): Promise<number> {
  const templateFolder = join(repositoryFolder, TEMPLATE_FOLDER);
  const base = join(repositoryFolder, checkFolder);
  const project = join(base, copyOwner, copyName);
  const planned = await readProjectFiles(templateFolder, manifest, copyName, effects);
  if (planned.kind === 'problems') {
    for (const problem of planned.problems) {
      effects.err(problem);
    }
    return 1;
  }
  await effects.removeFolder(base);
  await effects.makeLink(join(base, 'mrzli-jslib'), ownerFolder);
  await writeProjectFiles(project, planned.files, effects.writeFile);
  effects.out(`The template, copied to ${project}:`);
  const steps: readonly Step[] = [
    { name: 'git init', cwd: project, argv: ['git', 'init', '--quiet'] },
    { name: "the template's verify", cwd: project, argv: [join(project, 'bin/dev'), 'verify'] },
  ];
  for (const step of steps) {
    const end = await effects.runStep(step);
    if (end.problem !== undefined) {
      effects.err(`${step.name} failed: ${end.problem}`);
      return end.status;
    }
  }
  return 0;
}
