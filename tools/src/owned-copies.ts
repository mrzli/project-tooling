import { MANIFEST_FILE, type Manifest, TEMPLATE_FOLDER } from './manifest';
import { mergePackage } from './merge';
import type { TemplateFile } from './project-files';

// The comparison of a project's owned copies with the template: what a sync
// must write or remove to make the project's owned files, owned folders and
// owned package.json parts equal the template's, and whether the manifest
// lists every file of the template. Pure: run-sync.ts reads and writes the
// files. Files are compared as bytes.

export const CHANGE_KINDS = ['add', 'update', 'remove'] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];

// A file that differs, for the report.
export interface OwnedChange {
  readonly kind: ChangeKind;
  // The file's path relative to the project.
  readonly path: string;
  // What differs inside the file, when only parts of it are owned, such as
  // the fields of package.json.
  readonly parts: readonly string[];
}

// A file to write in a project.
export interface OwnedWrite {
  readonly path: string;
  readonly bytes: Uint8Array;
  readonly mode: number;
}

// What makes the project's owned copies equal to the template's.
export interface OwnedPlan {
  // Every file that differs, by path.
  readonly changes: readonly OwnedChange[];
  // The files to write, which are the added and updated ones.
  readonly writes: readonly OwnedWrite[];
  // The files to remove, by path.
  readonly removals: readonly string[];
  // Whether the package.json changes, so that its lockfile needs an update.
  readonly packageChanged: boolean;
}

export const OWNED_PLAN_KINDS = ['plan', 'problems'] as const;
export type OwnedPlanKind = (typeof OWNED_PLAN_KINDS)[number];

export interface OwnedPlanOutcomeBase {
  readonly kind: OwnedPlanKind;
}

export interface OwnedPlanOutcomePlan extends OwnedPlanOutcomeBase {
  readonly kind: 'plan';
  readonly plan: OwnedPlan;
}

export interface OwnedPlanOutcomeProblems extends OwnedPlanOutcomeBase {
  readonly kind: 'problems';
  // The problems, as lines to show. There is at least one.
  readonly problems: readonly string[];
}

export type OwnedPlanOutcome = OwnedPlanOutcomePlan | OwnedPlanOutcomeProblems;

// What planOwnedCopies takes.
export interface OwnedCopiesInput {
  readonly manifest: Manifest;
  // The template's owned files and the files of its owned folders, by path
  // relative to the template and to a project.
  readonly owned: ReadonlyMap<string, TemplateFile>;
  // The template's package.json, with the placeholders filled in.
  readonly templatePackage: string;
  // The project's files among the owned files and below the owned folders, by
  // path.
  readonly projectFiles: ReadonlyMap<string, Uint8Array>;
  // The project's package.json, or undefined when it is missing.
  readonly projectPackage: string | undefined;
  // The mode of a new package.json, which the template's gives.
  readonly packageMode: number;
}

// The changes that make the project's owned copies equal to the template's,
// or the problem: a project package.json that is missing or cannot be merged.
export function planOwnedCopies(input: OwnedCopiesInput): OwnedPlanOutcome {
  const { manifest, owned, templatePackage, projectFiles, projectPackage, packageMode } = input;
  const changes: OwnedChange[] = [];
  const writes: OwnedWrite[] = [];
  for (const [path, file] of owned) {
    const present = projectFiles.get(path);
    if (present === undefined || !equalBytes(present, file.bytes)) {
      changes.push({ kind: present === undefined ? 'add' : 'update', path, parts: [] });
      writes.push({ path, ...file });
    }
  }
  const removals = [...projectFiles.keys()].filter((path) => !owned.has(path));
  changes.push(...removals.map((path): OwnedChange => ({ kind: 'remove', path, parts: [] })));

  if (projectPackage === undefined) {
    return { kind: 'problems', problems: [`${manifest.package.path} is missing`] };
  }
  const merged = mergePackage(templatePackage, projectPackage, manifest.package);
  if (merged.kind === 'problem') {
    return { kind: 'problems', problems: [merged.message] };
  }
  const packageChanged = merged.changed.length > 0;
  if (packageChanged) {
    changes.push({ kind: 'update', path: manifest.package.path, parts: merged.changed });
    writes.push({
      path: manifest.package.path,
      bytes: new TextEncoder().encode(merged.text),
      mode: packageMode,
    });
  }
  return {
    kind: 'plan',
    plan: {
      changes: changes.toSorted((left, right) => compare(left.path, right.path)),
      writes: writes.toSorted((left, right) => compare(left.path, right.path)),
      removals: removals.toSorted(compare),
      packageChanged,
    },
  };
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

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((byte, index) => byte === right[index]);
}

function compare(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
