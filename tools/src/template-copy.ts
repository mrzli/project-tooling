import { join } from 'node:path';

import type { ProgramEnd, Step } from './bootstrap';
import { type Manifest, TEMPLATE_FOLDER } from './manifest';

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

// The placeholder in the starting files for the project's name, which init
// fills in.
const namePlaceholder = '{{name}}';

// A file to copy from the template, relative to it and to the project, and
// whether to fill in the placeholders, which only the starting files have.
export interface CopiedFile {
  readonly path: string;
  readonly fill: boolean;
}

// What the check uses of the outside world.
export interface TemplateCopyEffects {
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
  readonly readText: (path: string) => Promise<string | undefined>;
  // Writes a file, with the folders it needs.
  readonly writeText: (path: string, content: string) => Promise<void>;
  // Copies a file with its mode, with the folders it needs.
  readonly copyFile: (from: string, to: string) => Promise<void>;
  // Removes a folder with its contents, if it is there.
  readonly removeFolder: (path: string) => Promise<void>;
  // Makes the path a symbolic link to the target, with the folders it needs.
  readonly makeLink: (path: string, target: string) => Promise<void>;
  // The paths of the files below a folder, relative to it, or none when the
  // folder is missing.
  readonly listFiles: (folder: string) => Promise<readonly string[]>;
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
  await effects.removeFolder(base);
  await effects.makeLink(join(base, 'mrzli-jslib'), ownerFolder);
  const folderFiles = await listFolderFiles(templateFolder, manifest, effects.listFiles);
  for (const { path, fill } of copiedFiles(manifest, folderFiles)) {
    if (fill) {
      const text = await effects.readText(join(templateFolder, path));
      if (text === undefined) {
        effects.err(`${TEMPLATE_FOLDER}/${path} is missing`);
        return 1;
      }
      await effects.writeText(join(project, path), fillPlaceholders(text, copyName));
    } else {
      await effects.copyFile(join(templateFolder, path), join(project, path));
    }
  }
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

// The paths, relative to the template, of the files in the manifest's owned
// folders, folder by folder.
export async function listFolderFiles(
  templateFolder: string,
  manifest: Manifest,
  listFiles: (folder: string) => Promise<readonly string[]>,
): Promise<string[]> {
  const perFolder = await Promise.all(
    manifest.folders.map(async (folder) =>
      (await listFiles(join(templateFolder, folder))).map((file) => join(folder, file)),
    ),
  );
  return perFolder.flat();
}

// The files that a new project gets: the owned files, the files of the owned
// folders, and the starting files, with their placeholders filled in.
export function copiedFiles(manifest: Manifest, folderFiles: readonly string[]): CopiedFile[] {
  return [
    ...[...manifest.files, ...folderFiles].map((path) => ({ path, fill: false })),
    ...manifest.starting.map((path) => ({ path, fill: true })),
  ];
}

// The text with the placeholders filled in for a project named name.
export function fillPlaceholders(text: string, name: string): string {
  return text.replaceAll(namePlaceholder, name);
}
