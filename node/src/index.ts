import { createPool, type Pool, type PoolConnection, type PoolOptions, type FieldPacket } from "mysql2/promise";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { assertReadOnlySql, firstKeyword } from "./sql/index.js";
import { compileMaskingRules, applyMasking, applyMaskingToDocuments } from "./masking.js";
import {
  loadServerConfig,
  type ConnectionConfig,
  type MongoConnectionConfig,
  type MysqlConnectionConfig,
  type PostgresConnectionConfig,
  type ServerConfig,
  type SqliteConnectionConfig,
} from "./config.js";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const pkg = (() => {
  // In the workspace build, compiled JS lives in `dist/` so `../package.json` works.
  // In the Electron packaged bundle, `index.js` is placed next to a generated
  // `package.json`, so we also try `./package.json`.
  try {
    return require("../package.json") as { version?: string };
  } catch {
    try {
      return require("./package.json") as { version?: string };
    } catch {
      return {} as { version?: string };
    }
  }
})();

// ============================================================================
// Type Definitions
// ============================================================================

type SqlDialect = Exclude<ServerConfig["databaseType"], "mongodb">;

/** Mapped field info for API response */
interface FieldInfo {
  name: string;
  columnType?: number;
  table?: string;
  orgName?: string;
  orgTable?: string;
}

/** Tool arguments interface */
interface ToolArgs {
  // Common
  connection?: string;

  // SQL tools
  schema?: string;
  table?: string;
  sql?: string;
  limit?: number;
  offset?: number;

  // Mongo tools
  database?: string;
  collection?: string;
  filter?: unknown;
  projection?: unknown;
  sort?: unknown;
  pipeline?: unknown;
}

// ============================================================================
// Response Helpers
// ============================================================================

function textResult(data: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: typeof data === "string" ? data : JSON.stringify(data, null, 2),
      },
    ],
  };
}

function mapMysqlFields(fields: FieldPacket[] | undefined): FieldInfo[] {
  if (!Array.isArray(fields) || fields.length === 0) return [];
  return fields.map((f) => {
    const field = f as unknown as Record<string, unknown>;
    return {
      name: f.name,
      columnType: field.columnType as number | undefined,
      table: field.table as string | undefined,
      orgName: field.orgName as string | undefined,
      orgTable: field.orgTable as string | undefined,
    };
  });
}

function mapPgFields(fields: Array<{ name: string; dataTypeID?: number; tableID?: number }> | undefined): FieldInfo[] {
  if (!Array.isArray(fields) || fields.length === 0) return [];
  return fields.map((f) => ({
    name: f.name,
    columnType: typeof f.dataTypeID === "number" ? f.dataTypeID : undefined,
    table: typeof f.tableID === "number" ? String(f.tableID) : undefined,
  }));
}

function mapObjectKeysAsFields(rows: unknown[]): FieldInfo[] {
  const first = rows && rows.length > 0 ? rows[0] : undefined;
  if (!first || typeof first !== "object" || Array.isArray(first)) return [];
  return Object.keys(first as Record<string, unknown>).map((name) => ({ name }));
}

// ============================================================================
// Configuration
// ============================================================================

const serverCfg = await loadServerConfig();
const serverType = serverCfg.databaseType;
const compiledMaskingRules = compileMaskingRules(serverCfg.maskingRules);

// ============================================================================
// Tool Name Prefix (for multi-instance support)
// ============================================================================
// When MCP_PROFILE is set to something other than "default", prefix tool names
// to avoid collisions when running multiple MCP server instances (e.g. dev + prod).
const toolPrefix = (() => {
  const p = serverCfg.profileName;
  if (!p || p === "default") return "";
  return `${p}_`;
})();

/** Prefix a base tool name, e.g. "mysql_query" → "mysql_prod_query" when profile is "prod". */
function prefixToolName(base: string): string {
  if (!toolPrefix) return base;
  // Insert profile after the first segment: mysql_query → mysql_prod_query
  const idx = base.indexOf("_");
  if (idx === -1) return `${toolPrefix}${base}`;
  return `${base.slice(0, idx)}_${toolPrefix}${base.slice(idx + 1)}`;
}

/** Strip the profile prefix from an incoming tool name to get the canonical name. */
function stripToolPrefix(name: string): string {
  if (!toolPrefix) return name;
  // mysql_prod_query → mysql_query
  const idx = name.indexOf("_");
  if (idx === -1) return name;
  const rest = name.slice(idx + 1);
  if (rest.startsWith(toolPrefix)) {
    return `${name.slice(0, idx)}_${rest.slice(toolPrefix.length)}`;
  }
  return name;
}

function isSqlServer(type: ServerConfig["databaseType"]): type is SqlDialect {
  return type !== "mongodb";
}

function resolveConnectionName(raw: unknown): string {
  const name = typeof raw === "string" ? raw.trim() : "";
  return name || serverCfg.defaultConnection;
}

function getConnectionCfg(connection: string): ConnectionConfig {
  const cfg = serverCfg.connections[connection];
  if (!cfg) {
    const names = Object.keys(serverCfg.connections).sort();
    throw new Error(`Unknown connection: ${connection}. Available connections: ${names.join(", ")}`);
  }
  return cfg;
}

function getMysqlCfg(connection: string): MysqlConnectionConfig {
  const cfg = getConnectionCfg(connection);
  if (cfg.type !== "mysql" && cfg.type !== "mariadb") {
    throw new Error(`Connection "${connection}" is not a MySQL/MariaDB connection`);
  }
  return cfg;
}

function getPgCfg(connection: string): PostgresConnectionConfig {
  const cfg = getConnectionCfg(connection);
  if (cfg.type !== "postgresql") {
    throw new Error(`Connection "${connection}" is not a PostgreSQL connection`);
  }
  return cfg;
}

function getSqliteCfg(connection: string): SqliteConnectionConfig {
  const cfg = getConnectionCfg(connection);
  if (cfg.type !== "sqlite") {
    throw new Error(`Connection "${connection}" is not a SQLite connection`);
  }
  return cfg;
}

function getMongoCfg(connection: string): MongoConnectionConfig {
  const cfg = getConnectionCfg(connection);
  if (cfg.type !== "mongodb") {
    throw new Error(`Connection "${connection}" is not a MongoDB connection`);
  }
  return cfg;
}

// ============================================================================
// MySQL Implementation (mysql2)
// ============================================================================

interface MysqlPoolEntry {
  pool: Pool;
  lastUsed: number;
  healthy: boolean;
}

const mysqlPools = new Map<string, MysqlPoolEntry>();
let mysqlCleanupTimer: NodeJS.Timeout | null = null;

const POOL_CLEANUP_INTERVAL = 5 * 60 * 1000;
const POOL_IDLE_TIMEOUT = 10 * 60 * 1000;

function ensureMysqlCleanupTimer(): void {
  if (mysqlCleanupTimer) return;
  mysqlCleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [name, entry] of mysqlPools.entries()) {
      if (now - entry.lastUsed > POOL_IDLE_TIMEOUT) {
        entry.pool.end().catch((err) => {
          console.error(`[mcp-db] Failed to close mysql pool "${name}":`, err?.message || err);
        });
        mysqlPools.delete(name);
      }
    }
  }, POOL_CLEANUP_INTERVAL);
  mysqlCleanupTimer.unref();
}

function getMysqlPool(connection: string): Pool {
  const existing = mysqlPools.get(connection);
  if (existing) {
    existing.lastUsed = Date.now();
    return existing.pool;
  }

  const cfg = getMysqlCfg(connection);
  ensureMysqlCleanupTimer();

  const poolOptions: PoolOptions = {
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: cfg.database,
    ssl: cfg.ssl || undefined,
    connectionLimit: cfg.poolSize,
    multipleStatements: false,
    waitForConnections: true,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
  };

  const pool = createPool(poolOptions);
  mysqlPools.set(connection, { pool, lastUsed: Date.now(), healthy: true });
  return pool;
}

async function hardenMysqlConnection(conn: PoolConnection, cfg: MysqlConnectionConfig) {
  try {
    if (cfg.selectLimit && cfg.selectLimit > 0) {
      await conn.query("SET SESSION sql_select_limit = ?", [cfg.selectLimit]);
    }
    await conn.query("SET SESSION TRANSACTION READ ONLY");
  } catch {
    // Ignore hardening errors; the RO user perms still enforce safety.
  }
}

async function withMysqlConnection<T>(
  connection: string,
  fn: (conn: PoolConnection, cfg: MysqlConnectionConfig) => Promise<T>,
): Promise<T> {
  const cfg = getMysqlCfg(connection);
  const pool = getMysqlPool(connection);
  const conn = await pool.getConnection();
  try {
    await hardenMysqlConnection(conn, cfg);
    return await fn(conn, cfg);
  } finally {
    conn.release();
  }
}

// ============================================================================
// PostgreSQL Implementation (pg)
// ============================================================================

type PgPool = { query: (q: any, values?: any[]) => Promise<any>; end: () => Promise<void> };

interface PgPoolEntry {
  pool: PgPool;
  lastUsed: number;
}

const pgPools = new Map<string, PgPoolEntry>();
let pgCleanupTimer: NodeJS.Timeout | null = null;

function ensurePgCleanupTimer(): void {
  if (pgCleanupTimer) return;
  pgCleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [name, entry] of pgPools.entries()) {
      if (now - entry.lastUsed > POOL_IDLE_TIMEOUT) {
        entry.pool.end().catch((err: any) => {
          console.error(`[mcp-db] Failed to close pg pool "${name}":`, err?.message || err);
        });
        pgPools.delete(name);
      }
    }
  }, POOL_CLEANUP_INTERVAL);
  pgCleanupTimer.unref();
}

function getPgPool(connection: string): PgPool {
  const existing = pgPools.get(connection);
  if (existing) {
    existing.lastUsed = Date.now();
    return existing.pool;
  }

  const cfg = getPgCfg(connection);
  ensurePgCleanupTimer();

  let pg: any;
  try {
    pg = require("pg");
  } catch {
    throw new Error('PostgreSQL driver not installed. Run: npm install pg');
  }

  const ssl = cfg.ssl === false ? undefined : { ca: cfg.ssl.ca, rejectUnauthorized: cfg.ssl.rejectUnauthorized };

  const pool = new pg.Pool({
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: cfg.database,
    ssl,
    max: cfg.poolSize,
    connectionTimeoutMillis: 10_000,
    // Server-side statement timeout (ms).
    options: `-c statement_timeout=${Math.max(1, cfg.queryTimeoutMs)}`,
  });

  pgPools.set(connection, { pool, lastUsed: Date.now() });
  return pool;
}

async function pgQuery(connection: string, sql: string, values?: unknown[]) {
  const pool = getPgPool(connection);
  const res = await pool.query({ text: sql, values });
  return res;
}

// ============================================================================
// SQLite Implementation (better-sqlite3)
// ============================================================================

function sqliteQuoteIdent(ident: string): string {
  return `"${ident.replace(/"/g, '""')}"`;
}

function getSqliteDb(filePath: string): any {
  let Database: any;
  try {
    Database = require("better-sqlite3");
  } catch {
    throw new Error("SQLite driver not installed. Run: npm install better-sqlite3");
  }

  // Read-only open. If the DB file doesn't exist, better-sqlite3 will throw.
  const db = new Database(filePath, { readonly: true, fileMustExist: true });
  try {
    // Extra defense-in-depth.
    db.pragma("query_only = true");
  } catch {
    // Ignore if not supported.
  }
  return db;
}

// ============================================================================
// MongoDB Implementation (mongodb)
// ============================================================================

type MongoClientLike = {
  connect: () => Promise<void>;
  close: () => Promise<void>;
  db: (name?: string) => any;
};

interface MongoClientEntry {
  client: MongoClientLike;
  lastUsed: number;
}

const mongoClients = new Map<string, MongoClientEntry>();
let mongoCleanupTimer: NodeJS.Timeout | null = null;

function ensureMongoCleanupTimer(): void {
  if (mongoCleanupTimer) return;
  mongoCleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [name, entry] of mongoClients.entries()) {
      if (now - entry.lastUsed > POOL_IDLE_TIMEOUT) {
        entry.client.close().catch((err: any) => {
          console.error(`[mcp-db] Failed to close mongo client "${name}":`, err?.message || err);
        });
        mongoClients.delete(name);
      }
    }
  }, POOL_CLEANUP_INTERVAL);
  mongoCleanupTimer.unref();
}

function shouldUseMongoSrv(cfg: MongoConnectionConfig, host: string): boolean {
  if (cfg.ssl === false) return false;
  const h = host.toLowerCase();
  if (h === "localhost") return false;
  if (h.includes(",")) return false;
  return h.endsWith(".mongodb.net") || h.includes(".mongodb.net");
}

function buildMongoUri(cfg: MongoConnectionConfig): string {
  const host = cfg.host || "localhost";
  const useSrv = shouldUseMongoSrv(cfg, host);
  const protocol = useSrv ? "mongodb+srv" : "mongodb";
  const auth =
    cfg.user && cfg.password ? `${encodeURIComponent(cfg.user)}:${encodeURIComponent(cfg.password)}@` : "";

  let uri = `${protocol}://${auth}${host}`;
  if (!useSrv) uri += `:${cfg.port || 27017}`;
  uri += `/${cfg.database || "admin"}`;

  const params: string[] = [];
  if (cfg.authSource) params.push(`authSource=${encodeURIComponent(cfg.authSource)}`);
  if (cfg.replicaSet) params.push(`replicaSet=${encodeURIComponent(cfg.replicaSet)}`);
  if (params.length) uri += `?${params.join("&")}`;
  return uri;
}

async function getMongoClient(connection: string): Promise<MongoClientLike> {
  const existing = mongoClients.get(connection);
  if (existing) {
    existing.lastUsed = Date.now();
    return existing.client;
  }

  const cfg = getMongoCfg(connection);
  ensureMongoCleanupTimer();

  let mongodb: any;
  try {
    mongodb = require("mongodb");
  } catch {
    throw new Error("MongoDB driver not installed. Run: npm install mongodb");
  }

  const uri = buildMongoUri(cfg);
  const options: any = {
    serverSelectionTimeoutMS: Math.max(1, cfg.queryTimeoutMs),
    connectTimeoutMS: 10_000,
  };

  if (cfg.ssl !== false) {
    options.tls = true;
    if (cfg.ssl.caPath) options.tlsCAFile = cfg.ssl.caPath;
    if (cfg.ssl.rejectUnauthorized === false) options.tlsAllowInvalidCertificates = true;
  }

  const client = new mongodb.MongoClient(uri, options) as MongoClientLike;
  await client.connect();
  mongoClients.set(connection, { client, lastUsed: Date.now() });
  return client;
}

function findBlockedMongoKeys(value: unknown, blocked: Set<string>): string | null {
  if (!value || typeof value !== "object") return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findBlockedMongoKeys(item, blocked);
      if (found) return found;
    }
    return null;
  }
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (blocked.has(k)) return k;
    const found = findBlockedMongoKeys(v, blocked);
    if (found) return found;
  }
  return null;
}

// ============================================================================
// SQL Operations (MySQL / PostgreSQL / SQLite)
// ============================================================================

function getSqlDialectOrThrow(): SqlDialect {
  if (!isSqlServer(serverType)) {
    throw new Error("This MCP server instance is not configured for SQL databases.");
  }
  return serverType;
}

function assertReadOnlySqlForDialect(sql: string): void {
  const dialect = getSqlDialectOrThrow();
  assertReadOnlySql(sql, { dialect });
}

async function sqlListSchemas(connection: string) {
  getSqlDialectOrThrow();

  if (serverType === "mysql") {
    return await withMysqlConnection(connection, async (conn) => {
      const [rows] = await conn.query(
        "SELECT schema_name AS name FROM information_schema.schemata ORDER BY schema_name",
      );
      return rows;
    });
  }

  if (serverType === "postgresql") {
    const res = await pgQuery(
      connection,
      "SELECT schema_name AS name FROM information_schema.schemata ORDER BY schema_name",
    );
    return res.rows;
  }

  // sqlite
  const cfg = getSqliteCfg(connection);
  const db = getSqliteDb(cfg.filePath);
  try {
    return db.prepare("PRAGMA database_list").all().map((r: any) => ({ name: r.name, file: r.file }));
  } finally {
    db.close();
  }
}

async function sqlListTables(connection: string, schema: string) {
  getSqlDialectOrThrow();
  const schemaName = String(schema ?? "").trim();
  if (!schemaName) throw new Error("schema is required");

  if (serverType === "mysql") {
    return await withMysqlConnection(connection, async (conn) => {
      const [rows] = await conn.query(
        `SELECT table_name AS name, table_type AS type
         FROM information_schema.tables
         WHERE table_schema = ?
         ORDER BY table_name`,
        [schemaName],
      );
      return rows;
    });
  }

  if (serverType === "postgresql") {
    const res = await pgQuery(
      connection,
      `SELECT table_name AS name, table_type AS type
       FROM information_schema.tables
       WHERE table_schema = $1
       ORDER BY table_name`,
      [schemaName],
    );
    return res.rows;
  }

  // sqlite
  const cfg = getSqliteCfg(connection);
  const db = getSqliteDb(cfg.filePath);
  try {
    const master = `${sqliteQuoteIdent(schemaName)}.sqlite_master`;
    const rows = db
      .prepare(
        `SELECT name, type
         FROM ${master}
         WHERE type IN ('table','view')
           AND name NOT LIKE 'sqlite_%'
         ORDER BY name`,
      )
      .all();
    return rows.map((r: any) => ({ name: r.name, type: String(r.type || "").toUpperCase() }));
  } finally {
    db.close();
  }
}

async function sqlDescribeTable(connection: string, schema: string, table: string) {
  getSqlDialectOrThrow();
  const schemaName = String(schema ?? "").trim();
  const tableName = String(table ?? "").trim();
  if (!schemaName || !tableName) throw new Error("schema and table are required");

  if (serverType === "mysql") {
    return await withMysqlConnection(connection, async (conn) => {
      const [rows] = await conn.query(
        `SELECT
            ordinal_position AS position,
            column_name AS name,
            data_type AS dataType,
            column_type AS columnType,
            is_nullable AS nullable,
            column_key AS columnKey,
            column_default AS defaultValue,
            extra AS extra,
            column_comment AS comment
          FROM information_schema.columns
          WHERE table_schema = ?
            AND table_name = ?
          ORDER BY ordinal_position`,
        [schemaName, tableName],
      );
      return rows;
    });
  }

  if (serverType === "postgresql") {
    const res = await pgQuery(
      connection,
      `SELECT
          ordinal_position AS position,
          column_name AS name,
          data_type AS dataType,
          udt_name AS udtName,
          is_nullable AS nullable,
          column_default AS defaultValue
        FROM information_schema.columns
        WHERE table_schema = $1
          AND table_name = $2
        ORDER BY ordinal_position`,
      [schemaName, tableName],
    );
    return res.rows;
  }

  // sqlite
  const cfg = getSqliteCfg(connection);
  const db = getSqliteDb(cfg.filePath);
  try {
    const pragma = `PRAGMA ${sqliteQuoteIdent(schemaName)}.table_info(${sqliteQuoteIdent(tableName)})`;
    const rows = db.prepare(pragma).all();
    return rows.map((r: any) => ({
      position: r.cid,
      name: r.name,
      dataType: r.type,
      nullable: r.notnull ? "NO" : "YES",
      defaultValue: r.dflt_value,
      primaryKey: r.pk === 1,
    }));
  } finally {
    db.close();
  }
}

async function sqlRunQuery(connection: string, sql: string) {
  assertReadOnlySqlForDialect(sql);

  if (serverType === "mysql") {
    return await withMysqlConnection(connection, async (conn, cfg) => {
      const [rows, fields] = await conn.query({ sql, timeout: cfg.queryTimeoutMs });
      const rowsArray = Array.isArray(rows) ? rows : [rows];
      const truncated = rowsArray.length > cfg.maxResultRows;
      const safeRows = rowsArray.slice(0, cfg.maxResultRows);
      const mappedFields = mapMysqlFields(fields as FieldPacket[]);
      applyMasking(safeRows as Record<string, unknown>[], mappedFields, compiledMaskingRules);
      return {
        connection,
        rowCount: safeRows.length,
        truncated,
        rows: safeRows,
        fields: mappedFields,
      };
    });
  }

  if (serverType === "postgresql") {
    const cfg = getPgCfg(connection);
    const res = await pgQuery(connection, sql);
    const truncated = res.rows.length > cfg.maxResultRows;
    const safeRows = res.rows.slice(0, cfg.maxResultRows);
    const mappedFields = mapPgFields(res.fields);
    applyMasking(safeRows as Record<string, unknown>[], mappedFields, compiledMaskingRules);
    return {
      connection,
      rowCount: safeRows.length,
      truncated,
      rows: safeRows,
      fields: mappedFields,
    };
  }

  // sqlite
  const cfg = getSqliteCfg(connection);
  const db = getSqliteDb(cfg.filePath);
  try {
    const rows = db.prepare(sql).all();
    const truncated = rows.length > cfg.maxResultRows;
    const safeRows = rows.slice(0, cfg.maxResultRows);
    const mappedFields = mapObjectKeysAsFields(safeRows);
    applyMasking(safeRows as Record<string, unknown>[], mappedFields, compiledMaskingRules);
    return {
      connection,
      rowCount: safeRows.length,
      truncated,
      rows: safeRows,
      fields: mappedFields,
    };
  } finally {
    db.close();
  }
}

async function sqlRunPagedSelect(connection: string, sql: string, limit: number, offset: number) {
  assertReadOnlySqlForDialect(sql);
  const trimmed = sql.trimStart();
  const kw = firstKeyword(trimmed);
  if (kw !== "SELECT" && kw !== "WITH") {
    throw new Error("query_page only supports SQL starting with SELECT or WITH.");
  }
  if (!Number.isInteger(limit) || limit <= 0) throw new Error("limit must be a positive integer");
  if (!Number.isInteger(offset) || offset < 0) throw new Error("offset must be a non-negative integer");

  if (serverType === "mysql") {
    const cfg = getMysqlCfg(connection);
    const effectiveLimit = Math.min(limit, cfg.maxResultRows);
    let pagedSql: string;
    if (kw === "SELECT") {
      pagedSql = `SELECT * FROM (${sql}) AS __mcp_sub LIMIT ? OFFSET ?`;
    } else {
      if (/\bLIMIT\b/i.test(trimmed)) {
        throw new Error("CTE query already contains LIMIT; paginate in SQL directly.");
      }
      pagedSql = `${sql.trimEnd()}\nLIMIT ? OFFSET ?`;
    }

    return await withMysqlConnection(connection, async (conn) => {
      const [rows, fields] = await conn.query({
        sql: pagedSql,
        values: [effectiveLimit, offset],
        timeout: cfg.queryTimeoutMs,
      });
      const rowsArray = Array.isArray(rows) ? rows : [rows];
      const mappedFields = mapMysqlFields(fields as FieldPacket[]);
      applyMasking(rowsArray as Record<string, unknown>[], mappedFields, compiledMaskingRules);
      return {
        connection,
        limit: effectiveLimit,
        offset,
        rowCount: rowsArray.length,
        rows: rowsArray,
        fields: mappedFields,
      };
    });
  }

  if (serverType === "postgresql") {
    const cfg = getPgCfg(connection);
    const effectiveLimit = Math.min(limit, cfg.maxResultRows);
    let pagedSql: string;
    if (kw === "SELECT") {
      pagedSql = `SELECT * FROM (${sql}) AS __mcp_sub LIMIT $1 OFFSET $2`;
    } else {
      if (/\bLIMIT\b/i.test(trimmed)) {
        throw new Error("CTE query already contains LIMIT; paginate in SQL directly.");
      }
      pagedSql = `${sql.trimEnd()}\nLIMIT $1 OFFSET $2`;
    }
    const res = await pgQuery(connection, pagedSql, [effectiveLimit, offset]);
    const mappedFields = mapPgFields(res.fields);
    applyMasking(res.rows as Record<string, unknown>[], mappedFields, compiledMaskingRules);
    return {
      connection,
      limit: effectiveLimit,
      offset,
      rowCount: res.rows.length,
      rows: res.rows,
      fields: mappedFields,
    };
  }

  // sqlite
  const cfg = getSqliteCfg(connection);
  const effectiveLimit = Math.min(limit, cfg.maxResultRows);
  let pagedSql: string;
  if (kw === "SELECT") {
    pagedSql = `SELECT * FROM (${sql}) AS __mcp_sub LIMIT ? OFFSET ?`;
  } else {
    if (/\bLIMIT\b/i.test(trimmed)) {
      throw new Error("CTE query already contains LIMIT; paginate in SQL directly.");
    }
    pagedSql = `${sql.trimEnd()}\nLIMIT ? OFFSET ?`;
  }

  const db = getSqliteDb(cfg.filePath);
  try {
    const rows = db.prepare(pagedSql).all(effectiveLimit, offset);
    const mappedFields = mapObjectKeysAsFields(rows);
    applyMasking(rows as Record<string, unknown>[], mappedFields, compiledMaskingRules);
    return {
      connection,
      limit: effectiveLimit,
      offset,
      rowCount: rows.length,
      rows,
      fields: mappedFields,
    };
  } finally {
    db.close();
  }
}

async function sqlExplain(connection: string, sql: string) {
  getSqlDialectOrThrow();
  const s = sql.trimStart();
  const kw = firstKeyword(s);

  if (serverType === "mysql") {
    const explainSql = kw === "EXPLAIN" ? sql : `EXPLAIN FORMAT=JSON ${sql}`;
    assertReadOnlySqlForDialect(explainSql);
    return await withMysqlConnection(connection, async (conn, cfg) => {
      const [rows] = await conn.query({ sql: explainSql, timeout: cfg.queryTimeoutMs });
      const rowsArray = Array.isArray(rows) ? rows : [rows];
      const firstRow = rowsArray?.[0] as Record<string, unknown> | undefined;
      const explain = firstRow?.EXPLAIN ?? firstRow?.explain;
      if (typeof explain === "string") {
        try {
          return { connection, explain: JSON.parse(explain) };
        } catch {
          return { connection, explain };
        }
      }
      return { connection, rows: rowsArray };
    });
  }

  if (serverType === "postgresql") {
    const explainSql = kw === "EXPLAIN" ? sql : `EXPLAIN (FORMAT JSON) ${sql}`;
    assertReadOnlySqlForDialect(explainSql);
    const res = await pgQuery(connection, explainSql);
    const firstRow = res.rows?.[0] as Record<string, unknown> | undefined;
    const plan = firstRow ? (firstRow["QUERY PLAN"] as unknown) : undefined;
    return { connection, explain: plan ?? res.rows };
  }

  // sqlite
  const explainSql = kw === "EXPLAIN" ? sql : `EXPLAIN QUERY PLAN ${sql}`;
  assertReadOnlySqlForDialect(explainSql);
  const cfg = getSqliteCfg(connection);
  const db = getSqliteDb(cfg.filePath);
  try {
    const rows = db.prepare(explainSql).all();
    return { connection, rows };
  } finally {
    db.close();
  }
}

// ============================================================================
// Mongo Operations
// ============================================================================

async function mongoListDatabases(connection: string) {
  const client = await getMongoClient(connection);
  const admin = client.db().admin();
  const res = await admin.listDatabases();
  const dbs = Array.isArray(res?.databases) ? res.databases : [];
  return dbs.map((d: any) => ({ name: d.name, sizeOnDisk: d.sizeOnDisk, empty: d.empty }));
}

async function mongoListCollections(connection: string, database: string) {
  const client = await getMongoClient(connection);
  const db = client.db(database);
  const cols = await db.listCollections({}, { nameOnly: true }).toArray();
  return cols.map((c: any) => ({ name: c.name }));
}

async function mongoFindDocuments(
  connection: string,
  database: string,
  collection: string,
  filter: unknown,
  projection: unknown,
  sort: unknown,
  limit: number,
  offset: number,
) {
  const cfg = getMongoCfg(connection);
  const effectiveLimit = Math.min(limit, cfg.maxResultRows);

  const blocked = findBlockedMongoKeys(filter, new Set(["$where", "$function", "$accumulator"]));
  if (blocked) throw new Error(`Mongo filter contains blocked operator: ${blocked}`);

  const client = await getMongoClient(connection);
  const coll = client.db(database).collection(collection);

  let cursor = coll.find(filter && typeof filter === "object" ? (filter as any) : {}, {
    projection: projection && typeof projection === "object" ? (projection as any) : undefined,
  });

  if (sort && typeof sort === "object") cursor = cursor.sort(sort as any);
  if (offset > 0) cursor = cursor.skip(offset);
  cursor = cursor.limit(effectiveLimit);

  const docs = await cursor.toArray();
  applyMaskingToDocuments(docs as Record<string, unknown>[], compiledMaskingRules);
  return {
    connection,
    database,
    collection,
    limit: effectiveLimit,
    offset,
    rowCount: docs.length,
    rows: docs,
  };
}

async function mongoAggregate(
  connection: string,
  database: string,
  collection: string,
  pipeline: unknown,
  limit: number,
  offset: number,
) {
  const cfg = getMongoCfg(connection);
  const effectiveLimit = Math.min(limit, cfg.maxResultRows);

  if (!Array.isArray(pipeline)) {
    throw new Error("pipeline must be an array");
  }

  for (const stage of pipeline) {
    if (!stage || typeof stage !== "object" || Array.isArray(stage)) continue;
    const keys = Object.keys(stage as Record<string, unknown>);
    for (const k of keys) {
      if (k === "$out" || k === "$merge") {
        throw new Error(`Mongo aggregation stage "${k}" is not allowed (write operation)`);
      }
    }
  }

  const blocked = findBlockedMongoKeys(pipeline, new Set(["$where", "$function", "$accumulator"]));
  if (blocked) throw new Error(`Mongo pipeline contains blocked operator: ${blocked}`);

  const client = await getMongoClient(connection);
  const coll = client.db(database).collection(collection);
  let cursor = coll.aggregate(pipeline as any, {
    allowDiskUse: false,
    maxTimeMS: Math.max(1, cfg.queryTimeoutMs),
  });
  if (offset > 0) cursor = cursor.skip(offset);
  cursor = cursor.limit(effectiveLimit);

  const rows = await cursor.toArray();
  applyMaskingToDocuments(rows as Record<string, unknown>[], compiledMaskingRules);
  return {
    connection,
    database,
    collection,
    limit: effectiveLimit,
    offset,
    rowCount: rows.length,
    rows,
  };
}

// ============================================================================
// Resource Cleanup
// ============================================================================

async function closeAllResources(): Promise<void> {
  if (mysqlCleanupTimer) clearInterval(mysqlCleanupTimer);
  if (pgCleanupTimer) clearInterval(pgCleanupTimer);
  if (mongoCleanupTimer) clearInterval(mongoCleanupTimer);

  const tasks: Promise<void>[] = [];

  for (const [name, entry] of mysqlPools.entries()) {
    tasks.push(
      entry.pool.end().catch((err) => {
        console.error(`[mcp-db] Failed to close mysql pool "${name}" on exit:`, err?.message || err);
      }),
    );
  }
  mysqlPools.clear();

  for (const [name, entry] of pgPools.entries()) {
    tasks.push(
      entry.pool.end().catch((err: any) => {
        console.error(`[mcp-db] Failed to close pg pool "${name}" on exit:`, err?.message || err);
      }),
    );
  }
  pgPools.clear();

  for (const [name, entry] of mongoClients.entries()) {
    tasks.push(
      entry.client.close().catch((err: any) => {
        console.error(`[mcp-db] Failed to close mongo client "${name}" on exit:`, err?.message || err);
      }),
    );
  }
  mongoClients.clear();

  await Promise.all(tasks);
}

process.on("SIGINT", () => {
  closeAllResources()
    .catch((err) => console.error("[mcp-db] SIGINT cleanup error:", err?.message || err))
    .finally(() => process.exit(0));
});

process.on("SIGTERM", () => {
  closeAllResources()
    .catch((err) => console.error("[mcp-db] SIGTERM cleanup error:", err?.message || err))
    .finally(() => process.exit(0));
});

process.on("beforeExit", () => {
  closeAllResources().catch((err) => console.error("[mcp-db] beforeExit cleanup error:", err?.message || err));
});

// ============================================================================
// MCP Server
// ============================================================================

const serverName = (() => {
  const base = serverType === "mongodb" ? "mongo-ro" : "sql-ro";
  const p = serverCfg.profileName;
  return p && p !== "default" ? `${base}-${p}` : base;
})();

const server = new Server(
  { name: serverName, version: pkg.version ?? "0.0.0" },
  { capabilities: { tools: {} } },
);

server.setRequestHandler(ListToolsRequestSchema, async () => {
  if (!isSqlServer(serverType)) {
    return {
      tools: [
        {
          name: prefixToolName("mongo_list_connections"),
          description: "List configured MongoDB connections for this MCP server.",
          inputSchema: { type: "object", properties: {}, required: [] },
        },
        {
          name: prefixToolName("mongo_list_databases"),
          description: "List available MongoDB databases.",
          inputSchema: { type: "object", properties: { connection: { type: "string", minLength: 1 } }, required: [] },
        },
        {
          name: prefixToolName("mongo_list_collections"),
          description: "List collections in a MongoDB database.",
          inputSchema: {
            type: "object",
            properties: {
              connection: { type: "string", minLength: 1 },
              database: { type: "string", minLength: 1 },
            },
            required: ["database"],
          },
        },
        {
          name: prefixToolName("mongo_find"),
          description: "Find documents (read-only). Blocks $where/$function and enforces result limits.",
          inputSchema: {
            type: "object",
            properties: {
              connection: { type: "string", minLength: 1 },
              database: { type: "string", minLength: 1 },
              collection: { type: "string", minLength: 1 },
              filter: { type: "object" },
              projection: { type: "object" },
              sort: { type: "object" },
              limit: { type: "integer", minimum: 1 },
              offset: { type: "integer", minimum: 0 },
            },
            required: ["database", "collection"],
          },
        },
        {
          name: prefixToolName("mongo_aggregate"),
          description: "Aggregate documents (read-only). Blocks $out/$merge and enforces result limits.",
          inputSchema: {
            type: "object",
            properties: {
              connection: { type: "string", minLength: 1 },
              database: { type: "string", minLength: 1 },
              collection: { type: "string", minLength: 1 },
              pipeline: { type: "array" },
              limit: { type: "integer", minimum: 1 },
              offset: { type: "integer", minimum: 0 },
            },
            required: ["database", "collection", "pipeline"],
          },
        },
      ],
    };
  }

  const dbLabel = serverType.toUpperCase();
  const profileLabel = serverCfg.profileName && serverCfg.profileName !== "default"
    ? ` [${serverCfg.profileName}]`
    : "";
  return {
    tools: [
      {
        name: prefixToolName("mysql_list_connections"),
        description: `List configured connections for this MCP server (${dbLabel}${profileLabel}).`,
        inputSchema: { type: "object", properties: {}, required: [] },
      },
      {
        name: prefixToolName("mysql_list_schemas"),
        description: `List schemas/namespaces for the current database (${dbLabel}${profileLabel}).`,
        inputSchema: {
          type: "object",
          properties: { connection: { type: "string", minLength: 1 } },
          required: [],
        },
      },
      {
        name: prefixToolName("mysql_list_tables"),
        description: `List tables/views in a schema (${dbLabel}${profileLabel}).`,
        inputSchema: {
          type: "object",
          properties: {
            connection: { type: "string", minLength: 1 },
            schema: { type: "string", minLength: 1 },
          },
          required: ["schema"],
        },
      },
      {
        name: prefixToolName("mysql_describe_table"),
        description: `Describe columns of a table/view (${dbLabel}${profileLabel}).`,
        inputSchema: {
          type: "object",
          properties: {
            connection: { type: "string", minLength: 1 },
            schema: { type: "string", minLength: 1 },
            table: { type: "string", minLength: 1 },
          },
          required: ["schema", "table"],
        },
      },
      {
        name: prefixToolName("mysql_query"),
        description:
          "Run a read-only SQL query (SELECT/SHOW/DESCRIBE/EXPLAIN/WITH). Single statement only; semicolons are rejected. Results are truncated to maxResultRows to protect context.",
        inputSchema: {
          type: "object",
          properties: {
            connection: { type: "string", minLength: 1 },
            sql: { type: "string", minLength: 1 },
          },
          required: ["sql"],
        },
      },
      {
        name: prefixToolName("mysql_query_page"),
        description:
          "Run a paged read-only query (SELECT / WITH ... SELECT). The server wraps it and applies LIMIT/OFFSET. Limit is capped by maxResultRows.",
        inputSchema: {
          type: "object",
          properties: {
            connection: { type: "string", minLength: 1 },
            sql: { type: "string", minLength: 1 },
            limit: { type: "integer", minimum: 1 },
            offset: { type: "integer", minimum: 0 },
          },
          required: ["sql"],
        },
      },
      {
        name: prefixToolName("mysql_explain_json"),
        description:
          "Run an EXPLAIN for a read-only query. JSON is returned when supported by the database.",
        inputSchema: {
          type: "object",
          properties: {
            connection: { type: "string", minLength: 1 },
            sql: { type: "string", minLength: 1 },
          },
          required: ["sql"],
        },
      },
    ],
  };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name: rawName, arguments: rawArgs } = request.params;
  const name = stripToolPrefix(rawName);
  const args = (rawArgs ?? {}) as ToolArgs;

  try {
    // ==================== Mongo tools ====================
    if (name === "mongo_list_connections") {
      if (serverType !== "mongodb") throw new Error("This server is not configured for MongoDB.");
      const connections = Object.entries(serverCfg.connections).map(([connection, cfg]) => ({
        connection,
        host: (cfg as MongoConnectionConfig).host,
        port: (cfg as MongoConnectionConfig).port,
        database: (cfg as MongoConnectionConfig).database,
        tls: (cfg as MongoConnectionConfig).ssl !== false,
      }));
      return textResult({ defaultConnection: serverCfg.defaultConnection, connections });
    }
    if (name === "mongo_list_databases") {
      if (serverType !== "mongodb") throw new Error("This server is not configured for MongoDB.");
      const connection = resolveConnectionName(args.connection);
      return textResult({ connection, databases: await mongoListDatabases(connection) });
    }
    if (name === "mongo_list_collections") {
      if (serverType !== "mongodb") throw new Error("This server is not configured for MongoDB.");
      const connection = resolveConnectionName(args.connection);
      const database = String(args.database ?? "").trim();
      if (!database) throw new Error("database is required");
      return textResult({ connection, database, collections: await mongoListCollections(connection, database) });
    }
    if (name === "mongo_find") {
      if (serverType !== "mongodb") throw new Error("This server is not configured for MongoDB.");
      const connection = resolveConnectionName(args.connection);
      const database = String(args.database ?? "").trim();
      const collection = String(args.collection ?? "").trim();
      if (!database || !collection) throw new Error("database and collection are required");
      const cfg = getMongoCfg(connection);
      const limit = Number(args.limit ?? cfg.maxResultRows);
      const offset = Number(args.offset ?? 0);
      if (!Number.isInteger(limit) || limit <= 0) throw new Error("limit must be a positive integer");
      if (!Number.isInteger(offset) || offset < 0) throw new Error("offset must be a non-negative integer");
      return textResult(
        await mongoFindDocuments(
          connection,
          database,
          collection,
          args.filter,
          args.projection,
          args.sort,
          limit,
          offset,
        ),
      );
    }
    if (name === "mongo_aggregate") {
      if (serverType !== "mongodb") throw new Error("This server is not configured for MongoDB.");
      const connection = resolveConnectionName(args.connection);
      const database = String(args.database ?? "").trim();
      const collection = String(args.collection ?? "").trim();
      if (!database || !collection) throw new Error("database and collection are required");
      const cfg = getMongoCfg(connection);
      const limit = Number(args.limit ?? cfg.maxResultRows);
      const offset = Number(args.offset ?? 0);
      if (!Number.isInteger(limit) || limit <= 0) throw new Error("limit must be a positive integer");
      if (!Number.isInteger(offset) || offset < 0) throw new Error("offset must be a non-negative integer");
      return textResult(await mongoAggregate(connection, database, collection, args.pipeline, limit, offset));
    }

    // ==================== SQL tools ====================
    if (name === "mysql_list_connections") {
      if (!isSqlServer(serverType)) throw new Error("This server is not configured for SQL databases.");
      const connections = Object.entries(serverCfg.connections).map(([connection, cfg]) => {
        if (cfg.type === "sqlite") {
          return { connection, type: "sqlite", filePath: cfg.filePath };
        }
        if (cfg.type === "postgresql") {
          return {
            connection,
            type: "postgresql",
            host: cfg.host,
            port: cfg.port,
            user: cfg.user,
            database: cfg.database,
            ssl: cfg.ssl !== false,
          };
        }
        if (cfg.type === "mongodb") {
          // Shouldn't happen for SQL serverType, but keep safe.
          return { connection, type: "mongodb", host: cfg.host, port: cfg.port, database: cfg.database };
        }
        return {
          connection,
          type: cfg.type,
          host: cfg.host,
          port: cfg.port,
          user: cfg.user,
          database: cfg.database ?? null,
          ssl: cfg.ssl !== false,
        };
      });
      return textResult({ defaultConnection: serverCfg.defaultConnection, connections });
    }
    if (name === "mysql_list_schemas") {
      const connection = resolveConnectionName(args.connection);
      return textResult({ connection, schemas: await sqlListSchemas(connection) });
    }
    if (name === "mysql_list_tables") {
      const connection = resolveConnectionName(args.connection);
      const schema = String(args.schema ?? "");
      if (!schema) throw new Error("schema is required");
      return textResult({ connection, schema, tables: await sqlListTables(connection, schema) });
    }
    if (name === "mysql_describe_table") {
      const connection = resolveConnectionName(args.connection);
      const schema = String(args.schema ?? "");
      const table = String(args.table ?? "");
      if (!schema || !table) throw new Error("schema and table are required");
      return textResult({ connection, schema, table, columns: await sqlDescribeTable(connection, schema, table) });
    }
    if (name === "mysql_query") {
      const connection = resolveConnectionName(args.connection);
      const sql = String(args.sql ?? "");
      return textResult(await sqlRunQuery(connection, sql));
    }
    if (name === "mysql_query_page") {
      const connection = resolveConnectionName(args.connection);
      const cfg = getConnectionCfg(connection);
      const sql = String(args.sql ?? "");
      const limit = Number(args.limit ?? ("maxResultRows" in cfg ? (cfg as any).maxResultRows : 200));
      const offset = Number(args.offset ?? 0);
      return textResult(await sqlRunPagedSelect(connection, sql, limit, offset));
    }
    if (name === "mysql_explain_json") {
      const connection = resolveConnectionName(args.connection);
      const sql = String(args.sql ?? "");
      return textResult(await sqlExplain(connection, sql));
    }

    throw new Error(`Unknown tool: ${name}`);
  } catch (err: unknown) {
    const error = err as Error & { code?: string };
    return textResult({
      error: true,
      message: error?.message ?? String(err),
      code: error?.code,
    });
  }
});

const transport = new StdioServerTransport();
await server.connect(transport);
