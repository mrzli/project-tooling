import { join } from 'node:path';

// The policy of bin/dev verify: the programs it runs, in order. The policy is
// pure, and runSteps runs steps through the effects it is given: effects.ts
// has the real ones.

// The export condition through which the tools read the linked libraries'
// TypeScript source, which bun test needs as bin/dev does.
const sourceCondition = '@mrzli-jslib/source';

// A program that a command runs, without a shell.
export interface Step {
  // What the step is called in the output.
  readonly name: string;
  // The folder to run it in.
  readonly cwd: string;
  readonly argv: readonly [string, ...string[]];
}

// How a program ended.
export interface ProgramEnd {
  // Its exit status: 128 plus the number of the signal that ended it, or 1
  // when it could not be started.
  readonly status: number;
  // What went wrong, or undefined when it succeeded.
  readonly problem: string | undefined;
}

// What running steps uses of the outside world.
export interface StepEffects {
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
  // Runs a step with its output on the terminal.
  readonly runStep: (step: Step) => Promise<ProgramEnd>;
}

// Runs the steps in order, and stops at the first that fails. Returns the exit
// code: 0 when all succeeded, or the failed step's status. A name is shown
// before each step when more than one runs.
export async function runSteps(steps: readonly Step[], effects: StepEffects): Promise<number> {
  for (const step of steps) {
    if (steps.length > 1) {
      effects.out(`== ${step.name}`);
    }
    const end = await effects.runStep(step);
    if (end.problem !== undefined) {
      effects.err(`${step.name} failed: ${end.problem}`);
      return end.status;
    }
  }
  return 0;
}

// The steps of bin/dev verify, in order: the whitespace checks of Git on the
// worktree and the index, the format check, lint, the type check and the
// tests.
export function verifySteps(projectFolder: string): Step[] {
  const tools = join(projectFolder, 'tools');
  return [
    { name: 'git diff --check', cwd: projectFolder, argv: ['git', 'diff', '--check'] },
    {
      name: 'git diff --cached --check',
      cwd: projectFolder,
      argv: ['git', 'diff', '--cached', '--check'],
    },
    { name: 'format check', cwd: tools, argv: [packageProgram(tools, 'oxfmt'), '--check'] },
    { name: 'lint', cwd: tools, argv: [packageProgram(tools, 'oxlint'), '--deny-warnings'] },
    { name: 'type check', cwd: tools, argv: [packageProgram(tools, 'tsc'), '--noEmit'] },
    { name: 'tests', cwd: tools, argv: ['bun', 'test', `--conditions=${sourceCondition}`] },
  ];
}

// A program installed in the tools' packages.
function packageProgram(toolsFolder: string, name: string): string {
  return join(toolsFolder, 'node_modules/.bin', name);
}
