/**
 * IPC Handlers for MCP Server Management
 */
import { ipcMain, BrowserWindow } from 'electron';
import { spawn, ChildProcess } from 'child_process';
import path from 'path';
import { getProfile, waitForStorageReady } from '../services/storage';
import { getMcpServerPath } from '../utils/paths';
import { getUserConfigPaths } from '../services/user-settings';

let mcpProcess: ChildProcess | null = null;
let currentProfileId: string | null = null;

/**
 * Security: Patterns to filter from log output to prevent sensitive data leakage
 */
const SENSITIVE_PATTERNS = [
  // Passwords and secrets
  /password[=:]\s*['"]?[^'"\s]+['"]?/gi,
  /secret[=:]\s*['"]?[^'"\s]+['"]?/gi,
  /token[=:]\s*['"]?[^'"\s]+['"]?/gi,
  /api[_-]?key[=:]\s*['"]?[^'"\s]+['"]?/gi,
  // Connection strings with credentials
  /mysql:\/\/[^:]+:[^@]+@/gi,
  /postgres:\/\/[^:]+:[^@]+@/gi,
  /mongodb:\/\/[^:]+:[^@]+@/gi,
  // Environment variable values that might contain secrets
  /MCP_MASTER_KEY[=:]\s*['"]?[^'"\s]+['"]?/gi,
];

/**
 * Security: Sanitize log messages to remove sensitive information
 */
function sanitizeLogMessage(message: string): string {
  let sanitized = message;
  for (const pattern of SENSITIVE_PATTERNS) {
    sanitized = sanitized.replace(pattern, (match) => {
      // Keep the key name but mask the value
      const colonIndex = match.indexOf(':');
      const equalIndex = match.indexOf('=');
      const separatorIndex = colonIndex >= 0 ? colonIndex : equalIndex;
      if (separatorIndex >= 0) {
        return match.substring(0, separatorIndex + 1) + ' [REDACTED]';
      }
      return '[REDACTED]';
    });
  }
  return sanitized;
}

function sendLog(message: string) {
  const sanitizedMessage = sanitizeLogMessage(message);
  const windows = BrowserWindow.getAllWindows();
  for (const win of windows) {
    win.webContents.send('mcp:log', sanitizedMessage);
  }
}

/**
 * Security: Create a sanitized environment for child processes.
 * Only includes necessary environment variables to prevent leaking sensitive data.
 */
function createSanitizedEnv(additionalEnv: Record<string, string>): NodeJS.ProcessEnv {
  // Whitelist of safe environment variables to inherit
  const ALLOWED_ENV_VARS = [
    // System essentials
    'PATH',
    'HOME',
    'USER',
    'SHELL',
    'LANG',
    'LC_ALL',
    'LC_CTYPE',
    'TERM',
    // Node.js
    'NODE_ENV',
    // Platform specific
    'TMPDIR',
    'TMP',
    'TEMP',
    // macOS
    'DYLD_LIBRARY_PATH',
    // Linux
    'LD_LIBRARY_PATH',
    // Windows
    'SYSTEMROOT',
    'WINDIR',
    'APPDATA',
    'LOCALAPPDATA',
    'PROGRAMFILES',
    'PROGRAMFILES(X86)',
    'COMMONPROGRAMFILES',
  ];

  const sanitizedEnv: NodeJS.ProcessEnv = {};

  // Only copy whitelisted environment variables
  for (const key of ALLOWED_ENV_VARS) {
    if (process.env[key] !== undefined) {
      sanitizedEnv[key] = process.env[key];
    }
  }

  // Add additional environment variables
  return { ...sanitizedEnv, ...additionalEnv };
}

/**
 * Clean up event listeners from a child process to prevent memory leaks
 */
function cleanupProcessListeners(proc: ChildProcess): void {
  proc.stdout?.removeAllListeners();
  proc.stderr?.removeAllListeners();
  proc.removeAllListeners();
}

/**
 * Attach event listeners to the MCP process
 */
function attachProcessListeners(proc: ChildProcess): void {
  // Handle stdout
  proc.stdout?.on('data', (data: Buffer) => {
    sendLog(`[stdout] ${data.toString()}`);
  });

  // Handle stderr
  proc.stderr?.on('data', (data: Buffer) => {
    sendLog(`[stderr] ${data.toString()}`);
  });

  // Handle close
  proc.on('close', (code: number | null) => {
    sendLog(`[system] MCP server exited with code ${code}`);
    mcpProcess = null;
    currentProfileId = null;
  });

  // Handle error
  proc.on('error', (err: Error) => {
    sendLog(`[error] ${err.message}`);
  });
}

/**
 * Stop the MCP server process (if any).
 * Called on app shutdown to avoid orphaned background processes.
 */
export function shutdownMcpServer(): void {
  if (!mcpProcess) return;
  try {
    cleanupProcessListeners(mcpProcess);
    mcpProcess.kill();
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[mcp] Failed to shutdown MCP server:', message);
  } finally {
    mcpProcess = null;
    currentProfileId = null;
  }
}

/**
 * Start MCP server for a given profile
 */
async function startMcpServer(profileId: string): Promise<{ success: boolean; data?: { pid: number }; error?: string }> {
  await waitForStorageReady();

  // Stop existing process if running
  if (mcpProcess) {
    shutdownMcpServer();
  }

  const profile = getProfile(profileId);
  if (!profile) {
    return { success: false, error: 'Profile not found' };
  }

  const paths = getUserConfigPaths();
  const serverPath = getMcpServerPath();
  const serverDir = path.dirname(serverPath);

  // Debug: log paths
  sendLog(`[debug] Server path: ${serverPath}`);
  sendLog(`[debug] Server dir: ${serverDir}`);

  // Start the MCP server with sanitized environment
  mcpProcess = spawn(process.execPath, [serverPath], {
    cwd: serverDir,
    env: createSanitizedEnv({
      MCP_CONFIG_DB: paths.database,
      MCP_PROFILE: profile.name,
      MCP_MASTER_KEY_FILE: paths.masterKey,
      ELECTRON_RUN_AS_NODE: '1',
    }),
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  currentProfileId = profileId;
  attachProcessListeners(mcpProcess);

  sendLog(`[system] MCP server started for profile: ${profile.name}`);
  return { success: true, data: { pid: mcpProcess.pid! } };
}

export function setupMcpHandlers() {
  // Start MCP server
  ipcMain.handle('mcp:start', async (_, profileId: string) => {
    try {
      return await startMcpServer(profileId);
    } catch (error: unknown) {
      const err = error as Error;
      return { success: false, error: err.message };
    }
  });

  // Stop MCP server
  ipcMain.handle('mcp:stop', async () => {
    try {
      if (mcpProcess) {
        shutdownMcpServer();
        sendLog('[system] MCP server stopped');
      }
      return { success: true };
    } catch (error: unknown) {
      const err = error as Error;
      return { success: false, error: err.message };
    }
  });

  // Get MCP server status
  ipcMain.handle('mcp:status', async () => {
    return {
      success: true,
      data: {
        running: mcpProcess !== null,
        pid: mcpProcess?.pid ?? null,
        profileId: currentProfileId,
      },
    };
  });

  // Restart MCP server
  ipcMain.handle('mcp:restart', async () => {
    try {
      await waitForStorageReady();
      if (!currentProfileId) {
        return { success: false, error: 'No profile was running' };
      }

      const profileId = currentProfileId;

      // Stop existing process
      shutdownMcpServer();

      // Wait for process to fully terminate
      await new Promise(resolve => setTimeout(resolve, 500));

      // Start again
      return await startMcpServer(profileId);
    } catch (error: unknown) {
      const err = error as Error;
      return { success: false, error: err.message };
    }
  });
}
