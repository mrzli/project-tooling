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
  let child: Bun.Subprocess<'ignore', 'pipe', 'inherit'>;
  try {
    child = Bun.spawn([...step.argv], {
      cwd: step.cwd,
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'inherit',
    });
  } catch (error) {
    return { problem: couldNotStart(step, error), stdout: '' };
  }
  const [stdout, status] = await Promise.all([new Response(child.stdout).text(), child.exited]);
  return ended(step, exitCode(status, child.signalCode), stdout);
}

// Runs a program with the terminal's input and output, in the environment
// given, and returns its exit code, as exitCode gives it.
export async function runInherited(
  argv: readonly [string, ...string[]],
  environment: Readonly<Record<string, string | undefined>>,
): Promise<number> {
  const child = Bun.spawn([...argv], {
    env: { ...environment },
    stdin: 'inherit',
    stdout: 'inherit',
    stderr: 'inherit',
  });
  const status = await child.exited;
  return exitCode(status, child.signalCode);
}

// The exit code of a program that ended with status, or that the signal
// ended: 128 plus the signal's number, as in a shell.
export function exitCode(status: number, signal: NodeJS.Signals | number | null): number {
  if (signal === null) {
    return status;
  }
  return signalBase + (typeof signal === 'number' ? signal : constants.signals[signal]);
}

// What went wrong when a step's program could not be started, such as a
// program that is not installed.
export function couldNotStart(step: Step, error: unknown): string {
  return `could not start ${step.argv[0]} for ${step.name}: ${String(error)}`;
}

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
  let child: Bun.Subprocess<'ignore', number, 'inherit'>;
  try {
    child = Bun.spawn([...step.argv], {
      cwd: step.cwd,
      stdin: 'ignore',
      stdout: 2,
      stderr: 'inherit',
    });
  } catch (error) {
    return { problem: couldNotStart(step, error), stdout: '' };
  }
  const status = await child.exited;
  return ended(step, exitCode(status, child.signalCode), '');
}

function ended(step: Step, status: number, stdout: string): StepEnd {
  return status === 0
    ? { problem: undefined, stdout }
    : { problem: `${step.name} failed (exit status ${status})`, stdout };
}

function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}
