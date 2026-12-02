import { describe, expect, it } from 'bun:test';

import {
  changesProblem,
  markerText,
  parseCommit,
  targetName,
  type TargetFacts,
  targetProblems,
} from '../src/init';

const COMMIT = '0123456789abcdef0123456789abcdef01234567';

const accepted: TargetFacts = {
  path: '/work/my-app',
  kind: 'folder',
  hasGit: true,
  existingToolingPaths: [],
};

describe('init', () => {
  describe('targetName()', () => {
    it('is the folder name', () => {
      expect(targetName('/work/my-app')).toBe('my-app');
    });
  });

  describe('targetProblems()', () => {
    it('accepts a Git repository folder with no tooling', () => {
      expect(targetProblems(accepted)).toEqual([]);
    });

    it('refuses a target that is not a folder, with no further problems', () => {
      expect(targetProblems({ ...accepted, kind: 'missing', hasGit: false })).toEqual([
        '/work/my-app is not an existing folder',
      ]);
      expect(targetProblems({ ...accepted, kind: 'other' })).toEqual([
        '/work/my-app is not an existing folder',
      ]);
    });

    it('refuses a folder that is not a Git repository', () => {
      expect(targetProblems({ ...accepted, hasGit: false })).toEqual([
        '/work/my-app is not a Git repository: it has no .git',
      ]);
    });

    it('refuses a folder that has bin/dev or tools', () => {
      expect(targetProblems({ ...accepted, existingToolingPaths: ['bin/dev', 'tools'] })).toEqual([
        '/work/my-app has bin/dev already',
        '/work/my-app has tools already',
      ]);
    });

    it('refuses a folder name that cannot be part of a package name', () => {
      const actual = targetProblems({ ...accepted, path: '/work/My App' });
      expect(actual).toHaveLength(1);
      expect(actual[0]).toContain('My App');
    });

    it('accepts a folder name whose package name, with -tooling, has 214 characters', () => {
      expect(targetProblems({ ...accepted, path: `/work/${'a'.repeat(206)}` })).toEqual([]);
    });

    it('refuses a folder name that makes the package name longer than 214 characters', () => {
      const actual = targetProblems({ ...accepted, path: `/work/${'a'.repeat(207)}` });
      expect(actual).toEqual([
        `The target's folder name must be at most 206 characters long, because npm allows at most 214 in the package name <folder>-tooling: ${'a'.repeat(207)}`,
      ]);
    });

    it('accepts a folder name with dots, underscores and digits', () => {
      expect(targetProblems({ ...accepted, path: '/work/app_2.0-x' })).toEqual([]);
    });
  });

  describe('changesProblem()', () => {
    it('is undefined for no changes', () => {
      expect(changesProblem('', 'Changed')).toBeUndefined();
      expect(changesProblem('\n', 'Changed')).toBeUndefined();
    });

    it('lists the changes under the message', () => {
      expect(changesProblem(' D tools/a.ts\n?? bin/dev\n', 'Changed')).toBe(
        'Changed:\n   D tools/a.ts\n  ?? bin/dev',
      );
    });
  });

  describe('parseCommit()', () => {
    it('reads a full commit hash with its newline', () => {
      expect(parseCommit(`${COMMIT}\n`)).toBe(COMMIT);
    });

    it('is undefined for anything else', () => {
      expect(parseCommit('')).toBeUndefined();
      expect(parseCommit('abc123')).toBeUndefined();
      expect(parseCommit('HEAD')).toBeUndefined();
    });
  });

  describe('markerText()', () => {
    it('is the commit in the marker file format', () => {
      expect(markerText(COMMIT)).toBe(`{ "commit": "${COMMIT}" }\n`);
    });
  });
});
