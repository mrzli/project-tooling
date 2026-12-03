// Copied from mrzli/project-tooling by its sync. Edit it there.
import { describe, expect, it } from 'bun:test';

import { findCheckout, mainCheckoutOf, ownerFolderOf } from '../../src/bootstrap/checkout';
import type { Step, StepEnd } from '../../src/bootstrap/steps';

describe('checkout', () => {
  describe('mainCheckoutOf()', () => {
    it("is the parent of Git's common folder", () => {
      expect(mainCheckoutOf('/home/u/projects/personal/mrzli/project/.git')).toBe(
        '/home/u/projects/personal/mrzli/project',
      );
    });
  });

  describe('ownerFolderOf()', () => {
    it('is mrzli-jslib two levels above the main checkout', () => {
      expect(ownerFolderOf('/home/u/projects/personal/mrzli/project')).toBe(
        '/home/u/projects/personal/mrzli-jslib',
      );
    });
  });

  describe('findCheckout()', () => {
    it("asks Git for its common folder in the project's folder, which works in a worktree too", async () => {
      const steps: Step[] = [];
      const actual = await findCheckout('/p/mrzli/project/.claude/worktrees/x', (step) => {
        steps.push(step);
        return Promise.resolve({ problem: undefined, stdout: '/p/mrzli/project/.git\n' });
      });
      expect(actual).toEqual({
        kind: 'found',
        mainCheckout: '/p/mrzli/project',
        ownerFolder: '/p/mrzli-jslib',
      });
      expect(steps).toEqual([
        {
          name: 'git rev-parse',
          cwd: '/p/mrzli/project/.claude/worktrees/x',
          argv: ['git', 'rev-parse', '--path-format=absolute', '--git-common-dir'],
        },
      ]);
    });

    it('reports a problem when Git cannot find the main checkout', async () => {
      const failed: StepEnd = { problem: 'git rev-parse failed (exit status 128)', stdout: '' };
      const actual = await findCheckout('/somewhere', () => Promise.resolve(failed));
      expect(actual).toEqual({
        kind: 'problem',
        message:
          'could not find the main checkout of /somewhere: git rev-parse failed (exit status 128)',
      });
    });
  });
});
