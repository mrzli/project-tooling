import { describe, expect, it } from 'bun:test';

import {
  branchName,
  branchRefs,
  changeLines,
  commitMessage,
  currentBranchProblem,
  failureLines,
  markerChanges,
  onlyNames,
  parseTree,
  parseArcProjects,
  type Project,
  projectReportLines,
  projectsOf,
  selectProjects,
  sharedCommitMessage,
  shortCommit,
  summaryLine,
  syncBase,
  unknownProjectMessage,
} from '../src/sync';

const COMMIT = '0123456789abcdef0123456789abcdef01234567';

const projects: readonly Project[] = [
  { name: 'a', folder: '/p/a', self: false },
  { name: 'b', folder: '/p/b', self: false },
];

describe('sync', () => {
  describe('onlyNames()', () => {
    it('is undefined names without --only', () => {
      expect(onlyNames(undefined)).toEqual({ kind: 'names', names: undefined });
    });

    it('splits at commas, without repeats', () => {
      expect(onlyNames('a,b,a')).toEqual({ kind: 'names', names: ['a', 'b'] });
    });

    it('refuses an empty name', () => {
      expect(onlyNames('a,')).toEqual({
        kind: 'problem',
        message: '--only needs comma-separated project names.',
      });
      expect(onlyNames('').kind).toBe('problem');
    });
  });

  describe('parseArcProjects()', () => {
    it('reads one folder per line, ignoring blank lines', () => {
      expect(parseArcProjects('/p/a\n\n /p/b \n')).toEqual(['/p/a', '/p/b']);
      expect(parseArcProjects('')).toEqual([]);
    });
  });

  describe('projectsOf()', () => {
    it('maps the main checkout and the running checkout to this repository', () => {
      const actual = projectsOf(
        ['/p/main', '/p/other', '/p/main/.claude/worktrees/w'],
        '/p/main/.claude/worktrees/w',
        '/p/main',
      );
      expect(actual).toEqual([
        { name: 'main', folder: '/p/main/.claude/worktrees/w', self: true },
        { name: 'other', folder: '/p/other', self: false },
      ]);
    });
  });

  describe('unknownProjectMessage() and selectProjects()', () => {
    it('finds no problem when every name is a project', () => {
      expect(unknownProjectMessage(undefined, projects)).toBeUndefined();
      expect(unknownProjectMessage(['a'], projects)).toBeUndefined();
    });

    it('names the unknown projects and the known ones', () => {
      expect(unknownProjectMessage(['a', 'c'], projects)).toBe(
        'Unknown project: c. The projects are: a, b',
      );
    });

    it('selects all projects, or those named', () => {
      expect(selectProjects(projects, undefined, false)).toEqual(projects);
      expect(selectProjects(projects, ['b'], false)).toEqual([
        { name: 'b', folder: '/p/b', self: false },
      ]);
    });

    it('keeps this repository too when asked, whatever the names say', () => {
      const self: Project = { name: 'me', folder: '/p/me', self: true };
      expect(selectProjects([...projects, self], ['b'], true)).toEqual([
        { name: 'b', folder: '/p/b', self: false },
        self,
      ]);
      expect(selectProjects([...projects, self], ['b'], false)).toEqual([
        { name: 'b', folder: '/p/b', self: false },
      ]);
    });
  });

  describe('names of the branch and the commit', () => {
    it('shortens the commit to seven characters', () => {
      expect(shortCommit(COMMIT)).toBe('0123456');
      expect(branchName(COMMIT)).toBe('sync-project-tooling-0123456');
    });

    it('lists the changes in the commit message', () => {
      expect(
        commitMessage(COMMIT, [
          { kind: 'update', path: 'bin/dev', parts: [] },
          { kind: 'update', path: 'tools/package.json', parts: ['type'] },
        ]),
      ).toBe(
        'Sync the tooling with project-tooling at 0123456\n\nupdated bin/dev\nupdated tools/package.json (type)',
      );
    });

    it('lists the changes in the message of a refresh of the shared conventions', () => {
      expect(
        sharedCommitMessage([
          { kind: 'add', path: 'template/tools/docs/conventions/shared/a.md', parts: [] },
        ]),
      ).toBe(
        "Refresh the template's shared conventions from .meta\n\nadded template/tools/docs/conventions/shared/a.md",
      );
    });
  });

  describe('currentBranchProblem()', () => {
    it('accepts a branch other than the main ones', () => {
      expect(currentBranchProblem('template\n')).toBeUndefined();
    });

    it('refuses main, master and a detached HEAD', () => {
      expect(currentBranchProblem('main\n')).toContain('on its main branch main');
      expect(currentBranchProblem('master\n')).toContain('on its main branch master');
      expect(currentBranchProblem('\n')).toContain('no current branch');
    });
  });

  describe('parseTree()', () => {
    it('reads the regular files with their modes, and leaves out links and submodules', () => {
      const stdout = [
        '100644 blob 0123abcd\ttools/a b.ts',
        '100755 blob 4567cdef\tbin/dev',
        '120000 blob 89abcdef\tlink',
        '160000 commit 0123abcd\tsub',
        '',
      ].join('\0');
      expect(parseTree(stdout)).toEqual(
        new Map([
          ['tools/a b.ts', 0o644],
          ['bin/dev', 0o755],
        ]),
      );
    });
  });

  describe('branchRefs() and syncBase()', () => {
    const branch = branchName(COMMIT);

    it('asks for the main branches and the sync branch', () => {
      expect(branchRefs(branch)).toEqual([
        'refs/heads/main',
        'refs/heads/master',
        'refs/heads/sync-project-tooling-0123456',
      ]);
    });

    it('starts from the one main branch there is', () => {
      expect(syncBase('refs/heads/master\n', branch)).toEqual({ kind: 'base', base: 'master' });
      expect(syncBase('refs/heads/main\n', branch)).toEqual({ kind: 'base', base: 'main' });
    });

    it('refuses both main branches, neither, or a sync branch that exists', () => {
      expect(syncBase('refs/heads/main\nrefs/heads/master\n', branch)).toEqual({
        kind: 'problem',
        message:
          'It has both a main and a master branch, so the branch to start the sync branch from is unclear.',
      });
      expect(syncBase('', branch)).toEqual({
        kind: 'problem',
        message: 'It has neither a main nor a master branch to start the sync branch from.',
      });
      expect(syncBase(`refs/heads/main\nrefs/heads/${branch}\n`, branch)).toEqual({
        kind: 'problem',
        message: `The branch ${branch} exists already. Merge or delete it, then sync again.`,
      });
    });
  });

  describe('markerChanges()', () => {
    it('has no change without a problem', () => {
      expect(markerChanges(undefined, COMMIT)).toEqual([]);
    });

    it('adds a missing marker and updates a bad or old one', () => {
      expect(markerChanges('missing', undefined)).toEqual([
        { kind: 'add', path: 'tools/project-tooling.json', parts: [] },
      ]);
      expect(markerChanges('behind', COMMIT)).toEqual([
        { kind: 'update', path: 'tools/project-tooling.json', parts: ['records 0123456'] },
      ]);
      expect(markerChanges('invalid', undefined)[0]?.kind).toBe('update');
    });
  });

  describe('reports', () => {
    const changes = [
      { kind: 'add', path: 'a', parts: [] },
      { kind: 'update', path: 'b', parts: ['x', 'y'] },
      { kind: 'remove', path: 'c', parts: [] },
    ] as const;

    it('words the changes as done or as found', () => {
      expect(changeLines(changes, false)).toEqual([
        '  added a',
        '  updated b (x, y)',
        '  removed c',
      ]);
      expect(changeLines(changes, true)).toEqual([
        '  missing a',
        '  differs b (x, y)',
        '  extra c',
      ]);
    });

    it('reports a project, or only a project that differs for a check', () => {
      expect(projectReportLines('p', [], false)).toEqual(['== p', '  up to date']);
      expect(projectReportLines('p', [], true)).toEqual([]);
      expect(projectReportLines('p', changes, true)[0]).toBe('== p');
    });

    it('sums up a run', () => {
      expect(summaryLine(1, 0, false)).toBe('The project matches the template.');
      expect(summaryLine(3, 0, true)).toBe('All 3 projects match the template.');
      expect(summaryLine(3, 1, true)).toBe('1 of 3 projects differs from the template.');
      expect(summaryLine(3, 2, true)).toBe('2 of 3 projects differ from the template.');
      expect(summaryLine(3, 2, false)).toBe('Synced 2 of 3 projects with the template.');
    });

    it('lists failures, or none', () => {
      expect(failureLines(2, [])).toEqual([]);
      expect(failureLines(2, [{ name: 'a', reason: 'bad' }])).toEqual([
        'Failed in 1 of 2 projects:',
        '  a: bad',
      ]);
      expect(failureLines(1, [{ name: 'a', reason: 'bad' }])[0]).toBe('Failed in 1 of 1 project:');
    });
  });
});
