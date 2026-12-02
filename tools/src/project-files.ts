import { join } from 'node:path';

import { type Manifest, TEMPLATE_FOLDER } from './manifest';

// The files that a new project gets from the template: the owned files, the
// files of the owned folders, and the starting files with the project's name
// filled in. Both init and verify's copy of the template make a project from
// planProjectFiles, so the two cannot differ in what they copy or refuse.

// The placeholder in the starting files for the project's name.
const namePlaceholder = '{{name}}';

// The mode of a file as Git stores it, which keeps only whether the file is
// executable: 0o755 when any execute bit of mode is set, otherwise 0o644. Every
// mode that is read goes through it, so that the template, a checkout, a
// worktree and a committed tree agree whatever the umask.
export function normalMode(mode: number): number {
  return (mode & 0o111) === 0 ? 0o644 : 0o755;
}

// The text of a starting file with the placeholders filled in for the
// project named name.
export function fillPlaceholders(text: string, name: string): string {
  return text.replaceAll(namePlaceholder, name);
}

// A file of the template: its bytes and its mode, 0o644 or 0o755, as
// normalMode gives it.
export interface TemplateFile {
  readonly bytes: Uint8Array;
  readonly mode: number;
}

// A file to write in a project, relative to it.
export interface ProjectFile {
  readonly path: string;
  readonly bytes: Uint8Array;
  readonly mode: number;
}

// What planProjectFiles takes.
export interface ProjectFilesInput {
  readonly manifest: Manifest;
  // The files of the manifest's owned folders, relative to the template.
  readonly folderFiles: readonly string[];
  // The template's files, by their path relative to the template. A file that
  // the project gets and that is not here is missing.
  readonly templateFiles: ReadonlyMap<string, TemplateFile>;
  // The project's name, which the placeholder stands for.
  readonly name: string;
}

export const PROJECT_FILES_KINDS = ['files', 'problems'] as const;
export type ProjectFilesKind = (typeof PROJECT_FILES_KINDS)[number];

export interface ProjectFilesBase {
  readonly kind: ProjectFilesKind;
}

export interface ProjectFilesFiles extends ProjectFilesBase {
  readonly kind: 'files';
  readonly files: readonly ProjectFile[];
}

export interface ProjectFilesProblems extends ProjectFilesBase {
  readonly kind: 'problems';
  // The problems, as lines to show. There is at least one.
  readonly problems: readonly string[];
}

// The files to write in a new project, or the problems with the template that
// prevent it.
export type ProjectFiles = ProjectFilesFiles | ProjectFilesProblems;

// What readProjectFiles uses of the outside world.
export interface ProjectFilesEffects {
  // The paths of the files below a folder, relative to it, or none when the
  // folder is missing.
  readonly listFiles: (folder: string) => Promise<readonly string[]>;
  // Reads a file's bytes with its permission bits, or returns undefined when
  // it is missing.
  readonly readTemplateFile: (path: string) => Promise<TemplateFile | undefined>;
}

// The paths, relative to the template and to a project, of the files that a
// project gets: the owned files, the files of the owned folders, and the
// starting files.
function projectPaths(manifest: Manifest, folderFiles: readonly string[]): string[] {
  return [...manifest.files, ...folderFiles, ...manifest.starting];
}

// The files to write in a new project named input.name, or every problem: a
// file that is missing, a starting file that is not UTF-8 text, and a starting
// file that still holds a placeholder after the filling. The owned files and
// the files of the owned folders keep their bytes. The starting files are
// UTF-8 text with the placeholders filled in.
export function planProjectFiles(input: ProjectFilesInput): ProjectFiles {
  const { manifest, folderFiles, templateFiles, name } = input;
  const starting = new Set(manifest.starting);
  const files: ProjectFile[] = [];
  const problems: string[] = [];
  for (const path of projectPaths(manifest, folderFiles)) {
    const file = templateFiles.get(path);
    if (file === undefined) {
      problems.push(`${TEMPLATE_FOLDER}/${path} is missing`);
      continue;
    }
    if (!starting.has(path)) {
      files.push({ path, ...file });
      continue;
    }
    const text = decodeUtf8(file.bytes);
    if (text === undefined) {
      problems.push(`${TEMPLATE_FOLDER}/${path} is not UTF-8 text`);
      continue;
    }
    const content = fillPlaceholders(text, name);
    const leftover = leftoverPlaceholder(content);
    if (leftover === undefined) {
      files.push({ path, bytes: new TextEncoder().encode(content), mode: file.mode });
    } else {
      problems.push(`${TEMPLATE_FOLDER}/${path} has an unknown placeholder: ${leftover}`);
    }
  }
  return problems.length === 0 ? { kind: 'files', files } : { kind: 'problems', problems };
}

// Reads the template in templateFolder and plans the files of a new project
// named name, as planProjectFiles does.
export async function readProjectFiles(
  templateFolder: string,
  manifest: Manifest,
  name: string,
  effects: ProjectFilesEffects,
): Promise<ProjectFiles> {
  const folderFiles = await listFolderFiles(templateFolder, manifest, effects.listFiles);
  const read = await Promise.all(
    projectPaths(manifest, folderFiles).map(
      async (path) => [path, await effects.readTemplateFile(join(templateFolder, path))] as const,
    ),
  );
  const templateFiles = new Map<string, TemplateFile>();
  for (const [path, file] of read) {
    if (file !== undefined) {
      templateFiles.set(path, file);
    }
  }
  return planProjectFiles({ manifest, folderFiles, templateFiles, name });
}

// Writes the files into the project folder, with their permission bits.
export async function writeProjectFiles(
  projectFolder: string,
  files: readonly ProjectFile[],
  writeFile: (path: string, bytes: Uint8Array, mode: number) => Promise<void>,
): Promise<void> {
  for (const { path, bytes, mode } of files) {
    await writeFile(join(projectFolder, path), bytes, mode);
  }
}

// The paths, relative to the template, of the files in the manifest's owned
// folders, folder by folder.
async function listFolderFiles(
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

// The text that the bytes encode in UTF-8, or undefined when they are not
// valid UTF-8.
function decodeUtf8(bytes: Uint8Array): string | undefined {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

// The first placeholder, such as {{name}}, that a filled-in text still holds,
// or undefined when it holds none.
function leftoverPlaceholder(text: string): string | undefined {
  return /\{\{[^{}]*\}\}/.exec(text)?.[0];
}
