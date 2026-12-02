import { describe, expect, it } from 'bun:test';

import type { ProgramEnd, Step } from '../src/bootstrap';
import type { PathKind } from '../src/effects';
import { runSync, type SyncEffects, type SyncPlaces } from '../src/run-sync';
import type { SyncArgs } from '../src/sync';
import { markerText } from '../src/template-commit';

const COMMIT = '0123456789abcdef0123456789abcdef01234567';
const OLD = 'fedcba9876543210fedcba9876543210fedcba98';

const places: SyncPlaces = {
  repositoryFolder: '/repo',
  ownerFolder: '/owner',
  workingFolder: '/work',
  bun: '/runtime/bun',
};

const manifest = JSON.stringify({
  files: ['bin/dev'],
  folders: ['tools/docs/conventions/shared', 'tools/src/bootstrap'],
  package: { path: 'tools/package.json', fields: ['type'], objects: ['devDependencies'] },
  starting: ['tools/package.json', 'tools/src/run-dev.ts'],
});
const templatePackage =
  '{ "name": "{{name}}-tooling", "type": "module", "devDependencies": { "oxlint": "2.0.0" } }';
const ownPackage = JSON.stringify({
  name: 'proj-tooling',
  type: 'module',
  devDependencies: { oxlint: '2.0.0', own: '1.0.0' },
});

// The files of the template and of .meta, which every run reads.
const SOURCE_FILES: Readonly<Record<string, string>> = {
  '/repo/template/sync.json': manifest,
  '/repo/template/bin/dev': 'dev',
  '/repo/template/tools/package.json': templatePackage,
  '/repo/template/tools/src/run-dev.ts': 'run',
  '/repo/template/tools/src/bootstrap/index.ts': 'index',
  '/repo/template/tools/docs/conventions/shared/old.md': 'stale copy in the template',
  '/owner/.meta/templates/library/docs/conventions/shared/code-style.md': 'style',
};

// A project that equals the template, with the marker of an old commit.
const SYNCED: Readonly<Record<string, string>> = {
  '/p/proj/bin/dev': 'dev',
  '/p/proj/tools/package.json': ownPackage,
  '/p/proj/tools/src/run-dev.ts': 'own program',
  '/p/proj/tools/src/bootstrap/index.ts': 'index',
  '/p/proj/tools/docs/conventions/shared/code-style.md': 'style',
  '/p/proj/tools/project-tooling.json': markerText(OLD),
};

interface World {
  readonly files?: Readonly<Record<string, string>>;
  readonly kinds?: Readonly<Record<string, PathKind>>;
  // The standard output of captured steps, by step name.
  readonly stdout?: Readonly<Record<string, string>>;
  // Names of steps that fail, captured or not.
  readonly failing?: readonly string[];
}

function worldOf(world: World = {}) {
  const files = new Map(Object.entries(world.files ?? { ...SOURCE_FILES, ...SYNCED }));
  const shown: string[] = [];
  const steps: string[] = [];
  const stdout: Readonly<Record<string, string>> = {
    'git rev-parse': '/repo/.git\n',
    'arc projects local': '/p/proj\n/p/plain\n/repo\n',
    'git log of the template': `${COMMIT}\n`,
    ...world.stdout,
  };
  const kinds: Readonly<Record<string, PathKind>> = {
    '/p/proj': 'folder',
    '/p/proj/.git': 'folder',
    '/p/plain': 'folder',
    '/p/plain/.git': 'folder',
    ...world.kinds,
  };
  const failing = world.failing ?? [];
  const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
  const effects: SyncEffects = {
    out: (line) => {
      shown.push(`out: ${line}`);
    },
    err: (line) => {
      shown.push(`err: ${line}`);
    },
    readText: (path) => Promise.resolve(files.get(path)),
    readBytes: (path) => {
      const content = files.get(path);
      return Promise.resolve(content === undefined ? undefined : new TextEncoder().encode(content));
    },
    readTemplateFile: (path) => {
      const content = files.get(path);
      return Promise.resolve(
        content === undefined
          ? undefined
          : { bytes: new TextEncoder().encode(content), mode: 0o644 },
      );
    },
    writeFile: (path, bytes) => {
      files.set(path, text(bytes));
      return Promise.resolve();
    },
    writeText: (path, content) => {
      files.set(path, content);
      return Promise.resolve();
    },
    removeFile: (path) => {
      files.delete(path);
      return Promise.resolve();
    },
    listFiles: (folder) =>
      Promise.resolve(
        [...files.keys()]
          .filter((path) => path.startsWith(`${folder}/`))
          .map((path) => path.slice(folder.length + 1))
          .toSorted(),
      ),
    pathKind: (path) => Promise.resolve(kinds[path] ?? 'missing'),
    runStepCaptured: (step: Step) => {
      steps.push(`${step.cwd}: ${step.argv.join(' ')}`);
      return Promise.resolve({
        problem: failing.includes(step.name) ? `${step.name} failed` : undefined,
        stdout: stdout[step.name] ?? '',
      });
    },
    runStep: (step: Step): Promise<ProgramEnd> => {
      steps.push(`${step.cwd}: ${step.argv.join(' ')}`);
      return Promise.resolve(
        failing.includes(step.name)
          ? { status: 1, problem: 'exit status 1' }
          : { status: 0, problem: undefined },
      );
    },
  };
  return { files, shown, steps, effects };
}

const sync: SyncArgs = { paths: [], only: undefined, check: false };
const check: SyncArgs = { ...sync, check: true };

describe('run-sync', () => {
  describe('runSync() with --check', () => {
    it('finds nothing when the project equals the template, and a marker behind is no difference', async () => {
      const world = worldOf();
      expect(await runSync(places, check, world.effects)).toBe(0);
      expect(world.shown).toEqual(['out: The project matches the template.']);
    });

    it('reports the differences, writes nothing and runs only reading steps', async () => {
      const world = worldOf({
        files: {
          ...SOURCE_FILES,
          ...SYNCED,
          '/p/proj/bin/dev': 'changed',
          '/p/proj/tools/src/bootstrap/extra.ts': 'extra',
          '/p/proj/tools/package.json': JSON.stringify({ name: 'proj-tooling', type: 'commonjs' }),
        },
      });
      const before = new Map(world.files);
      expect(await runSync(places, check, world.effects)).toBe(1);
      expect(world.files).toEqual(before);
      expect(world.shown).toEqual([
        'out: == proj',
        'out:   differs bin/dev',
        'out:   differs tools/package.json (type, devDependencies.oxlint)',
        'out:   extra tools/src/bootstrap/extra.ts',
        'out: 1 of 1 project differs from the template.',
      ]);
      expect(world.steps.every((step) => step.includes('rev-parse') || step.includes('arc'))).toBe(
        true,
      );
    });

    it('reports a missing marker as a difference', async () => {
      const { ['/p/proj/tools/project-tooling.json']: _marker, ...without } = SYNCED;
      const world = worldOf({
        files: { ...SOURCE_FILES, ...without },
        stdout: { 'arc projects local': '/p/proj\n' },
        kinds: {},
      });
      // arc lists only folders with a marker, so give the folder as a path.
      expect(await runSync(places, { ...check, paths: ['/p/proj'] }, world.effects)).toBe(1);
      expect(world.shown).toContain('out:   missing tools/project-tooling.json');
    });

    it('checks the template with the shared conventions from .meta', async () => {
      const world = worldOf({
        files: {
          ...SOURCE_FILES,
          ...SYNCED,
          '/p/proj/tools/docs/conventions/shared/code-style.md': 'old style',
        },
      });
      expect(await runSync(places, check, world.effects)).toBe(1);
      expect(world.shown).toContain('out:   differs tools/docs/conventions/shared/code-style.md');
    });

    it('does not require the template to be committed', async () => {
      const world = worldOf({ stdout: { 'git status of the template': '?? template/x\n' } });
      expect(await runSync(places, check, world.effects)).toBe(0);
    });
  });

  describe('runSync() without --check', () => {
    function drifted() {
      return worldOf({
        files: {
          ...SOURCE_FILES,
          ...SYNCED,
          '/p/proj/bin/dev': 'changed',
          '/p/proj/tools/src/bootstrap/extra.ts': 'extra',
          '/p/proj/tools/docs/conventions/shared/code-style.md': 'old style',
          '/p/proj/tools/package.json': JSON.stringify({
            name: 'proj-tooling',
            type: 'module',
            devDependencies: { oxlint: '1.0.0', own: '1.0.0' },
          }),
        },
      });
    }

    it('reverts the owned files on a new branch, runs bun install and verify, and commits', async () => {
      const world = drifted();
      expect(await runSync(places, sync, world.effects)).toBe(0);
      expect(world.files.get('/p/proj/bin/dev')).toBe('dev');
      expect(world.files.has('/p/proj/tools/src/bootstrap/extra.ts')).toBe(false);
      expect(world.files.get('/p/proj/tools/docs/conventions/shared/code-style.md')).toBe('style');
      expect(world.files.has('/p/proj/tools/docs/conventions/shared/old.md')).toBe(false);
      expect(world.files.get('/p/proj/tools/src/run-dev.ts')).toBe('own program');
      expect(world.files.get('/p/proj/tools/project-tooling.json')).toBe(markerText(COMMIT));
      expect(
        JSON.parse(world.files.get('/p/proj/tools/package.json') ?? '').devDependencies,
      ).toEqual({
        oxlint: '2.0.0',
        own: '1.0.0',
      });
      const project = world.steps.filter((step) => step.startsWith('/p/proj'));
      expect(project.slice(0, 4)).toEqual([
        '/p/proj: git status --porcelain --untracked-files=all',
        '/p/proj: git switch -c sync-project-tooling-0123456',
        '/p/proj/tools: /runtime/bun install',
        '/p/proj: /p/proj/bin/dev verify',
      ]);
      expect(project[4]).toBe(
        '/p/proj: git add --all -- bin/dev tools/docs/conventions/shared/code-style.md tools/package.json tools/src/bootstrap/extra.ts tools/project-tooling.json tools/bun.lock',
      );
      expect(project[5]).toContain(
        'git commit --quiet -m Sync the tooling with project-tooling at 0123456',
      );
      expect(world.shown.at(-1)).toBe('out: Synced 1 of 1 project with the template.');
    });

    it('does not touch a project with uncommitted changes, and fails', async () => {
      const world = drifted();
      const before = new Map(world.files);
      const dirty = await runSync(places, sync, {
        ...world.effects,
        runStepCaptured: (step) =>
          step.name === 'git status'
            ? Promise.resolve({ problem: undefined, stdout: ' M tools/a.ts\n' })
            : world.effects.runStepCaptured(step),
      });
      expect(dirty).toBe(1);
      expect(world.files).toEqual(before);
      expect(world.shown.join('\n')).toContain('proj: It has uncommitted changes');
      expect(world.steps.join('\n')).not.toContain('git switch');
    });

    it('leaves the files uncommitted on the branch when the verify fails', async () => {
      const world = worldOf({
        files: { ...SOURCE_FILES, ...SYNCED, '/p/proj/bin/dev': 'changed' },
        failing: ["the project's bin/dev verify"],
      });
      expect(await runSync(places, sync, world.effects)).toBe(1);
      expect(world.files.get('/p/proj/bin/dev')).toBe('dev');
      expect(world.steps.join('\n')).not.toContain('git commit');
      expect(world.shown.join('\n')).toContain(
        'verify failed on the new branch sync-project-tooling-0123456',
      );
    });

    it('stops before any project when .meta is missing', async () => {
      const {
        ['/owner/.meta/templates/library/docs/conventions/shared/code-style.md']: _style,
        ...rest
      } = SOURCE_FILES;
      const world = worldOf({ files: { ...rest, ...SYNCED, '/p/proj/bin/dev': 'changed' } });
      expect(await runSync(places, sync, world.effects)).toBe(1);
      expect(world.shown.join('\n')).toContain(
        'is missing or empty. sync copies tools/docs/conventions/shared/ from .meta',
      );
      expect(world.files.get('/p/proj/bin/dev')).toBe('changed');
    });

    it('refuses when the template has uncommitted or ignored files', async () => {
      const world = worldOf({
        files: { ...SOURCE_FILES, ...SYNCED, '/p/proj/bin/dev': 'changed' },
        stdout: { 'git status of the template': '!! template/x\n' },
      });
      expect(await runSync(places, sync, world.effects)).toBe(1);
      expect(world.shown.join('\n')).toContain('uncommitted or ignored files under template/');
      expect(world.files.get('/p/proj/bin/dev')).toBe('changed');
    });

    it('records the commit in a marker that is only behind, with no other change', async () => {
      const world = worldOf();
      expect(await runSync(places, sync, world.effects)).toBe(0);
      expect(world.files.get('/p/proj/tools/project-tooling.json')).toBe(markerText(COMMIT));
      expect(world.steps.join('\n')).not.toContain('bun install');
    });

    it('is up to date when the marker records the commit', async () => {
      const world = worldOf({
        files: {
          ...SOURCE_FILES,
          ...SYNCED,
          '/p/proj/tools/project-tooling.json': markerText(COMMIT),
        },
      });
      expect(await runSync(places, sync, world.effects)).toBe(0);
      expect(world.shown).toEqual([
        'out: == proj',
        'out:   up to date',
        'out: The project matches the template.',
      ]);
      expect(world.steps.join('\n')).not.toContain('git switch');
    });

    it('writes a first marker in a project given by path, though arc does not list it', async () => {
      const { ['/p/proj/tools/project-tooling.json']: _marker, ...without } = SYNCED;
      const world = worldOf({ files: { ...SOURCE_FILES, ...without } });
      expect(await runSync(places, { ...sync, paths: ['/p/proj'] }, world.effects)).toBe(0);
      expect(world.files.get('/p/proj/tools/project-tooling.json')).toBe(markerText(COMMIT));
      expect(world.shown).toContain('out:   added tools/project-tooling.json (records 0123456)');
    });
  });

  describe('runSync() on this repository', () => {
    const SELF: Readonly<Record<string, string>> = Object.fromEntries(
      Object.entries(SYNCED).map(([path, content]) => [path.replace('/p/proj', '/repo'), content]),
    );

    it('syncs the running checkout on its current branch, with no new branch', async () => {
      const world = worldOf({
        files: { ...SOURCE_FILES, ...SELF, '/repo/bin/dev': 'changed' },
        stdout: { 'git rev-parse': '/main/.git\n' },
        kinds: { '/main': 'folder', '/main/.git': 'folder' },
      });
      expect(await runSync(places, { ...sync, paths: ['/main'] }, world.effects)).toBe(0);
      expect(world.files.get('/repo/bin/dev')).toBe('dev');
      expect(world.steps.join('\n')).not.toContain('git switch');
      expect(world.steps.join('\n')).toContain(
        '/repo: git status --porcelain --untracked-files=all -- bin/dev tools/project-tooling.json',
      );
      expect(world.steps.join('\n')).toContain('git commit --quiet -m');
    });
  });

  describe('runSync() choosing projects', () => {
    it('syncs the projects of arc that have the marker file, not the others', async () => {
      const world = worldOf();
      await runSync(places, check, world.effects);
      expect(world.shown.join('\n')).not.toContain('plain');
    });

    it('limits the projects with --only, and fails with a usage code for an unknown one', async () => {
      const world = worldOf();
      expect(await runSync(places, { ...check, only: ['proj'] }, world.effects)).toBe(0);
      expect(await runSync(places, { ...check, only: ['other'] }, world.effects)).toBe(2);
      expect(world.shown.at(-1)).toBe('err: Unknown project: other. The projects are: proj');
    });

    it('refuses a path that is not a Git repository', async () => {
      const world = worldOf({ kinds: { '/work/x': 'folder' } });
      expect(await runSync(places, { ...check, paths: ['x'] }, world.effects)).toBe(1);
      expect(world.shown.at(-1)).toBe('err: /work/x is not a Git repository: it has no .git');
    });

    it('fails when arc cannot list the projects', async () => {
      const world = worldOf({ failing: ['arc projects local'] });
      expect(await runSync(places, check, world.effects)).toBe(1);
      expect(world.shown.at(-1)).toBe(
        'err: Could not list the projects: arc projects local failed',
      );
    });

    it('fails when the manifest is missing', async () => {
      const { ['/repo/template/sync.json']: _manifest, ...rest } = SOURCE_FILES;
      const world = worldOf({ files: { ...rest, ...SYNCED } });
      expect(await runSync(places, check, world.effects)).toBe(1);
      expect(world.shown).toEqual(['err: template/sync.json is missing']);
    });
  });
});
