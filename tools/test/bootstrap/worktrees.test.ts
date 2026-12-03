// Copied from mrzli/project-tooling by its sync. Edit it there.
import { describe, expect, it } from 'bun:test';

import { parseWorktreeList } from '../../src/bootstrap/worktrees';

// A listing in the form of `git worktree list --porcelain -z`: NUL ends each
// line, and an empty line ends each record.
function listingOf(records: readonly (readonly string[])[]): string {
  return records.map((lines) => [...lines, ''].map((line) => `${line}\0`).join('')).join('');
}

describe('worktrees', () => {
  describe('parseWorktreeList()', () => {
    it('gives the main worktree first, with its branch without refs/heads/', () => {
      const listing = listingOf([
        [
          'worktree /p/project',
          'HEAD 1111111111111111111111111111111111111111',
          'branch refs/heads/master',
        ],
        [
          'worktree /p/project/.claude/worktrees/x',
          'HEAD 2222222222222222222222222222222222222222',
          'branch refs/heads/feature/x',
        ],
      ]);
      expect(parseWorktreeList(listing)).toEqual([
        { path: '/p/project', branch: 'master', locked: undefined },
        { path: '/p/project/.claude/worktrees/x', branch: 'feature/x', locked: undefined },
      ]);
    });

    it('gives no branch for a detached head', () => {
      const listing = listingOf([['worktree /p/a', 'HEAD 3333', 'detached']]);
      expect(parseWorktreeList(listing)).toEqual([
        { path: '/p/a', branch: undefined, locked: undefined },
      ]);
    });

    it('gives no branch for a bare repository', () => {
      const listing = listingOf([['worktree /p/bare', 'bare']]);
      expect(parseWorktreeList(listing)).toEqual([
        { path: '/p/bare', branch: undefined, locked: undefined },
      ]);
    });

    it('gives the lock reason, empty when the lock has none', () => {
      const listing = listingOf([
        ['worktree /p/a', 'HEAD 1111', 'branch refs/heads/a', 'locked'],
        ['worktree /p/b', 'HEAD 2222', 'branch refs/heads/b', 'locked on a usb drive'],
      ]);
      expect(parseWorktreeList(listing).map((worktree) => worktree.locked)).toEqual([
        '',
        'on a usb drive',
      ]);
    });

    it('keeps spaces and newlines in a path', () => {
      const listing = listingOf([
        ['worktree /p/my project', 'HEAD 1111', 'branch refs/heads/a'],
        ['worktree /p/two\nlines', 'HEAD 2222', 'branch refs/heads/b'],
      ]);
      expect(parseWorktreeList(listing).map((worktree) => worktree.path)).toEqual([
        '/p/my project',
        '/p/two\nlines',
      ]);
    });

    it('keeps newlines and quotes in a lock reason', () => {
      const listing = listingOf([
        ['worktree /p/a', 'HEAD 1111', 'branch refs/heads/a', 'locked first\n"second"'],
      ]);
      expect(parseWorktreeList(listing)[0]?.locked).toBe('first\n"second"');
    });

    it('rejects a record that does not start with its worktree line', () => {
      const listing = listingOf([['HEAD 1111', 'branch refs/heads/a']]);
      expect(() => parseWorktreeList(listing)).toThrow(
        'a worktree record does not start with its worktree line',
      );
    });

    it('gives none for an empty listing', () => {
      expect(parseWorktreeList('')).toEqual([]);
    });
  });
});
