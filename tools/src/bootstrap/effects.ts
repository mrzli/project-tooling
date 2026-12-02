// Copied from mrzli/project-tooling by its sync. Edit it there.
import { lstat, mkdir, readFile, readlink, rm, symlink, writeFile } from 'node:fs/promises';
import { constants } from 'node:os';
import { dirname } from 'node:path';

import type { InstallEffects } from './install';
import type { Step, StepEnd } from './steps';

// The real effects of the start-up. They use no packages of the tools' own, so
// that bin/dev can run them before the packages are installed.

// The real effects of ensureToolPackages, with err for its messages.
export function installEffects(err: (line: string) => void): InstallEffects {
  return {
    err,
    readText,
    writeText: (path, content) => writeFile(path, content),
    pathExists,
    readLink,
    replaceLink,
    runStepToStderr,
  };
}

// Runs the step with its standard output returned and its standard error
// output on the terminal's.
export async function runStepCaptured(step: Step): Promise<StepEnd> {
  const child = Bun.spawn([...step.argv], {
    cwd: step.cwd,
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'inherit',
  });
  const [stdout, status] = await Promise.all([new Response(child.stdout).text(), child.exited]);
  return ended(step, status, stdout);
}

// Runs a program with the terminal's input and output, in the environment
// given, and returns its exit code: 128 plus the signal's number when a
// signal ended it.
export async function runInherited(
  argv: readonly string[],
  environment: Readonly<Record<string, string | undefined>>,
): Promise<number> {
  const child = Bun.spawn([...argv], {
    env: { ...environment },
    stdin: 'inherit',
    stdout: 'inherit',
    stderr: 'inherit',
  });
  const status = await child.exited;
  const signal = child.signalCode;
  if (signal === null) {
    return status;
  }
  return signalBase + (typeof signal === 'number' ? signal : constants.signals[signal]);
}

// The exit code of a program that a signal ended is this plus the signal's
// number, as in a shell.
const signalBase = 128;

async function readText(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (hasCode(error, 'ENOENT')) {
      return undefined;
    }
    throw error;
  }
}

// Whether something is at the path, a link counting as itself.
async function pathExists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if (hasCode(error, 'ENOENT')) {
      return false;
    }
    throw error;
  }
}

async function readLink(path: string): Promise<string | undefined> {
  try {
    return await readlink(path);
  } catch (error) {
    // EINVAL: the path is not a symbolic link.
    if (hasCode(error, 'ENOENT') || hasCode(error, 'EINVAL')) {
      return undefined;
    }
    throw error;
  }
}

async function replaceLink(path: string, target: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await rm(path, { force: true });
  await symlink(target, path);
}

// Runs the step with its standard output on the terminal's standard error
// output (file descriptor 2).
async function runStepToStderr(step: Step): Promise<StepEnd> {
  const child = Bun.spawn([...step.argv], {
    cwd: step.cwd,
    stdin: 'ignore',
    stdout: 2,
    stderr: 'inherit',
  });
  return ended(step, await child.exited, '');
}

function ended(step: Step, status: number, stdout: string): StepEnd {
  return status === 0
    ? { problem: undefined, stdout }
    : { problem: `${step.name} failed (exit status ${status})`, stdout };
}

function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}
