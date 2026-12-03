// Copied from mrzli/project-tooling by its sync. Edit it there.
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { runCaptured, runPiped, runToFile } from '../../src/bootstrap/runners';
import type { Step } from '../../src/bootstrap/steps';

let folder = '';

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'bootstrap-runners-'));
});

afterAll(async () => {
  if (folder !== '') {
    await rm(folder, { recursive: true, force: true });
  }
});

function shell(script: string): Step {
  return { name: 'probe', cwd: folder, argv: ['sh', '-c', script] };
}

const environment = { PATH: '/usr/bin:/bin' };
const missing: Step = { name: 'probe', cwd: folder, argv: ['no-such-program-x1'] };
const missingProblem =
  'could not start no-such-program-x1 for probe: no-such-program-x1 was not found or is not executable';

describe('runners', () => {
  describe('runCaptured()', () => {
    it('gives the output, the errors, the exit code and its problem', async () => {
      const end = await runCaptured(shell('echo out; echo err >&2; exit 3'), environment);
      expect(end).toEqual({
        kind: 'ended',
        exitCode: 3,
        problem: 'exit status 3',
        output: 'out\n',
        errors: 'err\n',
      });
    });

    it('gives the program no input', async () => {
      const end = await runCaptured(shell('cat'), environment);
      expect(end).toEqual({
        kind: 'ended',
        exitCode: 0,
        problem: undefined,
        output: '',
        errors: '',
      });
    });

    it('runs the program in the environment it is given', async () => {
      const end = await runCaptured(shell('printf %s "$PROBE_VALUE"'), {
        ...environment,
        PROBE_VALUE: 'given',
      });
      expect(end).toMatchObject({ kind: 'ended', exitCode: 0, output: 'given' });
    });

    it('gives 128 plus the number of the signal that ended the program, and its name', async () => {
      const end = await runCaptured(shell('kill -TERM $$'), environment);
      expect(end).toEqual({
        kind: 'ended',
        exitCode: 143,
        problem: 'ended by SIGTERM',
        output: '',
        errors: '',
      });
    });

    it('gives status 127 and the problem for a program that is not found', async () => {
      expect(await runCaptured(missing, environment)).toEqual({
        kind: 'not-started',
        status: 127,
        problem: missingProblem,
      });
    });
  });

  describe('runPiped()', () => {
    it('gives the text as the input', async () => {
      const end = await runPiped(shell('cat; echo done >&2'), environment, 'hello\nthere');
      expect(end).toEqual({
        kind: 'ended',
        exitCode: 0,
        problem: undefined,
        output: 'hello\nthere',
        errors: 'done\n',
      });
    });

    it('gives the name of the signal that ended the program', async () => {
      const end = await runPiped(shell('kill -TERM $$'), environment, 'text');
      expect(end).toMatchObject({ kind: 'ended', exitCode: 143, problem: 'ended by SIGTERM' });
    });

    it('gives status 127 and the problem for a program that is not found', async () => {
      expect(await runPiped(missing, environment, 'text')).toEqual({
        kind: 'not-started',
        status: 127,
        problem: missingProblem,
      });
    });
  });

  describe('runToFile()', () => {
    it('replaces the file with the output and the errors', async () => {
      const file = join(folder, 'both.log');
      await writeFile(file, 'old content that is longer than the new one\n');
      const end = await runToFile(shell('echo out; echo err >&2; exit 2'), environment, file);
      expect({ end, text: await readFile(file, 'utf8') }).toEqual({
        end: { kind: 'ended', exitCode: 2, problem: 'exit status 2' },
        text: 'out\nerr\n',
      });
    });

    it('gives the name of the signal that ended the program', async () => {
      const end = await runToFile(shell('kill -TERM $$'), environment, join(folder, 'signal.log'));
      expect(end).toEqual({ kind: 'ended', exitCode: 143, problem: 'ended by SIGTERM' });
    });

    it('gives the program no input', async () => {
      const file = join(folder, 'input.log');
      const end = await runToFile(shell('cat'), environment, file);
      expect({ end, text: await readFile(file, 'utf8') }).toEqual({
        end: { kind: 'ended', exitCode: 0, problem: undefined },
        text: '',
      });
    });

    it('writes the problem of a program that is not found to the file', async () => {
      const file = join(folder, 'missing.log');
      await writeFile(file, 'old');
      const end = await runToFile(missing, environment, file);
      expect({ end, text: await readFile(file, 'utf8') }).toEqual({
        end: { kind: 'not-started', status: 127, problem: missingProblem },
        text: `${missingProblem}\n`,
      });
    });
  });
});
