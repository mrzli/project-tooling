// Copied from mrzli/project-tooling by its sync. Edit it there.
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { logWriter } from '../../src/logged-runs/log-writer';

let folder = '';

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'log-writer-'));
});

afterAll(async () => {
  if (folder !== '') {
    await rm(folder, { recursive: true, force: true });
  }
});

describe('log-writer', () => {
  describe('logWriter()', () => {
    it('creates an empty file on open', async () => {
      const path = join(folder, 'opened.log');
      const writer = logWriter(path);
      writer.open();
      expect(await Bun.file(path).exists()).toBe(true);
      await writer.end();
      expect(await Bun.file(path).text()).toBe('');
    });

    it('writes the chunks in order', async () => {
      const path = join(folder, 'written.log');
      const writer = logWriter(path);
      writer.write('one\n');
      writer.write(new TextEncoder().encode('two\n'));
      await writer.end();
      expect(await Bun.file(path).text()).toBe('one\ntwo\n');
    });

    it('does nothing on end when it was never opened', async () => {
      const path = join(folder, 'unopened.log');
      await logWriter(path).end();
      expect(await Bun.file(path).exists()).toBe(false);
    });

    it('throws a failed write on end', async () => {
      // /dev/full fails every write with ENOSPC; it exists on Linux only. The
      // test relies on a chunk larger than the writer's buffer being written
      // at once, so that the write itself fails and the writer records it.
      // Bun documents the buffer's highWaterMark option but not its default
      // size: should the default grow past this chunk, end would still throw,
      // from the sink's own end, and the recording would go untested.
      const writer = logWriter('/dev/full');
      writer.write('x'.repeat(4 * 1024 * 1024));
      await expect(writer.end()).rejects.toThrow('ENOSPC');
    });
  });
});
