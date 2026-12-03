// Copied from mrzli/project-tooling by its sync. Edit it there.
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readlink,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { linkEffects, runInherited, startProgram } from '../../src/bootstrap/effects';
import type { Step } from '../../src/bootstrap/steps';

const ignored = { stdin: 'ignore', stdout: 'ignore', stderr: 'ignore' } as const;

// A folder for the tests, with an executable script, a file that is not
// executable, and a folder that can't be read, and below which the link tests
// make their own folders.
let folder = '';
let closed = '';

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'bootstrap-effects-'));
  await writeFile(join(folder, 'succeed'), '#!/bin/sh\nexit 0\n');
  await chmod(join(folder, 'succeed'), 0o755);
  await writeFile(join(folder, 'plain'), 'not a program\n');
  await chmod(join(folder, 'plain'), 0o644);
  closed = join(folder, 'closed');
  await mkdir(closed);
  await writeFile(join(closed, 'inside'), '#!/bin/sh\nexit 0\n');
  await chmod(closed, 0o000);
});

afterAll(async () => {
  if (closed !== '') {
    await chmod(closed, 0o755);
  }
  if (folder !== '') {
    await rm(folder, { recursive: true, force: true });
  }
});

function stepOf(argv: Step['argv'], cwd = folder): Step {
  return { name: 'probe', cwd, argv };
}

// Whether something is at the path, a link counting as itself.
async function isThere(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch {
    return false;
  }
}

// A new folder below the test's temporary folder, for one test's links.
async function linksFolder(): Promise<string> {
  return mkdtemp(join(folder, 'links-'));
}

async function statusOf(step: Step, environment: Readonly<Record<string, string>>) {
  const start = await startProgram(step, environment, ignored);
  return start.kind === 'started' ? { started: await start.child.exited } : start.end;
}

describe('effects', () => {
  describe('startProgram()', () => {
    it('ends a name that is not in PATH with status 127', async () => {
      expect(await statusOf(stepOf(['no-such-program-x1']), { PATH: folder })).toEqual({
        status: 127,
        problem:
          'could not start no-such-program-x1 for probe: no-such-program-x1 was not found or is not executable',
      });
    });

    it('starts a name found in PATH', async () => {
      expect(await statusOf(stepOf(['succeed'], tmpdir()), { PATH: folder })).toEqual({
        started: 0,
      });
    });

    it('starts a relative path from the step folder', async () => {
      expect(await statusOf(stepOf(['./succeed']), {})).toEqual({ started: 0 });
    });

    it('starts a program given by its absolute path', async () => {
      expect(await statusOf(stepOf([process.execPath, '--version']), {})).toEqual({
        started: 0,
      });
    });

    it('ends an absolute path with no file there with status 127', async () => {
      const end = await statusOf(stepOf([join(folder, 'missing', 'bun')]), {});
      expect(end).toMatchObject({ status: 127 });
    });

    it('ends an absolute file that is not executable with status 1', async () => {
      const end = await statusOf(stepOf([join(folder, 'plain')]), {});
      expect(end).toMatchObject({ status: 1 });
    });

    it('ends a path that cannot be read for another reason with status 1', async () => {
      const tooLong = join(folder, 'x'.repeat(5000));
      expect(await statusOf(stepOf([tooLong]), {})).toMatchObject({ status: 1 });
    });

    // Root ignores the folder's mode, so the path can be read there.
    it.skipIf(process.getuid?.() === 0)(
      'ends a path in a folder that cannot be read with status 1',
      async () => {
        expect(await statusOf(stepOf([join(closed, 'inside')]), {})).toMatchObject({ status: 1 });
      },
    );
  });

  describe('runInherited()', () => {
    it('gives the status of a program that could not be started', async () => {
      const end = await runInherited(stepOf(['no-such-program-x1']), { PATH: folder }, undefined);
      expect(end).toMatchObject({ kind: 'not-started', status: 127 });
    });

    it('passes the messages that a Bun program sends to the relay', async () => {
      const messages: unknown[] = [];
      const send = 'process.send({ text: "hello" });';
      const end = await runInherited(stepOf([process.execPath, '-e', send]), {}, (message) => {
        messages.push(message);
      });
      expect({ end, messages }).toEqual({
        end: { kind: 'ended', exitCode: 0, problem: undefined },
        messages: [{ text: 'hello' }],
      });
    });

    it('gives a program no channel without a relay', async () => {
      const probe = 'process.exit(process.send === undefined ? 3 : 4);';
      const end = await runInherited(stepOf([process.execPath, '-e', probe]), {}, undefined);
      expect(end).toEqual({ kind: 'ended', exitCode: 3, problem: 'exit status 3' });
    });

    it('gives the name of the signal that ended the program', async () => {
      const end = await runInherited(
        stepOf(['sh', '-c', 'kill -TERM $$']),
        { PATH: '/usr/bin:/bin' },
        undefined,
      );
      expect(end).toEqual({ kind: 'ended', exitCode: 143, problem: 'ended by SIGTERM' });
    });
  });

  describe('linkEffects.pathExists()', () => {
    it('is true for a file, a folder, a link and a link whose target is missing', async () => {
      const links = await linksFolder();
      await writeFile(join(links, 'file'), 'text');
      await mkdir(join(links, 'inner'));
      await symlink(join(links, 'inner'), join(links, 'link'));
      await symlink(join(links, 'missing'), join(links, 'dangling'));
      expect(
        await Promise.all(
          ['file', 'inner', 'link', 'dangling'].map((name) =>
            linkEffects.pathExists(join(links, name)),
          ),
        ),
      ).toEqual([true, true, true, true]);
    });

    it('is false for a missing path', async () => {
      const links = await linksFolder();
      expect(await linkEffects.pathExists(join(links, 'missing'))).toBe(false);
    });

    it.skipIf(process.getuid?.() === 0)('rejects an error other than a missing path', async () => {
      await expect(linkEffects.pathExists(join(closed, 'inside'))).rejects.toThrow();
    });
  });

  describe('linkEffects.listFolder()', () => {
    it('gives the names of what a folder holds, links included', async () => {
      const links = await linksFolder();
      await mkdir(join(links, 'inner'));
      await writeFile(join(links, 'file'), 'text');
      await symlink(join(links, 'inner'), join(links, 'link'));
      expect((await linkEffects.listFolder(links))?.toSorted()).toEqual(['file', 'inner', 'link']);
    });

    it('gives undefined for a missing path, a file, a path below a file and a link to a folder', async () => {
      const links = await linksFolder();
      await mkdir(join(links, 'inner'));
      await writeFile(join(links, 'file'), 'text');
      await symlink(join(links, 'inner'), join(links, 'link'));
      expect(
        await Promise.all(
          ['missing', 'file', join('file', 'below'), 'link'].map((name) =>
            linkEffects.listFolder(join(links, name)),
          ),
        ),
      ).toEqual([undefined, undefined, undefined, undefined]);
    });

    it.skipIf(process.getuid?.() === 0)(
      'rejects an error other than a missing path or one below a file',
      async () => {
        await expect(linkEffects.listFolder(join(closed, 'inside'))).rejects.toThrow();
      },
    );
  });

  describe('linkEffects.replaceLink()', () => {
    it('replaces a link with one to the new target', async () => {
      const links = await linksFolder();
      await mkdir(join(links, 'old'));
      await mkdir(join(links, 'new'));
      await symlink(join(links, 'old'), join(links, 'link'));
      await linkEffects.replaceLink(join(links, 'link'), join(links, 'new'));
      expect(await readlink(join(links, 'link'))).toBe(join(links, 'new'));
      expect((await readdir(links)).toSorted()).toEqual(['link', 'new', 'old']);
    });

    it('replaces a link whose target is missing', async () => {
      const links = await linksFolder();
      await symlink(join(links, 'missing'), join(links, 'link'));
      await linkEffects.replaceLink(join(links, 'link'), join(links, 'target'));
      expect(await readlink(join(links, 'link'))).toBe(join(links, 'target'));
    });

    it('makes a missing link with the folders it needs', async () => {
      const links = await linksFolder();
      const path = join(links, 'a', 'b', 'link');
      await linkEffects.replaceLink(path, join(links, 'target'));
      expect(await readlink(path)).toBe(join(links, 'target'));
    });

    it('throws for a file and a folder, and leaves them', async () => {
      const links = await linksFolder();
      await writeFile(join(links, 'file'), 'text');
      await mkdir(join(links, 'inner'));
      await writeFile(join(links, 'inner', 'kept'), 'text');
      await expect(
        linkEffects.replaceLink(join(links, 'file'), join(links, 'target')),
      ).rejects.toThrow('is not a symbolic link');
      await expect(
        linkEffects.replaceLink(join(links, 'inner'), join(links, 'target')),
      ).rejects.toThrow('is not a symbolic link');
      expect((await lstat(join(links, 'file'))).isFile()).toBe(true);
      expect(await readdir(join(links, 'inner'))).toEqual(['kept']);
    });
  });

  describe('linkEffects.removeLink()', () => {
    it('removes a link and leaves its target', async () => {
      const links = await linksFolder();
      await mkdir(join(links, 'target'));
      await symlink(join(links, 'target'), join(links, 'link'));
      await linkEffects.removeLink(join(links, 'link'));
      expect(await readdir(links)).toEqual(['target']);
    });

    it('removes a link whose target is missing', async () => {
      const links = await linksFolder();
      await symlink(join(links, 'missing'), join(links, 'link'));
      await linkEffects.removeLink(join(links, 'link'));
      expect(await readdir(links)).toEqual([]);
    });

    it('throws for a file and a folder, and leaves them', async () => {
      const links = await linksFolder();
      await writeFile(join(links, 'file'), 'text');
      await mkdir(join(links, 'inner'));
      await expect(linkEffects.removeLink(join(links, 'file'))).rejects.toThrow(
        'is not a symbolic link',
      );
      await expect(linkEffects.removeLink(join(links, 'inner'))).rejects.toThrow(
        'is not a symbolic link',
      );
      expect((await readdir(links)).toSorted()).toEqual(['file', 'inner']);
    });

    it('throws for a missing path', async () => {
      const links = await linksFolder();
      await expect(linkEffects.removeLink(join(links, 'missing'))).rejects.toThrow();
    });
  });

  describe('linkEffects.removeEmptyFolder()', () => {
    it('removes an empty folder', async () => {
      const links = await linksFolder();
      await mkdir(join(links, 'empty'));
      await linkEffects.removeEmptyFolder(join(links, 'empty'));
      expect(await isThere(join(links, 'empty'))).toBe(false);
    });

    it('throws for a folder that holds something, and leaves it and what it holds', async () => {
      const links = await linksFolder();
      await mkdir(join(links, 'full'));
      await writeFile(join(links, 'full', 'file'), 'text');
      await expect(linkEffects.removeEmptyFolder(join(links, 'full'))).rejects.toThrow();
      expect(await readdir(join(links, 'full'))).toEqual(['file']);
    });

    it('throws for a file and a link to an empty folder, and leaves them', async () => {
      const links = await linksFolder();
      await writeFile(join(links, 'file'), 'text');
      await mkdir(join(links, 'empty'));
      await symlink(join(links, 'empty'), join(links, 'link'));
      await expect(linkEffects.removeEmptyFolder(join(links, 'file'))).rejects.toThrow();
      await expect(linkEffects.removeEmptyFolder(join(links, 'link'))).rejects.toThrow();
      expect((await readdir(links)).toSorted()).toEqual(['empty', 'file', 'link']);
    });
  });
});
