// Copied from mrzli/project-tooling by its sync. Edit it there.

// What a failed logged run reports. Pure.

// The lines of the end of a failed run's standard error that its report shows.
export const failureTailLines = 20;

// The end of a text that comes in chunks, with the next chunk added: its last
// count lines and the partial line after them, untrimmed, so that a later
// chunk continues them.
export function keepEnd(kept: string, chunk: string, count: number): string {
  return (kept + chunk)
    .split('\n')
    .slice(-(count + 1))
    .join('\n');
}

// The text's last lines, at most count, without the empty lines at its end.
export function tail(text: string, count: number): string {
  return text.trimEnd().split('\n').slice(-count).join('\n');
}

// The report of a run that ended with a nonzero status: the status, and the
// end of its standard error, which a command that failed before it could say
// why, such as on an import error, leaves without a report of its own.
export function failureMessage(command: string, status: number, errorsEnd: string): string {
  const failed = `${command} failed with status ${status}.`;
  return errorsEnd.trim() === '' ? failed : `${failed} Its standard error ends:\n${errorsEnd}`;
}
