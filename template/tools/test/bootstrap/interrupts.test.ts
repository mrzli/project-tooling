// Copied from mrzli/project-tooling by its sync. Edit it there.
import { describe, expect, it } from 'bun:test';

import type { ProcessEvents } from '../../src/bootstrap/dev-input';
import { ignoringInterrupts } from '../../src/bootstrap/interrupts';

// Events that record which listeners take SIGINT.
function eventsOf(): { readonly events: ProcessEvents; readonly listeners: Set<() => void> } {
  const listeners = new Set<() => void>();
  return {
    events: {
      on: (_event, listener) => listeners.add(listener),
      off: (_event, listener) => listeners.delete(listener),
    },
    listeners,
  };
}

describe('interrupts', () => {
  describe('ignoringInterrupts()', () => {
    it('listens to SIGINT while the action runs and gives its result', async () => {
      const { events, listeners } = eventsOf();
      const sizes: number[] = [];
      const result = await ignoringInterrupts(events, async () => {
        sizes.push(listeners.size);
        return 'done';
      });
      expect({ result, during: sizes, after: listeners.size }).toEqual({
        result: 'done',
        during: [1],
        after: 0,
      });
    });

    it('stops listening when the action fails', async () => {
      const { events, listeners } = eventsOf();
      const run = ignoringInterrupts(events, async () => {
        throw new Error('failed');
      });
      await expect(run).rejects.toThrow('failed');
      expect(listeners.size).toBe(0);
    });
  });
});
