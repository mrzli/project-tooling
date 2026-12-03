import { describe, expect, it } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { DevInput } from '../src/bootstrap';
import { type DevEffects, runDev, runParsed } from '../src/run-dev';

// An input with fake output, and what the output received.
function fakeInput(words: readonly string[], overrides: Partial<DevInput> = {}) {
  const written: string[] = [];
  const outLines: string[] = [];
  const errLines: string[] = [];
  const input: DevInput = {
    words,
    width: 80,
    processors: 1,
    projectFolder: '/p/project',
    ownerFolder: '/p/mrzli-jslib',
    workingFolder: '/p/project',
    temporaryFolder: '/tmp',
    environment: {},
    bun: '/runtime/bun',
    interactive: false,
    restart: ['bun', 'dev.ts'],
    output: {
      writeOut: (chunk) => {
        written.push(typeof chunk === 'string' ? chunk : new TextDecoder().decode(chunk));
      },
      writeErr: () => {},
      out: (line) => {
        outLines.push(line);
      },
      err: (line) => {
        errLines.push(line);
      },
    },
    now: () => 0,
    sendToParent: undefined,
    events: { on: () => undefined, off: () => undefined },
    exit: (code) => {
      throw new Error(`exit ${code}`);
    },
    ...overrides,
  };
  return { input, written, outLines, errLines };
}

// runDev with fake output, for the outcomes that run no command.
async function run(words: readonly string[]) {
  const { input, written, outLines, errLines } = fakeInput(words);
  const code = await runDev(input);
  return { code, written, outLines, errLines };
}

describe('run-dev', () => {
  describe('runDev()', () => {
    it('shows the full help as an error with exit code 2 for a bare bin/dev', async () => {
      const actual = await run([]);
      expect(actual.code).toBe(2);
      expect(actual.outLines).toEqual([]);
      expect(actual.errLines.join('\n')).toContain('Usage: bin/dev');
      expect(actual.errLines.join('\n')).toContain('verify');
    });

    it('shows the help on the standard output with exit code 0 for --help', async () => {
      const actual = await run(['--help']);
      expect(actual.code).toBe(0);
      expect(actual.outLines.join('\n')).toContain('Usage: bin/dev');
    });

    it('reports an unknown command with exit code 2', async () => {
      const actual = await run(['nothing']);
      expect(actual.code).toBe(2);
      expect(actual.errLines).not.toEqual([]);
    });

    it('writes the completion as it is', async () => {
      const actual = await run(['__complete', 've']);
      expect(actual).toEqual({ code: 0, written: ['words\nverify\n'], outLines: [], errLines: [] });
    });
  });

  describe('runParsed()', () => {
    const verify: Parameters<typeof runParsed>[0] = {
      name: 'verify',
      options: {},
      positionals: {},
    };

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

    it('sends the messages of a command to the parent in a logged run', async () => {
      const sent: unknown[] = [];
      const { input, outLines } = fakeInput(['verify'], {
        environment: { DEV_LOGGED_RUN: '1' },
        sendToParent: (message) => sent.push(message),
      });
      const { effects, steps } = effectsOf(input);
      expect(await runParsed(verify, ['verify'], input, effects)).toBe(0);
      expect(steps).toHaveLength(6);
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
      const project = await mkdtemp(join(tmpdir(), 'run-dev-'));
      try {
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
      expect(steps).toHaveLength(6);
    });
  });
});
