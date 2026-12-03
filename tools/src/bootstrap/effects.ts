// Copied from mrzli/project-tooling by its sync. Edit it there.
import {
  lstat,
  mkdir,
  readdir,
  readFile,
  readlink,
  rmdir,
  stat,
  symlink,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { dirname, isAbsolute } from 'node:path';

import type { InstallEffects } from './install';
import type { LinkEffects } from './links';
import { couldNotStart, type EndSignal, programEnd } from './program-end';
import type { Environment, InheritedEnd, NotStarted, StartFailure, Step, StepEnd } from './steps';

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
    ...linkEffects,
    runStepToStderr: (step) => runStepToStderr(step, environment),
  };
}

// The real effects of linkLibraries.
export const linkEffects: LinkEffects = {
  pathExists,
  readLink,
  replaceLink,
  listFolder,
  removeLink,
  removeEmptyFolder,
};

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

// Receives each message that a program sends through its IPC channel, such as
// one that passes it on to this process's parent.
export type Relay = (message: unknown) => void;

// The IPC channel to a program that Bun.spawn starts, as Bun documents for its
// ipc and onDisconnect options: onMessage receives each message that the
// program sends, and onDisconnect is called when the channel closes.
export interface Channel {
  readonly onMessage: Relay;
  readonly onDisconnect: () => void;
}

// Starts the step's program in environment, with stdio, and with an IPC
// channel when one is given. A program that is not
// found, or not executable where it is looked up, ends with the shell's status
// 127. It is looked for first, as Bun documents for Bun.spawn, because Bun
// does not document the error that Bun.spawn throws for one.
export function startProgram<
  const In extends Bun.Spawn.Writable,
  const Out extends Bun.Spawn.Readable,
  const Err extends Bun.Spawn.Readable,
>(
  step: Step,
  environment: Environment,
  stdio: Stdio<In, Out, Err>,
  channel?: Channel,
): Promise<Start<Bun.Subprocess<In, Out, Err>>> {
  const options = { cwd: step.cwd, env: { ...environment }, ...stdio };
  return startWith(step, environment, () =>
    channel === undefined
      ? Bun.spawn([...step.argv], options)
      : Bun.spawn([...step.argv], {
          ...options,
          ipc: (message: unknown) => {
            channel.onMessage(message);
          },
          onDisconnect: channel.onDisconnect,
        }),
  );
}

// Starts the step's program with spawn, once it is found as startProgram
// says.
async function startWith<Child>(
  step: Step,
  environment: Environment,
  spawn: () => Child,
): Promise<Start<Child>> {
  const failure = await findProgram(step, environment);
  if (failure !== undefined) {
    return { kind: 'not-started', end: couldNotStart(step, failure) };
  }
  try {
    return { kind: 'started', child: spawn() };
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

// The disconnect of a relayed program's channel needs no reaction.
function ignoreDisconnect(): void {}

// Runs the step in environment, with the terminal's input and output. With a
// relay, the program gets an IPC channel, as Bun documents for Bun.spawn's
// ipc, and each message it sends goes to the relay.
export async function runInherited(
  step: Step,
  environment: Environment,
  relay: Relay | undefined,
): Promise<InheritedEnd> {
  const start = await startProgram(
    step,
    environment,
    { stdin: 'inherit', stdout: 'inherit', stderr: 'inherit' },
    relay === undefined ? undefined : { onMessage: relay, onDisconnect: ignoreDisconnect },
  );
  if (start.kind === 'not-started') {
    return { kind: 'not-started', status: start.end.status, problem: start.end.problem };
  }
  const { child } = start;
  const status = await child.exited;
  return { kind: 'ended', exitCode: programEnd(status, child.signalCode).status };
}

// Why the step's program can't be started, or undefined when it is there to
// start. A name is looked up with Bun.which in the PATH of environment, as
// Bun.spawn finds it when given an environment, or in the default PATH when
// environment has none, as Bun.spawn does then. A relative path is looked up
// from the step's folder, as Bun.which documents for its cwd. Bun.which does
// not document an absolute path, such as process.execPath, so that is checked
// as a file instead.
async function findProgram(
  step: Step,
  environment: Environment,
): Promise<StartFailure | undefined> {
  const program = step.argv[0];
  if (isAbsolute(program)) {
    return fileFailure(program);
  }
  const path = environment['PATH'];
  const options = path === undefined ? { cwd: step.cwd } : { PATH: path, cwd: step.cwd };
  return Bun.which(program, options) === null ? { kind: 'not-found' } : undefined;
}

// Why no program can be started from the path, or undefined when a file, or a
// link to one, is there. Nothing there is not found. Any other problem reading
// the path, such as one too long or a folder that can't be read, is the
// error.
async function fileFailure(path: string): Promise<StartFailure | undefined> {
  try {
    return (await stat(path)).isFile() ? undefined : { kind: 'not-found' };
  } catch (error) {
    if (hasCode(error, 'ENOENT') || hasCode(error, 'ENOTDIR')) {
      return { kind: 'not-found' };
    }
    return { kind: 'error', error };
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

// Removes only a symbolic link at the path, so that anything else there
// makes it throw and stays as it is.
async function replaceLink(path: string, target: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  if (await pathExists(path)) {
    await removeLink(path);
  }
  await symlink(target, path);
}

// The names of what a folder holds, or undefined when the path is missing or
// is not a folder, a symbolic link to a folder counting as not a folder.
async function listFolder(path: string): Promise<readonly string[] | undefined> {
  try {
    return (await lstat(path)).isDirectory() ? await readdir(path) : undefined;
  } catch (error) {
    if (hasCode(error, 'ENOENT') || hasCode(error, 'ENOTDIR')) {
      return undefined;
    }
    throw error;
  }
}

// Removes the symbolic link at the path, and throws for anything else there.
async function removeLink(path: string): Promise<void> {
  if (!(await lstat(path)).isSymbolicLink()) {
    throw new Error(`${path} is not a symbolic link`);
  }
  await unlink(path);
}

// Removes an empty folder, and throws for anything else there.
async function removeEmptyFolder(path: string): Promise<void> {
  await rmdir(path);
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
