import { describe, expect, it } from 'bun:test';
import { join } from 'node:path';

import type { Manifest } from '../src/manifest';
import {
  checkOwnedCopies,
  copyProblem,
  manifestCoverage,
  packageDifferences,
} from '../src/owned-copies';

const manifest: Manifest = {
  files: ['bin/dev'],
  folders: ['tools/src/bootstrap'],
  package: { path: 'tools/package.json', fields: ['type'], objects: ['devDependencies'] },
  starting: ['tools/package.json'],
};
const owned = manifest.package;
const templateFiles = ['bin/dev', 'sync.json', 'tools/package.json', 'tools/src/bootstrap/a.ts'];
// The UTF-8 bytes of a text.
function bytesOf(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

const packageText = JSON.stringify({
  name: 'x',
  type: 'module',
  devDependencies: { oxlint: '1.0.0' },
});

describe('owned-copies', () => {
  describe('manifestCoverage()', () => {
    it('finds nothing when the manifest lists exactly the files there are', () => {
      expect(manifestCoverage(templateFiles, manifest)).toEqual([]);
    });

    it('reports an unlisted file, a missing listed file and an empty folder', () => {
      const actual = manifestCoverage(['sync.json', 'extra.ts'], manifest);
      expect(actual).toEqual([
        'template/extra.ts is not in sync.json',
        'template/bin/dev is in sync.json but missing',
        'template/tools/package.json is in sync.json but missing',
        'template/tools/src/bootstrap/ is in sync.json but has no files',
      ]);
    });

    it('reports a package.json that is not a starting file', () => {
      const actual = manifestCoverage(templateFiles, { ...manifest, starting: [] });
      expect(actual).toEqual([
        'template/tools/package.json is not in sync.json',
        'sync.json: package.path tools/package.json is not a starting file',
      ]);
    });
  });

  describe('copyProblem()', () => {
    it('finds nothing for equal bytes, also when they are not UTF-8', () => {
      expect(copyProblem('bin/dev', bytesOf('a'), bytesOf('a'))).toBeUndefined();
      expect(
        copyProblem('bin/dev', new Uint8Array([0xff, 0xfe]), new Uint8Array([0xff, 0xfe])),
      ).toBeUndefined();
    });

    it('tells apart bytes that decode to the same text', () => {
      expect(copyProblem('bin/dev', new Uint8Array([0xff]), new Uint8Array([0xfe]))).toBe(
        'bin/dev differs from template/bin/dev',
      );
    });

    it('reports a different, a missing and an unknown copy', () => {
      expect(copyProblem('bin/dev', bytesOf('a'), bytesOf('b'))).toBe(
        'bin/dev differs from template/bin/dev',
      );
      expect(copyProblem('bin/dev', bytesOf('a'), undefined)).toBe(
        'bin/dev is missing; copy it from template/bin/dev',
      );
      expect(copyProblem('bin/dev', undefined, bytesOf('a'))).toBe(
        'bin/dev is owned, but template/bin/dev is missing',
      );
    });
  });

  describe('packageDifferences()', () => {
    it("ignores the project's own fields and extra entries", () => {
      const project = JSON.stringify({
        name: 'project-tooling',
        type: 'module',
        dependencies: { cli: 'link:x' },
        devDependencies: { oxlint: '1.0.0', extra: '2.0.0' },
      });
      expect(packageDifferences(packageText, project, owned)).toEqual([]);
    });

    it('reports an owned field and an owned entry that differ or are missing', () => {
      const project = JSON.stringify({ type: 'commonjs' });
      expect(packageDifferences(packageText, project, owned)).toEqual([
        "tools/package.json: type differs from the template's",
        "tools/package.json: devDependencies.oxlint differs from the template's",
      ]);
    });

    it('reports a package.json that is missing or no JSON object', () => {
      expect(packageDifferences(undefined, packageText, owned)).toEqual([
        'template/tools/package.json is missing or not a JSON object',
      ]);
      expect(packageDifferences(packageText, '[]', owned)).toEqual([
        'tools/package.json is missing or not a JSON object',
      ]);
    });
  });

  describe('checkOwnedCopies()', () => {
    const repository = '/repo';

    // Fake files: the template's under template/, and the project's.
    function effectsOf(files: Readonly<Record<string, string>>) {
      return {
        readText: (path: string) => Promise.resolve(files[path]),
        readBytes: (path: string) => {
          const content = files[path];
          return Promise.resolve(content === undefined ? undefined : bytesOf(content));
        },
        listFiles: (folder: string) =>
          Promise.resolve(
            Object.keys(files)
              .filter((path) => path.startsWith(`${folder}/`))
              .map((path) => path.slice(folder.length + 1))
              .toSorted(),
          ),
      };
    }

    const template = {
      [join(repository, 'template/sync.json')]: '{}',
      [join(repository, 'template/bin/dev')]: 'dev',
      [join(repository, 'template/tools/package.json')]: packageText,
      [join(repository, 'template/tools/src/bootstrap/a.ts')]: 'a',
    };

    it('finds nothing when the owned copies equal the template', async () => {
      const files = {
        ...template,
        [join(repository, 'bin/dev')]: 'dev',
        [join(repository, 'tools/package.json')]: packageText,
        [join(repository, 'tools/src/bootstrap/a.ts')]: 'a',
      };
      expect(await checkOwnedCopies(repository, manifest, effectsOf(files))).toEqual([]);
    });

    it('compares the owned files as bytes, not as decoded text', async () => {
      const files = {
        ...template,
        [join(repository, 'bin/dev')]: 'dev',
        [join(repository, 'tools/package.json')]: packageText,
        [join(repository, 'tools/src/bootstrap/a.ts')]: 'a',
      };
      const bytes: Readonly<Record<string, Uint8Array>> = {
        [join(repository, 'template/bin/dev')]: new Uint8Array([0xff]),
        [join(repository, 'bin/dev')]: new Uint8Array([0xfe]),
      };
      const effects = {
        ...effectsOf(files),
        readBytes: (path: string) =>
          Promise.resolve(bytes[path] ?? (path in files ? bytesOf(files[path] ?? '') : undefined)),
      };
      expect(await checkOwnedCopies(repository, manifest, effects)).toEqual([
        'bin/dev differs from template/bin/dev',
      ]);
    });

    it('reports changed, missing and extra files and a changed package part', async () => {
      const files = {
        ...template,
        [join(repository, 'bin/dev')]: 'changed',
        [join(repository, 'tools/package.json')]: JSON.stringify({ type: 'commonjs' }),
        [join(repository, 'tools/src/bootstrap/extra.ts')]: 'extra',
      };
      expect(await checkOwnedCopies(repository, manifest, effectsOf(files))).toEqual([
        'bin/dev differs from template/bin/dev',
        'tools/src/bootstrap/a.ts is missing; copy it from template/tools/src/bootstrap/a.ts',
        'tools/src/bootstrap/extra.ts is owned, but template/tools/src/bootstrap/extra.ts is missing',
        "tools/package.json: type differs from the template's",
        "tools/package.json: devDependencies.oxlint differs from the template's",
      ]);
    });
  });
});
