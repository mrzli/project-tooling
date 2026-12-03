// Copied from mrzli/project-tooling by its sync. Edit it there.
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { ProcessEvents } from '../../src/bootstrap';
import { type LoggedRunInput, runLogged } from '../../src/logged-runs/run-logged';

// runLogged end to end, with a real child program in a temporary Git
// repository, on the branch "probe-branch".

// The child: a program that the words choose the behavior of. It reports
// through its IPC channel when it has one, as a logged command does through
// reporter.
const childProgram = `
const mode = process.argv[2];
console.log('child out');
console.error('error line 1\\nerror line 2');
process.send?.({ stream: 'out', text: 'reported out' });
process.send?.({ stream: 'err', text: 'reported err' });
process.send?.('not a report');
console.log('marker ' + process.env.DEV_LOGGED_RUN);
if (mode === 'wait') {
  process.on('SIGTERM', () => process.exit(7));
  process.send?.({ stream: 'out', text: 'ready' });
  setInterval(() => {}, 1000);
} else if (mode === 'chunks') {
  // Standard error in separate chunks, a pause apart.
  process.stderr.write('chunk line 1\\n');
  setTimeout(() => {
    process.stderr.write('chunk line 2\\n');
    process.exitCode = 3;
  }, 50);
} else {
  process.exitCode = mode === 'fail' ? 3 : 0;
}
`;

let project = '';
let script = '';

beforeAll(async () => {
  project = await mkdtemp(join(tmpdir(), 'logged-runs-'));
  script = join(project, 'child.js');
  await writeFile(script, childProgram);
  Bun.spawnSync(['git', 'init', '--quiet', '-b', 'probe-branch'], { cwd: project });
});

afterAll(async () => {
  if (project !== '') {
    await rm(project, { recursive: true, force: true });
  }
});

// Events that record their listeners, so that a test can send a signal.
function eventsOf(): {
  readonly events: ProcessEvents;
  readonly listenersOf: (event: string) => Set<() => void>;
} {
  const byEvent = new Map<string, Set<() => void>>();
  const listenersOf = (event: string): Set<() => void> => {
    const existing = byEvent.get(event);
    if (existing !== undefined) {
      return existing;
    }
    const created = new Set<() => void>();
    byEvent.set(event, created);
    return created;
  };
  return {
    events: {
      on: (event, listener) => listenersOf(event).add(listener),
      off: (event, listener) => listenersOf(event).delete(listener),
    },
    listenersOf,
  };
}

// Runs the command with the child's words, and collects what it printed.
async function run(
  command: string,
  words: readonly string[],
  full: boolean,
  options: {
    readonly restart?: LoggedRunInput['restart'];
    readonly onOut?: (line: string) => void;
    readonly events?: ProcessEvents;
  } = {},
) {
  const out: string[] = [];
  const err: string[] = [];
  const written: string[] = [];
  const decoder = new TextDecoder();
  const input: LoggedRunInput = {
    restart: options.restart ?? [process.execPath, script],
    words,
    projectFolder: project,
    environment: { PATH: Bun.env['PATH'] },
    output: {
      writeOut: (chunk) => {
        written.push(typeof chunk === 'string' ? chunk : decoder.decode(chunk));
      },
      writeErr: () => {},
      out: (line) => {
        out.push(line);
        options.onOut?.(line);
      },
      err: (line) => {
        err.push(line);
      },
    },
    events: options.events ?? eventsOf().events,
    now: () => Date.parse('2026-11-12T10:15:02.113Z'),
  };
  const status = await runLogged({ command, full }, input);
  const log = out.find((line) => line.startsWith('Log: '))?.slice('Log: '.length);
  return { status, out, err, written: written.join(''), log };
}

describe('run-logged', () => {
  describe('runLogged()', () => {
    it('logs the whole output and prints only the reports and the log path', async () => {
      const actual = await run('ok', ['ok'], false);
      expect(actual.status).toBe(0);
      expect(actual.out).toEqual(['reported out', `Log: ${actual.log}`]);
      expect(actual.err).toEqual(['reported err']);
      expect(actual.written).toBe('');
      expect(actual.log).toBe(
        join(project, '.scratch/temp/logs/ok/2026-11-12T101502113Z-01-probe-branch.log'),
      );
      const log = await readFile(actual.log ?? '', 'utf8');
      expect(log).toContain('child out\n');
      expect(log).toContain('error line 2\n');
      expect(log).toContain('reported out\n');
      expect(log).toContain('reported err\n');
      expect(log).not.toContain('not a report');
      // The child runs with the variable set.
      expect(log).toContain('marker 1\n');
    });

    it('reports a failure with its status and the end of its standard error', async () => {
      const actual = await run('failing', ['fail'], false);
      expect(actual.status).toBe(3);
      expect(actual.err).toEqual([
        'reported err',
        'failing failed with status 3. Its standard error ends:\nerror line 1\nerror line 2',
      ]);
      expect(actual.out.at(-1)).toBe(`Log: ${actual.log}`);
    });

    it('keeps the lines of standard error written in separate chunks apart', async () => {
      const actual = await run('chunked', ['chunks'], false);
      expect(actual.status).toBe(3);
      expect(actual.err.at(-1)).toBe(
        'chunked failed with status 3. Its standard error ends:\n' +
          'error line 1\nerror line 2\nchunk line 1\nchunk line 2',
      );
    });

    it('shows the whole output on the terminal with full, and the child has no channel', async () => {
      const actual = await run('fullrun', ['ok'], true);
      expect(actual.status).toBe(0);
      expect(actual.written).toContain('child out\n');
      // Without a channel the child sent no reports.
      expect(actual.out).toEqual([`Log: ${actual.log}`]);
      expect(await readFile(actual.log ?? '', 'utf8')).toContain('child out\n');
    });

    it('keeps the newest 20 logs', async () => {
      const folder = join(project, '.scratch/temp/logs/many');
      await mkdir(folder, { recursive: true });
      for (let day = 1; day <= 25; day++) {
        await writeFile(join(folder, `2025-01-${String(day).padStart(2, '0')}.log`), '');
      }
      const actual = await run('many', ['ok'], false);
      const names = await readdir(folder);
      expect(names).toHaveLength(20);
      expect(names).toContain(`2026-11-12T101502113Z-01-probe-branch.log`);
      expect(names).not.toContain('2025-01-01.log');
      expect(actual.status).toBe(0);
    });

    it('takes a free name when a run already has the name', async () => {
      await run('twice', ['ok'], false);
      const second = await run('twice', ['ok'], false);
      expect(second.log).toBe(
        join(project, '.scratch/temp/logs/twice/2026-11-12T101502113Z-02-probe-branch.log'),
      );
    });

    // Root ignores the folder's permissions, so the log would open.
    it.skipIf(process.getuid?.() === 0)(
      'stops the child when the log cannot be opened',
      async () => {
        const folder = join(project, '.scratch/temp/logs/unwritable');
        const pidFile = join(project, 'unwritable.pid');
        await mkdir(folder, { recursive: true });
        await chmod(folder, 0o500);
        try {
          // The child writes its pid only after a pause, which it does not
          // live to end when it is stopped.
          const restart: LoggedRunInput['restart'] = [
            'sh',
            '-c',
            `sleep 0.2; echo $$ > '${pidFile}'; exec sleep 2`,
          ];
          // Ends 1 s after the start.
          const checkTime = Bun.sleep(1000);
          await expect(run('unwritable', [], false, { restart })).rejects.toThrow('EACCES');
          await checkTime;
          expect(await Bun.file(pidFile).exists()).toBe(false);
        } finally {
          await chmod(folder, 0o700);
          // A child that was not stopped wrote its pid: stop it here.
          if (await Bun.file(pidFile).exists()) {
            try {
              process.kill(Number((await Bun.file(pidFile).text()).trim()));
            } catch {
              // It has ended already.
            }
          }
        }
      },
    );

    it('ends with 127 and the problem for a program that is not found', async () => {
      const actual = await run('missing', [], false, { restart: ['no-such-program-x1'] });
      expect(actual.status).toBe(127);
      expect(actual.err.join('\n')).toContain('no-such-program-x1 was not found');
      // The problem is reported without a log.
      expect(actual.log).toBeUndefined();
      expect(await readdir(join(project, '.scratch/temp/logs/missing'))).toEqual([]);
    });

    it('passes SIGTERM on to the child and removes its listeners', async () => {
      const { events, listenersOf } = eventsOf();
      const actual = await run('stopping', ['wait'], false, {
        events,
        onOut: (line) => {
          if (line === 'ready') {
            for (const listener of listenersOf('SIGINT')) {
              listener();
            }
            for (const listener of listenersOf('SIGTERM')) {
              listener();
            }
          }
        },
      });
      expect(actual.status).toBe(7);
      expect(['SIGINT', 'SIGTERM', 'SIGHUP'].map((signal) => listenersOf(signal).size)).toEqual([
        0, 0, 0,
      ]);
    });
  });
});
