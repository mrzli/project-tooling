import { describe, expect, it } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { DevInput } from '../src/bootstrap';
import { type DevEffects, runParsed } from '../src/dispatch';
import { fakeInput } from './fake-input';

// Effects whose runStep records the steps and ends each with a success.
function effectsOf(input: DevInput) {
  const steps: string[] = [];
  const effects: DevEffects = {
    ...input.output,
    runStep: async (step) => {
      steps.push(step.name);
      return { status: 0, problem: undefined };
    },
  };
  return { effects, steps };
}

describe('dispatch', () => {
  describe('runParsed()', () => {
    const verify: Parameters<typeof runParsed>[0] = {
      name: 'verify',
      options: {},
      positionals: {},
    };

    it('sends the messages of a command to the parent in a logged run', async () => {
      const sent: unknown[] = [];
      const { input, outLines } = fakeInput(['verify'], {
        environment: { DEV_LOGGED_RUN: '1' },
        sendToParent: (message) => sent.push(message),
      });
      const { effects, steps } = effectsOf(input);
      expect(await runParsed(verify, ['verify'], input, effects)).toBe(0);
      expect(steps[0]).toBe('git diff --check');
      expect(sent[0]).toEqual({ stream: 'out', text: '== git diff --check' });
      expect(outLines).toEqual([]);
    });

    it('prints the messages of a command when there is no parent', async () => {
      const { input, outLines } = fakeInput(['verify']);
      const { effects } = effectsOf(input);
      expect(await runParsed(verify, [], input, effects)).toBe(0);
      expect(outLines[0]).toBe('== git diff --check');
    });

    it('runs a listed command as a logged run outside one', async () => {
      const project = await mkdtemp(join(tmpdir(), 'dispatch-'));
      try {
        expect(Bun.spawnSync(['git', 'init', '--quiet'], { cwd: project }).exitCode).toBe(0);
        const { input, errLines } = fakeInput(['verify'], {
          projectFolder: project,
          environment: { PATH: Bun.env['PATH'] },
          restart: ['no-such-program-x1'],
        });
        const { effects, steps } = effectsOf(input);
        expect(await runParsed(verify, ['verify'], input, effects)).toBe(127);
        expect(steps).toEqual([]);
        expect(errLines.join('\n')).toContain('no-such-program-x1 was not found');
      } finally {
        await rm(project, { recursive: true, force: true });
      }
    });

    it('runs a listed command itself inside a logged run', async () => {
      const { input } = fakeInput(['verify'], {
        environment: { DEV_LOGGED_RUN: '1' },
        restart: ['no-such-program-x1'],
      });
      const { effects, steps } = effectsOf(input);
      expect(await runParsed(verify, ['verify'], input, effects)).toBe(0);
      expect(steps[0]).toBe('git diff --check');
    });
  });
});
