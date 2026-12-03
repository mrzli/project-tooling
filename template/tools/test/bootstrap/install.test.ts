// Copied from mrzli/project-tooling by its sync. Edit it there.
import { describe, expect, it } from 'bun:test';
import { basename, dirname, join } from 'node:path';

import {
  ensureToolPackages,
  type InstallEffects,
  type Installed,
  installStamp,
  linkedLibraries,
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
      Promise.resolve(
        paths.has(path) || files.has(path) || links.has(path) || folders.has(path),
      ),
    readLink: (path) => Promise.resolve(links.get(path)),
    replaceLink: (path, target) => {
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
  describe('linkedLibraries()', () => {
    it('lists those the manifest links through the folder of links, in any dependency field', () => {
      expect(linkedLibraries(manifest)).toEqual(['cli']);
      const other = JSON.stringify({
        devDependencies: {
          linked: 'link:.links/mrzli-jslib/assert',
          elsewhere: 'link:../other',
          pinned: '1.0.0',
        },
      });
      expect(linkedLibraries(other)).toEqual(['assert']);
    });

    it('says why a manifest that is no JSON object cannot be read', () => {
      expect(linkedLibraries('{')).toBe('is not valid JSON');
      expect(linkedLibraries('[]')).toBe('is not an object');
    });
  });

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

    it('replaces an old link to the whole owner folder by the folder of links', async () => {
      const lab = world({ links: { [linksPath]: owner } });
      expect((await ensureToolPackages(tools, owner, bun, lab.effects)).kind).toBe('installed');
      expect(lab.links).toEqual(new Map([[cliLink, join(owner, 'cli')]]));
      expect(lab.folders.has(linksPath)).toBe(true);
    });

    it('adds missing links, corrects wrong ones and removes those of libraries no longer linked', async () => {
      const two = JSON.stringify({
        dependencies: {
          '@mrzli-jslib/cli': 'link:.links/mrzli-jslib/cli',
          '@mrzli-jslib/assert': 'link:.links/mrzli-jslib/assert',
        },
      });
      const lab = world({
        files: { [join(tools, 'package.json')]: two },
        paths: [...setUpLibrary, join(owner, 'assert'), join(owner, 'assert/node_modules')],
        links: { [cliLink]: '/gone', [join(linksPath, 'old')]: join(owner, 'old') },
        folders: [linksPath],
      });
      expect((await ensureToolPackages(tools, owner, bun, lab.effects)).kind).toBe('installed');
      expect(lab.links).toEqual(
        new Map([
          [cliLink, join(owner, 'cli')],
          [join(linksPath, 'assert'), join(owner, 'assert')],
        ]),
      );
    });

    it('leaves a folder that holds anything but symbolic links, and says so', async () => {
      const stray = join(linksPath, 'stray.txt');
      const lab = world({
        paths: [...setUpLibrary, stray],
        links: { [cliLink]: '/gone' },
        folders: [linksPath],
      });
      expect(problemOf(await ensureToolPackages(tools, owner, bun, lab.effects))).toBe(
        `${stray} is not a symbolic link; the folder ${linksPath} may hold only the links to the libraries, so move it away`,
      );
      expect(lab.links).toEqual(new Map([[cliLink, '/gone']]));
      expect(lab.steps).toEqual([]);
    });

    it('gives a package that links no library no folder of links, and removes an old one', async () => {
      const none = JSON.stringify({ devDependencies: { oxlint: '1.0.0' } });
      const fresh = world({ files: { [join(tools, 'package.json')]: none } });
      expect((await ensureToolPackages(tools, owner, bun, fresh.effects)).kind).toBe('installed');
      expect(fresh.links.size).toBe(0);
      expect(fresh.folders.size).toBe(0);
      const old = world({
        files: { [join(tools, 'package.json')]: none },
        links: { [linksPath]: owner },
      });
      expect((await ensureToolPackages(tools, owner, bun, old.effects)).kind).toBe('installed');
      expect(old.links.size).toBe(0);
      const emptied = world({
        files: { [join(tools, 'package.json')]: none },
        links: { [cliLink]: join(owner, 'cli') },
        folders: [linksPath, dirname(linksPath)],
      });
      expect((await ensureToolPackages(tools, owner, bun, emptied.effects)).kind).toBe(
        'installed',
      );
      expect(emptied.links.size).toBe(0);
      expect(emptied.folders.has(linksPath)).toBe(false);
      expect(emptied.folders.has(dirname(linksPath))).toBe(false);
    });

    it('fails for a linked name that is not the folder of a library', async () => {
      const bad = JSON.stringify({ dependencies: { x: 'link:.links/mrzli-jslib/../other' } });
      const lab = world({ files: { [join(tools, 'package.json')]: bad } });
      expect(problemOf(await ensureToolPackages(tools, owner, bun, lab.effects))).toBe(
        'package.json links "../other", which is not the folder of a library',
      );
      expect(lab.links.size).toBe(0);
    });

    it('fails clearly when the owner folder or a linked library is missing, and installs nothing', async () => {
      const noFolder = world({ paths: [] });
      expect(problemOf(await ensureToolPackages(tools, owner, bun, noFolder.effects))).toBe(
        `the folder of the mrzli-jslib libraries, ${owner}, is missing`,
      );
      const noLibrary = world({ paths: [owner] });
      expect(problemOf(await ensureToolPackages(tools, owner, bun, noLibrary.effects))).toBe(
        `the library cli is missing in ${owner}`,
      );
      expect([...noFolder.steps, ...noLibrary.steps]).toEqual([]);
    });

    it('fails with how to set up a linked library that has no packages installed', async () => {
      const lab = world({ paths: [owner, join(owner, 'cli')] });
      expect(problemOf(await ensureToolPackages(tools, owner, bun, lab.effects))).toBe(
        `the library cli in ${owner}/cli is not set up (it has no node_modules): set it up with ${owner}/.meta/bin/dev libs setup --only cli`,
      );
      expect(lab.steps).toEqual([]);
      expect(lab.links.size).toBe(0);
    });

    it('leaves what is at the path of the folder when it is neither a folder nor a link, and says so', async () => {
      const lab = world({ paths: [...setUpLibrary, linksPath] });
      expect(problemOf(await ensureToolPackages(tools, owner, bun, lab.effects))).toBe(
        `${linksPath} is neither a symbolic link nor a folder; remove it, so that it can hold the links to the libraries`,
      );
      expect(lab.links.size).toBe(0);
      expect(lab.steps).toEqual([]);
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
