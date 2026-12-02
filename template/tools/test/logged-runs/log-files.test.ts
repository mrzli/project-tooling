// Copied from mrzli/project-tooling by its sync. Edit it there.
import { describe, expect, it } from 'bun:test';

import { logFileName, logsToRemove } from '../../src/logged-runs/log-files';

const start = new Date('2026-11-12T10:15:02.113Z');

describe('log-files', () => {
  describe('logFileName()', () => {
    it('names a log by its start in UTC and the branch', () => {
      expect(logFileName(start, 'temp-folder', 1)).toBe('2026-11-12T101502113Z-temp-folder.log');
    });

    it('leaves out a missing or empty branch', () => {
      expect(logFileName(start, undefined, 1)).toBe('2026-11-12T101502113Z.log');
      expect(logFileName(start, '', 1)).toBe('2026-11-12T101502113Z.log');
    });

    it('adds the copy number from copy 2', () => {
      expect(logFileName(start, 'main', 2)).toBe('2026-11-12T101502113Z-2-main.log');
    });

    it('replaces other characters of the branch with a hyphen', () => {
      expect(logFileName(start, 'feature/a b', 1)).toBe('2026-11-12T101502113Z-feature-a-b.log');
    });
  });

  describe('logsToRemove()', () => {
    it('removes the oldest logs and keeps the newest', () => {
      expect(logsToRemove(['c.log', 'a.log', 'b.log'], 2)).toEqual(['a.log']);
    });

    it('removes nothing when there are no more than the kept', () => {
      expect(logsToRemove(['a.log', 'b.log'], 2)).toEqual([]);
    });

    it('ignores files that are not logs', () => {
      expect(logsToRemove(['a.log', 'notes.txt', 'b.log'], 1)).toEqual(['a.log']);
    });
  });
});
