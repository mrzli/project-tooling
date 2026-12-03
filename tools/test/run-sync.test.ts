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
  dependencies: { cli: 'link:.links/mrzli-jslib/cli' },
  devDependencies: { oxlint: '2.0.0', own: '1.0.0' },
});

// The files of the template and of .meta, which every run reads.
const SOURCE_FILES: Readonly<Record<string, string>> = {
  '/repo/template/sync.json': manifest,
  '/repo/template/bin/dev': 'dev',
  '/repo/template/tools/package.json': templatePackage,
  '/repo/template/tools/src/run-dev.ts': 'run',
  '/repo/template/tools/src/bootstrap/index.ts': 'index',
  '/repo/template/tools/docs/conventions/shared/code-style.md': 'style',
  '/owner/.meta/templates/base/docs/conventions/shared/code-style.md': 'style',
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
  // A path whose writing throws.
  readonly throwing?: string;
  // Whether the owner folder lacks the library cli, so that linking fails.
  readonly withoutLibrary?: boolean;
  // The files committed on the main branch of /p/proj, by path relative to
  // it, when they differ from its checkout's.
  readonly committed?: Readonly<Record<string, string>>;
}

// Where the worktree of the project proj is.
const WORKTREE = '/tmp/sync-proj-1/proj';

function worldOf(world: World = {}) {
  const files = new Map(Object.entries(world.files ?? { ...SOURCE_FILES, ...SYNCED }));
  const shown: string[] = [];
  const steps: string[] = [];
  const stdout: Record<string, string> = {
    'git rev-parse': '/repo/.git\n',
    'arc projects local': '/p/proj\n/p/plain\n/repo\n',
    'git log of the template': `${COMMIT}\n`,
    'git branch --show-current': 'template\n',
    'git for-each-ref': 'refs/heads/main\n',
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
  const below = (folder: string) =>
    [...files.keys()].filter((path) => path.startsWith(`${folder}/`));
  // The files committed on a project's main branch, by path relative to it:
  // those of its checkout, unless the world says otherwise.
  const committedOf = (folder: string) =>
    new Map(
      folder === '/p/proj' && world.committed !== undefined
        ? Object.entries(world.committed)
        : below(folder).map((path) => [path.slice(folder.length + 1), files.get(path) ?? '']),
    );
  const write = (path: string, content: string) => {
    if (path === world.throwing) {
      return Promise.reject(new Error(`could not write ${path}`));
    }
    files.set(path, content);
    return Promise.resolve();
  };
  const effects: SyncEffects = {
    out: (line) => {
      shown.push(`out: ${line}`);
    },
    err: (line) => {
      shown.push(`err: ${line}`);
    },
    readText: (path) => Promise.resolve(files.get(path)),
    readTemplateFile: (path) => {
      const content = files.get(path);
      return Promise.resolve(
        content === undefined
          ? undefined
          : { bytes: new TextEncoder().encode(content), mode: 0o644 },
      );
    },
    writeFile: (path, bytes) => write(path, text(bytes)),
    writeText: write,
    removeFile: (path) => {
      files.delete(path);
      return Promise.resolve();
    },
    // Keeps the files here, so that the tests can read what was written.
    removeFolder: (path) => {
      steps.push(`remove ${path}`);
      return Promise.resolve();
    },
    makeTemporaryFolder: (prefix) => Promise.resolve(`/tmp/${prefix}1`),
    readCommittedFile: (folder, object) => {
      steps.push(`${folder}: git show ${object}`);
      const content = committedOf(folder).get(object.slice(object.indexOf(':') + 1));
      return content === undefined
        ? Promise.reject(new Error(`no ${object}`))
        : Promise.resolve(new TextEncoder().encode(content));
    },
    // The owner folder holds the library cli, set up, unless the world says
    // otherwise, and no links are made yet.
    link: {
      pathExists: (path) =>
        Promise.resolve(
          path === '/owner' ||
            (['/owner/cli', '/owner/cli/node_modules'].includes(path) &&
              world.withoutLibrary !== true),
        ),
      readLink: () => Promise.resolve(undefined),
      listFolder: () => Promise.resolve(undefined),
      replaceLink: (path, target) => {
        steps.push(`link ${path} -> ${target}`);
        return Promise.resolve();
      },
      removeLink: () => Promise.reject(new Error('no link to remove')),
      removeEmptyFolder: () => Promise.reject(new Error('no folder to remove')),
    },
    listFiles: (folder) =>
      Promise.resolve(
        below(folder)
          .map((path) => path.slice(folder.length + 1))
          .toSorted(),
      ),
    pathKind: (path) => Promise.resolve(kinds[path] ?? 'missing'),
    runStepCaptured: (step: Step) => {
      steps.push(`${step.cwd}: ${step.argv.join(' ')}`);
      const problem = failing.includes(step.name) ? `${step.name} failed` : undefined;
      // A new worktree holds the files of the project's checkout.
      if (step.name === 'git worktree add' && problem === undefined) {
        const worktree = step.argv.at(-2) ?? '';
        for (const path of below(step.cwd)) {
          files.set(`${worktree}${path.slice(step.cwd.length)}`, files.get(path) ?? '');
        }
      }
      const tree = [...committedOf(step.cwd).keys()]
        .map((path) => `100644 blob 0123abcd\t${path}\0`)
        .join('');
      return Promise.resolve({
        problem,
        stdout: step.name === 'git ls-tree' ? tree : (stdout[step.name] ?? ''),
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
  // The files below a folder, by path relative to it.
  const filesOf = (folder: string) =>
    Object.fromEntries(below(folder).map((path) => [path.slice(folder.length), files.get(path)]));
  return { files, filesOf, shown, steps, effects };
}

const sync: SyncArgs = { paths: [], only: undefined, check: false };
const check: SyncArgs = { ...sync, check: true };

// A project whose checkout drifted from the template in every way.
const DRIFTED: Readonly<Record<string, string>> = {
  ...SOURCE_FILES,
  ...SYNCED,
  '/p/proj/bin/dev': 'changed',
  '/p/proj/tools/src/bootstrap/extra.ts': 'extra',
  '/p/proj/tools/docs/conventions/shared/code-style.md': 'old style',
  '/p/proj/tools/package.json': JSON.stringify({
    name: 'proj-tooling',
    type: 'module',
    dependencies: { cli: 'link:.links/mrzli-jslib/cli' },
    devDependencies: { oxlint: '1.0.0', own: '1.0.0' },
  }),
};

// This repository's files when they equal SYNCED's.
const SELF: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(SYNCED).map(([path, content]) => [path.replace('/p/proj', '/repo'), content]),
);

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
      expect(world.steps).toEqual([
        '/repo: git rev-parse --path-format=absolute --git-common-dir',
        '/work: arc projects local',
        '/repo: git log -1 --format=%H -- template/',
        '/p/proj: git for-each-ref --format=%(refname) refs/heads/main refs/heads/master refs/heads/sync-project-tooling-0123456',
        '/p/proj: git ls-tree -r -z --full-tree refs/heads/main',
        '/p/proj: git show refs/heads/main:bin/dev',
        '/p/proj: git show refs/heads/main:tools/docs/conventions/shared/code-style.md',
        '/p/proj: git show refs/heads/main:tools/src/bootstrap/extra.ts',
        '/p/proj: git show refs/heads/main:tools/src/bootstrap/index.ts',
        '/p/proj: git show refs/heads/main:tools/package.json',
        '/p/proj: git show refs/heads/main:tools/project-tooling.json',
      ]);
    });

    it("checks another project's main branch, as a sync would, not its checkout", async () => {
      const committed = Object.fromEntries(
        Object.entries(SYNCED).map(([path, content]) => [path.slice('/p/proj/'.length), content]),
      );
      const drifted = worldOf({ files: DRIFTED, committed });
      expect(await runSync(places, check, drifted.effects)).toBe(0);
      const behind = worldOf({ committed: { ...committed, 'bin/dev': 'old' } });
      expect(await runSync(places, check, behind.effects)).toBe(1);
      expect(behind.shown).toContain('out:   differs bin/dev');
    });

    it('fails a check of a project that a sync would refuse', async () => {
      for (const refs of [
        'refs/heads/main\nrefs/heads/master\n',
        'refs/heads/main\nrefs/heads/sync-project-tooling-0123456\n',
      ]) {
        const world = worldOf({ stdout: { 'git for-each-ref': refs } });
        expect(await runSync(places, check, world.effects)).toBe(1);
        expect(world.shown[0]).toBe('err: Failed in 1 of 1 project:');
      }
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

    it("reports this repository's template copy of the shared conventions when it differs from .meta's", async () => {
      const world = worldOf({
        files: {
          ...SOURCE_FILES,
          ...SELF,
          '/repo/template/tools/docs/conventions/shared/code-style.md': 'old style',
          '/repo/template/tools/docs/conventions/shared/gone.md': 'gone',
        },
        kinds: { '/repo': 'folder', '/repo/.git': 'folder' },
      });
      expect(await runSync(places, { ...check, paths: ['/repo'] }, world.effects)).toBe(1);
      expect(world.shown).toEqual([
        'out: == repo',
        'out:   differs template/tools/docs/conventions/shared/code-style.md',
        'out:   extra template/tools/docs/conventions/shared/gone.md',
        'out: 1 of 1 project differs from the template.',
      ]);
    });

    it('does not require the template to be committed', async () => {
      const world = worldOf({ stdout: { 'git status of the template': '?? template/x\n' } });
      expect(await runSync(places, check, world.effects)).toBe(0);
    });
  });

  describe('runSync() on another project', () => {
    it("syncs in a new worktree on a new branch from the main branch, and leaves the project's checkout as it is", async () => {
      const world = worldOf({ files: DRIFTED });
      const checkout = world.filesOf('/p/proj');
      expect(await runSync(places, sync, world.effects)).toBe(0);
      expect(world.filesOf('/p/proj')).toEqual(checkout);
      const synced = world.filesOf(WORKTREE);
      expect(synced['/bin/dev']).toBe('dev');
      expect(synced['/tools/src/bootstrap/extra.ts']).toBeUndefined();
      expect(synced['/tools/docs/conventions/shared/code-style.md']).toBe('style');
      expect(synced['/tools/src/run-dev.ts']).toBe('own program');
      expect(synced['/tools/project-tooling.json']).toBe(markerText(COMMIT));
      expect(JSON.parse(synced['/tools/package.json'] ?? '').devDependencies).toEqual({
        oxlint: '2.0.0',
        own: '1.0.0',
      });
      const touched =
        'bin/dev tools/docs/conventions/shared/code-style.md tools/package.json tools/src/bootstrap/extra.ts tools/project-tooling.json tools/bun.lock';
      expect(
        world.steps.filter((step) => !step.startsWith('/repo') && !step.startsWith('/work')),
      ).toEqual([
        '/p/proj: git for-each-ref --format=%(refname) refs/heads/main refs/heads/master refs/heads/sync-project-tooling-0123456',
        `/p/proj: git worktree add --quiet --detach ${WORKTREE} refs/heads/main`,
        `${WORKTREE}: git switch --quiet -c sync-project-tooling-0123456`,
        `link ${WORKTREE}/tools/.links/mrzli-jslib/cli -> /owner/cli`,
        `${WORKTREE}/tools: /runtime/bun install`,
        `${WORKTREE}: ${WORKTREE}/bin/dev verify`,
        `${WORKTREE}: git add --all -- ${touched}`,
        `${WORKTREE}: git commit --quiet -m Sync the tooling with project-tooling at 0123456\n\nupdated bin/dev\nupdated tools/docs/conventions/shared/code-style.md\nupdated tools/package.json (devDependencies.oxlint)\nremoved tools/src/bootstrap/extra.ts\nupdated tools/project-tooling.json (records 0123456) -- ${touched}`,
        `/p/proj: git worktree remove --force ${WORKTREE}`,
        'remove /tmp/sync-proj-1',
      ]);
      expect(world.shown.slice(-2)).toEqual([
        'out:   committed on the new branch sync-project-tooling-0123456',
        'out: Synced 1 of 1 project with the template.',
      ]);
    });

    it("syncs from the main branch, whatever the project's checkout holds", async () => {
      const world = worldOf({
        files: { ...SOURCE_FILES, ...SYNCED, '/p/proj/tools/src/run-dev.ts': 'work in progress' },
        stdout: { 'git status': ' M tools/src/run-dev.ts\n' },
      });
      expect(await runSync(places, sync, world.effects)).toBe(0);
      expect(world.steps.join('\n')).not.toContain('/p/proj: git status');
      expect(world.files.get('/p/proj/tools/src/run-dev.ts')).toBe('work in progress');
    });

    it('removes the worktree and makes no branch when the main branch is up to date', async () => {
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
      expect(world.steps.slice(-2)).toEqual([
        `/p/proj: git worktree remove --force ${WORKTREE}`,
        'remove /tmp/sync-proj-1',
      ]);
    });

    it('refuses when the sync branch exists already, before making a worktree', async () => {
      const world = worldOf({
        files: DRIFTED,
        stdout: {
          'git for-each-ref': 'refs/heads/main\nrefs/heads/sync-project-tooling-0123456\n',
        },
      });
      expect(await runSync(places, sync, world.effects)).toBe(1);
      expect(world.shown.join('\n')).toContain(
        'proj: The branch sync-project-tooling-0123456 exists already.',
      );
      expect(world.steps.join('\n')).not.toContain('git worktree');
    });

    it('refuses a project with neither a main nor a master branch', async () => {
      const world = worldOf({ files: DRIFTED, stdout: { 'git for-each-ref': '' } });
      expect(await runSync(places, sync, world.effects)).toBe(1);
      expect(world.shown.join('\n')).toContain('proj: It has neither a main nor a master branch');
      expect(world.steps.join('\n')).not.toContain('git worktree');
    });

    it('refuses a project with both a main and a master branch', async () => {
      const world = worldOf({
        files: DRIFTED,
        stdout: { 'git for-each-ref': 'refs/heads/main\nrefs/heads/master\n' },
      });
      expect(await runSync(places, sync, world.effects)).toBe(1);
      expect(world.shown.join('\n')).toContain('proj: It has both a main and a master branch');
      expect(world.steps.join('\n')).not.toContain('git worktree');
    });

    it('starts from master when it is the main branch', async () => {
      const world = worldOf({
        files: DRIFTED,
        stdout: { 'git for-each-ref': 'refs/heads/master\n' },
      });
      expect(await runSync(places, sync, world.effects)).toBe(0);
      expect(world.steps).toContain(
        `/p/proj: git worktree add --quiet --detach ${WORKTREE} refs/heads/master`,
      );
    });

    it('reports the branch when removing the worktree throws after the commit', async () => {
      const world = worldOf({ files: DRIFTED });
      const effects: SyncEffects = {
        ...world.effects,
        removeFolder: () => Promise.reject(new Error('busy')),
      };
      expect(await runSync(places, sync, effects)).toBe(1);
      expect(world.shown).toContain(
        `err:   proj: Committed on the new branch sync-project-tooling-0123456, but could not remove the worktree ${WORKTREE}: busy`,
      );
    });

    it('removes the temporary folder when the worktree cannot be made', async () => {
      const world = worldOf({ files: DRIFTED, failing: ['git worktree add'] });
      expect(await runSync(places, sync, world.effects)).toBe(1);
      expect(world.steps.at(-1)).toBe('remove /tmp/sync-proj-1');
      expect(world.shown.join('\n')).toContain('proj: git worktree add failed');
    });

    for (const [name, message] of [
      ["the project's bin/dev verify", 'verify failed: exit status 1'],
      ['bun install', 'bun install failed: exit status 1'],
      ['git add', 'git add failed: git add failed'],
      ['git commit', 'git commit failed: git commit failed'],
    ] as const) {
      it(`keeps the worktree with the synced files and reports it when ${name} fails`, async () => {
        const world = worldOf({ files: DRIFTED, failing: [name] });
        expect(await runSync(places, sync, world.effects)).toBe(1);
        expect(world.files.get(`${WORKTREE}/bin/dev`)).toBe('dev');
        expect(world.files.get('/p/proj/bin/dev')).toBe('changed');
        expect(world.steps.join('\n')).not.toContain('git worktree remove');
        expect(world.shown).toContain(
          `err:   proj: ${message}. The synced files stay uncommitted in the worktree ${WORKTREE}, on the branch sync-project-tooling-0123456. Clearing the temporary folder loses its files; git worktree prune in /p/proj then removes the stale worktree entry.`,
        );
      });
    }

    it('keeps the worktree and runs neither bun install nor verify when linking the libraries fails', async () => {
      const world = worldOf({ files: DRIFTED, withoutLibrary: true });
      expect(await runSync(places, sync, world.effects)).toBe(1);
      expect(world.files.get(`${WORKTREE}/bin/dev`)).toBe('dev');
      expect(world.steps.join('\n')).not.toContain('git worktree remove');
      expect(world.steps.join('\n')).not.toContain('install');
      expect(world.steps.join('\n')).not.toContain('bin/dev verify');
      expect(world.shown).toContain(
        `err:   proj: could not link the libraries: the library cli is missing in /owner. The synced files stay uncommitted in the worktree ${WORKTREE}, on the branch sync-project-tooling-0123456. Clearing the temporary folder loses its files; git worktree prune in /p/proj then removes the stale worktree entry.`,
      );
    });

    it('runs no verify when bun install fails', async () => {
      const world = worldOf({ files: DRIFTED, failing: ['bun install'] });
      await runSync(places, sync, world.effects);
      expect(world.steps.join('\n')).not.toContain('bin/dev verify');
    });

    it('reports an exception midway through the writes, keeps the worktree, and goes on', async () => {
      const world = worldOf({
        files: {
          ...DRIFTED,
          '/p/other/bin/dev': 'changed',
          '/p/other/tools/package.json': ownPackage,
          '/p/other/tools/project-tooling.json': markerText(OLD),
        },
        stdout: { 'arc projects local': '/p/proj\n/p/other\n' },
        throwing: `${WORKTREE}/tools/package.json`,
      });
      expect(await runSync(places, sync, world.effects)).toBe(1);
      expect(world.files.get(`${WORKTREE}/bin/dev`)).toBe('dev');
      expect(world.steps).not.toContain(`/p/proj: git worktree remove --force ${WORKTREE}`);
      expect(world.shown).toContain(
        `err:   proj: could not write ${WORKTREE}/tools/package.json. The worktree ${WORKTREE} stays as it is, on the branch sync-project-tooling-0123456. Clearing the temporary folder loses its files; git worktree prune in /p/proj then removes the stale worktree entry.`,
      );
      expect(world.steps).toContain(
        '/p/other: git worktree remove --force /tmp/sync-other-1/other',
      );
    });

    it('stops before any project when .meta is missing', async () => {
      const {
        ['/owner/.meta/templates/base/docs/conventions/shared/code-style.md']: _style,
        ...rest
      } = SOURCE_FILES;
      const world = worldOf({ files: { ...rest, ...SYNCED, '/p/proj/bin/dev': 'changed' } });
      expect(await runSync(places, sync, world.effects)).toBe(1);
      expect(world.shown.join('\n')).toContain(
        'is missing or empty. sync copies tools/docs/conventions/shared/ from .meta',
      );
      expect(world.steps.join('\n')).not.toContain('git worktree');
    });

    it('refuses when the template has uncommitted or ignored files', async () => {
      const world = worldOf({
        files: DRIFTED,
        stdout: { 'git status of the template': '!! template/x\n' },
      });
      expect(await runSync(places, sync, world.effects)).toBe(1);
      expect(world.shown.join('\n')).toContain('uncommitted or ignored files under template/');
      expect(world.steps.join('\n')).not.toContain('git worktree');
    });

    it("refuses when the template's shared conventions need a refresh and this repository is not synced", async () => {
      const world = worldOf({
        files: {
          ...DRIFTED,
          '/repo/template/tools/docs/conventions/shared/code-style.md': 'old style',
        },
      });
      expect(await runSync(places, sync, world.effects)).toBe(1);
      expect(world.shown.join('\n')).toContain(
        "The template's tools/docs/conventions/shared/ differs from .meta's",
      );
      expect(world.steps.join('\n')).not.toContain('git worktree');
    });

    it('records the commit in a marker that is only behind, with no other change', async () => {
      const world = worldOf();
      expect(await runSync(places, sync, world.effects)).toBe(0);
      expect(world.files.get(`${WORKTREE}/tools/project-tooling.json`)).toBe(markerText(COMMIT));
      expect(world.steps.join('\n')).not.toContain('bun install');
    });

    it('writes a first marker in a project given by path, though arc does not list it', async () => {
      const { ['/p/proj/tools/project-tooling.json']: _marker, ...without } = SYNCED;
      const world = worldOf({ files: { ...SOURCE_FILES, ...without } });
      expect(await runSync(places, { ...sync, paths: ['/p/proj'] }, world.effects)).toBe(0);
      expect(world.files.get(`${WORKTREE}/tools/project-tooling.json`)).toBe(markerText(COMMIT));
      expect(world.shown).toContain('out:   added tools/project-tooling.json (records 0123456)');
    });
  });

  describe('runSync() on this repository', () => {
    const self = {
      stdout: { 'git rev-parse': '/main/.git\n' },
      kinds: { '/main': 'folder', '/main/.git': 'folder' },
    } as const;

    it('syncs the running checkout on its current branch, with no new branch or worktree', async () => {
      const world = worldOf({
        ...self,
        files: { ...SOURCE_FILES, ...SELF, '/repo/bin/dev': 'changed' },
      });
      expect(await runSync(places, { ...sync, paths: ['/main'] }, world.effects)).toBe(0);
      expect(world.files.get('/repo/bin/dev')).toBe('dev');
      expect(world.steps.join('\n')).not.toContain('git switch');
      expect(world.steps.join('\n')).not.toContain('git worktree');
      expect(world.steps).toContain(
        '/repo: git status --porcelain --untracked-files=all --ignored -- bin/dev tools/project-tooling.json',
      );
      expect(world.steps.join('\n')).toContain('/repo: git commit --quiet -m');
      expect(world.shown).toContain('out:   committed on the current branch');
    });

    it('refuses to commit on the main branch', async () => {
      for (const branch of ['main', 'master']) {
        const world = worldOf({
          files: { ...SOURCE_FILES, ...SELF, '/repo/bin/dev': 'changed' },
          stdout: { ...self.stdout, 'git branch --show-current': `${branch}\n` },
          kinds: self.kinds,
        });
        expect(await runSync(places, { ...sync, paths: ['/main'] }, world.effects)).toBe(1);
        expect(world.files.get('/repo/bin/dev')).toBe('changed');
        expect(world.shown.join('\n')).toContain(`on its main branch ${branch}`);
      }
    });

    it('refuses when the paths it writes have uncommitted or ignored changes', async () => {
      const world = worldOf({
        files: { ...SOURCE_FILES, ...SELF, '/repo/bin/dev': 'changed' },
        stdout: { ...self.stdout, 'git status': '!! tools/project-tooling.json\n' },
        kinds: self.kinds,
      });
      expect(await runSync(places, { ...sync, paths: ['/main'] }, world.effects)).toBe(1);
      expect(world.files.get('/repo/bin/dev')).toBe('changed');
      expect(world.shown.join('\n')).toContain(
        'This repository has uncommitted or ignored changes in the paths that sync writes',
      );
    });

    it("first refreshes and commits the template's shared conventions, and records that commit", async () => {
      const world = worldOf({
        ...self,
        files: {
          ...SOURCE_FILES,
          ...SELF,
          '/repo/template/tools/docs/conventions/shared/code-style.md': 'old style',
          '/repo/template/tools/docs/conventions/shared/gone.md': 'gone',
          '/repo/tools/project-tooling.json': markerText(COMMIT),
        },
      });
      let logs = 0;
      const effects: SyncEffects = {
        ...world.effects,
        runStepCaptured: async (step) => {
          const end = await world.effects.runStepCaptured(step);
          if (step.name !== 'git log of the template') {
            return end;
          }
          logs += 1;
          return { ...end, stdout: `${logs === 1 ? COMMIT : OLD}\n` };
        },
      };
      expect(await runSync(places, { ...sync, paths: ['/main'] }, effects)).toBe(0);
      expect(world.files.get('/repo/template/tools/docs/conventions/shared/code-style.md')).toBe(
        'style',
      );
      expect(world.files.has('/repo/template/tools/docs/conventions/shared/gone.md')).toBe(false);
      const shared =
        'template/tools/docs/conventions/shared/code-style.md template/tools/docs/conventions/shared/gone.md';
      expect(world.steps).toContain(`/repo: git add --all -- ${shared}`);
      expect(world.steps.join('\n')).toContain(
        "/repo: git commit --quiet -m Refresh the template's shared conventions from .meta",
      );
      expect(world.files.get('/repo/tools/project-tooling.json')).toBe(markerText(OLD));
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
