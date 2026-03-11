/**
 * User settings store (main process)
 *
 * Centralizes access to electron-store so other modules (paths/export/mcp/storage)
 * can use user-selected settings without duplicating storage logic.
 */
import { app, nativeTheme } from 'electron';
import Store from 'electron-store';
import { getConfigPaths, type ConfigPaths } from '../utils/paths';
import type { UserSettings, WindowsDeployMode } from '@dbridge/common';

export type { UserSettings };

const store = new Store<UserSettings & { setupWizardCompleted?: boolean }>({
  defaults: {
    configDir: null,
    theme: 'system',
    language: 'zh-CN',
    autoStart: false,
    windowsDeployMode: 'wsl',
    setupWizardCompleted: false,
  },
});

function normalizeConfigDir(dir: unknown): string | undefined {
  if (typeof dir !== 'string') return undefined;
  const trimmed = dir.trim();
  return trimmed ? trimmed : undefined;
}

export function getUserSettings(): UserSettings {
  return {
    configDir: store.get('configDir'),
    theme: store.get('theme'),
    language: store.get('language'),
    autoStart: store.get('autoStart'),
    windowsDeployMode: store.get('windowsDeployMode', 'wsl'),
  };
}

export function setUserSettings(settings: Partial<UserSettings>): void {
  if (settings.configDir !== undefined) {
    store.set('configDir', settings.configDir);
  }
  if (settings.theme !== undefined) {
    store.set('theme', settings.theme);
  }
  if (settings.language !== undefined) {
    store.set('language', settings.language);
  }
  if (settings.autoStart !== undefined) {
    store.set('autoStart', settings.autoStart);
  }
  if (settings.windowsDeployMode !== undefined) {
    store.set('windowsDeployMode', settings.windowsDeployMode);
  }
}

export function getWindowsDeployMode(): WindowsDeployMode {
  return store.get('windowsDeployMode', 'wsl');
}

export function getUserConfigDir(): string | null {
  return store.get('configDir');
}

export function getUserConfigPaths(): ConfigPaths {
  const customDir = normalizeConfigDir(store.get('configDir'));
  return getConfigPaths(customDir);
}

export function applyStartupSettings(): void {
  const settings = getUserSettings();

  // Apply persisted theme preference.
  nativeTheme.themeSource = settings.theme;

  // Apply persisted auto-start preference.
  try {
    app.setLoginItemSettings({
      openAtLogin: settings.autoStart,
      openAsHidden: true,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[settings] Failed to apply login item settings:', message);
  }
}

export function isSetupWizardCompleted(): boolean {
  return store.get('setupWizardCompleted', false);
}

export function markSetupWizardCompleted(): void {
  store.set('setupWizardCompleted', true);
}
