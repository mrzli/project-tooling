// Copied from mrzli/project-tooling by its sync. Edit it there.

// The names of a command's logs, and which to keep. Pure.

// The newest logs kept for each command.
export const keptLogs = 20;

// The log's file name for a run that started at start: its start in UTC to
// the millisecond, the copy number in two digits (01 for the first run with
// that start, 02 for the next, when runs start in the same millisecond), then
// the checkout's branch when it has one, such as
// 2026-11-12T101502113Z-01-temp-folder.log. Names sort in the order the runs
// started, as far as 99 runs in one millisecond.
export function logFileName(start: Date, branch: string | undefined, copy: number): string {
  const stamp = start.toISOString().slice(0, 23).replaceAll(/[:.]/g, '');
  const copySuffix = `-${String(copy).padStart(2, '0')}`;
  const branchSuffix =
    branch !== undefined && branch !== '' ? `-${branch.replaceAll(/[^A-Za-z0-9._-]+/g, '-')}` : '';
  return `${stamp}Z${copySuffix}${branchSuffix}.log`;
}

// The log files to delete from a command's folder, the oldest, so that the
// newest keep remain.
export function logsToRemove(names: readonly string[], keep: number): readonly string[] {
  const logs = names.filter((name) => name.endsWith('.log')).toSorted();
  return logs.slice(0, Math.max(0, logs.length - keep));
}
