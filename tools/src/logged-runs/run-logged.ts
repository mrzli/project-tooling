// Copied from mrzli/project-tooling by its sync. Edit it there.
import { mkdir, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

import {
  type DevInput,
  type DevOutput,
  type Environment,
  programEnd,
  runStepCaptured,
  startProgram,
} from '../bootstrap';
import { failureMessage, failureTailLines, keepEnd, tail } from './failure';
import { keptLogs, logFileName, logsToRemove } from './log-files';
import { type LogWriter, logWriter } from './log-writer';
import { loggedRunVariable } from './logged-run-variable';
import { isReport } from './report';
import { passingOnStops } from './stops';

// The parent's side of a logged run: a command whose full output goes to a
// log runs as a child process of bin/dev, the command itself, with
// loggedRunVariable set. The terminal shows only what the command reports
// through reporter, its progress and its summary, then the log's path.

// The folder of a command's logs, in the project's folder.
const logsFolder = ['.scratch', 'temp', 'logs'] as const;

// The logged command: its name, which names its log folder, and whether the
// terminal shows its whole output too.
export interface LoggedRun {
  readonly command: string;
  // With full, the child's output goes to the terminal as it comes, bytes as
  // they are, through DevOutput's writeOut and writeErr, and the child gets
  // no IPC channel, so its reports go to its output.
  readonly full: boolean;
}

// What runLogged uses of DevInput.
export type LoggedRunInput = Pick<
  DevInput,
  'restart' | 'words' | 'projectFolder' | 'environment' | 'output' | 'events' | 'now'
>;

// Runs bin/dev again as a child process with the same words, in the
// environment with loggedRunVariable on top, and writes its output and its
// reports to a new log in the command's folder. Prints the reports, the whole
// output with full, a failure's status and the end of its standard error, and
// the log's path. Keeps the newest logs. Returns the child's exit status.
// While it waits, SIGINT is ignored, because the terminal sends it to the
// child too, and the other stop signals go on to the child.
export async function runLogged(run: LoggedRun, input: LoggedRunInput): Promise<number> {
  const { command } = run;
  const { output } = input;
  const folder = join(input.projectFolder, ...logsFolder, command);
  await mkdir(folder, { recursive: true });
  const branch = await branchName(input.projectFolder, input.environment);
  const path = await freeLogPath(folder, new Date(input.now()), branch);
  const log = logWriter(path);
  let errorsEnd = '';
  let ended: ChildEnd;
  try {
    ended = await runChild(run, input, log, (text) => {
      errorsEnd = keepEnd(errorsEnd, text, failureTailLines);
    });
  } finally {
    await log.end();
  }
  if (!ended.started) {
    // The problem is printed, and no log exists.
    return ended.status;
  }
  await pruneLogs(folder);
  if (ended.status !== 0) {
    output.err(failureMessage(command, ended.status, tail(errorsEnd, failureTailLines)));
  }
  output.out(`Log: ${path}`);
  return ended.status;
}

// How the child ended: its exit status, and whether it was started. A child
// that could not be started has no output to log.
interface ChildEnd {
  readonly started: boolean;
  readonly status: number;
}

// Starts the child and waits for it and its output, which goes to the log,
// its standard error's text also to keepErrors. A start that failed has its
// problem printed here.
async function runChild(
  { full }: LoggedRun,
  input: LoggedRunInput,
  log: LogWriter,
  keepErrors: (text: string) => void,
): Promise<ChildEnd> {
  const { output } = input;
  // Resolved once the IPC channel is closed, after which the child delivers
  // no more messages. Without full there is no channel to wait for.
  const { promise: disconnected, resolve: disconnect } = Promise.withResolvers<void>();
  const channel = full
    ? undefined
    : {
        onMessage: (message: unknown): void => {
          if (isReport(message)) {
            log.write(`${message.text}\n`);
            (message.stream === 'out' ? output.out : output.err)(message.text);
          }
        },
        onDisconnect: disconnect,
      };
  if (channel === undefined) {
    disconnect();
  }
  const start = await startProgram(
    {
      name: 'the logged run',
      cwd: input.projectFolder,
      argv: [...input.restart, ...input.words],
    },
    { ...input.environment, [loggedRunVariable]: '1' },
    { stdin: 'inherit', stdout: 'pipe', stderr: 'pipe' },
    channel,
  );
  if (start.kind === 'not-started') {
    output.err(start.end.problem);
    return { started: false, status: start.end.status };
  }
  const { child } = start;
  const stopPassing = passingOnStops(input.events, child);
  try {
    log.open();
    await Promise.all([
      copyStream(child.stdout, log.write, full ? output.writeOut : undefined, () => {}),
      copyStream(child.stderr, log.write, full ? output.writeErr : undefined, keepErrors),
      disconnected,
    ]);
    return { started: true, status: programEnd(await child.exited, child.signalCode).status };
  } catch (error) {
    // The child must not be left running unread when the log can't be opened
    // or the output can't be passed on.
    child.kill();
    await child.exited;
    throw error;
  } finally {
    stopPassing();
  }
}

// Writes the stream to the log as it comes, and to the terminal when there is
// a writer for it, and gives each chunk's text to keep.
async function copyStream(
  stream: ReadableStream<Uint8Array>,
  write: (chunk: Uint8Array) => void,
  terminal: DevOutput['writeOut'] | undefined,
  keep: (text: string) => void,
): Promise<void> {
  const decoder = new TextDecoder();
  for await (const chunk of stream) {
    write(chunk);
    terminal?.(chunk);
    keep(decoder.decode(chunk, { stream: true }));
  }
}

// The branch the project's folder has checked out, or undefined for none,
// such as a detached HEAD.
async function branchName(
  projectFolder: string,
  environment: Environment,
): Promise<string | undefined> {
  const end = await runStepCaptured(
    {
      name: 'git symbolic-ref',
      cwd: projectFolder,
      argv: ['git', 'symbolic-ref', '--quiet', '--short', 'HEAD'],
    },
    environment,
  );
  const name = end.stdout.trim();
  return end.problem === undefined && name !== '' ? name : undefined;
}

// The first path in the folder that no log holds yet, for the run's start.
async function freeLogPath(
  folder: string,
  start: Date,
  branch: string | undefined,
): Promise<string> {
  for (let copy = 1; ; copy++) {
    const path = join(folder, logFileName(start, branch, copy));
    if (!(await Bun.file(path).exists())) {
      return path;
    }
  }
}

async function pruneLogs(folder: string): Promise<void> {
  const names = await readdir(folder);
  await Promise.all(
    logsToRemove(names, keptLogs).map((name) => rm(join(folder, name), { force: true })),
  );
}
