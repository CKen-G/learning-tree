import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';

export type ThemeMode = 'light' | 'dark' | 'system';

export interface Config {
  /** Absolute, resolved content root. */
  contentRoot: string;
  port: number;
  host: string;
  theme: ThemeMode;
  indexFiles: string[];
  indexIsCheckable: boolean;
}

interface FileConfig {
  contentDir?: string;
  port?: number;
  host?: string;
  theme?: ThemeMode;
  indexFiles?: string[];
  indexIsCheckable?: boolean;
}

const DEFAULTS = {
  contentDir: './content',
  host: '127.0.0.1',
  theme: 'system' as ThemeMode,
  indexFiles: ['index.md', 'README.md'],
  indexIsCheckable: false,
};

function readFileConfig(cwd: string): FileConfig {
  const p = path.join(cwd, 'learn.config.json');
  try {
    const raw = readFileSync(p, 'utf8');
    return JSON.parse(raw) as FileConfig;
  } catch (err) {
    // Absent file is fine (zero-config); a present-but-malformed file is a hard error.
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw new Error(`Failed to read/parse learn.config.json: ${(err as Error).message}`);
  }
}

/**
 * Load + validate config. Precedence: env > learn.config.json > defaults (§6).
 * Resolves `contentRoot` to an absolute path once and rejects if it is not a directory.
 */
export function loadConfig(cwd: string = process.cwd()): Config {
  const file = readFileConfig(cwd);
  const isProd = process.env.NODE_ENV === 'production';

  const contentDir = process.env.CONTENT_DIR ?? file.contentDir ?? DEFAULTS.contentDir;
  const contentRoot = path.resolve(cwd, contentDir);

  const stat = (() => {
    try {
      return statSync(contentRoot);
    } catch {
      return null;
    }
  })();
  if (!stat || !stat.isDirectory()) {
    throw new Error(
      `Content root does not exist or is not a directory: ${contentRoot}\n` +
        `Set CONTENT_DIR or "contentDir" in learn.config.json to a valid folder.`,
    );
  }

  const envPort = process.env.PORT ? Number(process.env.PORT) : undefined;
  const defaultPort = isProd ? 4173 : 5174;
  const port = envPort ?? file.port ?? defaultPort;
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid port: ${port}`);
  }

  const host = process.env.HOST ?? file.host ?? DEFAULTS.host;
  const theme = file.theme ?? DEFAULTS.theme;
  const indexFiles =
    file.indexFiles && file.indexFiles.length > 0 ? file.indexFiles : DEFAULTS.indexFiles;
  const indexIsCheckable = file.indexIsCheckable ?? DEFAULTS.indexIsCheckable;

  return { contentRoot, port, host, theme, indexFiles, indexIsCheckable };
}
