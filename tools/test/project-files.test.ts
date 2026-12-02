import { describe, expect, it } from 'bun:test';

import type { Manifest } from '../src/manifest';
import {
  fillPlaceholders,
  normalMode,
  planProjectFiles,
  type ProjectFilesEffects,
  readProjectFiles,
  type TemplateFile,
  writeProjectFiles,
} from '../src/project-files';

const manifest: Manifest = {
  files: ['bin/dev'],
  folders: ['tools/src/bootstrap'],
  package: { path: 'tools/package.json', fields: [], objects: [] },
  starting: ['tools/package.json'],
};

const folderFiles = ['tools/src/bootstrap/index.ts'];

// The UTF-8 bytes of a text.
function bytesOf(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

// Bytes that are not valid UTF-8.
const notUtf8 = new Uint8Array([0x61, 0xff, 0xfe, 0x00]);

const templateFiles: ReadonlyMap<string, TemplateFile> = new Map([
  ['bin/dev', { bytes: bytesOf('dev {{kept}}'), mode: 0o755 }],
  ['tools/src/bootstrap/index.ts', { bytes: bytesOf('index'), mode: 0o644 }],
  ['tools/package.json', { bytes: bytesOf('{ "name": "{{name}}-tooling" }'), mode: 0o600 }],
]);

describe('project-files', () => {
  describe('planProjectFiles()', () => {
    it('keeps the owned files as they are and fills in the starting files, with their modes', () => {
      expect(planProjectFiles({ manifest, folderFiles, templateFiles, name: 'app' })).toEqual({
        kind: 'files',
        files: [
          { path: 'bin/dev', bytes: bytesOf('dev {{kept}}'), mode: 0o755 },
          { path: 'tools/src/bootstrap/index.ts', bytes: bytesOf('index'), mode: 0o644 },
          { path: 'tools/package.json', bytes: bytesOf('{ "name": "app-tooling" }'), mode: 0o600 },
        ],
      });
    });

    it('fills in every placeholder of the name', () => {
      const files = new Map([
        ...templateFiles,
        ['tools/package.json', { bytes: bytesOf('{{name}} {{name}}'), mode: 0o644 }],
      ]);
      const actual = planProjectFiles({ manifest, folderFiles, templateFiles: files, name: 'app' });
      expect(actual.kind === 'files' ? actual.files.at(-1)?.bytes : undefined).toEqual(
        bytesOf('app app'),
      );
    });

    it('passes the bytes of an owned file through as they are, also when they are not UTF-8', () => {
      const files = new Map([...templateFiles, ['bin/dev', { bytes: notUtf8, mode: 0o755 }]]);
      const actual = planProjectFiles({ manifest, folderFiles, templateFiles: files, name: 'app' });
      expect(actual.kind === 'files' ? actual.files[0] : undefined).toEqual({
        path: 'bin/dev',
        bytes: notUtf8,
        mode: 0o755,
      });
    });

    it('reports a starting file that is not UTF-8 text', () => {
      const files = new Map([
        ...templateFiles,
        ['tools/package.json', { bytes: notUtf8, mode: 0o644 }],
      ]);
      expect(
        planProjectFiles({ manifest, folderFiles, templateFiles: files, name: 'app' }),
      ).toEqual({ kind: 'problems', problems: ['template/tools/package.json is not UTF-8 text'] });
    });

    it('reports every missing file and every unknown placeholder of a starting file', () => {
      const files = new Map([
        ['tools/src/bootstrap/index.ts', { bytes: bytesOf('index'), mode: 0o644 }],
        ['tools/package.json', { bytes: bytesOf('{{name}} {{other}}'), mode: 0o644 }],
      ]);
      expect(
        planProjectFiles({ manifest, folderFiles, templateFiles: files, name: 'app' }),
      ).toEqual({
        kind: 'problems',
        problems: [
          'template/bin/dev is missing',
          'template/tools/package.json has an unknown placeholder: {{other}}',
        ],
      });
    });
  });

  describe('readProjectFiles()', () => {
    it('reads the files of the owned folders too, and plans from what it read', async () => {
      const effects: ProjectFilesEffects = {
        listFiles: (folder) =>
          Promise.resolve(folder === '/repo/template/tools/src/bootstrap' ? ['index.ts'] : []),
        readTemplateFile: (path) =>
          Promise.resolve(templateFiles.get(path.slice('/repo/template/'.length))),
      };
      expect(await readProjectFiles('/repo/template', manifest, 'app', effects)).toEqual(
        planProjectFiles({ manifest, folderFiles, templateFiles, name: 'app' }),
      );
    });

    it('plans a file it cannot read as missing', async () => {
      const effects: ProjectFilesEffects = {
        listFiles: () => Promise.resolve([]),
        readTemplateFile: () => Promise.resolve(undefined),
      };
      expect(await readProjectFiles('/repo/template', manifest, 'app', effects)).toEqual({
        kind: 'problems',
        problems: ['template/bin/dev is missing', 'template/tools/package.json is missing'],
      });
    });
  });

  describe('writeProjectFiles()', () => {
    it('writes each file into the project folder with its mode', async () => {
      const written: string[] = [];
      await writeProjectFiles(
        '/work/app',
        [{ path: 'bin/dev', bytes: bytesOf('dev'), mode: 0o755 }],
        (path, bytes, mode) => {
          written.push(`${path} ${new TextDecoder().decode(bytes)} ${mode.toString(8)}`);
          return Promise.resolve();
        },
      );
      expect(written).toEqual(['/work/app/bin/dev dev 755']);
    });
  });

  describe('normalMode()', () => {
    it('keeps only whether any execute bit is set', () => {
      expect(normalMode(0o100644)).toBe(0o644);
      expect(normalMode(0o664)).toBe(0o644);
      expect(normalMode(0o600)).toBe(0o644);
      expect(normalMode(0o100755)).toBe(0o755);
      expect(normalMode(0o775)).toBe(0o755);
      expect(normalMode(0o744)).toBe(0o755);
    });
  });

  describe('fillPlaceholders()', () => {
    it('fills every name placeholder', () => {
      expect(fillPlaceholders('{{name}}-tooling {{name}}', 'app')).toBe('app-tooling app');
    });
  });
});
