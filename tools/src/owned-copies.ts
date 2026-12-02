import { MANIFEST_FILE, type Manifest, TEMPLATE_FOLDER } from './manifest';
import { mergePackage } from './merge';
import { normalMode, type TemplateFile } from './project-files';

// The comparison of a project's owned copies with the template: what a sync
// must write or remove to make the project's owned files, owned folders and
// owned package.json parts equal the template's, and whether the manifest
// lists every file of the template. Pure: run-sync.ts reads and writes the
// files. Files are compared as bytes and permission bits.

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

// What makes a set of files equal to another, sorted by path.
export interface FilesPlan {
  // Every file that differs, by path.
  readonly changes: readonly OwnedChange[];
  // The files to write, which are the added and updated ones.
  readonly writes: readonly OwnedWrite[];
  // The files to remove, by path.
  readonly removals: readonly string[];
}

// What makes the project's owned copies equal to the template's.
export interface OwnedPlan extends FilesPlan {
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
  readonly projectFiles: ReadonlyMap<string, TemplateFile>;
  // The project's package.json, or undefined when it is missing.
  readonly projectPackage: string | undefined;
  // The mode of a new package.json, which the template's gives.
  readonly packageMode: number;
}

// The changes that make the files present equal to the wanted ones, by path:
// a wanted file that is missing is added, one whose bytes or permission bits
// differ is updated, and a present file that is not wanted is removed. A file
// whose bytes are equal and whose mode differs reports the part mode.
export function planFileCopies(
  wanted: ReadonlyMap<string, TemplateFile>,
  present: ReadonlyMap<string, TemplateFile>,
): FilesPlan {
  const changes: OwnedChange[] = [];
  const writes: OwnedWrite[] = [];
  for (const [path, file] of wanted) {
    const found = present.get(path);
    if (found === undefined) {
      changes.push({ kind: 'add', path, parts: [] });
      writes.push({ path, ...file });
    } else if (
      !equalBytes(found.bytes, file.bytes) ||
      normalMode(found.mode) !== normalMode(file.mode)
    ) {
      const parts = equalBytes(found.bytes, file.bytes) ? ['mode'] : [];
      changes.push({ kind: 'update', path, parts });
      writes.push({ path, ...file });
    }
  }
  const removals = [...present.keys()].filter((path) => !wanted.has(path));
  changes.push(...removals.map((path): OwnedChange => ({ kind: 'remove', path, parts: [] })));
  return sortedPlan({ changes, writes, removals });
}

// The changes that make the project's owned copies equal to the template's,
// or the problem: a project package.json that is missing or cannot be merged.
export function planOwnedCopies(input: OwnedCopiesInput): OwnedPlanOutcome {
  const { manifest, owned, templatePackage, projectFiles, projectPackage, packageMode } = input;
  if (projectPackage === undefined) {
    return { kind: 'problems', problems: [`${manifest.package.path} is missing`] };
  }
  const merged = mergePackage(templatePackage, projectPackage, manifest.package);
  if (merged.kind === 'problem') {
    return { kind: 'problems', problems: [merged.message] };
  }
  const files = planFileCopies(owned, projectFiles);
  const packageChanged = merged.changed.length > 0;
  const plan = packageChanged
    ? sortedPlan({
        changes: [
          ...files.changes,
          { kind: 'update', path: manifest.package.path, parts: merged.changed },
        ],
        writes: [
          ...files.writes,
          {
            path: manifest.package.path,
            bytes: new TextEncoder().encode(merged.text),
            mode: packageMode,
          },
        ],
        removals: files.removals,
      })
    : files;
  return { kind: 'plan', plan: { ...plan, packageChanged } };
}

function sortedPlan(plan: FilesPlan): FilesPlan {
  return {
    changes: plan.changes.toSorted((left, right) => compare(left.path, right.path)),
    writes: plan.writes.toSorted((left, right) => compare(left.path, right.path)),
    removals: plan.removals.toSorted(compare),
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
