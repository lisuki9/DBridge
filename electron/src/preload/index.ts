/**
 * Electron Preload Script
 * Exposes safe APIs to the renderer process
 */
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type {
  ElectronApi,
  ConnectionInput,
  ProfileInput,
  UserSettings,
  UpdateState,
  WindowsDeployMode,
  MaskingRuleInput,
  OpenObserveInput,
} from '@dbridge/common';

// Expose APIs to renderer
const api: ElectronApi = {
  // Connection management
  connections: {
    list: () => ipcRenderer.invoke('connections:list'),
    get: (id: string) => ipcRenderer.invoke('connections:get', id),
    create: (data: ConnectionInput) => ipcRenderer.invoke('connections:create', data),
    update: (id: string, data: Partial<ConnectionInput>) =>
      ipcRenderer.invoke('connections:update', id, data),
    delete: (id: string) => ipcRenderer.invoke('connections:delete', id),
    test: (id: string) => ipcRenderer.invoke('connections:test', id),
    getDatabaseTypes: () => ipcRenderer.invoke('connections:getDatabaseTypes'),
    getDatabaseTypeInfo: (type) => ipcRenderer.invoke('connections:getDatabaseTypeInfo', type),
  },

  // Profile management
  profiles: {
    list: () => ipcRenderer.invoke('profiles:list'),
    get: (id: string) => ipcRenderer.invoke('profiles:get', id),
    create: (data: ProfileInput) => ipcRenderer.invoke('profiles:create', data),
    update: (id: string, data: Partial<ProfileInput>) =>
      ipcRenderer.invoke('profiles:update', id, data),
    delete: (id: string) => ipcRenderer.invoke('profiles:delete', id),
  },

  // Configuration export
  export: {
    // Generate config for a single profile
    generate: (
      platform: 'kiro' | 'claude-code' | 'claude-desktop' | 'codex',
      profileId: string,
      windowsMode?: WindowsDeployMode,
    ) => ipcRenderer.invoke('export:generate', platform, profileId, windowsMode),
    // Generate config for all profiles
    generateAll: (
      platform: 'kiro' | 'claude-code' | 'claude-desktop' | 'codex',
      windowsMode?: WindowsDeployMode,
    ) => ipcRenderer.invoke('export:generateAll', platform, windowsMode),
    // Apply config to platform's config file (one-click install)
    applyToFile: (
      platform: 'kiro' | 'claude-code' | 'claude-desktop' | 'codex',
      profileId?: string,
      windowsMode?: WindowsDeployMode,
    ) => ipcRenderer.invoke('export:applyToFile', platform, profileId, windowsMode),
    // Get platform config path
    getPlatformPath: (
      platform: 'kiro' | 'claude-code' | 'claude-desktop' | 'codex',
      windowsMode?: WindowsDeployMode,
    ) => ipcRenderer.invoke('export:getPlatformPath', platform, windowsMode),
    // Get all platform paths
    getAllPlatformPaths: (windowsMode?: WindowsDeployMode) =>
      ipcRenderer.invoke('export:getAllPlatformPaths', windowsMode),
    // Check if platform config file exists
    checkConfigExists: (
      platform: 'kiro' | 'claude-code' | 'claude-desktop' | 'codex',
      windowsMode?: WindowsDeployMode,
    ) => ipcRenderer.invoke('export:checkConfigExists', platform, windowsMode),
    // Save to custom file
    saveToFile: (content: string, filePath: string) =>
      ipcRenderer.invoke('export:saveToFile', content, filePath),
    // Copy to clipboard
    copyToClipboard: (content: string) => ipcRenderer.invoke('export:copyToClipboard', content),
    // Windows deploy mode
    getWindowsDeployMode: () => ipcRenderer.invoke('export:getWindowsDeployMode'),
    setWindowsDeployMode: (mode: WindowsDeployMode) =>
      ipcRenderer.invoke('export:setWindowsDeployMode', mode),
    verifyConfig: (
      platform: 'kiro' | 'claude-code' | 'claude-desktop' | 'codex',
      profileId: string,
      windowsMode?: WindowsDeployMode,
    ) => ipcRenderer.invoke('export:verifyConfig', platform, profileId, windowsMode),
    // Legacy APIs
    kiro: (profileId: string) => ipcRenderer.invoke('export:kiro', profileId),
    claude: (profileId: string) => ipcRenderer.invoke('export:claude', profileId),
    codex: (profileId: string) => ipcRenderer.invoke('export:codex', profileId),
  },

  // Settings
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (settings: Partial<UserSettings>) => ipcRenderer.invoke('settings:set', settings),
    selectConfigDir: () => ipcRenderer.invoke('settings:selectConfigDir'),
    resetConfigDir: () => ipcRenderer.invoke('settings:resetConfigDir'),
    getDbSetting: (key: string) => ipcRenderer.invoke('settings:getDbSetting', key),
    setDbSetting: (key: string, value: string | null) =>
      ipcRenderer.invoke('settings:setDbSetting', key, value),
    getAllDbSettings: () => ipcRenderer.invoke('settings:getAllDbSettings'),
    getTheme: () => ipcRenderer.invoke('settings:getTheme'),
    isSetupWizardCompleted: () => ipcRenderer.invoke('settings:isSetupWizardCompleted'),
    markSetupWizardCompleted: () => ipcRenderer.invoke('settings:markSetupWizardCompleted'),
    isWindows: () => ipcRenderer.invoke('settings:isWindows'),
    getWslInfo: () => ipcRenderer.invoke('settings:getWslInfo'),
  },

  // MCP Server management
  mcp: {
    start: (profileId: string) => ipcRenderer.invoke('mcp:start', profileId),
    stop: () => ipcRenderer.invoke('mcp:stop'),
    status: () => ipcRenderer.invoke('mcp:status'),
    restart: () => ipcRenderer.invoke('mcp:restart'),
    onLog: (callback: (log: string) => void) => {
      const handler = (_event: IpcRendererEvent, log: string) => callback(log);
      ipcRenderer.on('mcp:log', handler);
      return () => ipcRenderer.removeListener('mcp:log', handler);
    },
  },

  // Dialogs
  dialog: {
    openFile: (options) => ipcRenderer.invoke('dialog:openFile', options),
    saveFile: (options) => ipcRenderer.invoke('dialog:saveFile', options),
    showMessage: (options) => ipcRenderer.invoke('dialog:showMessage', options),
  },

  // App utilities
  app: {
    getPaths: () => ipcRenderer.invoke('app:getPaths'),
    getVersion: () => ipcRenderer.invoke('app:getVersion'),
    update: {
      getState: () => ipcRenderer.invoke('update:getState'),
      checkForUpdates: () => ipcRenderer.invoke('update:checkForUpdates'),
      downloadAndInstall: () => ipcRenderer.invoke('update:downloadAndInstall'),
      quitAndInstall: () => ipcRenderer.invoke('update:quitAndInstall'),
      getCurrentVersion: () => ipcRenderer.invoke('update:getCurrentVersion'),
      getFrequency: () => ipcRenderer.invoke('update:getFrequency'),
      setFrequency: (freq: string) => ipcRenderer.invoke('update:setFrequency', freq),
      onStateChanged: (callback: (state: UpdateState) => void) => {
        const handler = (_event: IpcRendererEvent, state: UpdateState) => callback(state);
        ipcRenderer.on('update:state-changed', handler);
        return () => ipcRenderer.removeListener('update:state-changed', handler);
      },
    },
  },

  // Masking rules management
  maskingRules: {
    list: () => ipcRenderer.invoke('maskingRules:list'),
    get: (id: string) => ipcRenderer.invoke('maskingRules:get', id),
    create: (data: MaskingRuleInput) => ipcRenderer.invoke('maskingRules:create', data),
    update: (id: string, data: Partial<MaskingRuleInput>) =>
      ipcRenderer.invoke('maskingRules:update', id, data),
    delete: (id: string) => ipcRenderer.invoke('maskingRules:delete', id),
  },

  // OpenObserve log MCP
  openobserve: {
    list: () => ipcRenderer.invoke('openobserve:list'),
    get: (id: string) => ipcRenderer.invoke('openobserve:get', id),
    create: (data: OpenObserveInput) => ipcRenderer.invoke('openobserve:create', data),
    update: (id: string, data: Partial<OpenObserveInput>) =>
      ipcRenderer.invoke('openobserve:update', id, data),
    delete: (id: string) => ipcRenderer.invoke('openobserve:delete', id),
    test: (id: string) => ipcRenderer.invoke('openobserve:test', id),
    query: (id: string, sql: string, startTime?: string, endTime?: string) =>
      ipcRenderer.invoke('openobserve:query', id, sql, startTime, endTime),
    listStreams: (id: string) => ipcRenderer.invoke('openobserve:listStreams', id),
  },

  // Shell utilities
  shell: {
    openExternal: (url: string) => ipcRenderer.invoke('shell:openExternal', url),
    showItemInFolder: (path: string): Promise<void> =>
      ipcRenderer.invoke('shell:showItemInFolder', path),
  },
};

contextBridge.exposeInMainWorld('api', api);

// Type declaration for window.api
declare global {
  interface Window {
    api: ElectronApi;
  }
}
