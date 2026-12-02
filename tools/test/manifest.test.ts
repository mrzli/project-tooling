import { describe, expect, it } from 'bun:test';

import { loadManifest, readManifest } from '../src/manifest';

const valid = {
  files: ['bin/dev'],
  folders: ['tools/src/bootstrap'],
  package: { path: 'tools/package.json', fields: ['type'], objects: ['scripts'] },
  starting: ['tools/package.json'],
};

describe('manifest', () => {
  describe('readManifest()', () => {
    it('reads the lists and the owned package parts', () => {
      expect(readManifest(JSON.stringify(valid))).toEqual({ kind: 'manifest', manifest: valid });
    });

    interface InvalidExample {
      readonly description: string;
      readonly input: string;
      readonly expected: string;
    }
    const INVALID_EXAMPLES: readonly InvalidExample[] = [
      { description: 'text that is no JSON', input: '{', expected: 'sync.json is not valid JSON' },
      { description: 'an array', input: '[]', expected: 'sync.json is not an object' },
      {
        description: 'no package object',
        input: JSON.stringify({ ...valid, package: undefined }),
        expected: 'sync.json has no package object',
      },
      {
        description: 'no package path',
        input: JSON.stringify({ ...valid, package: { ...valid.package, path: 3 } }),
        expected: 'sync.json has no package.path text',
      },
      {
        description: 'a files list with a number',
        input: JSON.stringify({ ...valid, files: ['a', 1] }),
        expected: 'sync.json has no files list of texts',
      },
      {
        description: 'no folders list',
        input: JSON.stringify({ ...valid, folders: 'x' }),
        expected: 'sync.json has no folders list of texts',
      },
      {
        description: 'no starting list',
        input: JSON.stringify({ ...valid, starting: undefined }),
        expected: 'sync.json has no starting list of texts',
      },
      {
        description: 'no package fields list',
        input: JSON.stringify({ ...valid, package: { ...valid.package, fields: {} } }),
        expected: 'sync.json has no package.fields list of texts',
      },
      {
        description: 'no package objects list',
        input: JSON.stringify({ ...valid, package: { ...valid.package, objects: [true] } }),
        expected: 'sync.json has no package.objects list of texts',
      },
    ];
    for (const { description, input, expected } of INVALID_EXAMPLES) {
      it(`refuses ${description}`, () => {
        expect(readManifest(input)).toEqual({ kind: 'problem', message: expected });
      });
    }
  });

  describe('loadManifest()', () => {
    it('reads the manifest from the template folder', async () => {
      const readText = (path: string): Promise<string | undefined> =>
        Promise.resolve(path === '/repo/template/sync.json' ? JSON.stringify(valid) : undefined);
      expect(await loadManifest('/repo', readText)).toEqual({ kind: 'manifest', manifest: valid });
    });

    it('reports a missing file with its path', async () => {
      expect(await loadManifest('/repo', () => Promise.resolve(undefined))).toEqual({
        kind: 'problem',
        message: 'template/sync.json is missing',
      });
    });

    it('reports a problem in the text with the path', async () => {
      expect(await loadManifest('/repo', () => Promise.resolve('['))).toEqual({
        kind: 'problem',
        message: 'template/sync.json is not valid JSON',
      });
    });
  });
});
