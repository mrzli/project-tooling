// Copied from mrzli/project-tooling by its sync. Edit it there.

// For the default case of a switch over a union, where every member is
// handled. It is local, not the one in @mrzli-jslib/assert, because the
// start-up runs before the packages are installed and must not import them.
// The compiler checks that no member is left, and a value that gets through
// anyway stops the program.
export function ensureNever(value: never): never {
  throw new Error(`Unexpected value: ${JSON.stringify(value)}`);
}
