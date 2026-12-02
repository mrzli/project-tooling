// Copied from mrzli/project-tooling by its sync. Edit it there.
import { describe, expect, it } from 'bun:test';

import { isLoggedRun, loggedRunVariable } from '../../src/logged-runs/logged-run-variable';

describe('logged-run-variable', () => {
  describe('isLoggedRun()', () => {
    it('is true when the variable is set', () => {
      expect(isLoggedRun({ [loggedRunVariable]: '1' })).toBe(true);
    });

    it('is false when it is not', () => {
      expect(isLoggedRun({ PATH: '/bin' })).toBe(false);
    });
  });
});
