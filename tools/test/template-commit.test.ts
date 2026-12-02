import { describe, expect, it } from 'bun:test';

import type { Step } from '../src/bootstrap';
import {
  changesProblem,
  markerCommit,
  markerProblem,
  markerText,
  parseCommit,
  readTemplateCommit,
} from '../src/template-commit';

const COMMIT = '0123456789abcdef0123456789abcdef01234567';
const OTHER = 'fedcba9876543210fedcba9876543210fedcba98';

describe('template-commit', () => {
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

  describe('markerCommit()', () => {
    it('reads the commit that markerText wrote', () => {
      expect(markerCommit(markerText(COMMIT))).toBe(COMMIT);
    });

    it('is undefined for text that is not a marker', () => {
      expect(markerCommit('')).toBeUndefined();
      expect(markerCommit('[]')).toBeUndefined();
      expect(markerCommit('{}')).toBeUndefined();
      expect(markerCommit('{ "commit": "abc" }')).toBeUndefined();
      expect(markerCommit('{ "commit": 1 }')).toBeUndefined();
    });
  });

  describe('markerProblem()', () => {
    it('finds a missing marker, with or without a commit', () => {
      expect(markerProblem(undefined, undefined)).toBe('missing');
      expect(markerProblem(undefined, COMMIT)).toBe('missing');
    });

    it('finds an invalid marker', () => {
      expect(markerProblem('nope', COMMIT)).toBe('invalid');
    });

    it('finds a marker behind the commit, only when there is a commit', () => {
      expect(markerProblem(markerText(OTHER), COMMIT)).toBe('behind');
      expect(markerProblem(markerText(OTHER), undefined)).toBeUndefined();
    });

    it('finds nothing in a marker that records the commit', () => {
      expect(markerProblem(markerText(COMMIT), COMMIT)).toBeUndefined();
    });
  });

  describe('readTemplateCommit()', () => {
    function effectsOf(stdout: Readonly<Record<string, string>>, failing: readonly string[] = []) {
      return {
        runStepCaptured: (step: Step) =>
          Promise.resolve({
            problem: failing.includes(step.name) ? `${step.name} failed` : undefined,
            stdout: stdout[step.name] ?? '',
          }),
      };
    }

    it('is the newest commit that changed the template when it is clean', async () => {
      const steps: string[] = [];
      const effects = effectsOf({ 'git log of the template': `${COMMIT}\n` });
      const actual = await readTemplateCommit('/repo', 'sync', {
        runStepCaptured: (step) => {
          steps.push(step.argv.join(' '));
          return effects.runStepCaptured(step);
        },
      });
      expect(actual).toEqual({ kind: 'commit', commit: COMMIT });
      expect(steps).toContain('git log -1 --format=%H -- template/');
    });

    it('refuses changes in the template, naming who copies it', async () => {
      const actual = await readTemplateCommit(
        '/repo',
        'sync',
        effectsOf({ 'git status of the template': '!! template/x\n' }),
      );
      expect(actual.kind).toBe('problem');
      expect(JSON.stringify(actual)).toContain('what sync copies');
    });

    it('reports a failed Git step', async () => {
      expect(
        await readTemplateCommit('/repo', 'sync', effectsOf({}, ['git status of the template'])),
      ).toEqual({ kind: 'problem', message: 'git status of the template failed' });
      expect(await readTemplateCommit('/repo', 'sync', effectsOf({}))).toEqual({
        kind: 'problem',
        message: 'No commit of this repository changed template/',
      });
    });
  });
});
