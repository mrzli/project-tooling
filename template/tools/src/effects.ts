import { couldNotStart, exitCode, type Step } from './bootstrap';
import type { ProgramEnd } from './verify';

// The real effects of the commands, which run-dev.ts passes to their policy.

// Runs a step with the terminal's input and output, and returns how it ended.
export async function runStep(step: Step): Promise<ProgramEnd> {
  let child: Bun.Subprocess<'inherit', 'inherit', 'inherit'>;
  try {
    child = Bun.spawn([...step.argv], {
      cwd: step.cwd,
      stdin: 'inherit',
      stdout: 'inherit',
      stderr: 'inherit',
    });
  } catch (error) {
    return { status: 1, problem: couldNotStart(step, error) };
  }
  const status = exitCode(await child.exited, child.signalCode);
  return { status, problem: status === 0 ? undefined : `exit status ${status}` };
}
