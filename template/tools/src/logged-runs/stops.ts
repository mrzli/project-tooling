// Copied from mrzli/project-tooling by its sync. Edit it there.
import type { ProcessEvents, StopSignal } from '../bootstrap';

// How a logged run's parent handles the stop signals while it waits for its
// child.

// Every stop signal by its name, in an object whose type needs each of
// bootstrap's StopSignal, so that the type check fails when one is missing.
const stopSignalNames: { readonly [Signal in StopSignal]: Signal } = {
  SIGINT: 'SIGINT',
  SIGTERM: 'SIGTERM',
  SIGHUP: 'SIGHUP',
};

const stopSignals: readonly StopSignal[] = Object.values(stopSignalNames);

// What a signal does to the parent: nothing for SIGINT, which the terminal
// sends to the child too, or it is passed on to the child.
export type StopAction = 'ignore' | 'pass-on';

export function stopAction(signal: StopSignal): StopAction {
  return signal === 'SIGINT' ? 'ignore' : 'pass-on';
}

// Listens to the stop signals so that this process keeps running until the
// child ends: SIGINT is ignored, and the other signals go on to the child,
// which cleans up. Returns the function that removes the listeners, to call
// when the run ends, also when it fails.
export function passingOnStops(
  events: ProcessEvents,
  child: { readonly kill: (signal: StopSignal) => void },
): () => void {
  const handlers = stopSignals.map((signal) => {
    const handler =
      stopAction(signal) === 'ignore'
        ? (): void => {}
        : (): void => {
            child.kill(signal);
          };
    events.on(signal, handler);
    return [signal, handler] as const;
  });
  return () => {
    for (const [signal, handler] of handlers) {
      events.off(signal, handler);
    }
  };
}
