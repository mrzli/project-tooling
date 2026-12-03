// Copied from mrzli/project-tooling by its sync. Edit it there.
import { describe, expect, it } from 'bun:test';

import { isRecord } from '../../src/bootstrap/is-record';

// oxlint-disable-next-line unicorn/no-null
const nullValue = null;

describe('is-record', () => {
  describe('isRecord()', () => {
    it('accepts a plain object', () => {
      expect(isRecord({ key: 1 })).toBe(true);
      expect(isRecord({})).toBe(true);
    });

    it('refuses null, an array, a string and undefined', () => {
      expect(isRecord(nullValue)).toBe(false);
      expect(isRecord([])).toBe(false);
      expect(isRecord('x')).toBe(false);
      expect(isRecord(undefined)).toBe(false);
    });
  });
});
