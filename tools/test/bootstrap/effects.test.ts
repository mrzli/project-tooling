// Copied from mrzli/project-tooling by its sync. Edit it there.
import { describe, expect, it } from 'bun:test';

import { couldNotStart, exitCode } from '../../src/bootstrap/effects';

describe('effects', () => {
  describe('exitCode()', () => {
    it("is the program's status when no signal ended it", () => {
      // Bun's signalCode is null when no signal ended the program.
      // oxlint-disable-next-line unicorn/no-null
      expect(exitCode(3, null)).toBe(3);
    });

    it("is 128 plus the signal's number when a signal ended it", () => {
      expect(exitCode(0, 'SIGTERM')).toBe(143);
      expect(exitCode(0, 9)).toBe(137);
    });
  });

  describe('couldNotStart()', () => {
    it('names the program, the step and the error', () => {
      const step = { name: 'install', cwd: '/', argv: ['bun', 'install'] } as const;
      expect(couldNotStart(step, new Error('ENOENT'))).toBe(
        'could not start bun for install: Error: ENOENT',
      );
    });
  });
});
