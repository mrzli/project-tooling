// Copied from mrzli/project-tooling by its sync. Edit it there.
import { describe, expect, it } from 'bun:test';

import { type Command, read, type Values } from '@mrzli-jslib/cli';

import { withLoggedRuns } from '../../src/logged-runs/with-logged-runs';

const build = {
  name: 'build',
  summary: 'Build',
  description: 'Build.',
  options: {},
  arguments: { kind: 'positionals', positionals: [] },
} as const satisfies Command;

const lint = {
  name: 'lint',
  summary: 'Lint',
  description: 'Lint.',
  options: { fix: { long: 'fix', description: 'Fix.' } },
  arguments: { kind: 'positionals', positionals: [] },
} as const satisfies Command;

const program = {
  name: 'bin/dev',
  summary: 'Commands',
  description: 'Commands.',
  options: {},
  arguments: {
    kind: 'subcommands',
    placeholder: 'command',
    heading: 'Commands',
    commands: [build, lint],
  },
} as const satisfies Command;

const logged = ['build'] as const;

describe('with-logged-runs', () => {
  describe('withLoggedRuns()', () => {
    it('adds --full to a listed command', async () => {
      const declared = withLoggedRuns(program, logged, { full: true });
      const result = await read(declared, ['build', '--full']);
      expect(result.outcome).toBe('parsed');
      if (result.outcome === 'parsed') {
        const given = result.values.subcommand;
        // The typed values of a listed command have full, and an unlisted
        // one's have not, which the type check verifies.
        const full: boolean = given.name === 'build' ? given.options.full : false;
        expect(full).toBe(true);
        if (given.name === 'lint') {
          // @ts-expect-error lint is not logged, so its options have no full.
          expect(given.options.full).toBeUndefined();
        }
      }
    });

    it('does not add --full to an unlisted command', async () => {
      const declared = withLoggedRuns(program, logged, { full: true });
      const result = await read(declared, ['lint', '--full']);
      expect(result.outcome).toBe('error');
    });

    it('keeps the options of an unlisted command', async () => {
      const declared = withLoggedRuns(program, logged, { full: true });
      const result = await read(declared, ['lint', '--fix']);
      expect(result.outcome).toBe('parsed');
    });

    it('adds nothing with full false', async () => {
      const declared = withLoggedRuns(program, logged, { full: false });
      expect(declared).toBe(program);
      const result = await read(declared, ['build', '--full']);
      expect(result.outcome).toBe('error');
    });

    it('types the values of the program it returns', () => {
      const declared = withLoggedRuns(program, logged, { full: true });
      type Given = Values<typeof declared>['subcommand'];
      const given: Given = { name: 'build', options: { full: true }, positionals: {} };
      expect(given.name).toBe('build');
    });
  });
});
