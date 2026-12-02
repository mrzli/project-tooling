import { join } from 'node:path';

import {
  isRecord,
  type Manifest,
  MANIFEST_FILE,
  type OwnedPackage,
  TEMPLATE_FOLDER,
} from './manifest';

// The check that this repository's own tooling, a project of the template,
// has the template's owned files, folders and package.json parts unchanged,
// and that the manifest lists every file of the template. bin/dev verify runs
// it until sync --check replaces it.

// What the check uses of the outside world.
export interface OwnedCopiesEffects {
  // Reads a text file, or returns undefined when it is missing.
  readonly readText: (path: string) => Promise<string | undefined>;
  // Reads a file's bytes, or returns undefined when it is missing.
  readonly readBytes: (path: string) => Promise<Uint8Array | undefined>;
  // The paths of the files below a folder, relative to it, or none when the
  // folder is missing.
  readonly listFiles: (folder: string) => Promise<readonly string[]>;
}

// The problems found, as lines to show: none when the copies are equal.
export async function checkOwnedCopies(
  repositoryFolder: string,
  manifest: Manifest,
  effects: OwnedCopiesEffects,
): Promise<string[]> {
  const templateFolder = join(repositoryFolder, TEMPLATE_FOLDER);
  const problems = manifestCoverage(await effects.listFiles(templateFolder), manifest);
  const folderFiles = await Promise.all(
    manifest.folders.map(async (folder) => {
      const inTemplate = await effects.listFiles(join(templateFolder, folder));
      const inProject = await effects.listFiles(join(repositoryFolder, folder));
      return [...new Set([...inTemplate, ...inProject])].map((file) => join(folder, file));
    }),
  );
  for (const file of [...manifest.files, ...folderFiles.flat()].toSorted()) {
    const templateBytes = await effects.readBytes(join(templateFolder, file));
    const projectBytes = await effects.readBytes(join(repositoryFolder, file));
    const problem = copyProblem(file, templateBytes, projectBytes);
    if (problem !== undefined) {
      problems.push(problem);
    }
  }
  const owned = manifest.package;
  const templatePackage = await effects.readText(join(templateFolder, owned.path));
  const projectPackage = await effects.readText(join(repositoryFolder, owned.path));
  problems.push(...packageDifferences(templatePackage, projectPackage, owned));
  return problems;
}

// The problems with the manifest against the template's files: a file that
// the manifest does not list, and a listed file or folder that is missing.
export function manifestCoverage(templateFiles: readonly string[], manifest: Manifest): string[] {
  const listed = new Set([MANIFEST_FILE, ...manifest.files, ...manifest.starting]);
  const present = new Set(templateFiles);
  const unlisted = templateFiles.filter(
    (file) =>
      !listed.has(file) && !manifest.folders.some((folder) => file.startsWith(`${folder}/`)),
  );
  const missing = [...manifest.files, ...manifest.starting].filter((file) => !present.has(file));
  const emptyFolders = manifest.folders.filter(
    (folder) => !templateFiles.some((file) => file.startsWith(`${folder}/`)),
  );
  return [
    ...unlisted.map((file) => `${TEMPLATE_FOLDER}/${file} is not in ${MANIFEST_FILE}`),
    ...missing.map((file) => `${TEMPLATE_FOLDER}/${file} is in ${MANIFEST_FILE} but missing`),
    ...emptyFolders.map(
      (folder) => `${TEMPLATE_FOLDER}/${folder}/ is in ${MANIFEST_FILE} but has no files`,
    ),
    ...(manifest.starting.includes(manifest.package.path)
      ? []
      : [`${MANIFEST_FILE}: package.path ${manifest.package.path} is not a starting file`]),
  ];
}

// The problem with the project's copy of an owned file, or undefined when it
// has the template's bytes.
export function copyProblem(
  file: string,
  templateBytes: Uint8Array | undefined,
  projectBytes: Uint8Array | undefined,
): string | undefined {
  if (templateBytes === undefined) {
    return `${file} is owned, but ${TEMPLATE_FOLDER}/${file} is missing`;
  }
  if (projectBytes === undefined) {
    return `${file} is missing; copy it from ${TEMPLATE_FOLDER}/${file}`;
  }
  return equalBytes(templateBytes, projectBytes)
    ? undefined
    : `${file} differs from ${TEMPLATE_FOLDER}/${file}`;
}

// The differences of the project's package.json from the template's in the
// owned fields and in the owned entries of the owned objects.
export function packageDifferences(
  templateText: string | undefined,
  projectText: string | undefined,
  owned: OwnedPackage,
): string[] {
  const template = parseObject(templateText);
  const project = parseObject(projectText);
  if (template === undefined) {
    return [`${TEMPLATE_FOLDER}/${owned.path} is missing or not a JSON object`];
  }
  if (project === undefined) {
    return [`${owned.path} is missing or not a JSON object`];
  }
  const fieldProblems = owned.fields
    .filter((field) => !Bun.deepEquals(template[field], project[field]))
    .map((field) => `${owned.path}: ${field} differs from the template's`);
  const entryProblems = owned.objects.flatMap((name) => {
    const templateObject = template[name];
    const projectObject = project[name];
    if (!isRecord(templateObject)) {
      return [];
    }
    return Object.keys(templateObject)
      .filter(
        (key) =>
          !isRecord(projectObject) || !Bun.deepEquals(templateObject[key], projectObject[key]),
      )
      .map((key) => `${owned.path}: ${name}.${key} differs from the template's`);
  });
  return [...fieldProblems, ...entryProblems];
}

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((byte, index) => byte === right[index]);
}

function parseObject(text: string | undefined): Readonly<Record<string, unknown>> | undefined {
  if (text === undefined) {
    return undefined;
  }
  try {
    const parsed: unknown = JSON.parse(text);
    return isRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}
