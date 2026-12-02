// Copied from mrzli/project-tooling by its sync. Edit it there.
import { describe, expect, it } from 'bun:test';

import { failureMessage, tail } from '../../src/logged-runs/failure';

describe('failure', () => {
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
