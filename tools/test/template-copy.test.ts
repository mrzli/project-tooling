import { describe, expect, it } from 'bun:test';

import type { ProgramEnd, Step } from '../src/bootstrap';
import type { Manifest } from '../src/manifest';
import { checkTemplateCopy, type TemplateCopyEffects } from '../src/template-copy';

const manifest: Manifest = {
  files: ['bin/dev'],
  folders: ['tools/src/bootstrap'],
  package: { path: 'tools/package.json', fields: [], objects: [] },
  starting: ['tools/package.json'],
};

const repository = '/repo';
const base = '/repo/.scratch/temp/template-check';
const project = `${base}/owner/project`;

const TEMPLATE_FILES: Readonly<Record<string, string>> = {
  '/repo/template/bin/dev': 'dev',
  '/repo/template/tools/src/bootstrap/index.ts': 'index',
  '/repo/template/tools/package.json': '{ "name": "{{name}}-tooling" }',
};

// Fake effects that record what they did, with the template's files given,
// each with the mode 0o755.
function effectsOf(
  ends: Readonly<Record<string, ProgramEnd>> = {},
  files: Readonly<Record<string, string>> = TEMPLATE_FILES,
) {
  const done: string[] = [];
  const shown: string[] = [];
  const effects: TemplateCopyEffects = {
    out: (line) => {
      shown.push(`out: ${line}`);
    },
    err: (line) => {
      shown.push(`err: ${line}`);
    },
    readTemplateFile: (path) => {
      const content = files[path];
      return Promise.resolve(
        content === undefined
          ? undefined
          : { bytes: new TextEncoder().encode(content), mode: 0o755 },
      );
    },
    writeFile: (path, bytes, mode) => {
      done.push(`write ${path} ${mode.toString(8)}: ${new TextDecoder().decode(bytes)}`);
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
  describe('checkTemplateCopy()', () => {
    it("makes a new project beside a link to the owner folder and runs the project's verify", async () => {
      const world = effectsOf();
      expect(await checkTemplateCopy(repository, '/owner', manifest, world.effects)).toBe(0);
      expect(world.done).toEqual([
        `remove ${base}`,
        `link ${base}/mrzli-jslib /owner`,
        `write ${project}/bin/dev 755: dev`,
        `write ${project}/tools/src/bootstrap/index.ts 755: index`,
        `write ${project}/tools/package.json 755: { "name": "project-tooling" }`,
        `run ${project}: git init --quiet`,
        `run ${project}: ${project}/bin/dev verify`,
      ]);
    });

    it("returns the status of the copy's failed verify", async () => {
      const world = effectsOf({ "the template's verify": { status: 4, problem: 'exit status 4' } });
      expect(await checkTemplateCopy(repository, '/owner', manifest, world.effects)).toBe(4);
      expect(world.shown.at(-1)).toBe("err: the template's verify failed: exit status 4");
    });

    it('fails, and touches nothing, on a template that init would refuse', async () => {
      const world = effectsOf(
        {},
        { ...TEMPLATE_FILES, '/repo/template/tools/package.json': '{{other}}' },
      );
      expect(await checkTemplateCopy(repository, '/owner', manifest, world.effects)).toBe(1);
      expect(world.done).toEqual([]);
      expect(world.shown).toEqual([
        'err: template/tools/package.json has an unknown placeholder: {{other}}',
      ]);
    });
  });
});
