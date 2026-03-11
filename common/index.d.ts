export type DatabaseType = 'mysql' | 'mariadb' | 'postgresql' | 'sqlite' | 'mongodb';

export interface DatabaseTypeInfo {
  id: DatabaseType;
  name: string;
  description: string;
  defaultPort: number;
  icon: string;
  npmPackage: string;
  supportsSSL: boolean;
  supportsDatabase: boolean;
  supportsSchema: boolean;
  placeholderHost: string;
}

export type ApiSuccess<T> = T extends void ? { success: true } : { success: true; data: T };
export type ApiFailure = { success: false; error: string };
export type ApiResult<T = void> = ApiSuccess<T> | ApiFailure;

export interface UpdateInfo {
  version: string;
  releaseDate: string;
  releaseNotes?: string;
  downloadUrl?: string;
}

export type UpdateStatus = 'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'error';

export interface UpdateState {
  status: UpdateStatus;
  currentVersion: string;
  availableVersion?: string;
  downloadProgress?: number;
  error?: string;
}

export interface ConnectionInput {
  name: string;
  type?: DatabaseType;
  host?: string;
  port?: number;
  username?: string;
  password?: string;
  database?: string;
  // SSL options
  sslEnabled?: boolean;
  sslCaPath?: string;
  sslRejectUnauthorized?: boolean;
  // PostgreSQL specific
  schema?: string;
  // SQLite specific
  filePath?: string;
  // MongoDB specific
  authSource?: string;
  replicaSet?: string;
  // MCP options
  poolSize?: number;
  selectLimit?: number;
  maxResultRows?: number;
  queryTimeoutMs?: number;
}

export interface ConnectionPublic {
  id: string;
  name: string;
  type: DatabaseType;
  host?: string;
  port?: number;
  username?: string;
  database?: string;
  sslEnabled: boolean;
  sslCaPath?: string;
  sslRejectUnauthorized: boolean;
  schema?: string;
  filePath?: string;
  authSource?: string;
  replicaSet?: string;
  poolSize: number;
  selectLimit: number;
  maxResultRows: number;
  queryTimeoutMs: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProfileInput {
  name: string;
  description?: string;
  defaultConnectionId?: string;
  connectionIds?: string[];
}

export interface ProfilePublic {
  id: string;
  name: string;
  description: string | null;
  defaultConnectionId: string | null;
  createdAt: string;
  updatedAt: string;
  connections?: ConnectionPublic[];
}

export interface UserSettings {
  configDir: string | null;
  theme: 'light' | 'dark' | 'system';
  language: 'zh-CN' | 'en-US';
  autoStart: boolean;
  windowsDeployMode: WindowsDeployMode;
}

export interface ConfigPaths {
  baseDir: string;
  database: string;
  masterKey: string;
  logs: string;
  exports: string;
}

// Masking rule types
export type MaskingPreset =
  | 'phone'
  | 'email'
  | 'id_card'
  | 'bank_card'
  | 'name'
  | 'address'
  | 'custom';
export type MaskingMatchMode = 'column' | 'pattern' | 'column_and_table';
export type MaskingType = 'partial' | 'replace';

export interface MaskingRuleInput {
  name: string;
  enabled?: boolean;
  matchMode: MaskingMatchMode;
  columnPattern?: string;
  tablePattern?: string;
  valuePattern?: string;
  maskType: MaskingType;
  maskTemplate?: string;
  replaceWith?: string;
  preset?: MaskingPreset;
  priority?: number;
}

export interface MaskingRulePublic {
  id: string;
  name: string;
  enabled: boolean;
  matchMode: MaskingMatchMode;
  columnPattern: string | null;
  tablePattern: string | null;
  valuePattern: string | null;
  maskType: MaskingType;
  maskTemplate: string | null;
  replaceWith: string | null;
  preset: MaskingPreset | null;
  priority: number;
  createdAt: string;
  updatedAt: string;
}

export type Platform = 'kiro' | 'claude-code' | 'claude-desktop' | 'codex';

/**
 * On Windows, AI CLI tools (Kiro, Claude Code, Codex) run inside WSL.
 * - 'wsl'    : MCP server runs in WSL; command = "node" (WSL node), paths are /mnt/c/...
 * - 'native' : MCP server runs natively on Windows; command = full Windows node.exe path
 */
export type WindowsDeployMode = 'wsl' | 'native';

export interface McpStatus {
  running: boolean;
  pid: number | null;
  profileId: string | null;
}

export type VerifyCheckStatus = 'pending' | 'running' | 'pass' | 'fail' | 'skip';

export interface VerifyCheckItem {
  id: string;
  label: string;
  status: VerifyCheckStatus;
  detail?: string;
}

export interface VerifyResult {
  success: boolean;
  checks: VerifyCheckItem[];
}

// OpenObserve log MCP types
export interface OpenObserveInput {
  name: string;
  endpoint: string;
  organization?: string;
  username: string;
  password?: string;
  defaultStream?: string;
  maxRows?: number;
  timeoutMs?: number;
}

export interface OpenObservePublic {
  id: string;
  name: string;
  endpoint: string;
  organization: string;
  username: string;
  defaultStream: string | null;
  maxRows: number;
  timeoutMs: number;
  createdAt: string;
  updatedAt: string;
}

export interface OpenObserveQueryResult {
  columns: string[];
  rows: Record<string, unknown>[];
  totalRows: number;
  truncated: boolean;
  executionTimeMs: number;
}

export interface OpenDialogResult {
  canceled: boolean;
  filePaths: string[];
}

export interface SaveDialogResult {
  canceled: boolean;
  filePath?: string;
}

export interface MessageBoxResult {
  response: number;
  checkboxChecked: boolean;
}

export interface ElectronApi {
  connections: {
    list: () => Promise<ApiResult<ConnectionPublic[]>>;
    get: (id: string) => Promise<ApiResult<ConnectionPublic>>;
    create: (data: ConnectionInput) => Promise<ApiResult<{ id: string }>>;
    update: (id: string, data: Partial<ConnectionInput>) => Promise<ApiResult<void>>;
    delete: (id: string) => Promise<ApiResult<void>>;
    test: (id: string) => Promise<ApiResult<{ message: string; version?: string }>>;
    getDatabaseTypes: () => Promise<ApiResult<DatabaseTypeInfo[]>>;
    getDatabaseTypeInfo: (type: DatabaseType) => Promise<ApiResult<DatabaseTypeInfo>>;
  };

  profiles: {
    list: () => Promise<ApiResult<ProfilePublic[]>>;
    get: (id: string) => Promise<ApiResult<ProfilePublic>>;
    create: (data: ProfileInput) => Promise<ApiResult<{ id: string }>>;
    update: (id: string, data: Partial<ProfileInput>) => Promise<ApiResult<void>>;
    delete: (id: string) => Promise<ApiResult<void>>;
  };

  export: {
    generate: (
      platform: Platform,
      profileId: string,
      windowsMode?: WindowsDeployMode,
    ) => Promise<ApiResult<{ content: string; path: string }>>;
    generateAll: (
      platform: Platform,
      windowsMode?: WindowsDeployMode,
    ) => Promise<ApiResult<{ content: string; path: string }>>;
    applyToFile: (
      platform: Platform,
      profileId?: string,
      windowsMode?: WindowsDeployMode,
    ) => Promise<ApiResult<{ path: string; message: string }>>;
    getPlatformPath: (
      platform: Platform,
      windowsMode?: WindowsDeployMode,
    ) => Promise<ApiResult<string>>;
    getAllPlatformPaths: (
      windowsMode?: WindowsDeployMode,
    ) => Promise<ApiResult<Record<string, string>>>;
    checkConfigExists: (
      platform: Platform,
      windowsMode?: WindowsDeployMode,
    ) => Promise<ApiResult<{ exists: boolean; path: string }>>;
    saveToFile: (content: string, filePath: string) => Promise<ApiResult<void>>;
    copyToClipboard: (content: string) => Promise<ApiResult<void>>;
    getWindowsDeployMode: () => Promise<ApiResult<WindowsDeployMode>>;
    setWindowsDeployMode: (mode: WindowsDeployMode) => Promise<ApiResult<void>>;
    verifyConfig: (
      platform: Platform,
      profileId: string,
      windowsMode?: WindowsDeployMode,
    ) => Promise<ApiResult<VerifyResult>>;
    // Legacy APIs
    kiro: (profileId: string) => Promise<ApiResult<unknown>>;
    claude: (profileId: string) => Promise<ApiResult<unknown>>;
    codex: (profileId: string) => Promise<ApiResult<unknown>>;
  };

  settings: {
    get: () => Promise<ApiResult<UserSettings>>;
    set: (settings: Partial<UserSettings>) => Promise<ApiResult<void>>;
    selectConfigDir: () => Promise<ApiResult<string>>;
    resetConfigDir: () => Promise<ApiResult<string>>;
    getDbSetting: (key: string) => Promise<ApiResult<string | null>>;
    setDbSetting: (key: string, value: string | null) => Promise<ApiResult<void>>;
    getAllDbSettings: () => Promise<ApiResult<Record<string, string | null>>>;
    getTheme: () => Promise<ApiResult<{ source: string; shouldUseDarkColors: boolean }>>;
    isSetupWizardCompleted: () => Promise<ApiResult<boolean>>;
    markSetupWizardCompleted: () => Promise<ApiResult<void>>;
    isWindows: () => Promise<ApiResult<boolean>>;
    getWslInfo: () => Promise<ApiResult<{ distro: string; username: string }>>;
  };

  mcp: {
    start: (profileId: string) => Promise<ApiResult<{ pid: number }>>;
    stop: () => Promise<ApiResult<void>>;
    status: () => Promise<ApiResult<McpStatus>>;
    restart: () => Promise<ApiResult<{ pid: number }>>;
    onLog: (callback: (log: string) => void) => () => void;
  };

  dialog: {
    openFile: (options: unknown) => Promise<OpenDialogResult>;
    saveFile: (options: unknown) => Promise<SaveDialogResult>;
    showMessage: (options: unknown) => Promise<MessageBoxResult>;
  };

  app: {
    getPaths: () => Promise<ConfigPaths>;
    getVersion: () => Promise<string>;
    update: {
      getState: () => Promise<ApiResult<UpdateState>>;
      checkForUpdates: () => Promise<ApiResult<UpdateState>>;
      downloadAndInstall: () => Promise<ApiResult<UpdateState>>;
      quitAndInstall: () => Promise<ApiResult<void>>;
      getCurrentVersion: () => Promise<ApiResult<string>>;
      getFrequency: () => Promise<ApiResult<string>>;
      setFrequency: (freq: string) => Promise<ApiResult<void>>;
      onStateChanged: (callback: (state: UpdateState) => void) => () => void;
    };
  };

  maskingRules: {
    list: () => Promise<ApiResult<MaskingRulePublic[]>>;
    get: (id: string) => Promise<ApiResult<MaskingRulePublic>>;
    create: (data: MaskingRuleInput) => Promise<ApiResult<{ id: string }>>;
    update: (id: string, data: Partial<MaskingRuleInput>) => Promise<ApiResult<void>>;
    delete: (id: string) => Promise<ApiResult<void>>;
  };

  openobserve: {
    list: () => Promise<ApiResult<OpenObservePublic[]>>;
    get: (id: string) => Promise<ApiResult<OpenObservePublic>>;
    create: (data: OpenObserveInput) => Promise<ApiResult<{ id: string }>>;
    update: (id: string, data: Partial<OpenObserveInput>) => Promise<ApiResult<void>>;
    delete: (id: string) => Promise<ApiResult<void>>;
    test: (id: string) => Promise<ApiResult<{ message: string }>>;
    query: (
      id: string,
      sql: string,
      startTime?: string,
      endTime?: string,
    ) => Promise<ApiResult<OpenObserveQueryResult>>;
    listStreams: (id: string) => Promise<ApiResult<string[]>>;
  };

  shell: {
    openExternal: (url: string) => Promise<ApiResult<void>>;
    showItemInFolder: (path: string) => Promise<void>;
  };
}
