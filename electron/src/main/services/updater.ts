import { app, BrowserWindow, Notification, ipcMain } from 'electron';
import { autoUpdater } from 'electron-updater';
import type { UpdateState } from '@dbridge/common';
import { getSetting, setSetting } from './storage';

const GITHUB_OWNER = 'lisuki9';
const GITHUB_REPO = 'DBridge';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

let updateState: UpdateState = {
  status: 'idle',
  currentVersion: app.getVersion(),
};

let mainWindow: BrowserWindow | null = null;
let isDownloading = false;

function notifyRenderer() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('update:state-changed', { ...updateState });
  }
}

function setState(patch: Partial<UpdateState>) {
  updateState = { ...updateState, ...patch };
  notifyRenderer();
}

function showSystemNotification(version: string) {
  if (!Notification.isSupported()) return;
  const n = new Notification({
    title: 'DBridge 有新版本',
    body: `v${version} 已可用，点击前往设置页面更新`,
  });
  n.on('click', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
  n.show();
}

function getUpdateFrequency(): string {
  try {
    return getSetting('updateCheckFrequency') || 'manual';
  } catch {
    return 'startup';
  }
}

function shouldCheckOnStartup(): boolean {
  const freq = getUpdateFrequency();
  if (freq === 'manual') return false;
  if (freq === 'startup') return true;

  try {
    const lastCheck = getSetting('lastUpdateCheck');
    if (!lastCheck) return true;
    return Date.now() - Number(lastCheck) > ONE_DAY_MS;
  } catch {
    return true;
  }
}

function recordCheckTime() {
  try {
    setSetting('lastUpdateCheck', String(Date.now()));
  } catch {}
}

export function initializeAutoUpdater(window: BrowserWindow) {
  mainWindow = window;

  autoUpdater.setFeedURL({
    provider: 'github',
    owner: GITHUB_OWNER,
    repo: GITHUB_REPO,
  });

  const token = process.env.GH_TOKEN;
  if (token) {
    autoUpdater.requestHeaders = { Authorization: `token ${token}` };
  }

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;

  autoUpdater.removeAllListeners();

  autoUpdater.on('checking-for-update', () => {
    setState({ status: 'checking', error: undefined });
  });

  autoUpdater.on('update-available', (info) => {
    setState({ status: 'available', availableVersion: info.version, error: undefined });
    showSystemNotification(info.version);
  });

  autoUpdater.on('update-not-available', () => {
    setState({ status: 'idle', availableVersion: undefined, error: undefined });
  });

  autoUpdater.on('download-progress', (progress) => {
    setState({ status: 'downloading', downloadProgress: Math.round(progress.percent) });
  });

  autoUpdater.on('update-downloaded', () => {
    setState({ status: 'ready', downloadProgress: 100, error: undefined });
  });

  autoUpdater.on('error', (err) => {
    const msg = err.message || '';
    const isAuthError = msg.includes('401') || msg.includes('403') || msg.includes('404');
    if (isAuthError) {
      setState({ status: 'idle', error: undefined });
      return;
    }
    setState({ status: 'error', error: msg });
  });

  if (shouldCheckOnStartup()) {
    recordCheckTime();
    autoUpdater.checkForUpdates().catch(() => {});
  }
}

export function getUpdateState(): UpdateState {
  return { ...updateState };
}

export async function checkForUpdates(): Promise<UpdateState> {
  try {
    recordCheckTime();
    await autoUpdater.checkForUpdates();
  } catch (err: any) {
    setState({ status: 'error', error: err.message });
  }
  return getUpdateState();
}

export async function downloadAndInstallUpdate(): Promise<UpdateState> {
  if (updateState.status !== 'available') {
    return getUpdateState();
  }
  if (isDownloading) {
    return getUpdateState();
  }
  isDownloading = true;
  try {
    await autoUpdater.downloadUpdate();
  } catch (err: any) {
    setState({ status: 'error', error: err.message });
  } finally {
    isDownloading = false;
  }
  return getUpdateState();
}

export function quitAndInstall() {
  autoUpdater.quitAndInstall();
}

export function setupUpdateHandlers() {
  ipcMain.handle('update:getState', () => ({ success: true, data: getUpdateState() }));

  ipcMain.handle('update:checkForUpdates', async () => {
    try {
      const state = await checkForUpdates();
      return { success: true, data: state };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('update:downloadAndInstall', async () => {
    try {
      const state = await downloadAndInstallUpdate();
      return { success: true, data: state };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('update:quitAndInstall', () => {
    quitAndInstall();
    return { success: true };
  });

  ipcMain.handle('update:getCurrentVersion', () => ({
    success: true,
    data: app.getVersion(),
  }));

  ipcMain.handle('update:getFrequency', () => {
    try {
      return { success: true, data: getSetting('updateCheckFrequency') || 'manual' };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('update:setFrequency', (_e, freq: string) => {
    try {
      setSetting('updateCheckFrequency', freq);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  });
}
