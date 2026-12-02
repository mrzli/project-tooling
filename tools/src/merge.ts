import { isRecord, type OwnedPackage } from './manifest';

// How a project's package.json takes the fields that the template owns and
// keeps its own, as .meta's libs sync does for a library. Pure: it takes the
// texts of both files.

export const MERGE_KINDS = ['merged', 'problem'] as const;
export type MergeKind = (typeof MERGE_KINDS)[number];

export interface MergeBase {
  readonly kind: MergeKind;
}

export interface MergeMerged extends MergeBase {
  readonly kind: 'merged';
  // The project's package.json after the merge. It is the project's own text
  // when nothing changed, so the formatting it has stays.
  readonly text: string;
  // What changed, as field names, such as type or scripts.test: the fields
  // first, in the order of the manifest, then the entries of the objects, in
  // the template's order.
  readonly changed: readonly string[];
}

export interface MergeProblem extends MergeBase {
  readonly kind: 'problem';
  readonly message: string;
}

export type Merge = MergeMerged | MergeProblem;

type JsonObject = Readonly<Record<string, unknown>>;

// Gives a project's package.json the template's value for each owned field and
// each entry of each owned object, and leaves the rest. Both texts are JSON
// objects, and the template's has the placeholders filled in. The result is
// written with two spaces and a final newline, and keeps the project's key
// order.
export function mergePackage(
  templateText: string,
  projectText: string,
  owned: Pick<OwnedPackage, 'fields' | 'objects'>,
): Merge {
  const template = parseObject(templateText, 'The template package.json');
  const project = parseObject(projectText, 'package.json');
  if (typeof template === 'string') {
    return problem(template);
  }
  if (typeof project === 'string') {
    return problem(project);
  }
  const merged: Record<string, unknown> = { ...project };
  const changed: string[] = [];
  for (const field of owned.fields) {
    if (!Object.hasOwn(template, field)) {
      return problem(`The template package.json has no ${field}.`);
    }
    merged[field] = template[field];
    if (!sameValue(project[field], template[field])) {
      changed.push(field);
    }
  }
  for (const field of owned.objects) {
    const templateEntries = template[field];
    const projectEntries = Object.hasOwn(project, field) ? project[field] : {};
    if (!isRecord(templateEntries)) {
      return problem(`The template package.json has no ${field} object.`);
    }
    if (!isRecord(projectEntries)) {
      return problem(`${field} in package.json is not an object.`);
    }
    const keys = mergedKeys(Object.keys(projectEntries), Object.keys(templateEntries));
    merged[field] = Object.fromEntries(
      keys.map((key) => [key, key in templateEntries ? templateEntries[key] : projectEntries[key]]),
    );
    for (const key of Object.keys(templateEntries)) {
      if (!sameValue(projectEntries[key], templateEntries[key])) {
        changed.push(`${field}.${key}`);
      }
    }
  }
  if (changed.length === 0) {
    return { kind: 'merged', text: projectText, changed };
  }
  const ordered = mergedKeys(Object.keys(project), Object.keys(template));
  const text = `${JSON.stringify(
    Object.fromEntries(ordered.filter((key) => key in merged).map((key) => [key, merged[key]])),
    undefined,
    2,
  )}\n`;
  return { kind: 'merged', text, changed };
}

function problem(message: string): MergeProblem {
  return { kind: 'problem', message };
}

function parseObject(text: string, name: string): JsonObject | string {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return `${name} is not valid JSON.`;
  }
  return isRecord(json) ? json : `${name} is not a JSON object.`;
}

// The keys of the project, with the template's other keys inserted after the
// template key that comes before them, or first when none does, so that a
// project keeps its own order and a new key lands where the template has it.
function mergedKeys(own: readonly string[], template: readonly string[]): string[] {
  const keys = [...own];
  for (const [index, key] of template.entries()) {
    if (keys.includes(key)) {
      continue;
    }
    const before = template.slice(0, index).findLast((earlier) => keys.includes(earlier));
    keys.splice(before === undefined ? 0 : keys.indexOf(before) + 1, 0, key);
  }
  return keys;
}

function sameValue(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}
