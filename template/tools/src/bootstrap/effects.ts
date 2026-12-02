// Copied from mrzli/project-tooling by its sync. Edit it there.
import { lstat, mkdir, readFile, readlink, rm, symlink, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import type { InstallEffects } from './install';
import { couldNotStart, type EndSignal, programEnd } from './program-end';
import type { Environment, InheritedEnd, Step, StepEnd } from './steps';

// The real effects of the start-up. They use no packages of the tools' own, so
// that bin/dev can run them before the packages are installed. Every program
// runs in the environment it is given, never in this process's own.

// The real effects of ensureToolPackages, with err for its messages, running
// programs in environment.
export function installEffects(
  err: (line: string) => void,
  environment: Environment,
): InstallEffects {
  return {
    err,
    readText,
    writeText: (path, content) => writeFile(path, content),
    pathExists,
    readLink,
    replaceLink,
    runStepToStderr: (step) => runStepToStderr(step, environment),
  };
}

// Runs the step in environment, with its standard output returned and its
// standard error output on the terminal's.
export async function runStepCaptured(step: Step, environment: Environment): Promise<StepEnd> {
  let child: Bun.Subprocess<'ignore', 'pipe', 'inherit'>;
  try {
    child = Bun.spawn([...step.argv], {
      cwd: step.cwd,
      env: { ...environment },
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'inherit',
    });
  } catch (error) {
    return { problem: couldNotStart(step, error), stdout: '' };
  }
  const [stdout, status] = await Promise.all([new Response(child.stdout).text(), child.exited]);
  return ended(step, status, child.signalCode, stdout);
}

// Runs the step in environment, with the terminal's input and output.
export async function runInherited(step: Step, environment: Environment): Promise<InheritedEnd> {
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
    return { kind: 'not-started', problem: couldNotStart(step, error) };
  }
  const status = await child.exited;
  return { kind: 'ended', exitCode: programEnd(status, child.signalCode).status };
}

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

// Runs the step in environment, with its standard output on the terminal's
// standard error output (file descriptor 2).
async function runStepToStderr(step: Step, environment: Environment): Promise<StepEnd> {
  let child: Bun.Subprocess<'ignore', number, 'inherit'>;
  try {
    child = Bun.spawn([...step.argv], {
      cwd: step.cwd,
      env: { ...environment },
      stdin: 'ignore',
      stdout: 2,
      stderr: 'inherit',
    });
  } catch (error) {
    return { problem: couldNotStart(step, error), stdout: '' };
  }
  const status = await child.exited;
  return ended(step, status, child.signalCode, '');
}

function ended(step: Step, status: number, signal: EndSignal, stdout: string): StepEnd {
  const { problem } = programEnd(status, signal);
  return {
    problem: problem === undefined ? undefined : `${step.name} failed (${problem})`,
    stdout,
  };
}

function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}
