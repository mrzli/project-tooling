import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';

import {
  couldNotStart,
  type Environment,
  type ProgramEnd,
  programEnd,
  type Step,
} from './bootstrap';
import type { TemplateFile } from './project-files';

// The real effects of the commands, which run-dev.ts passes to their policy.

// Runs a step in environment, with the terminal's input and output, and
// returns how it ended.
export async function runStep(step: Step, environment: Environment): Promise<ProgramEnd> {
  let child: Bun.Subprocess<'inherit', 'inherit', 'inherit'>;
  try {
    child = Bun.spawn([...step.argv], {
      cwd: step.cwd,
      env: { ...environment },
      stdin: 'inherit',
      stdout: 'inherit',
      stderr: 'inherit',
    });
  } catch (error) {
    return { status: 1, problem: couldNotStart(step, error) };
  }
  const status = await child.exited;
  return programEnd(status, child.signalCode);
}

// Reads a file of a commit in the Git repository at folder, as bytes. object
// names it as <commit>:<path>. Throws when Git fails.
export async function readCommittedFile(
  folder: string,
  object: string,
  environment: Environment,
): Promise<Uint8Array> {
  const argv = ['git', 'show', '--no-textconv', object];
  const child = Bun.spawn(argv, {
    cwd: folder,
    env: { ...environment },
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'inherit',
  });
  const [bytes, status] = await Promise.all([
    new Response(child.stdout).arrayBuffer(),
    child.exited,
  ]);
  if (status !== 0) {
    throw new Error(`${argv.join(' ')} failed in ${folder} with exit status ${String(status)}`);
  }
  return new Uint8Array(bytes);
}

// Reads a text file, or returns undefined when it is missing.
export async function readText(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (hasCode(error, 'ENOENT')) {
      return undefined;
    }
    throw error;
  }
}

// Writes a file, with the folders it needs.
export async function writeText(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
}

// The bits of a file's mode that are its permissions, such as 0o755.
const permissionBits = 0o777;

// Reads a file's bytes, or returns undefined when it is missing.
async function readBytes(path: string): Promise<Uint8Array | undefined> {
  try {
    return await readFile(path);
  } catch (error) {
    if (hasCode(error, 'ENOENT')) {
      return undefined;
    }
    throw error;
  }
}

// Reads a file's bytes with its permission bits, or returns undefined when it
// is missing.
export async function readTemplateFile(path: string): Promise<TemplateFile | undefined> {
  const bytes = await readBytes(path);
  return bytes === undefined
    ? undefined
    : { bytes, mode: (await stat(path)).mode & permissionBits };
}

// Writes a file with its permission bits, with the folders it needs. It sets
// the bits after writing, because writeFile's mode applies only to a new file
// and the process's umask reduces it.
export async function writeFileWithMode(
  path: string,
  bytes: Uint8Array,
  mode: number,
): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, bytes);
  await chmod(path, mode);
}

// Removes a file, if it is there.
export async function removeFile(path: string): Promise<void> {
  await rm(path, { force: true });
}

// Removes a folder with its contents, if it is there.
export async function removeFolder(path: string): Promise<void> {
  await rm(path, { recursive: true, force: true });
}

// Makes a new, empty folder in the system's temporary folder, its name
// starting with prefix, and returns its path.
export function makeTemporaryFolder(prefix: string): Promise<string> {
  return mkdtemp(join(tmpdir(), prefix));
}

// Makes a new, empty folder in the system's temporary folder, calls use with
// its path, and removes the folder afterward, also when use throws.
export async function withScratchFolder<Result>(
  use: (folder: string) => Promise<Result>,
): Promise<Result> {
  const folder = await makeTemporaryFolder('project-tooling-');
  try {
    return await use(folder);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

// Makes the path a symbolic link to the target, with the folders it needs.
export async function makeLink(path: string, target: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await symlink(target, path);
}

// The paths of the files below a folder, relative to it, sorted, or none when
// the folder is missing.
export async function listFiles(folder: string): Promise<readonly string[]> {
  try {
    const entries = await readdir(folder, { recursive: true, withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile())
      .map((entry) => relative(folder, join(entry.parentPath, entry.name)))
      .toSorted();
  } catch (error) {
    if (hasCode(error, 'ENOENT')) {
      return [];
    }
    throw error;
  }
}

export const PATH_KINDS = ['folder', 'other', 'missing'] as const;
export type PathKind = (typeof PATH_KINDS)[number];

// What is at the path, following links: a folder, something else, or nothing.
export async function pathKind(path: string): Promise<PathKind> {
  try {
    return (await stat(path)).isDirectory() ? 'folder' : 'other';
  } catch (error) {
    if (hasCode(error, 'ENOENT')) {
      return 'missing';
    }
    throw error;
  }
}

function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}
