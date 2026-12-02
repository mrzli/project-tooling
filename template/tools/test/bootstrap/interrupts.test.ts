// Copied from mrzli/project-tooling by its sync. Edit it there.
import { describe, expect, it } from 'bun:test';

import type { ProcessEvents } from '../../src/bootstrap/dev-input';
import { ignoringInterrupts } from '../../src/bootstrap/interrupts';

// Events that record which listeners take each event.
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

describe('interrupts', () => {
  describe('ignoringInterrupts()', () => {
    it('listens to SIGINT while the action runs and gives its result', async () => {
      const { events, listenersOf } = eventsOf();
      const sizes: number[] = [];
      const result = await ignoringInterrupts(events, async () => {
        sizes.push(listenersOf('SIGINT').size);
        return 'done';
      });
      expect({ result, during: sizes, after: listenersOf('SIGINT').size }).toEqual({
        result: 'done',
        during: [1],
        after: 0,
      });
    });

    it('stops listening when the action fails', async () => {
      const { events, listenersOf } = eventsOf();
      const run = ignoringInterrupts(events, async () => {
        throw new Error('failed');
      });
      await expect(run).rejects.toThrow('failed');
      expect(listenersOf('SIGINT').size).toBe(0);
    });
  });
});
