import type { DevInput } from '../src/bootstrap';

// An input with fake output, and what the output received.
export function fakeInput(words: readonly string[], overrides: Partial<DevInput> = {}) {
  const written: string[] = [];
  const outLines: string[] = [];
  const errLines: string[] = [];
  const input: DevInput = {
    words,
    width: 80,
    processors: 1,
    projectFolder: '/p/project',
    mainCheckout: '/p/project',
    ownerFolder: '/p/mrzli-jslib',
    workingFolder: '/p/project',
    temporaryFolder: '/tmp',
    environment: {},
    bun: '/runtime/bun',
    interactive: false,
    restart: ['bun', 'dev.ts'],
    output: {
      writeOut: (chunk) => {
        written.push(typeof chunk === 'string' ? chunk : new TextDecoder().decode(chunk));
      },
      writeErr: () => {},
      out: (line) => {
        outLines.push(line);
      },
      err: (line) => {
        errLines.push(line);
      },
    },
    now: () => 0,
    sendToParent: undefined,
    events: { on: () => undefined, off: () => undefined },
    exit: (code) => {
      throw new Error(`exit ${code}`);
    },
    ...overrides,
  };
  return { input, written, outLines, errLines };
}
