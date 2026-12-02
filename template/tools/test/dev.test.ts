// Copied from mrzli/project-tooling by its sync. Edit it there.
import { describe, expect, it } from 'bun:test';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

// The entry point, src/dev.ts, run through bin/dev, and the order of its
// imports.

const sourceFolder = new URL('../src/', import.meta.url).pathname;
const devScript = resolve(sourceFolder, 'dev.ts');
const runDevScript = resolve(sourceFolder, 'run-dev.ts');
const binDev = new URL('../../bin/dev', import.meta.url).pathname;

// Archon reads the completion marker in the first 1,024 bytes of a command.
const markerWindow = 1024;

const transpiler = new Bun.Transpiler({ loader: 'ts' });

// The file that a relative specifier names: a module, or a folder's index.ts.
function moduleFile(fromFile: string, specifier: string): string {
  const base = resolve(dirname(fromFile), specifier);
  return existsSync(`${base}.ts`) ? `${base}.ts` : resolve(base, 'index.ts');
}

// The modules that a module imports before it runs, its static imports, and
// theirs, as the specifiers that name packages and the paths of the tools'
// own modules.
async function staticImports(path: string, seen: Set<string> = new Set()): Promise<Set<string>> {
  if (seen.has(path)) {
    return seen;
  }
  seen.add(path);
  const imports = transpiler
    .scanImports((await readFile(path, 'utf8')).replace(/^#!.*\n/, ''))
    .filter(({ kind }) => kind === 'import-statement');
  for (const { path: specifier } of imports) {
    if (specifier.startsWith('.')) {
      await staticImports(moduleFile(path, specifier), seen);
    } else {
      seen.add(specifier);
    }
  }
  return seen;
}

describe('dev', () => {
  it('imports no package and not the program before it has installed the packages', async () => {
    const imported = [...(await staticImports(devScript))];
    expect(imported).toContain('node:path');
    expect(imported).not.toContain(runDevScript);
    expect(
      imported.filter((specifier) => !specifier.startsWith('node:') && !specifier.startsWith('/')),
    ).toEqual([]);
    // The same walk from run-dev.ts finds the package it uses.
    expect(await staticImports(runDevScript)).toContain('@mrzli-jslib/cli');
  });

  it('declares the completion request to Archon in the first bytes of bin/dev', async () => {
    const head = (await readFile(binDev, 'utf8')).slice(0, markerWindow);
    expect(head).toContain('# archon-completion: __complete\n');
  });

  it('answers the completion request through bin/dev', async () => {
    const child = Bun.spawn([binDev, '__complete', ''], { stdout: 'pipe', stderr: 'pipe' });
    const [stdout, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
    expect(code).toBe(0);
    expect(stdout.startsWith('words\n')).toBe(true);
  });
});
