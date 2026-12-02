import {
  couldNotStart,
  type Environment,
  type ProgramEnd,
  programEnd,
  type Step,
} from './bootstrap';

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
