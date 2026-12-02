// Copied from mrzli/project-tooling by its sync. Edit it there.
// Ignoring Ctrl+C while bin/dev waits for the programs it runs.

import type { ProcessEvents } from './dev-input';

// Runs the action while a listener that does nothing takes SIGINT, so that
// bin/dev keeps running when Ctrl+C reaches it. The programs it runs still get
// the interrupt and end, and bin/dev then ends cleanly after them. The listener
// goes when the action ends, also when it fails.
export async function ignoringInterrupts<Result>(
  events: ProcessEvents,
  action: () => Promise<Result>,
): Promise<Result> {
  events.on('SIGINT', ignoreInterrupt);
  try {
    return await action();
  } finally {
    events.off('SIGINT', ignoreInterrupt);
  }
}

// The listener that makes bin/dev ignore Ctrl+C: it does nothing.
function ignoreInterrupt(): void {}
