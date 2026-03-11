/**
 * IPC Handlers for Settings Management
 */
import { ipcMain, dialog, nativeTheme, app } from 'electron';
import fs from 'fs';
import {
  getSetting,
  setSetting,
  getAllSettings,
  waitForStorageReady,
  reinitStorage,
} from '../services/storage';
import { getConfigPaths, getWslDistro, getWslUsername } from '../utils/paths';
import { shutdownMcpServer } from './mcp';
import {
  getUserSettings,
  setUserSettings,
  getUserConfigPaths,
  isSetupWizardCompleted,
  markSetupWizardCompleted,
} from '../services/user-settings';

type UserSettings = ReturnType<typeof getUserSettings>;

function copyIfMissing(src: string, dest: string): boolean {
  if (fs.existsSync(dest) || !fs.existsSync(src)) return false;
  fs.copyFileSync(src, dest);
  return true;
}

async function applyConfigDirChange(newDir: string | null): Promise<void> {
  const current = getUserSettings().configDir;
  if (newDir === current) return;

  const oldPaths = getUserConfigPaths();
  setUserSettings({ configDir: newDir });
  const newPaths = getUserConfigPaths();

  // If switching to a new directory, migrate existing data by default.
  // Only copy when destination files do not exist to avoid overwriting.
  if (oldPaths.baseDir !== newPaths.baseDir) {
    copyIfMissing(oldPaths.database, newPaths.database);
    copyIfMissing(oldPaths.masterKey, newPaths.masterKey);
  }

  // Stop dependent background tasks to avoid referencing the old config DB.
  shutdownMcpServer();

  // Switch storage over to the new location.
  await reinitStorage(newPaths.database, newPaths.masterKey);
}

export function setupSettingsHandlers() {
  // Get all user settings
  ipcMain.handle('settings:get', async () => {
    try {
      const userSettings = getUserSettings();
      return { success: true, data: userSettings };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  });

  // Set user settings
  ipcMain.handle('settings:set', async (_, settings: Partial<UserSettings>) => {
    try {
      if (settings.theme !== undefined) {
        setUserSettings({ theme: settings.theme });
        // Apply theme
        nativeTheme.themeSource = settings.theme;
      }
      if (settings.language !== undefined) {
        setUserSettings({ language: settings.language });
      }
      if (settings.autoStart !== undefined) {
        setUserSettings({ autoStart: settings.autoStart });
        // Set auto-launch
        app.setLoginItemSettings({
          openAtLogin: settings.autoStart,
          openAsHidden: true,
        });
      }
      if (settings.configDir !== undefined) {
        await applyConfigDirChange(settings.configDir);
      }
      return { success: true };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  });

  // Select config directory
  ipcMain.handle('settings:selectConfigDir', async () => {
    try {
      const result = await dialog.showOpenDialog({
        properties: ['openDirectory', 'createDirectory'],
        title: 'Select Configuration Directory',
      });

      if (result.canceled || result.filePaths.length === 0) {
        return { success: false, error: 'Cancelled' };
      }

      const selectedDir = result.filePaths[0];
      await applyConfigDirChange(selectedDir);
      return { success: true, data: selectedDir };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  });

  // Reset config directory to default
  ipcMain.handle('settings:resetConfigDir', async () => {
    try {
      await applyConfigDirChange(null);
      const paths = getConfigPaths();
      return { success: true, data: paths.baseDir };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  });

  // Get database settings
  ipcMain.handle('settings:getDbSetting', async (_, key: string) => {
    try {
      await waitForStorageReady();
      const value = getSetting(key);
      return { success: true, data: value };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  });

  // Set database setting
  ipcMain.handle('settings:setDbSetting', async (_, key: string, value: string | null) => {
    try {
      await waitForStorageReady();
      setSetting(key, value);
      return { success: true };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  });

  // Get all database settings
  ipcMain.handle('settings:getAllDbSettings', async () => {
    try {
      await waitForStorageReady();
      const settings = getAllSettings();
      return { success: true, data: settings };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  });

  // Get current theme
  ipcMain.handle('settings:getTheme', async () => {
    return {
      success: true,
      data: {
        source: nativeTheme.themeSource,
        shouldUseDarkColors: nativeTheme.shouldUseDarkColors,
      },
    };
  });

  // Check if setup wizard has been completed
  ipcMain.handle('settings:isSetupWizardCompleted', async () => {
    try {
      const completed = isSetupWizardCompleted();
      return { success: true, data: completed };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  });

  // Mark setup wizard as completed
  ipcMain.handle('settings:markSetupWizardCompleted', async () => {
    try {
      markSetupWizardCompleted();
      return { success: true };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  });

  // Detect if running on Windows
  ipcMain.handle('settings:isWindows', () => {
    return { success: true, data: process.platform === 'win32' };
  });

  // Get WSL distro name and Linux username (Windows only)
  ipcMain.handle('settings:getWslInfo', () => {
    try {
      return {
        success: true,
        data: {
          distro: getWslDistro(),
          username: getWslUsername(),
        },
      };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  });
}
