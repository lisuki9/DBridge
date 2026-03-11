import fs from "node:fs";
import path from "node:path";
import os from "node:os";

import type { DatabaseType as CommonDatabaseType } from "@dbridge/common";

export type DatabaseType = CommonDatabaseType;

export type SslConfig = false | { ca?: string; rejectUnauthorized: boolean };

export type MysqlConnectionConfig = {
  type: "mysql" | "mariadb";
  host: string;
  port: number;
  user: string;
  password?: string;
  database?: string;
  ssl: SslConfig;
  poolSize: number;
  selectLimit?: number;
  maxResultRows: number;
  queryTimeoutMs: number;
};

export type PostgresConnectionConfig = {
  type: "postgresql";
  host: string;
  port: number;
  user: string;
  password?: string;
  database: string;
  ssl: SslConfig;
  poolSize: number;
  schema?: string;
  maxResultRows: number;
  queryTimeoutMs: number;
};

export type SqliteConnectionConfig = {
  type: "sqlite";
  filePath: string;
  maxResultRows: number;
  queryTimeoutMs: number;
};

export type MongoConnectionConfig = {
  type: "mongodb";
  host: string;
  port: number;
  user?: string;
  password?: string;
  database: string;
  ssl: false | { caPath?: string; rejectUnauthorized: boolean };
  authSource?: string;
  replicaSet?: string;
  maxResultRows: number;
  queryTimeoutMs: number;
};

import type { MaskingRule } from "./masking.js";

export type ConnectionConfig =
  | MysqlConnectionConfig
  | PostgresConnectionConfig
  | SqliteConnectionConfig
  | MongoConnectionConfig;

export type ServerConfig = {
  /**
   * Effective database type for the current MCP server instance.
   *
   * Note: `mariadb` is treated as `mysql` dialect-wise for the MCP server.
   */
  databaseType: "mysql" | "postgresql" | "sqlite" | "mongodb";
  connections: Record<string, ConnectionConfig>;
  defaultConnection: string;
  maskingRules: MaskingRule[];
  /**
   * Optional profile name from MCP_PROFILE env var.
   * When set, tool names are prefixed to avoid collisions when running
   * multiple MCP server instances (e.g. `mysql_prod_query` vs `mysql_query`).
   * The "default" profile uses no prefix for backward compatibility.
   */
  profileName?: string;
};

// Security: Allowed directories for sensitive file access
const ALLOWED_SECRET_DIRS = [
  path.join(os.homedir(), '.secrets'),
  path.join(os.homedir(), '.config'),
  path.join(os.homedir(), '.ssh'),
  '/etc/secrets',
  '/etc/ssl',
  '/etc/pki',
];

/**
 * Validate that a file path is within allowed directories to prevent path traversal attacks.
 * Expands ~ to home directory before validation.
 */
function validateSecretPath(filePath: string, fieldName: string): string {
  // Expand ~ to home directory
  let expandedPath = filePath;
  if (filePath.startsWith('~')) {
    expandedPath = path.join(os.homedir(), filePath.slice(1));
  }

  const resolvedPath = path.resolve(expandedPath);

  // Check if path is within allowed directories
  const isAllowed = ALLOWED_SECRET_DIRS.some(dir => {
    const resolvedDir = path.resolve(dir);
    return resolvedPath.startsWith(resolvedDir + path.sep) || resolvedPath === resolvedDir;
  });

  if (!isAllowed) {
    throw new Error(
      `Security error: ${fieldName} path "${filePath}" is not in allowed directories. ` +
      `Allowed: ${ALLOWED_SECRET_DIRS.join(', ')}`
    );
  }

  // Additional check: prevent directory traversal sequences
  if (filePath.includes('..')) {
    throw new Error(`Security error: ${fieldName} path cannot contain ".." sequences`);
  }

  return expandedPath;
}

/**
 * Safely read a secret file with path validation
 */
function readSecretFile(filePath: string, fieldName: string): string {
  const validatedPath = validateSecretPath(filePath, fieldName);
  return fs.readFileSync(validatedPath, "utf8").trim();
}

function env(name: string): string | undefined {
  const value = process.env[name];
  return value && value.trim() ? value : undefined;
}

function envNumber(name: string, fallback: number): number {
  const value = env(name);
  if (!value) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`Invalid ${name}: ${value}`);
  return n;
}

function envNumberAllowZero(name: string, fallback: number): number {
  const value = env(name);
  if (!value) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new Error(`Invalid ${name}: ${value}`);
  return n;
}

function envBool(name: string, fallback: boolean): boolean {
  const value = env(name);
  if (!value) return fallback;
  return ["1", "true", "yes", "y", "on"].includes(value.toLowerCase());
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "string") {
    const s = value.trim();
    return s ? s : undefined;
  }
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

function asBool(value: unknown): boolean | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "boolean") return value;
  const s = asString(value);
  if (!s) return undefined;
  return ["1", "true", "yes", "y", "on"].includes(s.toLowerCase());
}

function asPositiveInt(value: unknown): number | undefined {
  const s = asString(value);
  if (s === undefined) return undefined;
  const n = Number(s);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n <= 0) return undefined;
  return n;
}

function asNonNegativeInt(value: unknown): number | undefined {
  const s = asString(value);
  if (s === undefined) return undefined;
  const n = Number(s);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0) return undefined;
  return n;
}

type ConnectionInput = {
  host?: unknown;
  port?: unknown;
  user?: unknown;
  password?: unknown;
  passwordFile?: unknown;
  database?: unknown;
  ssl?: unknown;
  sslCaPath?: unknown;
  sslRejectUnauthorized?: unknown;
  poolSize?: unknown;
  selectLimit?: unknown;
  maxResultRows?: unknown;
  queryTimeoutMs?: unknown;
};

function normalizeConnectionInput(
  name: string,
  raw: ConnectionInput,
  defaults: ConnectionInput,
): MysqlConnectionConfig {
  const host = asString(raw.host ?? defaults.host) ?? "127.0.0.1";
  const port = asPositiveInt(raw.port ?? defaults.port) ?? 3306;

  const user = asString(raw.user ?? defaults.user);
  if (!user) throw new Error(`connections.${name}.user is required`);

  let password = asString(raw.password ?? defaults.password);
  const passwordFile = asString(raw.passwordFile ?? defaults.passwordFile);
  if (!password && passwordFile) {
    // Security: validate path before reading
    password = readSecretFile(passwordFile, `connections.${name}.passwordFile`);
  }
  const database = asString(raw.database ?? defaults.database);

  const sslRaw = raw.ssl ?? defaults.ssl;
  let sslEnabled = asBool(sslRaw);
  let sslRejectUnauthorized = asBool(raw.sslRejectUnauthorized ?? defaults.sslRejectUnauthorized);
  let sslCaPath = asString(raw.sslCaPath ?? defaults.sslCaPath);

  if (sslEnabled === undefined && isPlainObject(sslRaw)) {
    sslEnabled = asBool((sslRaw as any).enabled) ?? true;
    sslRejectUnauthorized = asBool((sslRaw as any).rejectUnauthorized);
    sslCaPath = asString((sslRaw as any).caPath) ?? sslCaPath;
  }

  const rejectUnauthorized = sslRejectUnauthorized ?? true;
  // Security: validate SSL CA path before reading
  const ca = sslCaPath ? readSecretFile(sslCaPath, `connections.${name}.sslCaPath`) : undefined;

  const poolSize = asPositiveInt(raw.poolSize ?? defaults.poolSize) ?? 4;
  const selectLimitValue = asNonNegativeInt(raw.selectLimit ?? defaults.selectLimit);
  const selectLimit = selectLimitValue && selectLimitValue > 0 ? selectLimitValue : undefined;
  const maxResultRows = asPositiveInt(raw.maxResultRows ?? defaults.maxResultRows) ?? 200;
  const queryTimeoutMs = asPositiveInt(raw.queryTimeoutMs ?? defaults.queryTimeoutMs) ?? 30_000;

  return {
    type: "mysql",
    host,
    port,
    user,
    password,
    database,
    ssl: (sslEnabled ?? false) ? { ca, rejectUnauthorized } : false,
    poolSize,
    selectLimit,
    maxResultRows,
    queryTimeoutMs,
  };
}

function loadLegacyConnectionFromEnv(): MysqlConnectionConfig {
  const host = env("MYSQL_HOST") ?? "127.0.0.1";
  const port = envNumber("MYSQL_PORT", 3306);
  const user = env("MYSQL_USER");
  if (!user) throw new Error("MYSQL_USER is required");

  let password = env("MYSQL_PASSWORD");
  const passwordFile = env("MYSQL_PASSWORD_FILE");
  if (!password && passwordFile) {
    // Security: validate path before reading
    password = readSecretFile(passwordFile, "MYSQL_PASSWORD_FILE");
  }
  const database = env("MYSQL_DATABASE");

  const sslEnabled = envBool("MYSQL_SSL", false);
  const rejectUnauthorized = envBool("MYSQL_SSL_REJECT_UNAUTHORIZED", true);
  const caPath = env("MYSQL_SSL_CA_PATH");
  // Security: validate SSL CA path before reading
  const ca = caPath ? readSecretFile(caPath, "MYSQL_SSL_CA_PATH") : undefined;

  const poolSize = envNumber("MYSQL_POOL_SIZE", 4);
  const selectLimitRaw = env("MYSQL_SELECT_LIMIT");
  const selectLimitValue = selectLimitRaw ? envNumberAllowZero("MYSQL_SELECT_LIMIT", 0) : undefined;
  const selectLimit = selectLimitValue && selectLimitValue > 0 ? selectLimitValue : undefined;

  const maxResultRows = envNumber("MYSQL_MAX_RESULT_ROWS", 200);
  const queryTimeoutMs = envNumber("MYSQL_QUERY_TIMEOUT_MS", 30_000);

  return {
    type: "mysql",
    host,
    port,
    user,
    password,
    database,
    ssl: sslEnabled ? { ca, rejectUnauthorized } : false,
    poolSize,
    selectLimit,
    maxResultRows,
    queryTimeoutMs,
  };
}

function parseConnectionsJson(rawJson: string): {
  defaultConnection?: string;
  defaults: ConnectionInput;
  connections: Record<string, ConnectionInput>;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err: any) {
    throw new Error(`Invalid JSON in MYSQL_CONNECTIONS / MYSQL_CONNECTIONS_FILE: ${err?.message ?? err}`);
  }

  if (Array.isArray(parsed)) {
    const connections: Record<string, ConnectionInput> = {};
    for (const item of parsed) {
      if (!isPlainObject(item)) throw new Error("MYSQL_CONNECTIONS array items must be objects");
      const name = asString((item as any).name);
      if (!name) throw new Error("MYSQL_CONNECTIONS array items must include a non-empty name");
      const { name: _ignore, ...rest } = item as any;
      connections[name] = rest;
    }
    return { defaults: {}, connections };
  }

  if (!isPlainObject(parsed)) {
    throw new Error("MYSQL_CONNECTIONS must be a JSON object (or an array of {name,...})");
  }

  if (isPlainObject((parsed as any).connections)) {
    const defaultConnection = asString((parsed as any).defaultConnection);
    const defaults = isPlainObject((parsed as any).defaults) ? ((parsed as any).defaults as any) : {};
    const connections = (parsed as any).connections as Record<string, ConnectionInput>;
    return { defaultConnection, defaults, connections };
  }

  return { defaults: {}, connections: parsed as Record<string, ConnectionInput> };
}

/**
 * Load configuration from SQLite database using sql.js (pure JavaScript)
 */
async function loadFromSqlite(dbPath: string, profileName: string, masterKeyFile: string): Promise<ServerConfig> {
  // Dynamic import sql.js (pure JavaScript SQLite)
  const initSqlJs = (await import('sql.js')).default;
  const crypto = await import('node:crypto');

  // Load master key
  if (!fs.existsSync(masterKeyFile)) {
    throw new Error(`Master key file not found: ${masterKeyFile}`);
  }
  const masterKey = fs.readFileSync(masterKeyFile, 'utf8').trim();

  // Decrypt function - supports both new format (random salt) and legacy format (fixed salt)
  const ALGORITHM = 'aes-256-gcm';
  const LEGACY_SALT = 'mcp-mysql-ro-salt-v1';

  function decrypt(encrypted: string): string {
    const parts = encrypted.split(':');

    // New format: salt:iv:authTag:ciphertext (4 parts with random salt)
    if (parts.length === 4) {
      const [saltHex, ivHex, authTagHex, ciphertext] = parts;
      const salt = Buffer.from(saltHex, 'hex');
      const key = crypto.scryptSync(masterKey, salt, 32);
      const iv = Buffer.from(ivHex, 'hex');
      const authTag = Buffer.from(authTagHex, 'hex');
      const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
      decipher.setAuthTag(authTag);
      let decrypted = decipher.update(ciphertext, 'hex', 'utf8');
      decrypted += decipher.final('utf8');
      return decrypted;
    }

    // Legacy format: iv:authTag:ciphertext (3 parts with fixed salt)
    if (parts.length === 3) {
      const [ivHex, authTagHex, ciphertext] = parts;
      const key = crypto.scryptSync(masterKey, LEGACY_SALT, 32);
      const iv = Buffer.from(ivHex, 'hex');
      const authTag = Buffer.from(authTagHex, 'hex');
      const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
      decipher.setAuthTag(authTag);
      let decrypted = decipher.update(ciphertext, 'hex', 'utf8');
      decrypted += decipher.final('utf8');
      return decrypted;
    }

    throw new Error('Invalid encrypted format');
  }

  // Initialize sql.js and open database
  const SQL = await initSqlJs();
  const dbBuffer = fs.readFileSync(dbPath);
  const db = new SQL.Database(dbBuffer);

  // Get profile using prepared statement
  const profileStmt = db.prepare('SELECT * FROM profiles WHERE name = ?');
  profileStmt.bind([profileName]);

  let profile: Record<string, any> | null = null;
  if (profileStmt.step()) {
    profile = profileStmt.getAsObject() as Record<string, any>;
  }
  profileStmt.free();

  if (!profile) {
    db.close();
    throw new Error(`Profile not found: ${profileName}`);
  }

  // Get connections for profile using prepared statement
  const connStmt = db.prepare(`
    SELECT c.* FROM connections c
    JOIN profile_connections pc ON c.id = pc.connection_id
    WHERE pc.profile_id = ?
    ORDER BY pc.display_order
  `);
  connStmt.bind([profile.id]);

  const rows: Record<string, any>[] = [];
  while (connStmt.step()) {
    rows.push(connStmt.getAsObject() as Record<string, any>);
  }
  connStmt.free();

  if (rows.length === 0) {
    db.close();
    throw new Error(`No connections found for profile: ${profileName}`);
  }

  const normalizeDbType = (raw: unknown): DatabaseType => {
    const t = typeof raw === "string" ? raw.trim() : "";
    if (t === "mariadb") return "mariadb";
    if (t === "postgresql") return "postgresql";
    if (t === "sqlite") return "sqlite";
    if (t === "mongodb") return "mongodb";
    return "mysql";
  };

  const dialectFromType = (t: DatabaseType): ServerConfig["databaseType"] =>
    t === "mariadb" ? "mysql" : t;

  const effectiveDialect = dialectFromType(normalizeDbType(rows[0]?.type));

  // Profiles are single-dialect: don't allow mixing (e.g. mysql + postgresql).
  for (const row of rows) {
    const dialect = dialectFromType(normalizeDbType(row.type));
    if (dialect !== effectiveDialect) {
      const types = Array.from(
        new Set(rows.map((r) => dialectFromType(normalizeDbType(r.type)))),
      )
        .sort()
        .join(", ");
      throw new Error(`Profile "${profileName}" cannot mix database types. Got: ${types}`);
    }
  }

  const connections: Record<string, ConnectionConfig> = {};

  for (const row of rows) {
    const password = row.password_encrypted ? decrypt(row.password_encrypted) : undefined;
    const sslEnabled = row.ssl_enabled === 1;
    const sslCaPath = typeof row.ssl_ca_path === "string" ? row.ssl_ca_path : undefined;
    const ca = sslCaPath && fs.existsSync(sslCaPath) ? fs.readFileSync(sslCaPath, "utf8") : undefined;
    const rejectUnauthorized = row.ssl_reject_unauthorized !== 0;

    const name = typeof row.name === "string" ? row.name : "";
    if (!name) throw new Error(`Invalid connection name in profile: ${profileName}`);

    const poolSize = typeof row.pool_size === "number" && row.pool_size > 0 ? row.pool_size : 4;
    const maxResultRows = typeof row.max_result_rows === "number" && row.max_result_rows > 0 ? row.max_result_rows : 200;
    const queryTimeoutMs =
      typeof row.query_timeout_ms === "number" && row.query_timeout_ms > 0 ? row.query_timeout_ms : 30_000;

    if (effectiveDialect === "mysql") {
      const rawType = normalizeDbType(row.type);
      const host = typeof row.host === "string" && row.host.trim() ? row.host : "127.0.0.1";
      const port = typeof row.port === "number" && row.port > 0 ? row.port : 3306;
      const user = typeof row.username === "string" && row.username.trim() ? row.username : "";
      if (!user) throw new Error(`connections.${name}.username is required`);

      const selectLimit =
        typeof row.select_limit === "number" && row.select_limit > 0 ? row.select_limit : undefined;

      connections[name] = {
        type: rawType === "mariadb" ? "mariadb" : "mysql",
        host,
        port,
        user,
        password,
        database: typeof row.database_name === "string" && row.database_name.trim() ? row.database_name : undefined,
        ssl: sslEnabled ? { ca, rejectUnauthorized } : false,
        poolSize,
        selectLimit,
        maxResultRows,
        queryTimeoutMs,
      };
      continue;
    }

    if (effectiveDialect === "postgresql") {
      const host = typeof row.host === "string" && row.host.trim() ? row.host : "localhost";
      const port = typeof row.port === "number" && row.port > 0 ? row.port : 5432;
      const user = typeof row.username === "string" && row.username.trim() ? row.username : "";
      if (!user) throw new Error(`connections.${name}.username is required`);
      const database =
        typeof row.database_name === "string" && row.database_name.trim() ? row.database_name : "postgres";

      connections[name] = {
        type: "postgresql",
        host,
        port,
        user,
        password,
        database,
        ssl: sslEnabled ? { ca, rejectUnauthorized } : false,
        poolSize,
        schema: typeof row.schema_name === "string" && row.schema_name.trim() ? row.schema_name : undefined,
        maxResultRows,
        queryTimeoutMs,
      };
      continue;
    }

    if (effectiveDialect === "sqlite") {
      const filePath = typeof row.file_path === "string" ? row.file_path.trim() : "";
      if (!filePath) {
        throw new Error(`connections.${name}.filePath is required for SQLite connections`);
      }
      connections[name] = {
        type: "sqlite",
        filePath,
        maxResultRows,
        queryTimeoutMs,
      };
      continue;
    }

    // mongodb
    const host = typeof row.host === "string" && row.host.trim() ? row.host : "localhost";
    const port = typeof row.port === "number" && row.port > 0 ? row.port : 27017;
    const database =
      typeof row.database_name === "string" && row.database_name.trim() ? row.database_name : "admin";

    connections[name] = {
      type: "mongodb",
      host,
      port,
      user: typeof row.username === "string" && row.username.trim() ? row.username : undefined,
      password,
      database,
      ssl: sslEnabled ? { caPath: sslCaPath, rejectUnauthorized } : false,
      authSource: typeof row.auth_source === "string" && row.auth_source.trim() ? row.auth_source : undefined,
      replicaSet: typeof row.replica_set === "string" && row.replica_set.trim() ? row.replica_set : undefined,
      maxResultRows,
      queryTimeoutMs,
    };
  }

  // Find default connection
  let defaultConnection: string;
  if (profile.default_connection_id) {
    const defaultConn = rows.find((r) => r.id === profile.default_connection_id);
    defaultConnection = defaultConn ? defaultConn.name : rows[0].name;
  } else {
    defaultConnection = rows[0].name;
  }

  // Load masking rules
  const maskingRules: MaskingRule[] = [];
  try {
    // Check if masking_rules table exists
    const tableCheck = db.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='masking_rules'"
    );
    const hasTable = tableCheck.step();
    tableCheck.free();

    if (hasTable) {
      const mrStmt = db.prepare('SELECT * FROM masking_rules WHERE enabled = 1 ORDER BY priority ASC');
      while (mrStmt.step()) {
        const mr = mrStmt.getAsObject() as Record<string, any>;
        maskingRules.push({
          id: mr.id,
          name: mr.name,
          enabled: mr.enabled === 1,
          matchMode: mr.match_mode || 'column',
          columnPattern: mr.column_pattern ?? null,
          tablePattern: mr.table_pattern ?? null,
          valuePattern: mr.value_pattern ?? null,
          maskType: mr.mask_type || 'replace',
          maskTemplate: mr.mask_template ?? null,
          replaceWith: mr.replace_with ?? null,
          preset: mr.preset ?? null,
          priority: mr.priority ?? 100,
        });
      }
      mrStmt.free();
    }
  } catch {
    // masking_rules table may not exist in older databases — ignore
  }

  db.close();

  return { databaseType: effectiveDialect, connections, defaultConnection, maskingRules, profileName };
}

export async function loadServerConfig(): Promise<ServerConfig> {
  // Check for SQLite configuration first
  const configDb = env("MCP_CONFIG_DB");
  const profileName = env("MCP_PROFILE");
  const masterKeyFile = env("MCP_MASTER_KEY_FILE");

  if (configDb && profileName && masterKeyFile) {
    return await loadFromSqlite(configDb, profileName, masterKeyFile);
  }

  // Fall back to JSON/env configuration
  const connectionsFile = env("MYSQL_CONNECTIONS_FILE");
  const connectionsJson = env("MYSQL_CONNECTIONS");

  if (!connectionsFile && !connectionsJson) {
    return { databaseType: "mysql", connections: { default: loadLegacyConnectionFromEnv() }, defaultConnection: "default", maskingRules: [] };
  }

  const rawJson =
    connectionsFile !== undefined ? fs.readFileSync(connectionsFile, "utf8") : (connectionsJson as string);

  const parsed = parseConnectionsJson(rawJson);

  const envDefaultConnection = env("MYSQL_DEFAULT_CONNECTION");
  const defaultConnection = envDefaultConnection ?? parsed.defaultConnection;

  const connections: Record<string, MysqlConnectionConfig> = {};
  const defaults = parsed.defaults ?? {};
  for (const [name, rawConn] of Object.entries(parsed.connections ?? {})) {
    if (!isPlainObject(rawConn)) throw new Error(`connections.${name} must be an object`);
    connections[name] = normalizeConnectionInput(name, rawConn, defaults);
  }

  const names = Object.keys(connections);
  if (!names.length) throw new Error("No MySQL connections configured");

  const effectiveDefault = defaultConnection ?? names[0];
  if (!connections[effectiveDefault]) {
    throw new Error(
      `Unknown MYSQL_DEFAULT_CONNECTION: ${effectiveDefault}. Available connections: ${names.join(", ")}`,
    );
  }

  return { databaseType: "mysql", connections, defaultConnection: effectiveDefault, maskingRules: [] };
}
