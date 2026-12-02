// Copied from mrzli/project-tooling by its sync. Edit it there.
import { lstat, mkdir, readFile, readlink, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute } from 'node:path';

import type { InstallEffects } from './install';
import { couldNotStart, type EndSignal, programEnd } from './program-end';
import type { Environment, InheritedEnd, NotStarted, Step, StepEnd } from './steps';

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

export const START_KINDS = ['started', 'not-started'] as const;
export type StartKind = (typeof START_KINDS)[number];

export interface StartBase {
  readonly kind: StartKind;
}

// The program runs as child.
export interface StartStarted<Child> extends StartBase {
  readonly kind: 'started';
  readonly child: Child;
}

// The program could not be started, and ended as end says.
export interface StartNotStarted extends StartBase {
  readonly kind: 'not-started';
  readonly end: NotStarted;
}

// How starting a program went.
export type Start<Child> = StartStarted<Child> | StartNotStarted;

// The standard streams of a program to start.
export interface Stdio<
  In extends Bun.Spawn.Writable,
  Out extends Bun.Spawn.Readable,
  Err extends Bun.Spawn.Readable,
> {
  readonly stdin: In;
  readonly stdout: Out;
  readonly stderr: Err;
}

// Starts the step's program in environment, with stdio. A program that is not
// found ends with the shell's status 127. It is looked for first, as Bun
// documents for Bun.spawn, because Bun does not document the error that
// Bun.spawn throws for one.
export async function startProgram<
  const In extends Bun.Spawn.Writable,
  const Out extends Bun.Spawn.Readable,
  const Err extends Bun.Spawn.Readable,
>(
  step: Step,
  environment: Environment,
  stdio: Stdio<In, Out, Err>,
): Promise<Start<Bun.Subprocess<In, Out, Err>>> {
  if (!(await programExists(step, environment))) {
    return { kind: 'not-started', end: couldNotStart(step, { kind: 'not-found' }) };
  }
  try {
    const child = Bun.spawn([...step.argv], { cwd: step.cwd, env: { ...environment }, ...stdio });
    return { kind: 'started', child };
  } catch (error) {
    return { kind: 'not-started', end: couldNotStart(step, { kind: 'error', error }) };
  }
}

// Runs the step in environment, with its standard output returned and its
// standard error output on the terminal's.
export async function runStepCaptured(step: Step, environment: Environment): Promise<StepEnd> {
  const start = await startProgram(step, environment, {
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'inherit',
  });
  if (start.kind === 'not-started') {
    return { problem: start.end.problem, stdout: '' };
  }
  const { child } = start;
  const [stdout, status] = await Promise.all([new Response(child.stdout).text(), child.exited]);
  return ended(step, status, child.signalCode, stdout);
}

// Runs the step in environment, with the terminal's input and output.
export async function runInherited(step: Step, environment: Environment): Promise<InheritedEnd> {
  const start = await startProgram(step, environment, {
    stdin: 'inherit',
    stdout: 'inherit',
    stderr: 'inherit',
  });
  if (start.kind === 'not-started') {
    return { kind: 'not-started', status: start.end.status, problem: start.end.problem };
  }
  const { child } = start;
  const status = await child.exited;
  return { kind: 'ended', exitCode: programEnd(status, child.signalCode).status };
}

// Whether the step's program exists. A name is looked up with Bun.which in the
// PATH of environment, as Bun.spawn finds it when given an environment, and a
// relative path from the step's folder, as Bun.which documents for its cwd.
// Bun.which does not document an absolute path, such as process.execPath, so
// that is checked as a file instead.
async function programExists(step: Step, environment: Environment): Promise<boolean> {
  const program = step.argv[0];
  if (isAbsolute(program)) {
    return isFile(program);
  }
  // An unset PATH finds no program, rather than falling back to this
  // process's own PATH.
  return Bun.which(program, { PATH: environment['PATH'] ?? '', cwd: step.cwd }) !== null;
}

// Whether a file, or a link to one, is at the path.
async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch (error) {
    if (hasCode(error, 'ENOENT') || hasCode(error, 'ENOTDIR')) {
      return false;
    }
    throw error;
  }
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
  const start = await startProgram(step, environment, {
    stdin: 'ignore',
    stdout: 2,
    stderr: 'inherit',
  });
  if (start.kind === 'not-started') {
    return { problem: start.end.problem, stdout: '' };
  }
  const { child } = start;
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
