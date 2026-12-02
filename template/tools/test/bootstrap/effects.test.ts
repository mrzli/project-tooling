// Copied from mrzli/project-tooling by its sync. Edit it there.
import { describe, expect, it } from 'bun:test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { startProgram } from '../../src/bootstrap/effects';

const ignored = { stdin: 'ignore', stdout: 'ignore', stderr: 'ignore' } as const;

describe('effects', () => {
  describe('startProgram()', () => {
    it('ends a name that is not in PATH with status 127', async () => {
      const step = { name: 'probe', cwd: tmpdir(), argv: ['no-such-program-x1'] } as const;
      const start = await startProgram(step, { PATH: tmpdir() }, ignored);
      expect(start).toEqual({
        kind: 'not-started',
        end: {
          status: 127,
          problem: 'could not start no-such-program-x1 for probe: no-such-program-x1 was not found',
        },
      });
    });

    it('ends an absolute path with no file there with status 127', async () => {
      const missing = join(tmpdir(), 'no-such-program-x1', 'bun');
      const step = { name: 'probe', cwd: tmpdir(), argv: [missing] } as const;
      const start = await startProgram(step, {}, ignored);
      expect(start.kind === 'not-started' ? start.end.status : undefined).toBe(127);
    });

    it('starts a program given by its absolute path', async () => {
      const step = { name: 'probe', cwd: tmpdir(), argv: [process.execPath, '--version'] } as const;
      const start = await startProgram(step, {}, ignored);
      expect(start.kind).toBe('started');
      expect(start.kind === 'started' ? await start.child.exited : undefined).toBe(0);
    });
  });
});
