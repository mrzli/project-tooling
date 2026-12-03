// Copied from mrzli/project-tooling by its sync. Edit it there.
import { describe, expect, it } from 'bun:test';

import { failureMessage, keepEnd, tail } from '../../src/logged-runs/failure';

describe('failure', () => {
  describe('keepEnd()', () => {
    it('keeps the newline at the end, so that the next chunk starts a line', () => {
      expect(keepEnd(keepEnd('', 'one\n', 5), 'two\n', 5)).toBe('one\ntwo\n');
    });

    it('lets the next chunk continue a partial line', () => {
      expect(keepEnd('one\ntw', 'o\n', 5)).toBe('one\ntwo\n');
    });

    it('keeps the last lines and the partial line after them', () => {
      expect(keepEnd('a\nb\n', 'c\nd', 2)).toBe('b\nc\nd');
    });
  });

  describe('tail()', () => {
    it('keeps the last lines', () => {
      expect(tail('a\nb\nc\nd', 2)).toBe('c\nd');
    });

    it('drops the empty lines at the end', () => {
      expect(tail('a\nb\n\n\n', 5)).toBe('a\nb');
    });

    it('keeps all of a shorter text', () => {
      expect(tail('a\nb', 5)).toBe('a\nb');
    });
  });

  describe('failureMessage()', () => {
    it('gives the status, and the end of the standard error', () => {
      expect(failureMessage('verify', 3, 'x\ny')).toBe(
        'verify failed with status 3. Its standard error ends:\nx\ny',
      );
    });

    it('gives only the status without a standard error', () => {
      expect(failureMessage('verify', 3, '  \n')).toBe('verify failed with status 3.');
    });
  });
});
