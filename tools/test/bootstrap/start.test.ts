// Copied from mrzli/project-tooling by its sync. Edit it there.
import { describe, expect, it } from 'bun:test';

import {
  isRestarted,
  RESTART_VARIABLE,
  restartEnvironment,
  startAction,
  withoutRestartMark,
} from '../../src/bootstrap/start';

const project = '/p/mrzli/project';

describe('start', () => {
  describe('startAction()', () => {
    it('runs the command when the packages were installed already', () => {
      expect(startAction({ kind: 'unchanged' }, false)).toEqual({ kind: 'run' });
      expect(startAction({ kind: 'unchanged' }, true)).toEqual({ kind: 'run' });
    });

    it('starts again after an install', () => {
      expect(startAction({ kind: 'installed' }, false)).toEqual({ kind: 'restart' });
    });

    it('stops instead of starting again after an install in the new process', () => {
      const actual = startAction({ kind: 'installed' }, true);
      expect(actual.kind).toBe('fail');
    });

    it('stops with the problem of a failed install', () => {
      expect(startAction({ kind: 'failed', problem: 'no lockfile' }, false)).toEqual({
        kind: 'fail',
        problem: 'no lockfile',
      });
    });
  });

  describe('restartEnvironment()', () => {
    it("adds the mark with the project's folder and keeps the rest", () => {
      expect(restartEnvironment({ HOME: '/h' }, project)).toEqual({
        HOME: '/h',
        [RESTART_VARIABLE]: project,
      });
    });
  });

  describe('withoutRestartMark()', () => {
    it('removes the mark and keeps the rest', () => {
      const marked = restartEnvironment({ HOME: '/h' }, project);
      expect(withoutRestartMark(marked)).toEqual({ HOME: '/h' });
      expect(withoutRestartMark({ HOME: '/h' })).toEqual({ HOME: '/h' });
    });
  });

  describe('isRestarted()', () => {
    it("is true only for the mark of the same project's folder", () => {
      expect(isRestarted(restartEnvironment({}, project), project)).toBe(true);
      expect(isRestarted(restartEnvironment({}, '/other'), project)).toBe(false);
      expect(isRestarted({}, project)).toBe(false);
    });
  });
});
