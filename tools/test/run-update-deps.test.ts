import { describe, expect, it } from 'bun:test';

import type { Step } from '../src/bootstrap';
import type { SyncPlaces } from '../src/run-sync';
import { runUpdateDeps, type UpdateDepsEffects } from '../src/run-update-deps';

const COMMIT = '0123456789abcdef0123456789abcdef01234567';

const places: SyncPlaces = {
  repositoryFolder: '/repo',
  ownerFolder: '/owner',
  workingFolder: '/repo',
  bun: '/runtime/bun',
};

const manifest = JSON.stringify({
  files: ['tools/bunfig.toml'],
  folders: [],
  package: { path: 'tools/package.json', fields: [], objects: ['devDependencies'] },
  starting: ['tools/package.json'],
});
const packageText = JSON.stringify({
  name: '{{name}}-tooling',
  devDependencies: { oxlint: '1.0.0' },
});
const lockText = '{ "name": "{{name}}-tooling", "oxlint": "1.0.0" }';

interface World {
  // The newest version that Bun resolves oxlint to.
  readonly newest: string;
  // Standard output of captured steps, by step name.
  readonly stdout?: Readonly<Record<string, string>>;
}

function worldOf(world: World) {
  const files = new Map<string, string>([
    ['/repo/template/sync.json', manifest],
    ['/repo/template/tools/package.json', packageText],
    ['/repo/template/tools/bunfig.toml', 'bunfig'],
    ['/repo/template/tools/bun.lock', lockText],
    ['/p/proj/tools/project-tooling.json', '{}'],
  ]);
  const shown: string[] = [];
  const steps: string[] = [];
  const stdout: Readonly<Record<string, string>> = {
    'git log of the template': `${COMMIT}\n`,
    'arc projects local': '/p/proj\n',
    ...world.stdout,
  };
  const effects: UpdateDepsEffects = {
    out: (line) => {
      shown.push(`out: ${line}`);
    },
    err: (line) => {
      shown.push(`err: ${line}`);
    },
    readText: (path) => Promise.resolve(files.get(path)),
    readBytes: () => Promise.resolve(undefined),
    readTemplateFile: () => Promise.resolve(undefined),
    writeFile: () => Promise.resolve(),
    writeText: (path, content) => {
      files.set(path, content);
      return Promise.resolve();
    },
    removeFile: () => Promise.resolve(),
    listFiles: () => Promise.resolve([]),
    pathKind: () => Promise.resolve('missing'),
    makeLink: (path, target) => {
      steps.push(`link ${path} -> ${target}`);
      return Promise.resolve();
    },
    withScratchFolder: (use) => use('/scratch'),
    runStep: () => Promise.resolve({ status: 0, problem: undefined }),
    runStepCaptured: (step: Step) => {
      steps.push(step.argv.join(' '));
      // Bun's resolution writes the newest version into the package.json, and
      // its lockfile writes the stand-in name.
      if (step.name === 'bun update --latest') {
        files.set(
          '/scratch/package.json',
          JSON.stringify({ devDependencies: { oxlint: world.newest } }),
        );
      }
      if (step.name === 'bun install --lockfile-only') {
        files.set(
          '/scratch/bun.lock',
          `{ "name": "template-tooling", "oxlint": "${world.newest}" }`,
        );
      }
      return Promise.resolve({ problem: undefined, stdout: stdout[step.name] ?? '' });
    },
  };
  return { files, shown, steps, effects };
}

describe('run-update-deps', () => {
  describe('runUpdateDeps()', () => {
    it('is up to date when no pin has a newer version', async () => {
      const world = worldOf({ newest: '1.0.0' });
      expect(await runUpdateDeps(places, { only: undefined, check: false }, world.effects)).toBe(0);
      expect(world.shown).toEqual([
        'out: == template',
        'out:   up to date',
        "out: All the template's pinned dev dependencies are up to date.",
      ]);
    });

    it('reports a newer version for a check, writes nothing and exits 1', async () => {
      const world = worldOf({ newest: '1.1.0' });
      expect(await runUpdateDeps(places, { only: undefined, check: true }, world.effects)).toBe(1);
      expect(world.shown).toEqual([
        'out: == template',
        'out:   oxlint: 1.0.0 → 1.1.0',
        'out: Newer versions are available for 1 template pin.',
      ]);
      expect(world.files.get('/repo/template/tools/package.json')).toBe(packageText);
      expect(world.steps.join('\n')).not.toContain('git');
    });

    it('refuses to update when the template has uncommitted files', async () => {
      const world = worldOf({
        newest: '1.1.0',
        stdout: { 'git status of the template': ' M template/tools/package.json\n' },
      });
      expect(await runUpdateDeps(places, { only: undefined, check: false }, world.effects)).toBe(1);
      expect(world.files.get('/repo/template/tools/package.json')).toBe(packageText);
      expect(world.shown.at(-1)).toContain('uncommitted or ignored files under template/');
    });

    it('leaves the template as it is when --only names an unknown project', async () => {
      const world = worldOf({ newest: '1.1.0' });
      expect(await runUpdateDeps(places, { only: ['other'], check: false }, world.effects)).toBe(2);
      expect(world.files.get('/repo/template/tools/package.json')).toBe(packageText);
      expect(world.steps.join('\n')).not.toContain('git commit');
    });

    it('writes the package.json and the lockfile with the placeholder, commits them, and syncs', async () => {
      const world = worldOf({ newest: '1.1.0' });
      await runUpdateDeps(places, { only: ['proj'], check: false }, world.effects);
      expect(
        JSON.parse(world.files.get('/repo/template/tools/package.json') ?? '').devDependencies,
      ).toEqual({ oxlint: '1.1.0' });
      expect(world.files.get('/repo/template/tools/bun.lock')).toBe(
        '{ "name": "{{name}}-tooling", "oxlint": "1.1.0" }',
      );
      expect(world.steps).toContain('link /scratch/.links/mrzli-jslib -> /owner');
      expect(world.steps).toContain(
        'git add -- /repo/template/tools/package.json /repo/template/tools/bun.lock',
      );
      expect(
        world.steps.some((step) => step.startsWith('git commit --quiet -m Update the template')),
      ).toBe(true);
      // The sync of the projects follows the commit.
      expect(world.steps.lastIndexOf('arc projects local')).toBeGreaterThan(
        world.steps.findIndex((step) => step.startsWith('git commit')),
      );
    });
  });
});
