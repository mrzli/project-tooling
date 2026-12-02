// Copied from mrzli/project-tooling by its sync. Edit it there.
import type { DevOutput } from '../bootstrap';

// What a command reports for the terminal: its progress and its summary.

// A message for the terminal that a logged run's child sends to its parent: a
// line of text for the standard output or the standard error output.
export interface Report {
  readonly stream: 'out' | 'err';
  readonly text: string;
}

// Where a command's messages for the terminal go, each to the standard stream
// it names.
export type Reporter = Pick<DevOutput, 'out' | 'err'>;

// Whether the message that a child sent through its IPC channel is a report.
export function isReport(message: unknown): message is Report {
  if (typeof message !== 'object' || message === null) {
    return false;
  }
  const { stream, text } = message as { stream?: unknown; text?: unknown };
  return (stream === 'out' || stream === 'err') && typeof text === 'string';
}

// The child's side of a logged run: a command's messages for the terminal. In
// a logged run's child, sendToParent sends them to the parent, which prints
// them and writes them to the log, so the log keeps the full output and the
// terminal only what is reported. Elsewhere, without sendToParent, a message
// goes to the output.
export function reporter(
  output: Reporter,
  sendToParent: ((message: unknown) => void) | undefined,
): Reporter {
  if (sendToParent === undefined) {
    return { out: output.out, err: output.err };
  }
  const parent = sendToParent;
  function send(stream: Report['stream'], text: string): void {
    const message: Report = { stream, text };
    parent(message);
  }
  return {
    out: (text): void => {
      send('out', text);
    },
    err: (text): void => {
      send('err', text);
    },
  };
}
