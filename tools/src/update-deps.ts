import { isRecord } from './manifest';

// The policy of bin/dev update-deps, as .meta's libs update-deps has it for
// the template's pins: which dependencies are resolved, what changed, how the
// package.json takes the new versions and how that is reported. Pure:
// run-update-deps.ts resolves the versions with Bun and reads and writes the
// files.

export interface UpdateDepsArgs {
  // The project folder names to sync after the template's pins moved, or
  // undefined for all of them.
  readonly only: readonly string[] | undefined;
  // Whether to only report the newer versions.
  readonly check: boolean;
}

// Package names and their version specs.
export type Versions = Readonly<Record<string, string>>;

export const PINS_READ_KINDS = ['pins', 'problem'] as const;
export type PinsReadKind = (typeof PINS_READ_KINDS)[number];

export interface PinsReadBase {
  readonly kind: PinsReadKind;
}

export interface PinsReadPins extends PinsReadBase {
  readonly kind: 'pins';
  readonly pins: Versions;
}

export interface PinsReadProblem extends PinsReadBase {
  readonly kind: 'problem';
  readonly message: string;
}

// The dev dependencies of a package.json text, or why they cannot be read.
export type PinsRead = PinsReadPins | PinsReadProblem;

// The dev dependencies of a package.json text, empty when it has none. name
// says which file it is, for the problem.
export function readPins(text: string, name: string): PinsRead {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { kind: 'problem', message: `${name} is not valid JSON.` };
  }
  if (!isRecord(json)) {
    return { kind: 'problem', message: `${name} is not a JSON object.` };
  }
  const entries = json['devDependencies'] ?? {};
  if (!isRecord(entries)) {
    return { kind: 'problem', message: `${name} has a devDependencies that is not an object.` };
  }
  const pins: Record<string, string> = {};
  for (const [key, spec] of Object.entries(entries)) {
    if (typeof spec !== 'string') {
      return {
        kind: 'problem',
        message: `${name} has a devDependencies entry ${key} that is not text.`,
      };
    }
    pins[key] = spec;
  }
  return { kind: 'pins', pins };
}

// Whether a version spec names a version from the registry, such as 1.2.3 or
// ^1.2.3, and not a link, a workspace, an alias, a tag or a Git address.
export function isRegistrySpec(spec: string): boolean {
  return /^[~^]?\d+(\.\d+){0,2}([-+][0-9A-Za-z.+-]+)?$/.test(spec);
}

// The entries of the versions that name registry versions.
export function registryOnly(versions: Versions): Versions {
  return Object.fromEntries(Object.entries(versions).filter(([, spec]) => isRegistrySpec(spec)));
}

// The text of a package.json that holds only the registry pins as dev
// dependencies, which Bun resolves to the newest versions its release age
// allows, or undefined when there are none to resolve.
export function resolutionManifest(pins: Versions): string | undefined {
  const devDependencies = registryOnly(pins);
  if (Object.keys(devDependencies).length === 0) {
    return undefined;
  }
  return `${JSON.stringify({ name: 'resolve', private: true, devDependencies }, undefined, 2)}\n`;
}

// A pin that moved.
export interface PinChange {
  readonly name: string;
  readonly from: string;
  readonly to: string;
}

export const RESOLVED_KINDS = ['changes', 'problem'] as const;
export type ResolvedKind = (typeof RESOLVED_KINDS)[number];

export interface ResolvedBase {
  readonly kind: ResolvedKind;
}

export interface ResolvedChanges extends ResolvedBase {
  readonly kind: 'changes';
  readonly changes: readonly PinChange[];
}

export interface ResolvedProblem extends ResolvedBase {
  readonly kind: 'problem';
  readonly message: string;
}

export type Resolved = ResolvedChanges | ResolvedProblem;

// The changes that the resolved package.json text makes to the pins that were
// sent. The text must still name each registry pin that was sent.
export function pinChanges(sent: Versions, resolvedText: string): Resolved {
  const read = readPins(resolvedText, 'The resolved package.json');
  if (read.kind === 'problem') {
    return read;
  }
  const changes: PinChange[] = [];
  for (const [name, from] of Object.entries(registryOnly(sent))) {
    const to = read.pins[name];
    if (to === undefined) {
      return { kind: 'problem', message: `Bun did not resolve ${name}.` };
    }
    if (to !== from) {
      changes.push({ name, from, to });
    }
  }
  return { kind: 'changes', changes };
}

// The text of a package.json with the versions of the changes as dev
// dependencies, written with two spaces and a final newline, in the file's key
// order. The text itself when there are no changes or it is not a JSON object.
export function withPins(text: string, changes: readonly PinChange[]): string {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return text;
  }
  if (changes.length === 0 || !isRecord(json)) {
    return text;
  }
  const devDependencies = isRecord(json['devDependencies']) ? json['devDependencies'] : {};
  return `${JSON.stringify(
    {
      ...json,
      devDependencies: {
        ...devDependencies,
        ...Object.fromEntries(changes.map(({ name, to }) => [name, to])),
      },
    },
    undefined,
    2,
  )}\n`;
}

// The placeholder in the template's starting files for the project's name.
const namePlaceholder = '{{name}}';

// The project name that stands in for the placeholder while Bun resolves the
// template's lockfile.
const stand = 'template';

// The text with the name placeholder replaced by the stand-in name, so that
// Bun can read it.
export function fillName(text: string): string {
  return text.replaceAll(namePlaceholder, stand);
}

export const UNFILLED_KINDS = ['text', 'problem'] as const;
export type UnfilledKind = (typeof UNFILLED_KINDS)[number];

export interface UnfilledBase {
  readonly kind: UnfilledKind;
}

export interface UnfilledText extends UnfilledBase {
  readonly kind: 'text';
  readonly text: string;
}

export interface UnfilledProblem extends UnfilledBase {
  readonly kind: 'problem';
  readonly message: string;
}

export type Unfilled = UnfilledText | UnfilledProblem;

// The lockfile text that Bun wrote for the stand-in name, with the placeholder
// back in the one place where the workspace's name is, which is the package's
// name with the suffix after the placeholder in the template's package.json.
export function unfillName(lockText: string, workspaceName: string): Unfilled {
  const written = `"name": "${fillName(workspaceName)}"`;
  const parts = lockText.split(written);
  if (parts.length !== 2) {
    return {
      kind: 'problem',
      message: `The lockfile has ${String(parts.length - 1)} places with ${written}, not one.`,
    };
  }
  return { kind: 'text', text: parts.join(`"name": "${workspaceName}"`) };
}

// The text of a package.json's name, or undefined when it has none.
export function packageName(text: string): string | undefined {
  try {
    const json: unknown = JSON.parse(text);
    return isRecord(json) && typeof json['name'] === 'string' ? json['name'] : undefined;
  } catch {
    return undefined;
  }
}

// The line that reports one pin: name: old → new.
export function changeLine(change: PinChange): string {
  return `  ${change.name}: ${change.from} → ${change.to}`;
}

// The lines that report the template: its changes, or that it is up to date.
// A check shows nothing when it is up to date.
export function depsReportLines(changes: readonly PinChange[], check: boolean): string[] {
  if (changes.length === 0) {
    return check ? [] : ['== template', '  up to date'];
  }
  return ['== template', ...changes.map(changeLine)];
}

// The commit message of the template's update.
export function depsCommitMessage(changes: readonly PinChange[]): string {
  return [
    "Update the template's pinned dev dependencies",
    '',
    ...changes.map((change) => changeLine(change).trim()),
  ].join('\n');
}

// The line that sums up a check of the template's pins, or an update of them.
export function depsSummaryLine(changed: number, check: boolean): string {
  if (changed === 0) {
    return "All the template's pinned dev dependencies are up to date.";
  }
  const pins = changed === 1 ? 'pin' : 'pins';
  return check
    ? `Newer versions are available for ${changed} template ${pins}.`
    : `Updated ${changed} template ${pins}.`;
}
