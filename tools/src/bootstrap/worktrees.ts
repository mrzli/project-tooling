// Copied from mrzli/project-tooling by its sync. Edit it there.

// The worktrees of a repository, as `git worktree list --porcelain -z` lists
// them. Pure: running Git is the project's.

// A worktree that Git lists.
export interface Worktree {
  // Its folder.
  readonly path: string;
  // The branch checked out there, without refs/heads/, or undefined when its
  // head is detached or the entry is a bare repository.
  readonly branch: string | undefined;
  // The reason the worktree is locked against removal, empty when it has none,
  // or undefined when it is not locked.
  readonly locked: string | undefined;
}

// The worktrees in the listing of `git worktree list --porcelain -z`, the main
// worktree first, as git-worktree(1) documents. With -z, NUL ends each line,
// so a path or a lock reason may hold a newline, and Git does not quote a lock
// reason. An empty line ends each record. Throws when a record does not start
// with its worktree line, which git-worktree(1) says it always does.
export function parseWorktreeList(listing: string): readonly Worktree[] {
  return listing
    .split('\0\0')
    .filter((record) => record !== '')
    .map((record) => parseRecord(record.split('\0')));
}

// The worktree of a record's lines.
function parseRecord(lines: readonly string[]): Worktree {
  function value(key: string): string | undefined {
    return lines.find((line) => line.startsWith(`${key} `))?.slice(key.length + 1);
  }
  const first = lines[0] ?? '';
  const pathPrefix = 'worktree ';
  if (!first.startsWith(pathPrefix)) {
    throw new Error(
      `a worktree record does not start with its worktree line: ${JSON.stringify(first)}`,
    );
  }
  return {
    path: first.slice(pathPrefix.length),
    branch: value('branch')?.replace(/^refs\/heads\//, ''),
    locked: lines.includes('locked') ? '' : value('locked'),
  };
}
