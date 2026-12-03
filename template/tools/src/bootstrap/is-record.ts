// Copied from mrzli/project-tooling by its sync. Edit it there.
// Whether a value is a plain object: not null and not an array.
export function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
