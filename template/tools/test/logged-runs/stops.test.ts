// Copied from mrzli/project-tooling by its sync. Edit it there.
import { describe, expect, it } from 'bun:test';

import type { ProcessEvents, StopSignal } from '../../src/bootstrap';
import { passingOnStops, stopAction } from '../../src/logged-runs/stops';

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

describe('stops', () => {
  describe('stopAction()', () => {
    it('ignores SIGINT and passes on the other stop signals', () => {
      expect(stopAction('SIGINT')).toBe('ignore');
      expect(stopAction('SIGTERM')).toBe('pass-on');
      expect(stopAction('SIGHUP')).toBe('pass-on');
    });
  });

  describe('passingOnStops()', () => {
    it('ignores SIGINT, passes the others to the child and removes its listeners', () => {
      const { events, listenersOf } = eventsOf();
      const killed: StopSignal[] = [];
      const stop = passingOnStops(events, { kill: (signal) => killed.push(signal) });
      for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
        for (const listener of listenersOf(signal)) {
          listener();
        }
      }
      const during = ['SIGINT', 'SIGTERM', 'SIGHUP'].map((signal) => listenersOf(signal).size);
      stop();
      const after = ['SIGINT', 'SIGTERM', 'SIGHUP'].map((signal) => listenersOf(signal).size);
      expect({ killed, during, after }).toEqual({
        killed: ['SIGTERM', 'SIGHUP'],
        during: [1, 1, 1],
        after: [0, 0, 0],
      });
    });
  });
});
