/**
 * Storage Service - SQLite configuration storage using sql.js
 */
import initSqlJs, { Database as SqlJsDatabase } from 'sql.js';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

import type {
  ConnectionInput as CommonConnectionInput,
  ProfileInput as CommonProfileInput,
  MaskingRuleInput as CommonMaskingRuleInput,
  MaskingRulePublic,
  OpenObserveInput as CommonOpenObserveInput,
  OpenObservePublic,
} from '@dbridge/common';

// Types
export type ConnectionInput = CommonConnectionInput;

export interface Connection extends ConnectionInput {
  id: string;
  createdAt: string;
  updatedAt: string;
}

export type ProfileInput = CommonProfileInput;

export type MaskingRuleInput = CommonMaskingRuleInput;
export type { MaskingRulePublic };

export type OpenObserveInput = CommonOpenObserveInput;
export type { OpenObservePublic };

export interface Profile {
  id: string;
  name: string;
  description: string | null;
  defaultConnectionId: string | null;
  createdAt: string;
  updatedAt: string;
  connections?: Connection[];
}

// Coach Learning types
export interface CoachLearningRecordInput {
  topic: string;
  content: string;
}

export interface CoachLearningRecord {
  id: string;
  topic: string;
  content: string;
  quizCompleted: boolean;
  quizScore: number | null;
  createdAt: string;
}

export interface LearningProgress {
  id: string;
  topic: string;
  totalQueries: number;
  correctAnswers: number;
  lastActivityAt: string | null;
  createdAt: string;
}

// Encryption
const ALGORITHM = 'aes-256-gcm';
const KEY_LENGTH = 32;
const IV_LENGTH = 16;
const SALT_LENGTH = 16;
// Legacy salt for backward compatibility with existing encrypted data
const LEGACY_SALT = 'mcp-mysql-ro-salt-v1';

function deriveKey(masterKey: string, salt: Buffer | string): Buffer {
  return crypto.scryptSync(masterKey, salt, KEY_LENGTH);
}

/**
 * Encrypt plaintext using AES-256-GCM with random salt
 * Format: salt:iv:authTag:ciphertext (all hex encoded)
 */
function encrypt(plaintext: string, masterKey: string): string {
  const salt = crypto.randomBytes(SALT_LENGTH);
  const key = deriveKey(masterKey, salt);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  let encrypted = cipher.update(plaintext, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag();
  return `${salt.toString('hex')}:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
}

/**
 * Decrypt ciphertext - supports both new format (4 parts with random salt)
 * and legacy format (3 parts with fixed salt) for backward compatibility
 */
function decrypt(encrypted: string, masterKey: string): string {
  const parts = encrypted.split(':');

  // New format: salt:iv:authTag:ciphertext (4 parts)
  if (parts.length === 4) {
    const [saltHex, ivHex, authTagHex, ciphertext] = parts;
    const salt = Buffer.from(saltHex, 'hex');
    const key = deriveKey(masterKey, salt);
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
    const key = deriveKey(masterKey, LEGACY_SALT);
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

function ensureMasterKey(keyPath: string): string {
  if (fs.existsSync(keyPath)) {
    return fs.readFileSync(keyPath, 'utf8').trim();
  }
  const masterKey = crypto.randomBytes(KEY_LENGTH).toString('hex');
  const dir = path.dirname(keyPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  fs.writeFileSync(keyPath, masterKey, { mode: 0o600 });
  return masterKey;
}

// Storage singleton
let db: SqlJsDatabase | null = null;
let masterKey: string = '';
let dbPath: string = '';
let initPromise: Promise<void> | null = null;
let initError: Error | null = null;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS connections (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  type TEXT NOT NULL DEFAULT 'mysql',
  host TEXT DEFAULT '127.0.0.1',
  port INTEGER DEFAULT 3306,
  username TEXT,
  password_encrypted TEXT,
  database_name TEXT,
  ssl_enabled INTEGER DEFAULT 0,
  ssl_ca_path TEXT,
  ssl_reject_unauthorized INTEGER DEFAULT 1,
  schema_name TEXT,
  file_path TEXT,
  auth_source TEXT,
  replica_set TEXT,
  pool_size INTEGER DEFAULT 4,
  select_limit INTEGER DEFAULT 1000,
  max_result_rows INTEGER DEFAULT 200,
  query_timeout_ms INTEGER DEFAULT 30000,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  description TEXT,
  default_connection_id TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (default_connection_id) REFERENCES connections(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS profile_connections (
  profile_id TEXT NOT NULL,
  connection_id TEXT NOT NULL,
  display_order INTEGER DEFAULT 0,
  PRIMARY KEY (profile_id, connection_id),
  FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE,
  FOREIGN KEY (connection_id) REFERENCES connections(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- SQL coach learning records table
CREATE TABLE IF NOT EXISTS coach_learning_records (
  id TEXT PRIMARY KEY,
  topic TEXT NOT NULL,
  content TEXT NOT NULL,
  quiz_completed INTEGER DEFAULT 0,
  quiz_score INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- Masking rules table
CREATE TABLE IF NOT EXISTS masking_rules (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  enabled INTEGER DEFAULT 1,
  match_mode TEXT NOT NULL DEFAULT 'column',
  column_pattern TEXT,
  table_pattern TEXT,
  value_pattern TEXT,
  mask_type TEXT NOT NULL DEFAULT 'replace',
  mask_template TEXT,
  replace_with TEXT DEFAULT '***',
  preset TEXT,
  priority INTEGER DEFAULT 100,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- User learning progress table
CREATE TABLE IF NOT EXISTS learning_progress (
  id TEXT PRIMARY KEY,
  topic TEXT NOT NULL UNIQUE,
  total_queries INTEGER DEFAULT 0,
  correct_answers INTEGER DEFAULT 0,
  last_activity_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- OpenObserve log MCP configs table
CREATE TABLE IF NOT EXISTS openobserve_configs (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  endpoint TEXT NOT NULL,
  organization TEXT NOT NULL DEFAULT 'default',
  username TEXT NOT NULL,
  password_encrypted TEXT,
  default_stream TEXT,
  max_rows INTEGER DEFAULT 200,
  timeout_ms INTEGER DEFAULT 30000,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`;

function getTableColumns(tableName: string): Set<string> {
  if (!db) throw new Error('Storage not initialized');
  const columns = new Set<string>();
  const stmt = db.prepare(`PRAGMA table_info(${tableName})`);
  while (stmt.step()) {
    const row = stmt.getAsObject();
    if (typeof row.name === 'string') columns.add(row.name);
  }
  stmt.free();
  return columns;
}

function migrateConnectionsTable(): void {
  if (!db) throw new Error('Storage not initialized');

  const columns = getTableColumns('connections');

  // Backward-compatible schema upgrades for existing users.
  // `CREATE TABLE IF NOT EXISTS` does not alter existing tables, so we need
  // to `ALTER TABLE ... ADD COLUMN` for newly introduced fields.
  const migrations: Array<{ column: string; sql: string }> = [
    {
      column: 'type',
      sql: "ALTER TABLE connections ADD COLUMN type TEXT NOT NULL DEFAULT 'mysql'",
    },
    { column: 'schema_name', sql: 'ALTER TABLE connections ADD COLUMN schema_name TEXT' },
    { column: 'file_path', sql: 'ALTER TABLE connections ADD COLUMN file_path TEXT' },
    { column: 'auth_source', sql: 'ALTER TABLE connections ADD COLUMN auth_source TEXT' },
    { column: 'replica_set', sql: 'ALTER TABLE connections ADD COLUMN replica_set TEXT' },
  ];

  for (const migration of migrations) {
    if (!columns.has(migration.column)) {
      db.run(migration.sql);
    }
  }
}

function migrateSchema(): void {
  // Keep migrations idempotent and safe to run on every startup.
  migrateConnectionsTable();
}

function saveDb(): void {
  if (!db || !dbPath) return;
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(dbPath, buffer);
}

export function initStorage(dbFilePath: string, keyPath: string): Promise<void> {
  if (db) return Promise.resolve();
  if (initPromise) return initPromise;

  initPromise = (async () => {
    masterKey = ensureMasterKey(keyPath);
    dbPath = dbFilePath;

    const dir = path.dirname(dbFilePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }

    const SQL = await initSqlJs();

    if (fs.existsSync(dbFilePath)) {
      const buffer = fs.readFileSync(dbFilePath);
      db = new SQL.Database(buffer);
    } else {
      db = new SQL.Database();
    }

    db.run(SCHEMA);
    migrateSchema();
    saveDb();
  })().catch((err: unknown) => {
    initError = err instanceof Error ? err : new Error(String(err));
    throw err;
  });

  return initPromise;
}

/**
 * Re-initialize storage using a different on-disk location.
 * Used when the user changes the configuration directory.
 */
export async function reinitStorage(dbFilePath: string, keyPath: string): Promise<void> {
  // Best-effort: ensure current init is complete before switching.
  try {
    if (initPromise) {
      await initPromise;
    }
  } catch {
    // Ignore; we still want to attempt re-init.
  }

  closeStorage();
  await initStorage(dbFilePath, keyPath);
}

export async function waitForStorageReady(): Promise<void> {
  if (db) return;
  if (!initPromise) throw new Error('Storage not initialized');
  await initPromise;
  if (!db) throw initError ?? new Error('Storage not initialized');
}

export function getDb(): SqlJsDatabase {
  if (!db) throw new Error('Storage not initialized');
  return db;
}

function generateId(): string {
  return crypto.randomUUID();
}

function getCurrentTimestamp(): string {
  return new Date().toISOString();
}

function rowToConnection(row: any): Connection {
  return {
    id: row.id,
    name: row.name,
    type: row.type || 'mysql',
    host: row.host ?? undefined,
    port: row.port ?? undefined,
    username: row.username ?? undefined,
    password: row.password_encrypted ? decrypt(row.password_encrypted, masterKey) : undefined,
    database: row.database_name ?? undefined,
    sslEnabled: row.ssl_enabled === 1,
    sslCaPath: row.ssl_ca_path ?? undefined,
    sslRejectUnauthorized: row.ssl_reject_unauthorized === 1,
    schema: row.schema_name ?? undefined,
    filePath: row.file_path ?? undefined,
    authSource: row.auth_source ?? undefined,
    replicaSet: row.replica_set ?? undefined,
    poolSize: row.pool_size,
    selectLimit: row.select_limit,
    maxResultRows: row.max_result_rows,
    queryTimeoutMs: row.query_timeout_ms,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// Connection operations
export function addConnection(input: ConnectionInput): string {
  const id = generateId();
  const passwordEncrypted = input.password ? encrypt(input.password, masterKey) : null;
  const now = getCurrentTimestamp();
  const dbType = input.type || 'mysql';

  // Get default port based on database type
  const defaultPorts: Record<string, number> = {
    mysql: 3306,
    mariadb: 3306,
    postgresql: 5432,
    mongodb: 27017,
    sqlite: 0,
  };
  const defaultPort = defaultPorts[dbType] || 3306;

  try {
    getDb().run(
      `
      INSERT INTO connections (id, name, type, host, port, username, password_encrypted,
        database_name, ssl_enabled, ssl_ca_path, ssl_reject_unauthorized,
        schema_name, file_path, auth_source, replica_set,
        pool_size, select_limit, max_result_rows, query_timeout_ms, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      [
        id,
        input.name,
        dbType,
        input.host ?? (dbType === 'sqlite' ? null : '127.0.0.1'),
        input.port ?? defaultPort,
        input.username ?? null,
        passwordEncrypted,
        input.database ?? null,
        input.sslEnabled ? 1 : 0,
        input.sslCaPath ?? null,
        input.sslRejectUnauthorized !== false ? 1 : 0,
        input.schema ?? null,
        input.filePath ?? null,
        input.authSource ?? null,
        input.replicaSet ?? null,
        input.poolSize ?? 4,
        input.selectLimit ?? 1000,
        input.maxResultRows ?? 200,
        input.queryTimeoutMs ?? 30000,
        now,
        now,
      ],
    );

    saveDb();
    return id;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    // Check for UNIQUE constraint violation
    if (message.includes('UNIQUE constraint failed') || message.includes('connections.name')) {
      throw new Error(`连接名称 "${input.name}" 已存在，请使用其他名称`);
    }
    throw err;
  }
}

export function getConnection(id: string): Connection | null {
  const stmt = getDb().prepare('SELECT * FROM connections WHERE id = ?');
  stmt.bind([id]);
  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    return rowToConnection(row);
  }
  stmt.free();
  return null;
}

export function getConnectionByName(name: string): Connection | null {
  const stmt = getDb().prepare('SELECT * FROM connections WHERE name = ?');
  stmt.bind([name]);
  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    return rowToConnection(row);
  }
  stmt.free();
  return null;
}

export function listConnections(): Connection[] {
  const results: Connection[] = [];
  const stmt = getDb().prepare('SELECT * FROM connections ORDER BY name');
  while (stmt.step()) {
    results.push(rowToConnection(stmt.getAsObject()));
  }
  stmt.free();
  return results;
}

export function updateConnection(id: string, updates: Partial<ConnectionInput>): void {
  const fields: string[] = [];
  const values: any[] = [];

  if (updates.type !== undefined) {
    fields.push('type = ?');
    values.push(updates.type);
  }
  if (updates.name !== undefined) {
    fields.push('name = ?');
    values.push(updates.name);
  }
  if (updates.host !== undefined) {
    fields.push('host = ?');
    values.push(updates.host);
  }
  if (updates.port !== undefined) {
    fields.push('port = ?');
    values.push(updates.port);
  }
  if (updates.username !== undefined) {
    fields.push('username = ?');
    values.push(updates.username);
  }
  if (updates.password !== undefined) {
    fields.push('password_encrypted = ?');
    values.push(updates.password ? encrypt(updates.password, masterKey) : null);
  }
  if (updates.database !== undefined) {
    fields.push('database_name = ?');
    values.push(updates.database);
  }
  if (updates.sslEnabled !== undefined) {
    fields.push('ssl_enabled = ?');
    values.push(updates.sslEnabled ? 1 : 0);
  }
  if (updates.sslCaPath !== undefined) {
    fields.push('ssl_ca_path = ?');
    values.push(updates.sslCaPath);
  }
  if (updates.sslRejectUnauthorized !== undefined) {
    fields.push('ssl_reject_unauthorized = ?');
    values.push(updates.sslRejectUnauthorized ? 1 : 0);
  }
  // New fields
  if (updates.schema !== undefined) {
    fields.push('schema_name = ?');
    values.push(updates.schema);
  }
  if (updates.filePath !== undefined) {
    fields.push('file_path = ?');
    values.push(updates.filePath);
  }
  if (updates.authSource !== undefined) {
    fields.push('auth_source = ?');
    values.push(updates.authSource);
  }
  if (updates.replicaSet !== undefined) {
    fields.push('replica_set = ?');
    values.push(updates.replicaSet);
  }
  if (updates.poolSize !== undefined) {
    fields.push('pool_size = ?');
    values.push(updates.poolSize);
  }
  if (updates.selectLimit !== undefined) {
    fields.push('select_limit = ?');
    values.push(updates.selectLimit);
  }
  if (updates.maxResultRows !== undefined) {
    fields.push('max_result_rows = ?');
    values.push(updates.maxResultRows);
  }
  if (updates.queryTimeoutMs !== undefined) {
    fields.push('query_timeout_ms = ?');
    values.push(updates.queryTimeoutMs);
  }

  if (fields.length === 0) return;

  fields.push('updated_at = ?');
  values.push(getCurrentTimestamp());
  values.push(id);

  try {
    getDb().run(`UPDATE connections SET ${fields.join(', ')} WHERE id = ?`, values);
    saveDb();
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes('UNIQUE constraint failed') || message.includes('connections.name')) {
      throw new Error(`连接名称 "${updates.name}" 已存在，请使用其他名称`);
    }
    throw err;
  }
}

export function deleteConnection(id: string): void {
  getDb().run('DELETE FROM connections WHERE id = ?', [id]);
  saveDb();
}

// Profile operations
function rowToProfile(row: any): Profile {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    defaultConnectionId: row.default_connection_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function getProfileConnections(profileId: string): Connection[] {
  const results: Connection[] = [];
  const stmt = getDb().prepare(`
    SELECT c.* FROM connections c
    JOIN profile_connections pc ON c.id = pc.connection_id
    WHERE pc.profile_id = ?
    ORDER BY pc.display_order
  `);
  stmt.bind([profileId]);
  while (stmt.step()) {
    results.push(rowToConnection(stmt.getAsObject()));
  }
  stmt.free();
  return results;
}

export function addProfile(input: ProfileInput): string {
  const id = generateId();
  const now = getCurrentTimestamp();

  getDb().run(
    `
    INSERT INTO profiles (id, name, description, default_connection_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `,
    [id, input.name, input.description ?? null, input.defaultConnectionId ?? null, now, now],
  );

  if (input.connectionIds && input.connectionIds.length > 0) {
    for (let i = 0; i < input.connectionIds.length; i++) {
      getDb().run(
        `
        INSERT INTO profile_connections (profile_id, connection_id, display_order)
        VALUES (?, ?, ?)
      `,
        [id, input.connectionIds[i], i],
      );
    }
  }

  saveDb();
  return id;
}

export function getProfile(id: string): Profile | null {
  const stmt = getDb().prepare('SELECT * FROM profiles WHERE id = ?');
  stmt.bind([id]);
  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    const profile = rowToProfile(row);
    profile.connections = getProfileConnections(id);
    return profile;
  }
  stmt.free();
  return null;
}

export function getProfileByName(name: string): Profile | null {
  const stmt = getDb().prepare('SELECT * FROM profiles WHERE name = ?');
  stmt.bind([name]);
  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    const profile = rowToProfile(row);
    profile.connections = getProfileConnections(row.id as string);
    return profile;
  }
  stmt.free();
  return null;
}

export function listProfiles(): Profile[] {
  const results: Profile[] = [];
  const stmt = getDb().prepare('SELECT * FROM profiles ORDER BY name');
  while (stmt.step()) {
    const row = stmt.getAsObject();
    const profile = rowToProfile(row);
    profile.connections = getProfileConnections(row.id as string);
    results.push(profile);
  }
  stmt.free();
  return results;
}

export function updateProfile(id: string, updates: Partial<ProfileInput>): void {
  const fields: string[] = [];
  const values: any[] = [];

  if (updates.name !== undefined) {
    fields.push('name = ?');
    values.push(updates.name);
  }
  if (updates.description !== undefined) {
    fields.push('description = ?');
    values.push(updates.description);
  }
  if (updates.defaultConnectionId !== undefined) {
    fields.push('default_connection_id = ?');
    values.push(updates.defaultConnectionId);
  }

  if (fields.length > 0) {
    fields.push('updated_at = ?');
    values.push(getCurrentTimestamp());
    values.push(id);
    getDb().run(`UPDATE profiles SET ${fields.join(', ')} WHERE id = ?`, values);
  }

  if (updates.connectionIds !== undefined) {
    getDb().run('DELETE FROM profile_connections WHERE profile_id = ?', [id]);
    for (let i = 0; i < updates.connectionIds.length; i++) {
      getDb().run(
        `
        INSERT INTO profile_connections (profile_id, connection_id, display_order)
        VALUES (?, ?, ?)
      `,
        [id, updates.connectionIds[i], i],
      );
    }
  }

  saveDb();
}

export function deleteProfile(id: string): void {
  getDb().run('DELETE FROM profiles WHERE id = ?', [id]);
  saveDb();
}

// Settings operations
export function getSetting(key: string): string | null {
  const stmt = getDb().prepare('SELECT value FROM settings WHERE key = ?');
  stmt.bind([key]);
  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    return row.value as string | null;
  }
  stmt.free();
  return null;
}

export function setSetting(key: string, value: string | null): void {
  const now = getCurrentTimestamp();
  getDb().run(
    `
    INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `,
    [key, value, now],
  );
  saveDb();
}

export function getAllSettings(): Record<string, string | null> {
  const settings: Record<string, string | null> = {};
  const stmt = getDb().prepare('SELECT key, value FROM settings');
  while (stmt.step()) {
    const row = stmt.getAsObject();
    settings[row.key as string] = row.value as string | null;
  }
  stmt.free();
  return settings;
}

// ============================================
// Coach Learning Records Operations
// ============================================

function rowToCoachLearningRecord(row: any): CoachLearningRecord {
  return {
    id: row.id,
    topic: row.topic,
    content: row.content,
    quizCompleted: row.quiz_completed === 1,
    quizScore: row.quiz_score,
    createdAt: row.created_at,
  };
}

export function addCoachLearningRecord(input: CoachLearningRecordInput): string {
  const id = generateId();
  const now = getCurrentTimestamp();

  getDb().run(
    `
    INSERT INTO coach_learning_records (id, topic, content, created_at)
    VALUES (?, ?, ?, ?)
  `,
    [id, input.topic, input.content, now],
  );

  saveDb();
  return id;
}

export function updateCoachLearningQuiz(id: string, score: number): void {
  getDb().run('UPDATE coach_learning_records SET quiz_completed = 1, quiz_score = ? WHERE id = ?', [
    score,
    id,
  ]);
  saveDb();
}

export function listCoachLearningRecords(topic?: string): CoachLearningRecord[] {
  let sql = 'SELECT * FROM coach_learning_records';
  const values: any[] = [];

  if (topic) {
    sql += ' WHERE topic = ?';
    values.push(topic);
  }
  sql += ' ORDER BY created_at DESC';

  const results: CoachLearningRecord[] = [];
  const stmt = getDb().prepare(sql);
  stmt.bind(values);
  while (stmt.step()) {
    results.push(rowToCoachLearningRecord(stmt.getAsObject()));
  }
  stmt.free();
  return results;
}

// ============================================
// Learning Progress Operations
// ============================================

function rowToLearningProgress(row: any): LearningProgress {
  return {
    id: row.id,
    topic: row.topic,
    totalQueries: row.total_queries,
    correctAnswers: row.correct_answers,
    lastActivityAt: row.last_activity_at,
    createdAt: row.created_at,
  };
}

export function getLearningProgress(topic: string): LearningProgress | null {
  const stmt = getDb().prepare('SELECT * FROM learning_progress WHERE topic = ?');
  stmt.bind([topic]);
  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    return rowToLearningProgress(row);
  }
  stmt.free();
  return null;
}

export function updateLearningProgress(
  topic: string,
  incrementQueries: number = 0,
  incrementCorrect: number = 0,
): void {
  const now = getCurrentTimestamp();
  const existing = getLearningProgress(topic);

  if (existing) {
    getDb().run(
      `
      UPDATE learning_progress
      SET total_queries = total_queries + ?, correct_answers = correct_answers + ?, last_activity_at = ?
      WHERE topic = ?
    `,
      [incrementQueries, incrementCorrect, now, topic],
    );
  } else {
    const id = generateId();
    getDb().run(
      `
      INSERT INTO learning_progress (id, topic, total_queries, correct_answers, last_activity_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `,
      [id, topic, incrementQueries, incrementCorrect, now, now],
    );
  }

  saveDb();
}

export function listLearningProgress(): LearningProgress[] {
  const results: LearningProgress[] = [];
  const stmt = getDb().prepare('SELECT * FROM learning_progress ORDER BY last_activity_at DESC');
  while (stmt.step()) {
    results.push(rowToLearningProgress(stmt.getAsObject()));
  }
  stmt.free();
  return results;
}

// ============================================
// Masking Rules Operations
// ============================================

function rowToMaskingRule(row: any): MaskingRulePublic {
  return {
    id: row.id,
    name: row.name,
    enabled: row.enabled === 1,
    matchMode: row.match_mode || 'column',
    columnPattern: row.column_pattern ?? null,
    tablePattern: row.table_pattern ?? null,
    valuePattern: row.value_pattern ?? null,
    maskType: row.mask_type || 'replace',
    maskTemplate: row.mask_template ?? null,
    replaceWith: row.replace_with ?? null,
    preset: row.preset ?? null,
    priority: row.priority ?? 100,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listMaskingRules(): MaskingRulePublic[] {
  const results: MaskingRulePublic[] = [];
  const stmt = getDb().prepare('SELECT * FROM masking_rules ORDER BY priority ASC, name ASC');
  while (stmt.step()) {
    results.push(rowToMaskingRule(stmt.getAsObject()));
  }
  stmt.free();
  return results;
}

export function getMaskingRule(id: string): MaskingRulePublic | null {
  const stmt = getDb().prepare('SELECT * FROM masking_rules WHERE id = ?');
  stmt.bind([id]);
  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    return rowToMaskingRule(row);
  }
  stmt.free();
  return null;
}

export function addMaskingRule(input: MaskingRuleInput): string {
  const id = generateId();
  const now = getCurrentTimestamp();
  try {
    getDb().run(
      `
      INSERT INTO masking_rules (id, name, enabled, match_mode, column_pattern, table_pattern,
        value_pattern, mask_type, mask_template, replace_with, preset, priority, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      [
        id,
        input.name,
        input.enabled !== false ? 1 : 0,
        input.matchMode || 'column',
        input.columnPattern ?? null,
        input.tablePattern ?? null,
        input.valuePattern ?? null,
        input.maskType || 'replace',
        input.maskTemplate ?? null,
        input.replaceWith ?? '***',
        input.preset ?? null,
        input.priority ?? 100,
        now,
        now,
      ],
    );
    saveDb();
    return id;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes('UNIQUE constraint failed') || message.includes('masking_rules.name')) {
      throw new Error(`脱敏规则名称 "${input.name}" 已存在，请使用其他名称`);
    }
    throw err;
  }
}

export function updateMaskingRule(id: string, updates: Partial<MaskingRuleInput>): void {
  const fields: string[] = [];
  const values: any[] = [];

  if (updates.name !== undefined) {
    fields.push('name = ?');
    values.push(updates.name);
  }
  if (updates.enabled !== undefined) {
    fields.push('enabled = ?');
    values.push(updates.enabled ? 1 : 0);
  }
  if (updates.matchMode !== undefined) {
    fields.push('match_mode = ?');
    values.push(updates.matchMode);
  }
  if (updates.columnPattern !== undefined) {
    fields.push('column_pattern = ?');
    values.push(updates.columnPattern);
  }
  if (updates.tablePattern !== undefined) {
    fields.push('table_pattern = ?');
    values.push(updates.tablePattern);
  }
  if (updates.valuePattern !== undefined) {
    fields.push('value_pattern = ?');
    values.push(updates.valuePattern);
  }
  if (updates.maskType !== undefined) {
    fields.push('mask_type = ?');
    values.push(updates.maskType);
  }
  if (updates.maskTemplate !== undefined) {
    fields.push('mask_template = ?');
    values.push(updates.maskTemplate);
  }
  if (updates.replaceWith !== undefined) {
    fields.push('replace_with = ?');
    values.push(updates.replaceWith);
  }
  if (updates.preset !== undefined) {
    fields.push('preset = ?');
    values.push(updates.preset);
  }
  if (updates.priority !== undefined) {
    fields.push('priority = ?');
    values.push(updates.priority);
  }

  if (fields.length === 0) return;

  fields.push('updated_at = ?');
  values.push(getCurrentTimestamp());
  values.push(id);

  try {
    getDb().run(`UPDATE masking_rules SET ${fields.join(', ')} WHERE id = ?`, values);
    saveDb();
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes('UNIQUE constraint failed') || message.includes('masking_rules.name')) {
      throw new Error(`脱敏规则名称 "${updates.name}" 已存在，请使用其他名称`);
    }
    throw err;
  }
}

export function deleteMaskingRule(id: string): void {
  getDb().run('DELETE FROM masking_rules WHERE id = ?', [id]);
  saveDb();
}

// ============================================
// OpenObserve Config Operations
// ============================================

function rowToOpenObserve(row: any): OpenObservePublic {
  return {
    id: row.id,
    name: row.name,
    endpoint: row.endpoint,
    organization: row.organization || 'default',
    username: row.username,
    defaultStream: row.default_stream ?? null,
    maxRows: row.max_rows ?? 200,
    timeoutMs: row.timeout_ms ?? 30000,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Get decrypted password for an OpenObserve config (internal use only).
 */
export function getOpenObservePassword(id: string): string | null {
  const stmt = getDb().prepare('SELECT password_encrypted FROM openobserve_configs WHERE id = ?');
  stmt.bind([id]);
  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    return row.password_encrypted ? decrypt(row.password_encrypted as string, masterKey) : null;
  }
  stmt.free();
  return null;
}

export function listOpenObserve(): OpenObservePublic[] {
  const results: OpenObservePublic[] = [];
  const stmt = getDb().prepare('SELECT * FROM openobserve_configs ORDER BY name');
  while (stmt.step()) {
    results.push(rowToOpenObserve(stmt.getAsObject()));
  }
  stmt.free();
  return results;
}

export function getOpenObserve(id: string): OpenObservePublic | null {
  const stmt = getDb().prepare('SELECT * FROM openobserve_configs WHERE id = ?');
  stmt.bind([id]);
  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    return rowToOpenObserve(row);
  }
  stmt.free();
  return null;
}

export function addOpenObserve(input: OpenObserveInput): string {
  const id = generateId();
  const now = getCurrentTimestamp();
  const passwordEncrypted = input.password ? encrypt(input.password, masterKey) : null;
  try {
    getDb().run(
      `
      INSERT INTO openobserve_configs (id, name, endpoint, organization, username, password_encrypted,
        default_stream, max_rows, timeout_ms, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      [
        id,
        input.name,
        input.endpoint,
        input.organization || 'default',
        input.username,
        passwordEncrypted,
        input.defaultStream ?? null,
        input.maxRows ?? 200,
        input.timeoutMs ?? 30000,
        now,
        now,
      ],
    );
    saveDb();
    return id;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    if (
      message.includes('UNIQUE constraint failed') ||
      message.includes('openobserve_configs.name')
    ) {
      throw new Error(`OpenObserve 配置名称 "${input.name}" 已存在，请使用其他名称`);
    }
    throw err;
  }
}

export function updateOpenObserve(id: string, updates: Partial<OpenObserveInput>): void {
  const fields: string[] = [];
  const values: any[] = [];

  if (updates.name !== undefined) {
    fields.push('name = ?');
    values.push(updates.name);
  }
  if (updates.endpoint !== undefined) {
    fields.push('endpoint = ?');
    values.push(updates.endpoint);
  }
  if (updates.organization !== undefined) {
    fields.push('organization = ?');
    values.push(updates.organization);
  }
  if (updates.username !== undefined) {
    fields.push('username = ?');
    values.push(updates.username);
  }
  if (updates.password !== undefined) {
    fields.push('password_encrypted = ?');
    values.push(updates.password ? encrypt(updates.password, masterKey) : null);
  }
  if (updates.defaultStream !== undefined) {
    fields.push('default_stream = ?');
    values.push(updates.defaultStream);
  }
  if (updates.maxRows !== undefined) {
    fields.push('max_rows = ?');
    values.push(updates.maxRows);
  }
  if (updates.timeoutMs !== undefined) {
    fields.push('timeout_ms = ?');
    values.push(updates.timeoutMs);
  }

  if (fields.length === 0) return;

  fields.push('updated_at = ?');
  values.push(getCurrentTimestamp());
  values.push(id);

  try {
    getDb().run(`UPDATE openobserve_configs SET ${fields.join(', ')} WHERE id = ?`, values);
    saveDb();
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    if (
      message.includes('UNIQUE constraint failed') ||
      message.includes('openobserve_configs.name')
    ) {
      throw new Error(`OpenObserve 配置名称 "${updates.name}" 已存在，请使用其他名称`);
    }
    throw err;
  }
}

export function deleteOpenObserve(id: string): void {
  getDb().run('DELETE FROM openobserve_configs WHERE id = ?', [id]);
  saveDb();
}

/**
 * Close the storage database and release resources
 * Should be called on app exit to prevent memory leaks
 */
export function closeStorage(): void {
  if (db) {
    try {
      saveDb(); // Save any pending changes
      db.close();
    } catch (err) {
      console.error('[storage] Failed to close database:', err);
    } finally {
      db = null;
      initPromise = null;
      initError = null;
      // Best-effort: clear sensitive values and paths from memory.
      masterKey = '';
      dbPath = '';
    }
  }
}
