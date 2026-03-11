/**
 * Cross-platform path utilities
 */
import { app } from 'electron';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { execFile } from 'child_process';
import { promisify } from 'util';

import type { ConfigPaths as CommonConfigPaths, WindowsDeployMode } from '@dbridge/common';

export type ConfigPaths = CommonConfigPaths;

const execFileAsync = promisify(execFile);

// ---------------------------------------------------------------------------
// WSL helpers (Windows only)
// ---------------------------------------------------------------------------

/**
 * Cache for WSL info. `null` = not yet resolved.
 * Using `string | null` — we never store `undefined` here.
 */
let _wslDistro: string | null = null;
let _wslUser: string | null = null;

/**
 * Warm up WSL info asynchronously so the first synchronous call to
 * getWslDistro() / getWslUsername() never blocks the main process.
 * Call this once from main/index.ts on app-ready (Windows only).
 */
export async function warmUpWslInfo(): Promise<void> {
  if (process.platform !== 'win32') return;
  await Promise.all([resolveWslDistro(), resolveWslUsername()]);
}

async function resolveWslDistro(): Promise<void> {
  if (_wslDistro !== null) return;
  try {
    const { stdout } = await execFileAsync('wsl', ['-l', '-q'], {
      encoding: 'buffer',
      timeout: 5000,
    });
    // WSL outputs UTF-16 LE; decode manually
    const text = stdout.toString('utf16le');
    const first = text
      .split(/\r?\n/)
      .map((l) => l.replace(/\0/g, '').trim())
      .find((l) => l.length > 0);
    _wslDistro = first ?? 'Ubuntu';
  } catch {
    console.warn('[paths] Could not detect WSL distro, falling back to "Ubuntu"');
    _wslDistro = 'Ubuntu';
  }
}

async function resolveWslUsername(): Promise<void> {
  if (_wslUser !== null) return;
  try {
    const { stdout } = await execFileAsync('wsl', ['-e', 'whoami'], {
      encoding: 'utf8',
      timeout: 5000,
    });
    _wslUser = stdout.trim();
  } catch {
    console.warn('[paths] Could not detect WSL username, falling back to Windows username');
    _wslUser = os.userInfo().username;
  }
}

/**
 * Return the name of the default WSL distro (e.g. "Ubuntu", "Debian").
 * Returns the cached value if warm-up has completed, otherwise falls back
 * to "Ubuntu" without blocking.
 */
export function getWslDistro(): string {
  return _wslDistro ?? 'Ubuntu';
}

/**
 * Return the Linux username inside the default WSL distro.
 * Returns the cached value if warm-up has completed, otherwise falls back
 * to the Windows username without blocking.
 */
export function getWslUsername(): string {
  return _wslUser ?? os.userInfo().username;
}

/**
 * Get default configuration directory based on platform
 */
export function getDefaultConfigDir(): string {
  if (process.platform === 'linux') {
    return path.join(os.homedir(), '.config', 'dbridge');
  }
  return path.join(app.getPath('appData'), 'DBridge');
}

function getLegacyConfigDir(): string {
  if (process.platform === 'linux') {
    return path.join(os.homedir(), '.config', 'mcp-mysql-manager');
  }
  return path.join(app.getPath('appData'), 'MCP MySQL Manager');
}

function migrateFromLegacyDir(newDir: string): void {
  const legacyDir = getLegacyConfigDir();
  const legacyDb = path.join(legacyDir, 'config.db');
  const newDb = path.join(newDir, 'config.db');

  if (fs.existsSync(newDb) || !fs.existsSync(legacyDb)) return;

  fs.mkdirSync(newDir, { recursive: true, mode: 0o700 });

  for (const file of ['config.db', 'master.key']) {
    const src = path.join(legacyDir, file);
    const dst = path.join(newDir, file);
    if (fs.existsSync(src) && !fs.existsSync(dst)) {
      fs.copyFileSync(src, dst);
    }
  }
}

/**
 * Get all configuration paths
 */
export function getConfigPaths(customDir?: string): ConfigPaths {
  const baseDir = customDir || getDefaultConfigDir();

  if (!customDir) {
    migrateFromLegacyDir(baseDir);
  }

  if (!fs.existsSync(baseDir)) {
    fs.mkdirSync(baseDir, { recursive: true, mode: 0o700 });
  }

  const paths: ConfigPaths = {
    baseDir,
    database: path.join(baseDir, 'config.db'),
    masterKey: path.join(baseDir, 'master.key'),
    logs: path.join(baseDir, 'logs'),
    exports: path.join(baseDir, 'exports'),
  };

  // Ensure subdirectories exist
  for (const dir of [paths.logs, paths.exports]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  return paths;
}

/**
 * Convert a Windows absolute path to its WSL /mnt/... equivalent.
 * e.g. C:\Users\foo\bar  →  /mnt/c/Users/foo/bar
 */
function windowsPathToWsl(winPath: string): string {
  // Normalise backslashes
  const normalised = winPath.replace(/\\/g, '/');
  // Match drive letter  C:/...
  const match = normalised.match(/^([A-Za-z]):\/(.*)$/);
  if (match) {
    return `/mnt/${match[1].toLowerCase()}/${match[2]}`;
  }
  // UNC paths (\\server\share) cannot be accessed from WSL via /mnt — warn and
  // return the original so the caller can surface a meaningful error.
  if (normalised.startsWith('//')) {
    console.warn(
      `[paths] windowsPathToWsl: UNC path "${winPath}" cannot be converted to a WSL /mnt path. ` +
        'The MCP server should be installed on a local drive.',
    );
  }
  return normalised;
}

/**
 * Get MCP server path.
 *
 * @param windowsMode  Only relevant on Windows:
 *   - 'wsl'    → convert the Windows path to its WSL /mnt/... equivalent so
 *                 WSL-based CLI tools (Kiro, Claude Code, Codex) can find it.
 *   - 'native' → return the raw Windows path (for a native Node.js install).
 *   On non-Windows platforms the parameter is ignored.
 */
export function getMcpServerPath(windowsMode: WindowsDeployMode = 'wsl'): string {
  let serverPath: string;

  if (app.isPackaged) {
    serverPath = path.join(process.resourcesPath, 'mcp-server', 'index.js');
  } else {
    const electronRoot = path.join(__dirname, '..', '..');
    const projectRoot = path.join(electronRoot, '..');
    serverPath = path.join(projectRoot, 'node', 'dist', 'index.js');
  }

  if (process.platform === 'win32' && windowsMode === 'wsl') {
    return windowsPathToWsl(serverPath);
  }
  return serverPath;
}

/**
 * Get the env var paths (MCP_CONFIG_DB, MCP_MASTER_KEY_FILE) adjusted for the
 * deploy mode.  On Windows + WSL mode the Windows paths are converted to
 * /mnt/... so WSL processes can read them.
 */
export function getMcpEnvPaths(
  dbPath: string,
  masterKeyPath: string,
  windowsMode: WindowsDeployMode = 'wsl',
): { database: string; masterKey: string } {
  if (process.platform === 'win32' && windowsMode === 'wsl') {
    return {
      database: windowsPathToWsl(dbPath),
      masterKey: windowsPathToWsl(masterKeyPath),
    };
  }
  return { database: dbPath, masterKey: masterKeyPath };
}

/**
 * Get platform-specific config file path for AI tools.
 *
 * On Windows the behaviour depends on windowsMode:
 *   - 'wsl'    : Kiro / Claude Code / Codex config files live inside WSL home
 *                (~/.kiro, ~/.claude, ~/.codex).  We return the path under the
 *                default WSL distro's home via \\wsl$\<distro>\...  so the
 *                Electron app (running on Windows) can read/write it directly.
 *                The distro name and Linux username are detected dynamically.
 *   - 'native' : Return the Windows-native path under %USERPROFILE% / %APPDATA%.
 *
 * Claude Desktop always uses its Windows path regardless of mode because it is
 * a native Windows application.
 *
 * References:
 * - Kiro: https://kiro.dev/docs/cli/mcp/
 * - Claude Code (CLI): https://www.claudelog.com/faqs/how-to-setup-claude-code-mcp-servers/
 * - Claude Desktop: https://mcp.natoma.id/blog/how-to-enabling-mcp-in-claude-desktop
 * - Codex: https://developers.openai.com/codex/config-basic/
 */
export function getPlatformConfigPath(
  platform: 'kiro' | 'claude-code' | 'claude-desktop' | 'codex',
  windowsMode: WindowsDeployMode = 'wsl',
): string {
  const home = os.homedir();
  const isWindows = process.platform === 'win32';

  // Helper: resolve a path inside the WSL home directory via the \\wsl$\ UNC
  // share so the Windows Electron process can read/write it directly.
  // Uses the actual default distro name and Linux username (detected at runtime).
  const wslHome = (relativePath: string) =>
    path.win32.join(`\\\\wsl$\\${getWslDistro()}`, 'home', getWslUsername(), relativePath);

  switch (platform) {
    case 'kiro':
      if (isWindows && windowsMode === 'wsl') {
        return wslHome('.kiro\\settings\\mcp.json');
      }
      return path.join(home, '.kiro', 'settings', 'mcp.json');

    case 'claude-code':
      if (isWindows && windowsMode === 'wsl') {
        return wslHome('.claude\\settings.json');
      }
      return path.join(home, '.claude', 'settings.json');

    case 'claude-desktop':
      // Claude Desktop is always a native Windows / macOS / Linux app.
      if (process.platform === 'darwin') {
        return path.join(
          home,
          'Library',
          'Application Support',
          'Claude',
          'claude_desktop_config.json',
        );
      } else if (isWindows) {
        return path.join(process.env.APPDATA || '', 'Claude', 'claude_desktop_config.json');
      } else {
        return path.join(home, '.config', 'Claude', 'claude_desktop_config.json');
      }

    case 'codex':
      if (isWindows && windowsMode === 'wsl') {
        return wslHome('.codex\\config.toml');
      }
      return path.join(home, '.codex', 'config.toml');

    default:
      throw new Error(`Unknown platform: ${platform}`);
  }
}
