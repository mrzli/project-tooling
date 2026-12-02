import { describe, expect, it } from 'bun:test';

import type { ProgramEnd, Step } from '../src/bootstrap';
import type { Manifest } from '../src/manifest';
import {
  checkTemplateCopy,
  copiedFiles,
  fillPlaceholders,
  listFolderFiles,
  type TemplateCopyEffects,
} from '../src/template-copy';

const manifest: Manifest = {
  files: ['bin/dev'],
  folders: ['tools/src/bootstrap'],
  package: { path: 'tools/package.json', fields: [], objects: [] },
  starting: ['tools/package.json'],
};

const repository = '/repo';
const base = '/repo/.scratch/temp/template-check';
const project = `${base}/owner/project`;

// Fake effects that record what they did, with the template's files given.
function effectsOf(ends: Readonly<Record<string, ProgramEnd>> = {}) {
  const done: string[] = [];
  const shown: string[] = [];
  const files: Readonly<Record<string, string>> = {
    '/repo/template/tools/package.json': '{ "name": "{{name}}-tooling" }',
  };
  const effects: TemplateCopyEffects = {
    out: (line) => {
      shown.push(`out: ${line}`);
    },
    err: (line) => {
      shown.push(`err: ${line}`);
    },
    readText: (path) => Promise.resolve(files[path]),
    writeText: (path, content) => {
      done.push(`write ${path}: ${content}`);
      return Promise.resolve();
    },
    copyFile: (from, to) => {
      done.push(`copy ${from} ${to}`);
      return Promise.resolve();
    },
    removeFolder: (path) => {
      done.push(`remove ${path}`);
      return Promise.resolve();
    },
    makeLink: (path, target) => {
      done.push(`link ${path} ${target}`);
      return Promise.resolve();
    },
    listFiles: (folder) =>
      Promise.resolve(folder === '/repo/template/tools/src/bootstrap' ? ['index.ts'] : []),
    runStep: (step: Step) => {
      done.push(`run ${step.cwd}: ${step.argv.join(' ')}`);
      return Promise.resolve(ends[step.name] ?? { status: 0, problem: undefined });
    },
  };
  return { done, shown, effects };
}

describe('template-copy', () => {
  describe('copiedFiles()', () => {
    it('copies the owned files and folders as they are and fills in the starting files', () => {
      expect(copiedFiles(manifest, ['tools/src/bootstrap/index.ts'])).toEqual([
        { path: 'bin/dev', fill: false },
        { path: 'tools/src/bootstrap/index.ts', fill: false },
        { path: 'tools/package.json', fill: true },
      ]);
    });
  });

  describe('listFolderFiles()', () => {
    it('lists the files of the owned folders with their folder', async () => {
      const listFiles = (folder: string): Promise<readonly string[]> =>
        Promise.resolve(folder === '/repo/template/tools/src/bootstrap' ? ['a.ts', 'x/b.ts'] : []);
      expect(await listFolderFiles('/repo/template', manifest, listFiles)).toEqual([
        'tools/src/bootstrap/a.ts',
        'tools/src/bootstrap/x/b.ts',
      ]);
    });
  });

  describe('fillPlaceholders()', () => {
    it("fills in every placeholder of the project's name", () => {
      expect(fillPlaceholders('{{name}}-tooling {{name}}', 'app')).toBe('app-tooling app');
    });
  });

  describe('checkTemplateCopy()', () => {
    it("makes a new project beside a link to the owner folder and runs the project's verify", async () => {
      const world = effectsOf();
      expect(await checkTemplateCopy(repository, '/owner', manifest, world.effects)).toBe(0);
      expect(world.done).toEqual([
        `remove ${base}`,
        `link ${base}/mrzli-jslib /owner`,
        `copy /repo/template/bin/dev ${project}/bin/dev`,
        `copy /repo/template/tools/src/bootstrap/index.ts ${project}/tools/src/bootstrap/index.ts`,
        `write ${project}/tools/package.json: { "name": "project-tooling" }`,
        `run ${project}: git init --quiet`,
        `run ${project}: ${project}/bin/dev verify`,
      ]);
    });

    it("returns the status of the copy's failed verify", async () => {
      const world = effectsOf({ "the template's verify": { status: 4, problem: 'exit status 4' } });
      expect(await checkTemplateCopy(repository, '/owner', manifest, world.effects)).toBe(4);
      expect(world.shown.at(-1)).toBe("err: the template's verify failed: exit status 4");
    });
  });
});
