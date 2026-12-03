// Copied from mrzli/project-tooling by its sync. Edit it there.
import { describe, expect, it } from 'bun:test';
import { basename, dirname, join } from 'node:path';

import {
  ensureToolPackages,
  type InstallEffects,
  type Installed,
  installStamp,
} from '../../src/bootstrap/install';
import type { Step } from '../../src/bootstrap/steps';

const manifest = JSON.stringify({
  dependencies: { '@mrzli-jslib/cli': 'link:.links/mrzli-jslib/cli' },
  devDependencies: { oxlint: '1.0.0' },
});
const lockfile = '{ "lockfileVersion": 1 }';
const tools = '/main/tools';
const owner = '/mrzli-jslib';
const bun = '/runtime/bun';
const linksPath = join(tools, '.links/mrzli-jslib');
const cliLink = join(linksPath, 'cli');
const stampPath = join(tools, 'node_modules/.installed-from');
const setUpLibrary = [owner, join(owner, 'cli'), join(owner, 'cli/node_modules')];

interface WorldSetup {
  readonly files?: Readonly<Record<string, string>>;
  readonly links?: Readonly<Record<string, string>>;
  readonly paths?: readonly string[];
  // The real folders that hold links or other things.
  readonly folders?: readonly string[];
  readonly installFails?: boolean;
}

// A fake outside world: files, links and folders in memory, the steps that
// ran, the lines shown.
function world(setup: WorldSetup = {}) {
  const files = new Map(
    Object.entries({
      [join(tools, 'bun.lock')]: lockfile,
      [join(tools, 'package.json')]: manifest,
      ...setup.files,
    }),
  );
  const links = new Map(Object.entries(setup.links ?? {}));
  const paths = new Set(setup.paths ?? setUpLibrary);
  const folders = new Set(setup.folders ?? []);
  const inFolder = (path: string): string[] =>
    [...paths, ...files.keys(), ...links.keys(), ...folders]
      .filter((other) => dirname(other) === path)
      .map((other) => basename(other))
      .toSorted();
  const steps: Step[] = [];
  const shown: string[] = [];
  const effects: InstallEffects = {
    err: (line) => {
      shown.push(line);
    },
    readText: (path) => Promise.resolve(files.get(path)),
    writeText: (path, content) => {
      files.set(path, content);
      return Promise.resolve();
    },
    pathExists: (path) =>
      Promise.resolve(paths.has(path) || files.has(path) || links.has(path) || folders.has(path)),
    readLink: (path) => Promise.resolve(links.get(path)),
    replaceLink: (path, target) => {
      if (paths.has(path) || folders.has(path) || files.has(path)) {
        return Promise.reject(new Error(`${path} is not a symbolic link`));
      }
      links.set(path, target);
      for (let folder = dirname(path); folder !== '/'; folder = dirname(folder)) {
        folders.add(folder);
      }
      return Promise.resolve();
    },
    listFolder: (path) => Promise.resolve(folders.has(path) ? inFolder(path) : undefined),
    removeLink: (path) => {
      if (!links.delete(path)) {
        return Promise.reject(new Error(`${path} is not a symbolic link`));
      }
      return Promise.resolve();
    },
    removeEmptyFolder: (path) => {
      if (!folders.has(path) || inFolder(path).length > 0) {
        return Promise.reject(new Error(`${path} is not an empty folder`));
      }
      folders.delete(path);
      return Promise.resolve();
    },
    runStepToStderr: (step) => {
      steps.push(step);
      return Promise.resolve(
        setup.installFails === true
          ? { problem: 'install failed (exit status 1)', stdout: '' }
          : { problem: undefined, stdout: '' },
      );
    },
  };
  return { files, links, folders, steps, shown, effects };
}

// The problem an install ended with, or undefined when it did not fail.
function problemOf(installed: Installed): string | undefined {
  return installed.kind === 'failed' ? installed.problem : undefined;
}

describe('install', () => {
  describe('installStamp()', () => {
    it('changes with the lockfile, the manifest and the tools folder', () => {
      const stamp = installStamp(tools, lockfile, manifest);
      expect(installStamp(tools, lockfile, manifest)).toBe(stamp);
      expect(installStamp(tools, `${lockfile} `, manifest)).not.toBe(stamp);
      expect(installStamp(tools, lockfile, `${manifest} `)).not.toBe(stamp);
      expect(installStamp('/worktree/tools', lockfile, manifest)).not.toBe(stamp);
    });
  });

  describe('ensureToolPackages()', () => {
    it('links each library, installs from the lockfile and records what the packages came from', async () => {
      const lab = world();
      expect(await ensureToolPackages(tools, owner, bun, lab.effects)).toEqual({
        kind: 'installed',
      });
      expect(lab.links).toEqual(new Map([[cliLink, join(owner, 'cli')]]));
      expect(lab.folders.has(linksPath)).toBe(true);
      expect(lab.steps).toEqual([
        { name: 'install', cwd: tools, argv: [bun, 'install', '--frozen-lockfile'] },
      ]);
      expect(lab.files.get(stampPath)).toBe(installStamp(tools, lockfile, manifest));
      expect(lab.shown).toEqual(["Installing the tools' packages from bun.lock."]);
    });

    it('installs nothing again when the stamp matches and the link is right', async () => {
      const lab = world({
        files: { [stampPath]: installStamp(tools, lockfile, manifest) },
        links: { [cliLink]: join(owner, 'cli') },
        folders: [linksPath],
      });
      expect(await ensureToolPackages(tools, owner, bun, lab.effects)).toEqual({
        kind: 'unchanged',
      });
      expect(lab.steps).toEqual([]);
      expect(lab.shown).toEqual([]);
    });

    it('installs again when the packages came from another lockfile, manifest or checkout', async () => {
      const lab = world({
        files: { [stampPath]: installStamp('/other/tools', lockfile, manifest) },
        links: { [cliLink]: join(owner, 'cli') },
        folders: [linksPath],
      });
      expect(await ensureToolPackages(tools, owner, bun, lab.effects)).toEqual({
        kind: 'installed',
      });
      expect(lab.steps.map((step) => step.name)).toEqual(['install']);
    });

    it('fails with the problem of linking the libraries, and installs nothing', async () => {
      const lab = world({ paths: [owner] });
      expect(problemOf(await ensureToolPackages(tools, owner, bun, lab.effects))).toBe(
        `the library cli is missing in ${owner}`,
      );
      expect(lab.steps).toEqual([]);
      expect(lab.links.size).toBe(0);
    });

    it('fails when the lockfile or the manifest is missing or the manifest cannot be read', async () => {
      const noLock = world();
      noLock.files.delete(join(tools, 'bun.lock'));
      expect(problemOf(await ensureToolPackages(tools, owner, bun, noLock.effects))).toBe(
        `bun.lock is missing in ${tools}`,
      );
      const noManifest = world();
      noManifest.files.delete(join(tools, 'package.json'));
      expect(problemOf(await ensureToolPackages(tools, owner, bun, noManifest.effects))).toBe(
        `package.json is missing in ${tools}`,
      );
      const badManifest = world({ files: { [join(tools, 'package.json')]: '{' } });
      expect(problemOf(await ensureToolPackages(tools, owner, bun, badManifest.effects))).toBe(
        `${tools}/package.json is not valid JSON`,
      );
    });

    it('fails when the install fails, and records no stamp', async () => {
      const lab = world({ installFails: true });
      expect(problemOf(await ensureToolPackages(tools, owner, bun, lab.effects))).toBe(
        "could not install the tools' packages: install failed (exit status 1)",
      );
      expect(lab.files.has(stampPath)).toBe(false);
    });
  });
});
