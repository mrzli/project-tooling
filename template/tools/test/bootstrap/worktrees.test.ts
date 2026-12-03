// Copied from mrzli/project-tooling by its sync. Edit it there.
import { describe, expect, it } from 'bun:test';

import { parseWorktreeList } from '../../src/bootstrap/worktrees';

describe('worktrees', () => {
  describe('parseWorktreeList()', () => {
    it('gives the main worktree first, with its branch without refs/heads/', () => {
      const listing = [
        'worktree /p/project',
        'HEAD 1111111111111111111111111111111111111111',
        'branch refs/heads/master',
        '',
        'worktree /p/project/.claude/worktrees/x',
        'HEAD 2222222222222222222222222222222222222222',
        'branch refs/heads/feature/x',
        '',
      ].join('\n');
      expect(parseWorktreeList(listing)).toEqual([
        { path: '/p/project', branch: 'master', locked: undefined },
        { path: '/p/project/.claude/worktrees/x', branch: 'feature/x', locked: undefined },
      ]);
    });

    it('gives no branch for a detached head', () => {
      const listing = ['worktree /p/a', 'HEAD 3333', 'detached', ''].join('\n');
      expect(parseWorktreeList(listing)).toEqual([
        { path: '/p/a', branch: undefined, locked: undefined },
      ]);
    });

    it('gives the lock reason, empty when the lock has none', () => {
      const listing = [
        'worktree /p/a',
        'HEAD 1111',
        'branch refs/heads/a',
        'locked',
        '',
        'worktree /p/b',
        'HEAD 2222',
        'branch refs/heads/b',
        'locked on a usb drive',
        '',
      ].join('\n');
      expect(parseWorktreeList(listing).map((worktree) => worktree.locked)).toEqual([
        '',
        'on a usb drive',
      ]);
    });

    it('keeps spaces in a path', () => {
      const listing = ['worktree /p/my project', 'HEAD 1111', 'branch refs/heads/a', ''].join('\n');
      expect(parseWorktreeList(listing)[0]?.path).toBe('/p/my project');
    });

    it('gives none for an empty listing', () => {
      expect(parseWorktreeList('')).toEqual([]);
    });
  });
});
