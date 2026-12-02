import { describe, expect, it } from 'bun:test';

import type { Manifest } from '../src/manifest';
import { manifestCoverage, planFileCopies, planOwnedCopies } from '../src/owned-copies';

const manifest: Manifest = {
  files: ['bin/dev'],
  folders: ['tools/src/bootstrap'],
  package: { path: 'tools/package.json', fields: ['type'], objects: ['devDependencies'] },
  starting: ['tools/package.json'],
};
const templateFiles = ['bin/dev', 'sync.json', 'tools/package.json', 'tools/src/bootstrap/a.ts'];

// The UTF-8 bytes of a text.
function bytesOf(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

const templatePackage = JSON.stringify({ type: 'module', devDependencies: { oxlint: '2.0.0' } });
const owned = new Map([
  ['bin/dev', { bytes: bytesOf('dev'), mode: 0o755 }],
  ['tools/src/bootstrap/a.ts', { bytes: bytesOf('a'), mode: 0o644 }],
]);
const equalFiles = new Map(owned);
const input = {
  manifest,
  owned,
  templatePackage,
  projectFiles: equalFiles,
  projectPackage: templatePackage,
  packageMode: 0o644,
};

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

    it('reports a package path that is not a starting file', () => {
      const actual = manifestCoverage(templateFiles, {
        ...manifest,
        package: { ...manifest.package, path: 'tools/other.json' },
      });
      expect(actual).toEqual(['sync.json: package.path tools/other.json is not a starting file']);
    });
  });

  describe('planOwnedCopies()', () => {
    it('plans nothing when the copies are equal', () => {
      expect(planOwnedCopies(input)).toEqual({
        kind: 'plan',
        plan: { changes: [], writes: [], removals: [], packageChanged: false },
      });
    });

    it('adds a missing file and updates a different one, with the template mode', () => {
      const actual = planOwnedCopies({
        ...input,
        projectFiles: new Map([
          ['tools/src/bootstrap/a.ts', { bytes: bytesOf('changed'), mode: 0o644 }],
        ]),
      });
      expect(actual.kind === 'plan' ? actual.plan.changes : []).toEqual([
        { kind: 'add', path: 'bin/dev', parts: [] },
        { kind: 'update', path: 'tools/src/bootstrap/a.ts', parts: [] },
      ]);
      expect(actual.kind === 'plan' ? actual.plan.writes.map(({ mode }) => mode) : []).toEqual([
        0o755, 0o644,
      ]);
    });

    it('removes a file of an owned folder that the template lacks', () => {
      const actual = planOwnedCopies({
        ...input,
        projectFiles: new Map([
          ...equalFiles,
          ['tools/src/bootstrap/old.ts', { bytes: bytesOf('o'), mode: 0o644 }],
        ]),
      });
      expect(actual.kind === 'plan' ? actual.plan.removals : []).toEqual([
        'tools/src/bootstrap/old.ts',
      ]);
    });

    it('compares as bytes, so a changed line ending differs', () => {
      const actual = planOwnedCopies({
        ...input,
        projectFiles: new Map([
          ...equalFiles,
          ['bin/dev', { bytes: bytesOf('dev\r'), mode: 0o755 }],
        ]),
      });
      expect(actual.kind === 'plan' ? actual.plan.changes : []).toEqual([
        { kind: 'update', path: 'bin/dev', parts: [] },
      ]);
    });

    it('compares the permission bits, and names the mode when only it differs', () => {
      const actual = planOwnedCopies({
        ...input,
        projectFiles: new Map([...equalFiles, ['bin/dev', { bytes: bytesOf('dev'), mode: 0o644 }]]),
      });
      expect(actual.kind === 'plan' ? actual.plan.changes : []).toEqual([
        { kind: 'update', path: 'bin/dev', parts: ['mode'] },
      ]);
      expect(actual.kind === 'plan' ? actual.plan.writes : []).toEqual([
        { path: 'bin/dev', bytes: bytesOf('dev'), mode: 0o755 },
      ]);
    });

    it('merges the package.json, keeping what is the project own', () => {
      const actual = planOwnedCopies({
        ...input,
        projectPackage: JSON.stringify({
          name: 'mine',
          devDependencies: { oxlint: '1.0.0', own: '1' },
        }),
      });
      expect(actual.kind).toBe('plan');
      if (actual.kind !== 'plan') {
        return;
      }
      expect(actual.plan.packageChanged).toBe(true);
      expect(actual.plan.changes).toEqual([
        { kind: 'update', path: 'tools/package.json', parts: ['type', 'devDependencies.oxlint'] },
      ]);
      const [write] = actual.plan.writes;
      expect(JSON.parse(new TextDecoder().decode(write?.bytes))).toEqual({
        name: 'mine',
        type: 'module',
        devDependencies: { oxlint: '2.0.0', own: '1' },
      });
    });

    it('reports a missing or invalid project package.json', () => {
      expect(planOwnedCopies({ ...input, projectPackage: undefined })).toEqual({
        kind: 'problems',
        problems: ['tools/package.json is missing'],
      });
      expect(planOwnedCopies({ ...input, projectPackage: '[' })).toEqual({
        kind: 'problems',
        problems: ['package.json is not valid JSON.'],
      });
    });
  });

  describe('planFileCopies()', () => {
    it('compares modes as Git stores them: only whether a file is executable', () => {
      const file = (mode: number) => new Map([['a.md', { bytes: bytesOf('a'), mode }]]);
      expect(planFileCopies(file(0o664), file(0o644)).changes).toEqual([]);
      expect(planFileCopies(file(0o775), file(0o755)).changes).toEqual([]);
      expect(planFileCopies(file(0o755), file(0o644)).changes).toEqual([
        { kind: 'update', path: 'a.md', parts: ['mode'] },
      ]);
    });

    it('adds, updates and removes files to make the present ones equal the wanted ones', () => {
      const wanted = new Map([
        ['a.md', { bytes: bytesOf('a'), mode: 0o644 }],
        ['b.md', { bytes: bytesOf('b'), mode: 0o644 }],
      ]);
      const present = new Map([
        ['b.md', { bytes: bytesOf('old'), mode: 0o644 }],
        ['c.md', { bytes: bytesOf('c'), mode: 0o644 }],
      ]);
      expect(planFileCopies(wanted, present)).toEqual({
        changes: [
          { kind: 'add', path: 'a.md', parts: [] },
          { kind: 'update', path: 'b.md', parts: [] },
          { kind: 'remove', path: 'c.md', parts: [] },
        ],
        writes: [
          { path: 'a.md', bytes: bytesOf('a'), mode: 0o644 },
          { path: 'b.md', bytes: bytesOf('b'), mode: 0o644 },
        ],
        removals: ['c.md'],
      });
    });
  });
});
