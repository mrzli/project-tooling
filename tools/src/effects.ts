import { copyFile, mkdir, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { constants } from 'node:os';
import { dirname, join, relative } from 'node:path';

import type { ProgramEnd, Step } from './verify';

// The real effects of the commands, which run-dev.ts passes to their policy.

// The exit code of a program that a signal ended is this plus the signal's
// number, as in a shell.
const signalBase = 128;

// Runs a step with the terminal's input and output, and returns how it ended.
export async function runStep(step: Step): Promise<ProgramEnd> {
  let child: Bun.Subprocess;
  try {
    child = Bun.spawn([...step.argv], {
      cwd: step.cwd,
      stdin: 'inherit',
      stdout: 'inherit',
      stderr: 'inherit',
    });
  } catch (error) {
    return { status: 1, problem: `could not start ${step.argv[0]}: ${String(error)}` };
  }
  const status = await child.exited;
  const signal = child.signalCode;
  if (signal !== null) {
    const number = typeof signal === 'number' ? signal : constants.signals[signal];
    return { status: signalBase + number, problem: `ended by signal ${signal}` };
  }
  return { status, problem: status === 0 ? undefined : `exit status ${status}` };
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

// Copies a file with its mode, with the folders it needs.
export async function copyFileWithFolders(from: string, to: string): Promise<void> {
  await mkdir(dirname(to), { recursive: true });
  await copyFile(from, to);
}

// Removes a folder with its contents, if it is there.
export async function removeFolder(path: string): Promise<void> {
  await rm(path, { recursive: true, force: true });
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

function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}
