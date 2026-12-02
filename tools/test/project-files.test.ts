import { describe, expect, it } from 'bun:test';

import type { Manifest } from '../src/manifest';
import {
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

const templateFiles: ReadonlyMap<string, TemplateFile> = new Map([
  ['bin/dev', { content: 'dev {{kept}}', mode: 0o755 }],
  ['tools/src/bootstrap/index.ts', { content: 'index', mode: 0o644 }],
  ['tools/package.json', { content: '{ "name": "{{name}}-tooling" }', mode: 0o600 }],
]);

describe('project-files', () => {
  describe('planProjectFiles()', () => {
    it('keeps the owned files as they are and fills in the starting files, with their modes', () => {
      expect(planProjectFiles({ manifest, folderFiles, templateFiles, name: 'app' })).toEqual({
        kind: 'files',
        files: [
          { path: 'bin/dev', content: 'dev {{kept}}', mode: 0o755 },
          { path: 'tools/src/bootstrap/index.ts', content: 'index', mode: 0o644 },
          { path: 'tools/package.json', content: '{ "name": "app-tooling" }', mode: 0o600 },
        ],
      });
    });

    it('fills in every placeholder of the name', () => {
      const files = new Map([
        ...templateFiles,
        ['tools/package.json', { content: '{{name}} {{name}}', mode: 0o644 }],
      ]);
      const actual = planProjectFiles({ manifest, folderFiles, templateFiles: files, name: 'app' });
      expect(actual.kind === 'files' ? actual.files.at(-1)?.content : undefined).toBe('app app');
    });

    it('reports every missing file and every unknown placeholder of a starting file', () => {
      const files = new Map([
        ['tools/src/bootstrap/index.ts', { content: 'index', mode: 0o644 }],
        ['tools/package.json', { content: '{{name}} {{other}}', mode: 0o644 }],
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
        [{ path: 'bin/dev', content: 'dev', mode: 0o755 }],
        (path, content, mode) => {
          written.push(`${path} ${content} ${mode.toString(8)}`);
          return Promise.resolve();
        },
      );
      expect(written).toEqual(['/work/app/bin/dev dev 755']);
    });
  });
});
