// Copied from mrzli/project-tooling by its sync. Edit it there.
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { runInherited, startProgram } from '../../src/bootstrap/effects';
import type { Step } from '../../src/bootstrap/steps';

const ignored = { stdin: 'ignore', stdout: 'ignore', stderr: 'ignore' } as const;

// A folder with an executable script, a file that is not executable, and a
// folder that can't be read.
let folder = '';
let closed = '';

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'start-program-'));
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
        end: { kind: 'ended', exitCode: 0 },
        messages: [{ text: 'hello' }],
      });
    });

    it('gives a program no channel without a relay', async () => {
      const probe = 'process.exit(process.send === undefined ? 3 : 4);';
      const end = await runInherited(stepOf([process.execPath, '-e', probe]), {}, undefined);
      expect(end).toEqual({ kind: 'ended', exitCode: 3 });
    });
  });
});
