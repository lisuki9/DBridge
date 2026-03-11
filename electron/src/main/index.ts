/**
 * Electron Main Process Entry Point
 */
import { app, BrowserWindow, ipcMain, dialog, shell } from 'electron';
import path from 'path';
import { setupConnectionHandlers } from './ipc/connections';
import { setupProfileHandlers } from './ipc/profiles';
import { setupExportHandlers } from './ipc/export';
import { setupSettingsHandlers } from './ipc/settings';
import { setupMcpHandlers, shutdownMcpServer } from './ipc/mcp';
import { setupMaskingRuleHandlers } from './ipc/masking-rules';
import { setupOpenObserveHandlers } from './ipc/openobserve';
import { initStorage, closeStorage } from './services/storage';
import { applyStartupSettings, getUserConfigPaths } from './services/user-settings';
import { initializeAutoUpdater, setupUpdateHandlers } from './services/updater';
import { warmUpWslInfo } from './utils/paths';

let mainWindow: BrowserWindow | null = null;

const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;

/** Open a URL in the system browser; silently rejects non-http(s) schemes. */
function openExternalSafe(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    console.warn('[main] openExternalSafe: invalid URL', url);
    return;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    console.warn('[main] openExternalSafe: blocked scheme', parsed.protocol, url);
    return;
  }
  shell.openExternal(parsed.href).catch((err) => {
    console.error('[main] openExternalSafe: failed to open', url, err?.message || err);
  });
}

function createWindow() {
  const preloadPath = path.join(__dirname, '..', 'preload', 'index.js');

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      // Security hardening: keep renderer sandboxed; use preload + contextBridge for APIs.
      sandbox: true,
    },
    // Use default title bar for better drag support
    titleBarStyle: process.platform === 'darwin' ? 'default' : 'default',
    trafficLightPosition: { x: 10, y: 10 },
    show: false,
  });

  // Load the app
  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  }

  // Show window when ready
  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  // Initialize auto-updater
  initializeAutoUpdater(mainWindow);

  // Prevent navigation to untrusted content inside the app window.
  // External links should open in the system browser.
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const allowed = isDev ? url.startsWith('http://localhost:5173') : url.startsWith('file:');
    if (!allowed) {
      event.preventDefault();
      openExternalSafe(url);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Initialize app
app.whenReady().then(async () => {
  applyStartupSettings();

  // Kick off storage init early. IPC handlers will wait for it as needed.
  const paths = getUserConfigPaths();
  initStorage(paths.database, paths.masterKey).catch((err) => {
    console.error('Failed to initialize storage:', err);
  });

  // Pre-warm WSL info asynchronously on Windows so the first IPC call that
  // needs distro/username never blocks the main process.
  warmUpWslInfo().catch(() => {});

  // Setup IPC handlers
  setupConnectionHandlers();
  setupProfileHandlers();
  setupExportHandlers();
  setupSettingsHandlers();
  setupMcpHandlers();
  setupMaskingRuleHandlers();
  setupOpenObserveHandlers();
  setupUpdateHandlers();

  // Create main window immediately for faster perceived startup
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  // Close all resources to prevent memory leaks
  shutdownMcpServer();
  closeStorage();
});

// Handle external links
app.on('web-contents-created', (_, contents) => {
  contents.setWindowOpenHandler(({ url }) => {
    openExternalSafe(url);
    return { action: 'deny' };
  });
});

// IPC: Show open dialog
ipcMain.handle('dialog:openFile', async (_, options) => {
  if (!mainWindow) {
    return { canceled: true, filePaths: [] };
  }
  const result = await dialog.showOpenDialog(mainWindow, options);
  return result;
});

// IPC: Show save dialog
ipcMain.handle('dialog:saveFile', async (_, options) => {
  if (!mainWindow) {
    return { canceled: true, filePath: undefined };
  }
  const result = await dialog.showSaveDialog(mainWindow, options);
  return result;
});

// IPC: Show message box
ipcMain.handle('dialog:showMessage', async (_, options) => {
  if (!mainWindow) {
    return { response: 0, checkboxChecked: false };
  }
  const result = await dialog.showMessageBox(mainWindow, options);
  return result;
});

// IPC: Get app paths
ipcMain.handle('app:getPaths', () => {
  return getUserConfigPaths();
});

// IPC: Get app version
ipcMain.handle('app:getVersion', () => {
  return app.getVersion();
});

// IPC: Open external URL — only allow http/https to prevent protocol abuse
ipcMain.handle('shell:openExternal', async (_, url: string) => {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { success: false, error: 'Invalid URL' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { success: false, error: `Blocked URL scheme: ${parsed.protocol}` };
  }
  try {
    await shell.openExternal(parsed.href);
    return { success: true };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    return { success: false, error: message || 'Failed to open external URL' };
  }
});

// IPC: Show item in folder
ipcMain.handle('shell:showItemInFolder', (_, path: string) => {
  shell.showItemInFolder(path);
});
