// Copied from mrzli/project-tooling by its sync. Edit it there.
import { closeSync, openSync, writeSync } from 'node:fs';

import { startProgram } from './effects';
import { programEnd } from './program-end';
import type { CapturedEnd, Environment, InheritedEnd, Step } from './steps';

// Runners for the project's programs, built on startProgram. A program that is
// not found ends with the bootstrap's problem and the status 127, which the
// caller reports, never with an error thrown. Every program runs in the
// environment it is given.

// Runs the step without input, and gives its output and its errors.
export function runCaptured(step: Step, environment: Environment): Promise<CapturedEnd> {
  return runWithInput(step, environment, 'ignore');
}

// Runs the step with the text as its input, and gives its output and its
// errors.
export function runPiped(
  step: Step,
  environment: Environment,
  input: string,
): Promise<CapturedEnd> {
  return runWithInput(step, environment, new Response(input));
}

// Runs the step without input, with its output and its errors in the file,
// which it replaces. The file holds the problem of a program that cannot be
// started.
export async function runToFile(
  step: Step,
  environment: Environment,
  file: string,
): Promise<InheritedEnd> {
  const output = openSync(file, 'w');
  try {
    const start = await startProgram(step, environment, {
      stdin: 'ignore',
      stdout: output,
      stderr: output,
    });
    if (start.kind === 'not-started') {
      writeSync(output, `${start.end.problem}\n`);
      return { kind: 'not-started', status: start.end.status, problem: start.end.problem };
    }
    const { child } = start;
    const status = await child.exited;
    return { kind: 'ended', exitCode: programEnd(status, child.signalCode).status };
  } finally {
    closeSync(output);
  }
}

async function runWithInput(
  step: Step,
  environment: Environment,
  stdin: 'ignore' | Response,
): Promise<CapturedEnd> {
  const start = await startProgram(step, environment, { stdin, stdout: 'pipe', stderr: 'pipe' });
  if (start.kind === 'not-started') {
    return { kind: 'not-started', status: start.end.status, problem: start.end.problem };
  }
  const { child } = start;
  const [output, errors, status] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { kind: 'ended', status: programEnd(status, child.signalCode).status, output, errors };
}
