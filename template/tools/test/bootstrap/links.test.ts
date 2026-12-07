// Copied from mrzli/project-tooling by its sync. Edit it there.
import { describe, expect, it } from 'bun:test';
import { basename, dirname, join } from 'node:path';

import {
  type LinkAction,
  type LinkEffects,
  type LinksSeen,
  libraryLink,
  linkedLibraries,
  linkLibraries,
  linkManifestLibraries,
  planLinks,
} from '../../src/bootstrap/links';

const tools = '/main/tools';
const owner = '/mrzli-jslib';
const linksPath = join(tools, '.links/mrzli-jslib');
const linksParent = dirname(linksPath);
const cliLink = join(linksPath, 'cli');
const manifest = JSON.stringify({
  dependencies: { '@mrzli-jslib/cli': 'link:.links/mrzli-jslib/cli' },
  devDependencies: { oxlint: '1.0.0' },
});

// What was seen when the owner folder and the libraries are all there and set
// up, and nothing is at the path of the folder of links.
function seenOf(overrides: Partial<LinksSeen> = {}): LinksSeen {
  return {
    ownerExists: true,
    libraries: ['cli', 'assert'].map((name) => ({ name, state: 'ready' as const })),
    folder: { kind: 'missing' },
    parentEntries: undefined,
    ...overrides,
  };
}

function actionsOf(libraries: readonly string[], seen: LinksSeen): readonly LinkAction[] | string {
  const plan = planLinks(tools, libraries, owner, seen);
  return plan.kind === 'problem' ? plan.problem : plan.actions;
}

function setLink(name: string): LinkAction {
  return { kind: 'set-link', path: join(linksPath, name), target: join(owner, name) };
}

describe('links', () => {
  describe('libraryLink()', () => {
    it('gives the link form of a library in the folder of links', () => {
      expect(libraryLink('cli')).toBe('link:.links/mrzli-jslib/cli');
    });

    it('is read back by linkedLibraries() as the library', () => {
      const linked = JSON.stringify({
        dependencies: { '@mrzli-jslib/cli': libraryLink('cli') },
      });
      expect(linkedLibraries(linked)).toEqual(['cli']);
    });
  });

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

  describe('planLinks()', () => {
    it('links each library once, in order, when nothing is there', () => {
      expect(actionsOf(['cli', 'assert', 'cli'], seenOf())).toEqual([
        setLink('assert'),
        setLink('cli'),
      ]);
    });

    it('does nothing when the folder holds the right links', () => {
      const folder = {
        kind: 'folder',
        entries: [{ name: 'cli', target: join(owner, 'cli') }],
      } as const;
      expect(actionsOf(['cli'], seenOf({ folder }))).toEqual([]);
    });

    it('corrects a wrong link, adds a missing one and removes one that is no longer linked', () => {
      const folder = {
        kind: 'folder',
        entries: [
          { name: 'cli', target: '/gone' },
          { name: 'old', target: join(owner, 'old') },
        ],
      } as const;
      expect(actionsOf(['cli', 'assert'], seenOf({ folder }))).toEqual([
        { kind: 'remove-link', path: join(linksPath, 'old') },
        setLink('assert'),
        setLink('cli'),
      ]);
    });

    it('replaces an old link to the whole owner folder by the folder', () => {
      expect(actionsOf(['cli'], seenOf({ folder: { kind: 'old-link' } }))).toEqual([
        { kind: 'remove-link', path: linksPath },
        setLink('cli'),
      ]);
    });

    it('is a problem when the owner folder is missing', () => {
      expect(actionsOf(['cli'], seenOf({ ownerExists: false }))).toBe(
        `the folder of the mrzli-jslib libraries, ${owner}, is missing`,
      );
    });

    it('is a problem for a name that is not the folder of a library', () => {
      for (const name of ['', '.', '..', '../other', 'a/b']) {
        expect(actionsOf([name], seenOf())).toBe(
          `package.json links "${name}", which is not the folder of a library`,
        );
      }
    });

    it('is a problem when a library is missing', () => {
      const libraries = [{ name: 'cli', state: 'missing' as const }];
      expect(actionsOf(['cli'], seenOf({ libraries }))).toBe(
        `the library cli is missing in ${owner}`,
      );
      expect(actionsOf(['cli'], seenOf({ libraries: [] }))).toBe(
        `the library cli is missing in ${owner}`,
      );
    });

    it('is a problem, with how to set it up, when a library is not set up', () => {
      const libraries = [{ name: 'cli', state: 'not-set-up' as const }];
      expect(actionsOf(['cli'], seenOf({ libraries }))).toBe(
        `the library cli in ${owner}/cli is not set up (it has no node_modules): set it up with ${owner}/.meta/bin/dev libs setup --only cli`,
      );
    });

    it('is a problem when the path of the folder is neither a folder nor a link', () => {
      expect(actionsOf(['cli'], seenOf({ folder: { kind: 'other' } }))).toBe(
        `${linksPath} is neither a symbolic link nor a folder; remove it, so that it can hold the links to the libraries`,
      );
    });

    it('is a problem when the folder holds anything but symbolic links', () => {
      const folder = {
        kind: 'folder',
        entries: [
          { name: 'cli', target: '/gone' },
          { name: 'stray.txt', target: undefined },
        ],
      } as const;
      expect(actionsOf(['cli'], seenOf({ folder }))).toBe(
        `${join(linksPath, 'stray.txt')} is not a symbolic link; the folder ${linksPath} may hold only the links to the libraries, so move it away`,
      );
    });

    it('needs no owner folder and no library when none is linked', () => {
      const seen = seenOf({ ownerExists: false, libraries: [] });
      expect(actionsOf([], seen)).toEqual([]);
    });

    it('removes the old link, links and folder of a package that links no library', () => {
      const old = seenOf({ folder: { kind: 'old-link' }, parentEntries: ['mrzli-jslib'] });
      expect(actionsOf([], old)).toEqual([
        { kind: 'remove-link', path: linksPath },
        { kind: 'remove-folder', path: linksParent },
      ]);
      const folder = {
        kind: 'folder',
        entries: [{ name: 'cli', target: join(owner, 'cli') }],
      } as const;
      expect(actionsOf([], seenOf({ folder, parentEntries: ['mrzli-jslib'] }))).toEqual([
        { kind: 'remove-link', path: cliLink },
        { kind: 'remove-folder', path: linksPath },
        { kind: 'remove-folder', path: linksParent },
      ]);
    });

    it('keeps the folder above when it holds something else, and removes an empty one', () => {
      const kept = seenOf({ parentEntries: ['mrzli-jslib', 'other'] });
      expect(actionsOf([], kept)).toEqual([]);
      expect(actionsOf([], seenOf({ parentEntries: [] }))).toEqual([
        { kind: 'remove-folder', path: linksParent },
      ]);
    });

    it('leaves the folder above alone when a library is linked', () => {
      expect(actionsOf(['cli'], seenOf({ parentEntries: [] }))).toEqual([setLink('cli')]);
    });
  });

  // A fake outside world: links and folders in memory, and the calls that
  // changed them.
  function world(setup: {
    readonly paths?: readonly string[];
    readonly links?: Readonly<Record<string, string>>;
    readonly folders?: readonly string[];
  }) {
    const paths = new Set(setup.paths ?? []);
    const links = new Map(Object.entries(setup.links ?? {}));
    const folders = new Set(setup.folders ?? []);
    const calls: string[] = [];
    const inFolder = (path: string): string[] =>
      [...paths, ...links.keys(), ...folders]
        .filter((other) => dirname(other) === path)
        .map((other) => basename(other))
        .toSorted();
    const effects: LinkEffects = {
      pathExists: (path) =>
        Promise.resolve(paths.has(path) || links.has(path) || folders.has(path)),
      readLink: (path) => Promise.resolve(links.get(path)),
      replaceLink: (path, target) => {
        calls.push(`set ${path}`);
        if (paths.has(path) || folders.has(path)) {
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
        calls.push(`remove ${path}`);
        return links.delete(path)
          ? Promise.resolve()
          : Promise.reject(new Error(`${path} is not a symbolic link`));
      },
      removeEmptyFolder: (path) => {
        calls.push(`rmdir ${path}`);
        folders.delete(path);
        return Promise.resolve();
      },
    };
    return { links, folders, calls, effects };
  }

  const setUpLibrary = [owner, join(owner, 'cli'), join(owner, 'cli/node_modules')];

  describe('linkLibraries()', () => {
    it('does the planned actions through the effects, and returns them', async () => {
      const lab = world({
        paths: setUpLibrary,
        links: { [cliLink]: '/gone', [join(linksPath, 'old')]: join(owner, 'old') },
        folders: [linksPath],
      });
      expect(await linkLibraries(tools, ['cli'], owner, lab.effects)).toEqual({
        kind: 'linked',
        actions: [
          { kind: 'remove-link', path: join(linksPath, 'old') },
          { kind: 'set-link', path: cliLink, target: join(owner, 'cli') },
        ],
      });
      expect(lab.calls).toEqual([`remove ${join(linksPath, 'old')}`, `set ${cliLink}`]);
      expect(lab.links).toEqual(new Map([[cliLink, join(owner, 'cli')]]));
    });

    it('returns no actions when the links are already right', async () => {
      const lab = world({
        paths: setUpLibrary,
        links: { [cliLink]: join(owner, 'cli') },
        folders: [linksPath],
      });
      expect(await linkLibraries(tools, ['cli'], owner, lab.effects)).toEqual({
        kind: 'linked',
        actions: [],
      });
      expect(lab.calls).toEqual([]);
    });

    it('returns the problem and changes nothing when the plan is one', async () => {
      const lab = world({ paths: [owner], links: { [linksPath]: owner } });
      expect(await linkLibraries(tools, ['cli'], owner, lab.effects)).toEqual({
        kind: 'problem',
        problem: `the library cli is missing in ${owner}`,
      });
      expect(lab.calls).toEqual([]);
    });

    it('removes an empty folder of links and the folder above it for no library', async () => {
      const lab = world({ folders: [linksPath, linksParent] });
      expect(await linkLibraries(tools, [], owner, lab.effects)).toEqual({
        kind: 'linked',
        actions: [
          { kind: 'remove-folder', path: linksPath },
          { kind: 'remove-folder', path: linksParent },
        ],
      });
      expect(lab.calls).toEqual([`rmdir ${linksPath}`, `rmdir ${linksParent}`]);
    });
  });

  describe('linkManifestLibraries()', () => {
    it('links the libraries that the text of a package.json links', async () => {
      const lab = world({ paths: setUpLibrary });
      expect(await linkManifestLibraries(tools, manifest, owner, lab.effects)).toEqual({
        kind: 'linked',
        actions: [{ kind: 'set-link', path: cliLink, target: join(owner, 'cli') }],
      });
      expect(lab.links).toEqual(new Map([[cliLink, join(owner, 'cli')]]));
    });

    it('returns why a package.json that cannot be read cannot be', async () => {
      const lab = world({});
      expect(await linkManifestLibraries(tools, '{', owner, lab.effects)).toEqual({
        kind: 'problem',
        problem: `${tools}/package.json is not valid JSON`,
      });
      expect(lab.calls).toEqual([]);
    });
  });
});
