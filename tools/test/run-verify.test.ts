import { describe, expect, it } from 'bun:test';

import type { ProgramEnd, Step } from '../src/bootstrap';
import { runVerify, type VerifyEffects } from '../src/run-verify';

const repository = '/repo';

// Fake effects with the given files, where every program succeeds unless ends
// says otherwise by its step's name.
function effectsOf(
  files: Readonly<Record<string, string>>,
  ends: Readonly<Record<string, ProgramEnd>> = {},
) {
  const shown: string[] = [];
  const ran: string[] = [];
  const effects: VerifyEffects = {
    out: (line) => {
      shown.push(`out: ${line}`);
    },
    err: (line) => {
      shown.push(`err: ${line}`);
    },
    readText: (path) => Promise.resolve(files[path]),
    readBytes: (path) => {
      const content = files[path];
      return Promise.resolve(content === undefined ? undefined : new TextEncoder().encode(content));
    },
    readTemplateFile: (path) => {
      const content = files[path];
      return Promise.resolve(
        content === undefined
          ? undefined
          : { bytes: new TextEncoder().encode(content), mode: 0o644 },
      );
    },
    writeFile: () => Promise.resolve(),
    removeFolder: () => Promise.resolve(),
    makeLink: () => Promise.resolve(),
    listFiles: (folder) =>
      Promise.resolve(
        Object.keys(files)
          .filter((path) => path.startsWith(`${folder}/`))
          .map((path) => path.slice(folder.length + 1)),
      ),
    runStep: (step: Step) => {
      ran.push(step.name);
      return Promise.resolve(ends[step.name] ?? { status: 0, problem: undefined });
    },
  };
  return { shown, ran, effects };
}

const manifest = JSON.stringify({
  files: ['bin/dev'],
  folders: [],
  package: { path: 'tools/package.json', fields: ['type'], objects: [] },
  starting: ['tools/package.json'],
});
const packageText = '{ "type": "module" }';
const equal = {
  '/repo/template/sync.json': manifest,
  '/repo/template/bin/dev': 'dev',
  '/repo/template/tools/package.json': packageText,
  '/repo/bin/dev': 'dev',
  '/repo/tools/package.json': packageText,
};

describe('run-verify', () => {
  describe('runVerify()', () => {
    it('checks the owned copies, runs the steps, then the template in a copy', async () => {
      const world = effectsOf(equal);
      expect(await runVerify(repository, '/owner', '/runtime/bun', world.effects)).toBe(0);
      expect(world.ran).toEqual([
        'git diff --check',
        'git diff --cached --check',
        'format check',
        'lint',
        'type check',
        'tests',
        'git init',
        "the template's verify",
      ]);
      expect(world.shown.filter((line) => line.startsWith('out: =='))).toEqual([
        'out: == owned copies',
        'out: == git diff --check',
        'out: == git diff --cached --check',
        'out: == format check',
        'out: == lint',
        'out: == type check',
        'out: == tests',
        'out: == template copy',
      ]);
    });

    it('stops before the steps when an owned copy differs', async () => {
      const world = effectsOf({ ...equal, '/repo/bin/dev': 'changed' });
      expect(await runVerify(repository, '/owner', '/runtime/bun', world.effects)).toBe(1);
      expect(world.ran).toEqual([]);
      expect(world.shown.slice(1)).toEqual([
        'err: bin/dev differs from template/bin/dev',
        'err: owned copies failed',
      ]);
    });

    it('stops when the manifest cannot be read', async () => {
      const world = effectsOf({ ...equal, '/repo/template/sync.json': '[' });
      expect(await runVerify(repository, '/owner', '/runtime/bun', world.effects)).toBe(1);
      expect(world.shown.at(-1)).toBe(
        'err: owned copies failed: template/sync.json is not valid JSON',
      );
    });

    it('stops when the manifest is missing', async () => {
      const { ['/repo/template/sync.json']: _manifest, ...withoutManifest } = equal;
      const world = effectsOf(withoutManifest);
      expect(await runVerify(repository, '/owner', '/runtime/bun', world.effects)).toBe(1);
      expect(world.shown.at(-1)).toBe('err: owned copies failed: template/sync.json is missing');
    });

    it('stops before the template copy when a step fails, with its status', async () => {
      const world = effectsOf(equal, { lint: { status: 5, problem: 'exit status 5' } });
      expect(await runVerify(repository, '/owner', '/runtime/bun', world.effects)).toBe(5);
      expect(world.ran.at(-1)).toBe('lint');
    });
  });
});
