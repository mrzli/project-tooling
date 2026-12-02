import { join } from 'node:path';

// The template's manifest, template/sync.json: which of the template's files a
// project gets, and which of them the template keeps owning.

// The template's folder, relative to this repository.
export const TEMPLATE_FOLDER = 'template';

// The manifest's path, relative to the template's folder. It is not a project
// file.
export const MANIFEST_FILE = 'sync.json';

// The fields and objects of the tools' package.json that the template owns.
export interface OwnedPackage {
  // The package.json's path in a project.
  readonly path: string;
  // Fields whose whole value the template owns.
  readonly fields: readonly string[];
  // Objects whose entries the template owns, where a project may add more.
  readonly objects: readonly string[];
}

export interface Manifest {
  // Owned files: init copies them, and sync overwrites them.
  readonly files: readonly string[];
  // Owned folders: their whole contents, with no other files in a project.
  readonly folders: readonly string[];
  readonly package: OwnedPackage;
  // Starting files: init copies them once, and the project then owns them,
  // apart from the owned parts of the package.json.
  readonly starting: readonly string[];
}

export const MANIFEST_READ_KINDS = ['manifest', 'problem'] as const;
export type ManifestReadKind = (typeof MANIFEST_READ_KINDS)[number];

export interface ManifestReadBase {
  readonly kind: ManifestReadKind;
}

export interface ManifestReadManifest extends ManifestReadBase {
  readonly kind: 'manifest';
  readonly manifest: Manifest;
}

export interface ManifestReadProblem extends ManifestReadBase {
  readonly kind: 'problem';
  readonly message: string;
}

// A manifest that was read, or why it could not be.
export type ManifestRead = ManifestReadManifest | ManifestReadProblem;

// Reads the manifest from its text.
export function readManifest(text: string): ManifestRead {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return problem('is not valid JSON');
  }
  if (!isRecord(parsed)) {
    return problem('is not an object');
  }
  const { files, folders, starting } = parsed;
  const owned = parsed['package'];
  if (!isRecord(owned)) {
    return problem('has no package object');
  }
  const { path, fields, objects } = owned;
  if (typeof path !== 'string') {
    return problem('has no package.path text');
  }
  if (!isTextList(files)) {
    return problem('has no files list of texts');
  }
  if (!isTextList(folders)) {
    return problem('has no folders list of texts');
  }
  if (!isTextList(starting)) {
    return problem('has no starting list of texts');
  }
  if (!isTextList(fields)) {
    return problem('has no package.fields list of texts');
  }
  if (!isTextList(objects)) {
    return problem('has no package.objects list of texts');
  }
  return {
    kind: 'manifest',
    manifest: { files, folders, package: { path, fields, objects }, starting },
  };
}

// Reads the manifest from the template in repositoryFolder, with the path in
// the message of a problem.
export async function loadManifest(
  repositoryFolder: string,
  readText: (path: string) => Promise<string | undefined>,
): Promise<ManifestRead> {
  const text = await readText(join(repositoryFolder, TEMPLATE_FOLDER, MANIFEST_FILE));
  if (text === undefined) {
    return { kind: 'problem', message: `${TEMPLATE_FOLDER}/${MANIFEST_FILE} is missing` };
  }
  const read = readManifest(text);
  return read.kind === 'problem'
    ? { kind: 'problem', message: `${TEMPLATE_FOLDER}/${read.message}` }
    : read;
}

// Whether a value is an object that is not an array.
export function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function problem(text: string): ManifestReadProblem {
  return { kind: 'problem', message: `${MANIFEST_FILE} ${text}` };
}

function isTextList(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}
