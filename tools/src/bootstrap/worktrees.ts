// Copied from mrzli/project-tooling by its sync. Edit it there.

// The worktrees of a repository, as `git worktree list --porcelain` lists
// them. Pure: running Git is the project's.

// A worktree that Git lists.
export interface Worktree {
  // Its folder.
  readonly path: string;
  // The branch checked out there, without refs/heads/, or undefined when its
  // head is detached.
  readonly branch: string | undefined;
  // The reason the worktree is locked against removal, empty when it has none,
  // or undefined when it is not locked.
  readonly locked: string | undefined;
}

// The worktrees in the listing of `git worktree list --porcelain`, the main
// worktree first, as git-worktree(1) documents.
export function parseWorktreeList(listing: string): readonly Worktree[] {
  return listing
    .split('\n\n')
    .filter((block) => block.trim() !== '')
    .map((block) => {
      const lines = block.split('\n');
      function value(key: string): string | undefined {
        return lines.find((line) => line.startsWith(`${key} `))?.slice(key.length + 1);
      }
      const lock = lines.find((line) => line === 'locked' || line.startsWith('locked '));
      return {
        path: value('worktree') ?? '',
        branch: value('branch')?.replace(/^refs\/heads\//, ''),
        locked: lock?.slice('locked'.length).trimStart(),
      };
    });
}
