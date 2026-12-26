import { promises as fs } from 'node:fs';
import * as path from 'node:path';

/** Read-only view of a repository. The analyzer only depends on this interface. */
export interface RepositoryScan {
  root: string;
  /** Workspace-relative POSIX paths of every file found. */
  files: string[];
  warnings: string[];
  /** Returns the file text, or undefined (and records a warning) when it cannot be read. */
  readText(relativePath: string): Promise<string | undefined>;
}

export interface ScanOptions {
  maxFiles?: number;
  maxDepth?: number;
  maxFileBytes?: number;
}

const IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  'out',
  'dist',
  'build',
  'coverage',
  '.vscode-test',
  '.next',
  '.venv',
  'venv',
  '__pycache__',
  'target',
]);

export async function scanRepository(root: string, options: ScanOptions = {}): Promise<RepositoryScan> {
  const maxFiles = options.maxFiles ?? 20000;
  const maxDepth = options.maxDepth ?? 12;
  const maxFileBytes = options.maxFileBytes ?? 1024 * 1024;
  const files: string[] = [];
  const warnings: string[] = [];
  const warned = new Set<string>();

  const warn = (message: string): void => {
    if (!warned.has(message)) {
      warned.add(message);
      warnings.push(message);
    }
  };

  const walk = async (relDir: string, depth: number): Promise<void> => {
    if (files.length >= maxFiles) {
      return;
    }
    let entries;
    try {
      entries = await fs.readdir(path.join(root, relDir), { withFileTypes: true });
    } catch (error) {
      warn(`Cannot read directory "${relDir || '.'}": ${describeError(error)}`);
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink()) {
        continue;
      }
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name) && depth < maxDepth) {
          await walk(rel, depth + 1);
        }
      } else if (entry.isFile()) {
        if (files.length >= maxFiles) {
          warn(`File limit (${maxFiles}) reached; the scan is incomplete.`);
          return;
        }
        files.push(rel);
      }
    }
  };

  await walk('', 0);

  return {
    root,
    files,
    warnings,
    async readText(relativePath: string): Promise<string | undefined> {
      const absolute = path.resolve(root, relativePath);
      if (!absolute.startsWith(path.resolve(root))) {
        warn(`Refused to read "${relativePath}": outside the workspace.`);
        return undefined;
      }
      try {
        const stat = await fs.stat(absolute);
        if (stat.size > maxFileBytes) {
          warn(`Skipped "${relativePath}": larger than ${maxFileBytes} bytes.`);
          return undefined;
        }
        return await fs.readFile(absolute, 'utf8');
      } catch (error) {
        warn(`Cannot read "${relativePath}": ${describeError(error)}`);
        return undefined;
      }
    },
  };
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
