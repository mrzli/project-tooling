import {
  type Environment,
  type ProgramEnd,
  programEnd,
  type Step,
  startProgram,
} from './bootstrap';

// The real effects of the commands, which run-dev.ts passes to their policy.

// Runs a step in environment, with the terminal's input and output, and
// returns how it ended.
export async function runStep(step: Step, environment: Environment): Promise<ProgramEnd> {
  const start = await startProgram(step, environment, {
    stdin: 'inherit',
    stdout: 'inherit',
    stderr: 'inherit',
  });
  if (start.kind === 'not-started') {
    return start.end;
  }
  const { child } = start;
  const status = await child.exited;
  return programEnd(status, child.signalCode);
}
