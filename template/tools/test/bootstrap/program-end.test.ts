// Copied from mrzli/project-tooling by its sync. Edit it there.
import { describe, expect, it } from 'bun:test';

import { couldNotStart, programEnd } from '../../src/bootstrap/program-end';

// Bun's signalCode is null when no signal ended the program.
// oxlint-disable-next-line unicorn/no-null
const noSignal = null;

describe('program-end', () => {
  describe('programEnd()', () => {
    it('is a success for exit status 0', () => {
      expect(programEnd(0, noSignal)).toEqual({ status: 0, problem: undefined });
    });

    it('names the exit status of a program that failed', () => {
      expect(programEnd(3, noSignal)).toEqual({ status: 3, problem: 'exit status 3' });
    });

    it('names the signal that ended a program, with 128 plus its number as the status', () => {
      expect(programEnd(0, 'SIGTERM')).toEqual({
        status: 143,
        problem: 'ended by signal SIGTERM',
      });
      expect(programEnd(0, 9)).toEqual({ status: 137, problem: 'ended by signal 9' });
    });
  });

  describe('couldNotStart()', () => {
    const step = { name: 'install', cwd: '/', argv: ['bun', 'install'] } as const;

    it('ends a program that was not found with the shell status 127, naming it', () => {
      expect(couldNotStart(step, { kind: 'not-found' })).toEqual({
        status: 127,
        problem: 'could not start bun for install: bun was not found or is not executable',
      });
    });

    it('ends a program that failed to start otherwise with status 1 and the error', () => {
      expect(couldNotStart(step, { kind: 'error', error: new Error('EACCES') })).toEqual({
        status: 1,
        problem: 'could not start bun for install: Error: EACCES',
      });
    });
  });
});
