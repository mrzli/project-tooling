import { describe, expect, it } from 'bun:test';

import type { Step } from '../src/bootstrap';
import { type ProgramEnd, runSteps, verifySteps } from '../src/verify';

const project = '/p/project';

// Fake effects that record the lines shown and end each step as ends says, by
// its name, or with success.
function effectsOf(ends: Readonly<Record<string, ProgramEnd>> = {}) {
  const shown: string[] = [];
  const ran: string[] = [];
  return {
    shown,
    ran,
    effects: {
      out: (line: string) => {
        shown.push(`out: ${line}`);
      },
      err: (line: string) => {
        shown.push(`err: ${line}`);
      },
      runStep: (step: Step) => {
        ran.push(step.name);
        return Promise.resolve(ends[step.name] ?? { status: 0, problem: undefined });
      },
    },
  };
}

describe('verify', () => {
  describe('verifySteps()', () => {
    it("runs Git's whitespace checks, then the format check, lint, the type check and the tests", () => {
      const actual = verifySteps(project, '/runtime/bun');
      expect(actual.map(({ name, cwd, argv }) => [name, cwd, argv.join(' ')])).toEqual([
        ['git diff --check', project, 'git diff --check'],
        ['git diff --cached --check', project, 'git diff --cached --check'],
        ['format check', `${project}/tools`, `${project}/tools/node_modules/.bin/oxfmt --check`],
        ['lint', `${project}/tools`, `${project}/tools/node_modules/.bin/oxlint --deny-warnings`],
        ['type check', `${project}/tools`, `${project}/tools/node_modules/.bin/tsc --noEmit`],
        ['tests', `${project}/tools`, '/runtime/bun test --conditions=@mrzli-jslib/source'],
      ]);
    });
  });

  describe('runSteps()', () => {
    const steps: readonly Step[] = [
      { name: 'one', cwd: project, argv: ['one'] },
      { name: 'two', cwd: project, argv: ['two'] },
      { name: 'three', cwd: project, argv: ['three'] },
    ];

    it('runs every step, naming each, and returns 0 when all succeed', async () => {
      const world = effectsOf();
      expect(await runSteps(steps, world.effects)).toBe(0);
      expect(world.ran).toEqual(['one', 'two', 'three']);
      expect(world.shown).toEqual(['out: == one', 'out: == two', 'out: == three']);
    });

    it('stops at the first step that fails and returns its status', async () => {
      const world = effectsOf({ two: { status: 3, problem: 'exit status 3' } });
      expect(await runSteps(steps, world.effects)).toBe(3);
      expect(world.ran).toEqual(['one', 'two']);
      expect(world.shown.at(-1)).toBe('err: two failed: exit status 3');
    });

    it('names no step when only one runs', async () => {
      const world = effectsOf();
      expect(await runSteps(steps.slice(0, 1), world.effects)).toBe(0);
      expect(world.shown).toEqual([]);
    });
  });
});
