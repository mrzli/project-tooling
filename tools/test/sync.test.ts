import { describe, expect, it } from 'bun:test';

import {
  branchName,
  changeLines,
  commitMessage,
  failureLines,
  markerChanges,
  onlyNames,
  parseArcProjects,
  type Project,
  projectReportLines,
  projectsOf,
  selectProjects,
  shortCommit,
  summaryLine,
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
      expect(selectProjects(projects, undefined)).toEqual(projects);
      expect(selectProjects(projects, ['b'])).toEqual([{ name: 'b', folder: '/p/b', self: false }]);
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
