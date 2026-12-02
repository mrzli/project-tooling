import { describe, expect, it } from 'bun:test';

import type { ProgramEnd, Step } from '../src/bootstrap';
import type { PathKind } from '../src/effects';
import { type InitEffects, runInit } from '../src/run-init';

const COMMIT = '0123456789abcdef0123456789abcdef01234567';

const manifest = JSON.stringify({
  files: ['bin/dev'],
  folders: ['tools/src/bootstrap'],
  package: { path: 'tools/package.json', fields: [], objects: [] },
  starting: ['tools/package.json'],
});

interface World {
  // Files in the template, by absolute path. Each has the mode 0o755.
  readonly files?: Readonly<Record<string, string>>;
  // Paths that exist, by absolute path, with their kind.
  readonly kinds?: Readonly<Record<string, PathKind>>;
  // The standard output of the captured steps, by step name.
  readonly stdout?: Readonly<Record<string, string>>;
  readonly verify?: ProgramEnd;
  // Step names whose captured run fails.
  readonly failing?: readonly string[];
}

const TEMPLATE_FILES: Readonly<Record<string, string>> = {
  '/repo/template/sync.json': manifest,
  '/repo/template/bin/dev': 'dev',
  '/repo/template/tools/src/bootstrap/index.ts': 'index',
  '/repo/template/tools/package.json': '{ "name": "{{name}}-tooling" }',
};

const TARGET_KINDS: Readonly<Record<string, PathKind>> = {
  '/work/my-app': 'folder',
  '/work/my-app/.git': 'folder',
};

function worldOf(world: World = {}) {
  const done: string[] = [];
  const captured: Step[] = [];
  const shown: string[] = [];
  const files = world.files ?? TEMPLATE_FILES;
  const kinds = world.kinds ?? TARGET_KINDS;
  const stdout: Readonly<Record<string, string>> = {
    'git log of the template': `${COMMIT}\n`,
    ...world.stdout,
  };
  const effects: InitEffects = {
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
    listFiles: (folder) =>
      Promise.resolve(folder === '/repo/template/tools/src/bootstrap' ? ['index.ts'] : []),
    pathKind: (path) => Promise.resolve(kinds[path] ?? 'missing'),
    runStepCaptured: (step: Step) => {
      captured.push(step);
      return Promise.resolve({
        problem: world.failing?.includes(step.name) === true ? `${step.name} failed` : undefined,
        stdout: stdout[step.name] ?? '',
      });
    },
    runStep: (step: Step) => {
      done.push(`run ${step.cwd}: ${step.argv.join(' ')}`);
      return Promise.resolve(world.verify ?? { status: 0, problem: undefined });
    },
  };
  return { done, shown, captured, effects };
}

describe('run-init', () => {
  describe('runInit()', () => {
    it('copies the files, fills in the name, writes the marker and runs verify', async () => {
      const world = worldOf();
      expect(await runInit('/repo', '/work', 'my-app', world.effects)).toBe(0);
      expect(world.done).toEqual([
        'write /work/my-app/bin/dev 755: dev',
        'write /work/my-app/tools/src/bootstrap/index.ts 755: index',
        'write /work/my-app/tools/package.json 755: { "name": "my-app-tooling" }',
        `write /work/my-app/tools/project-tooling.json: { "commit": "${COMMIT}" }\n`,
        'run /work/my-app: /work/my-app/bin/dev verify',
      ]);
    });

    it('resolves the path against the working folder', async () => {
      const world = worldOf();
      expect(await runInit('/repo', '/work/other', '../my-app', world.effects)).toBe(0);
      expect(world.done.at(-1)).toBe('run /work/my-app: /work/my-app/bin/dev verify');
    });

    it("exits with verify's status when it fails", async () => {
      const world = worldOf({ verify: { status: 3, problem: 'exit status 3' } });
      expect(await runInit('/repo', '/work', 'my-app', world.effects)).toBe(3);
      expect(world.shown).toContain("err: the target's bin/dev verify failed: exit status 3");
    });

    it('refuses a target that has tools, and writes nothing', async () => {
      const world = worldOf({ kinds: { ...TARGET_KINDS, '/work/my-app/tools': 'folder' } });
      expect(await runInit('/repo', '/work', 'my-app', world.effects)).toBe(1);
      expect(world.done).toEqual([]);
      expect(world.shown).toEqual([
        'err: /work/my-app has tools already',
        'err: init failed; nothing was written',
      ]);
    });

    it('refuses a target that is not a Git repository', async () => {
      const world = worldOf({ kinds: { '/work/my-app': 'folder' } });
      expect(await runInit('/repo', '/work', 'my-app', world.effects)).toBe(1);
      expect(world.done).toEqual([]);
    });

    it('refuses a target that is not a folder', async () => {
      const world = worldOf({ kinds: {} });
      expect(await runInit('/repo', '/work', 'my-app', world.effects)).toBe(1);
      expect(world.shown[0]).toBe('err: /work/my-app is not an existing folder');
    });

    it('refuses uncommitted changes in the template', async () => {
      const world = worldOf({ stdout: { 'git status of the template': ' M template/bin/dev\n' } });
      expect(await runInit('/repo', '/work', 'my-app', world.effects)).toBe(1);
      expect(world.done).toEqual([]);
      expect(world.shown[0]).toContain('uncommitted or ignored files under template/');
    });

    it('refuses uncommitted changes in the target paths', async () => {
      const world = worldOf({ stdout: { 'git status of the target': ' D tools/package.json\n' } });
      expect(await runInit('/repo', '/work', 'my-app', world.effects)).toBe(1);
      expect(world.done).toEqual([]);
      expect(world.shown[0]).toContain('uncommitted changes in the paths init writes');
    });

    it('refuses a template with an unknown placeholder, before writing', async () => {
      const world = worldOf({
        files: { ...TEMPLATE_FILES, '/repo/template/tools/package.json': '{{other}}' },
      });
      expect(await runInit('/repo', '/work', 'my-app', world.effects)).toBe(1);
      expect(world.done).toEqual([]);
      expect(world.shown[0]).toBe(
        'err: template/tools/package.json has an unknown placeholder: {{other}}',
      );
    });

    it('asks the version control about uncommitted and ignored files under the template', async () => {
      const world = worldOf();
      await runInit('/repo', '/work', 'my-app', world.effects);
      const status = world.captured.find((step) => step.name === 'git status of the template');
      expect(status?.cwd).toBe('/repo');
      expect(status?.argv).toEqual([
        'git',
        'status',
        '--porcelain',
        '--untracked-files=all',
        '--ignored',
        '--',
        'template',
      ]);
    });

    it('asks the version control about the paths it writes in the target, the marker included', async () => {
      const world = worldOf();
      await runInit('/repo', '/work', 'my-app', world.effects);
      const status = world.captured.find((step) => step.name === 'git status of the target');
      expect(status?.cwd).toBe('/work/my-app');
      expect(status?.argv).toEqual([
        'git',
        'status',
        '--porcelain',
        '--untracked-files=all',
        '--',
        'bin/dev',
        'tools/src/bootstrap/index.ts',
        'tools/package.json',
        'tools/project-tooling.json',
      ]);
    });

    it('refuses when a captured step fails', async () => {
      const names = [
        'git status of the template',
        'git log of the template',
        'git status of the target',
      ];
      for (const name of names) {
        const world = worldOf({ failing: [name] });
        expect(await runInit('/repo', '/work', 'my-app', world.effects)).toBe(1);
        expect(world.done).toEqual([]);
      }
    });

    it("refuses when the template's newest commit is not a commit hash", async () => {
      const world = worldOf({ stdout: { 'git log of the template': 'nonsense\n' } });
      expect(await runInit('/repo', '/work', 'my-app', world.effects)).toBe(1);
      expect(world.done).toEqual([]);
    });

    it('refuses when the template has no manifest', async () => {
      const world = worldOf({ files: {} });
      expect(await runInit('/repo', '/work', 'my-app', world.effects)).toBe(1);
      expect(world.shown[0]).toBe('err: template/sync.json is missing');
    });
  });
});
