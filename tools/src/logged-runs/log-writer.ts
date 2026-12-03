// Copied from mrzli/project-tooling by its sync. Edit it there.

// A log file that is created only once it is opened, so that a run that could
// not start the child leaves none. Its writes stay in order, and a failed
// write is thrown by end, after the file is closed.
export interface LogWriter {
  // Creates the file, so that it exists even when the child writes nothing.
  // It relies on Bun.file(path).writer() creating the file when it is
  // called, which Bun does not document. The writer's tests cover it.
  readonly open: () => void;
  readonly write: (chunk: Uint8Array | string) => void;
  // Closes the file when it is open, and throws the first failed write.
  readonly end: () => Promise<void>;
}

// A writer for the file at path, as Bun documents Bun.file's writer: its
// write returns the number of bytes, or a promise of it that may reject.
export function logWriter(path: string): LogWriter {
  let sink: Bun.FileSink | undefined;
  let failure: { readonly error: unknown } | undefined;
  function opened(): Bun.FileSink {
    sink ??= Bun.file(path).writer();
    return sink;
  }
  return {
    open: (): void => {
      opened();
    },
    write: (chunk): void => {
      try {
        const written = opened().write(chunk);
        if (typeof written !== 'number') {
          written.catch((error: unknown) => {
            failure ??= { error };
          });
        }
      } catch (error) {
        failure ??= { error };
      }
    },
    end: async (): Promise<void> => {
      await sink?.end();
      if (failure !== undefined) {
        throw failure.error;
      }
    },
  };
}
