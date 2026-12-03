// Copied from mrzli/project-tooling by its sync. Edit it there.
import { describe, expect, it } from 'bun:test';

import {
  couldNotStart,
  endedEnd,
  exitCodeOf,
  programEnd,
  signalExitCode,
  signalName,
} from '../../src/bootstrap/program-end';

// Bun's signalCode is null when no signal ended the program.
// oxlint-disable-next-line unicorn/no-null
const noSignal = null;

describe('program-end', () => {
  describe('signalName()', () => {
    it('names the signal that has the number', () => {
      expect(signalName(11)).toBe('SIGSEGV');
      expect(signalName(15)).toBe('SIGTERM');
    });

    it('names a number that no signal has by the number', () => {
      expect(signalName(99)).toBe('signal 99');
    });
  });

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
        problem: 'ended by SIGTERM',
      });
      expect(programEnd(0, 9)).toEqual({ status: 137, problem: 'ended by SIGKILL' });
      expect(programEnd(0, 11)).toEqual({ status: 139, problem: 'ended by SIGSEGV' });
    });

    it('names a signal number that no signal has by the number', () => {
      expect(programEnd(0, 99)).toEqual({ status: 227, problem: 'ended by signal 99' });
    });
  });

  describe('endedEnd()', () => {
    it('gives the exit code and no problem for status 0', () => {
      expect(endedEnd(0, noSignal)).toEqual({ kind: 'ended', exitCode: 0, problem: undefined });
    });

    it('gives the exit code and its problem for another status', () => {
      expect(endedEnd(2, noSignal)).toEqual({
        kind: 'ended',
        exitCode: 2,
        problem: 'exit status 2',
      });
    });

    it("gives 128 plus the signal's number and the signal's name", () => {
      expect(endedEnd(0, 'SIGTERM')).toEqual({
        kind: 'ended',
        exitCode: 143,
        problem: 'ended by SIGTERM',
      });
    });
  });

  describe('signalExitCode()', () => {
    it('gives 128 plus the number of a signal given by its name', () => {
      expect(signalExitCode('SIGTERM')).toBe(143);
    });

    it('gives 128 plus the number of a signal given by its number', () => {
      expect(signalExitCode(9)).toBe(137);
    });
  });

  describe('exitCodeOf()', () => {
    it('returns the exit code of a program that ended, without reporting', () => {
      const reported: string[] = [];
      const ended = { kind: 'ended', exitCode: 3, problem: 'exit status 3' } as const;
      const actual = exitCodeOf(ended, (problem) => {
        reported.push(problem);
      });
      expect(actual).toBe(3);
      expect(reported).toEqual([]);
    });

    it('reports the problem of a program that could not start and returns its status', () => {
      const reported: string[] = [];
      const actual = exitCodeOf(
        { kind: 'not-started', status: 127, problem: 'bun was not found' },
        (problem) => {
          reported.push(problem);
        },
      );
      expect(actual).toBe(127);
      expect(reported).toEqual(['bun was not found']);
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
