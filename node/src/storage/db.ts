/**
 * SQLite Configuration Storage using sql.js (pure JavaScript SQLite)
 * Manages MySQL connection configurations with encrypted passwords
 */
import initSqlJs from 'sql.js';
import type { Database as SqlJsDatabase } from 'sql.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encrypt, decrypt } from './crypto.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Type definitions
export interface ConnectionInput {
  name: string;
  host?: string;
  port?: number;
  username: string;
  password?: string;
  database?: string;
  sslEnabled?: boolean;
  sslCaPath?: string;
  sslRejectUnauthorized?: boolean;
  poolSize?: number;
  selectLimit?: number;
  maxResultRows?: number;
  queryTimeoutMs?: number;
}

export interface Connection extends ConnectionInput {
  id: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProfileInput {
  name: string;
  description?: string;
  defaultConnectionId?: string;
  connectionIds?: string[];
}

export interface Profile {
  id: string;
  name: string;
  description: string | null;
  defaultConnectionId: string | null;
  createdAt: string;
  updatedAt: string;
  connections?: Connection[];
}

export interface Setting {
  key: string;
  value: string | null;
  updatedAt: string;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS connections (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  host TEXT NOT NULL DEFAULT '127.0.0.1',
  port INTEGER NOT NULL DEFAULT 3306,
  username TEXT NOT NULL,
  password_encrypted TEXT,
  database_name TEXT,
  ssl_enabled INTEGER DEFAULT 0,
  ssl_ca_path TEXT,
  ssl_reject_unauthorized INTEGER DEFAULT 1,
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

CREATE INDEX IF NOT EXISTS idx_connections_name ON connections(name);
CREATE INDEX IF NOT EXISTS idx_profiles_name ON profiles(name);
`;

/**
 * Configuration Storage using SQLite (sql.js)
 */
export class ConfigStorage {
  private db: SqlJsDatabase | null = null;
  private dbPath: string;
  private masterKey: string;
  private initPromise: Promise<void>;

  constructor(dbPath: string, masterKey: string) {
    this.dbPath = dbPath;
    this.masterKey = masterKey;

    // Ensure directory exists
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }

    this.initPromise = this.init();
  }

  private async init(): Promise<void> {
    const SQL = await initSqlJs();

    // Load existing database or create new one
    if (fs.existsSync(this.dbPath)) {
      const buffer = fs.readFileSync(this.dbPath);
      this.db = new SQL.Database(buffer);
    } else {
      this.db = new SQL.Database();
    }

    // Initialize schema
    this.db.run(SCHEMA);
    this.save();
  }

  private async ensureInit(): Promise<SqlJsDatabase> {
    await this.initPromise;
    if (!this.db) throw new Error('Database not initialized');
    return this.db;
  }

  private save(): void {
    if (!this.db) return;
    const data = this.db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(this.dbPath, buffer);
  }

  private generateId(): string {
    return crypto.randomUUID();
  }

  private getCurrentTimestamp(): string {
    return new Date().toISOString();
  }

  // ==================== Connection Management ====================

  async addConnection(input: ConnectionInput): Promise<string> {
    const db = await this.ensureInit();
    const id = this.generateId();
    const passwordEncrypted = input.password
      ? encrypt(input.password, this.masterKey)
      : null;
    const now = this.getCurrentTimestamp();

    db.run(`
      INSERT INTO connections (
        id, name, host, port, username, password_encrypted,
        database_name, ssl_enabled, ssl_ca_path, ssl_reject_unauthorized,
        pool_size, select_limit, max_result_rows, query_timeout_ms,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      id,
      input.name,
      input.host ?? '127.0.0.1',
      input.port ?? 3306,
      input.username,
      passwordEncrypted,
      input.database ?? null,
      input.sslEnabled ? 1 : 0,
      input.sslCaPath ?? null,
      input.sslRejectUnauthorized !== false ? 1 : 0,
      input.poolSize ?? 4,
      input.selectLimit ?? 1000,
      input.maxResultRows ?? 200,
      input.queryTimeoutMs ?? 30000,
      now,
      now,
    ]);

    this.save();
    return id;
  }

  async getConnection(id: string): Promise<Connection | null> {
    const db = await this.ensureInit();
    const stmt = db.prepare('SELECT * FROM connections WHERE id = ?');
    stmt.bind([id]);
    if (stmt.step()) {
      const row = stmt.getAsObject();
      stmt.free();
      return this.rowToConnection(row);
    }
    stmt.free();
    return null;
  }

  async getConnectionByName(name: string): Promise<Connection | null> {
    const db = await this.ensureInit();
    const stmt = db.prepare('SELECT * FROM connections WHERE name = ?');
    stmt.bind([name]);
    if (stmt.step()) {
      const row = stmt.getAsObject();
      stmt.free();
      return this.rowToConnection(row);
    }
    stmt.free();
    return null;
  }

  async listConnections(): Promise<Connection[]> {
    const db = await this.ensureInit();
    const results: Connection[] = [];
    const stmt = db.prepare('SELECT * FROM connections ORDER BY name');
    while (stmt.step()) {
      results.push(this.rowToConnection(stmt.getAsObject()));
    }
    stmt.free();
    return results;
  }

  async updateConnection(id: string, updates: Partial<ConnectionInput>): Promise<void> {
    const db = await this.ensureInit();
    const fields: string[] = [];
    const values: any[] = [];

    if (updates.name !== undefined) { fields.push('name = ?'); values.push(updates.name); }
    if (updates.host !== undefined) { fields.push('host = ?'); values.push(updates.host); }
    if (updates.port !== undefined) { fields.push('port = ?'); values.push(updates.port); }
    if (updates.username !== undefined) { fields.push('username = ?'); values.push(updates.username); }
    if (updates.password !== undefined) {
      fields.push('password_encrypted = ?');
      values.push(updates.password ? encrypt(updates.password, this.masterKey) : null);
    }
    if (updates.database !== undefined) { fields.push('database_name = ?'); values.push(updates.database); }
    if (updates.sslEnabled !== undefined) { fields.push('ssl_enabled = ?'); values.push(updates.sslEnabled ? 1 : 0); }
    if (updates.sslCaPath !== undefined) { fields.push('ssl_ca_path = ?'); values.push(updates.sslCaPath); }
    if (updates.sslRejectUnauthorized !== undefined) {
      fields.push('ssl_reject_unauthorized = ?');
      values.push(updates.sslRejectUnauthorized ? 1 : 0);
    }
    if (updates.poolSize !== undefined) { fields.push('pool_size = ?'); values.push(updates.poolSize); }
    if (updates.selectLimit !== undefined) { fields.push('select_limit = ?'); values.push(updates.selectLimit); }
    if (updates.maxResultRows !== undefined) { fields.push('max_result_rows = ?'); values.push(updates.maxResultRows); }
    if (updates.queryTimeoutMs !== undefined) { fields.push('query_timeout_ms = ?'); values.push(updates.queryTimeoutMs); }

    if (fields.length === 0) return;

    fields.push('updated_at = ?');
    values.push(this.getCurrentTimestamp());
    values.push(id);

    db.run(`UPDATE connections SET ${fields.join(', ')} WHERE id = ?`, values);
    this.save();
  }

  async deleteConnection(id: string): Promise<void> {
    const db = await this.ensureInit();
    db.run('DELETE FROM connections WHERE id = ?', [id]);
    this.save();
  }

  private rowToConnection(row: any): Connection {
    return {
      id: row.id,
      name: row.name,
      host: row.host,
      port: row.port,
      username: row.username,
      password: row.password_encrypted
        ? decrypt(row.password_encrypted, this.masterKey)
        : undefined,
      database: row.database_name ?? undefined,
      sslEnabled: row.ssl_enabled === 1,
      sslCaPath: row.ssl_ca_path ?? undefined,
      sslRejectUnauthorized: row.ssl_reject_unauthorized === 1,
      poolSize: row.pool_size,
      selectLimit: row.select_limit,
      maxResultRows: row.max_result_rows,
      queryTimeoutMs: row.query_timeout_ms,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  // ==================== Profile Management ====================

  async addProfile(input: ProfileInput): Promise<string> {
    const db = await this.ensureInit();
    const id = this.generateId();
    const now = this.getCurrentTimestamp();

    db.run(`
      INSERT INTO profiles (id, name, description, default_connection_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `, [id, input.name, input.description ?? null, input.defaultConnectionId ?? null, now, now]);

    if (input.connectionIds && input.connectionIds.length > 0) {
      for (let i = 0; i < input.connectionIds.length; i++) {
        db.run(`
          INSERT INTO profile_connections (profile_id, connection_id, display_order)
          VALUES (?, ?, ?)
        `, [id, input.connectionIds[i], i]);
      }
    }

    this.save();
    return id;
  }

  async getProfile(id: string): Promise<Profile | null> {
    const db = await this.ensureInit();
    const stmt = db.prepare('SELECT * FROM profiles WHERE id = ?');
    stmt.bind([id]);
    if (stmt.step()) {
      const row = stmt.getAsObject();
      stmt.free();
      const profile = this.rowToProfile(row);
      profile.connections = await this.getProfileConnections(id);
      return profile;
    }
    stmt.free();
    return null;
  }

  async getProfileByName(name: string): Promise<Profile | null> {
    const db = await this.ensureInit();
    const stmt = db.prepare('SELECT * FROM profiles WHERE name = ?');
    stmt.bind([name]);
    if (stmt.step()) {
      const row = stmt.getAsObject();
      stmt.free();
      const profile = this.rowToProfile(row);
      profile.connections = await this.getProfileConnections(row.id as string);
      return profile;
    }
    stmt.free();
    return null;
  }

  async listProfiles(): Promise<Profile[]> {
    const db = await this.ensureInit();
    const results: Profile[] = [];
    const stmt = db.prepare('SELECT * FROM profiles ORDER BY name');
    while (stmt.step()) {
      const row = stmt.getAsObject();
      const profile = this.rowToProfile(row);
      profile.connections = await this.getProfileConnections(row.id as string);
      results.push(profile);
    }
    stmt.free();
    return results;
  }

  async updateProfile(id: string, updates: Partial<ProfileInput>): Promise<void> {
    const db = await this.ensureInit();
    const fields: string[] = [];
    const values: any[] = [];

    if (updates.name !== undefined) { fields.push('name = ?'); values.push(updates.name); }
    if (updates.description !== undefined) { fields.push('description = ?'); values.push(updates.description); }
    if (updates.defaultConnectionId !== undefined) {
      fields.push('default_connection_id = ?');
      values.push(updates.defaultConnectionId);
    }

    if (fields.length > 0) {
      fields.push('updated_at = ?');
      values.push(this.getCurrentTimestamp());
      values.push(id);
      db.run(`UPDATE profiles SET ${fields.join(', ')} WHERE id = ?`, values);
    }

    if (updates.connectionIds !== undefined) {
      db.run('DELETE FROM profile_connections WHERE profile_id = ?', [id]);
      for (let i = 0; i < updates.connectionIds.length; i++) {
        db.run(`
          INSERT INTO profile_connections (profile_id, connection_id, display_order)
          VALUES (?, ?, ?)
        `, [id, updates.connectionIds[i], i]);
      }
    }

    this.save();
  }

  async deleteProfile(id: string): Promise<void> {
    const db = await this.ensureInit();
    db.run('DELETE FROM profiles WHERE id = ?', [id]);
    this.save();
  }

  private async getProfileConnections(profileId: string): Promise<Connection[]> {
    const db = await this.ensureInit();
    const results: Connection[] = [];
    const stmt = db.prepare(`
      SELECT c.* FROM connections c
      JOIN profile_connections pc ON c.id = pc.connection_id
      WHERE pc.profile_id = ?
      ORDER BY pc.display_order
    `);
    stmt.bind([profileId]);
    while (stmt.step()) {
      results.push(this.rowToConnection(stmt.getAsObject()));
    }
    stmt.free();
    return results;
  }

  private rowToProfile(row: any): Profile {
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      defaultConnectionId: row.default_connection_id,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  // ==================== Settings Management ====================

  async getSetting(key: string): Promise<string | null> {
    const db = await this.ensureInit();
    const stmt = db.prepare('SELECT value FROM settings WHERE key = ?');
    stmt.bind([key]);
    if (stmt.step()) {
      const row = stmt.getAsObject();
      stmt.free();
      return row.value as string | null;
    }
    stmt.free();
    return null;
  }

  async setSetting(key: string, value: string | null): Promise<void> {
    const db = await this.ensureInit();
    const now = this.getCurrentTimestamp();
    db.run(`
      INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
    `, [key, value, now]);
    this.save();
  }

  async getAllSettings(): Promise<Record<string, string | null>> {
    const db = await this.ensureInit();
    const settings: Record<string, string | null> = {};
    const stmt = db.prepare('SELECT key, value FROM settings');
    while (stmt.step()) {
      const row = stmt.getAsObject();
      settings[row.key as string] = row.value as string | null;
    }
    stmt.free();
    return settings;
  }

  // ==================== Utility Methods ====================

  close(): void {
    if (this.db) {
      this.save();
      this.db.close();
      this.db = null;
    }
  }

  async exportData(): Promise<{
    connections: Connection[];
    profiles: Profile[];
    settings: Record<string, string | null>;
  }> {
    return {
      connections: await this.listConnections(),
      profiles: await this.listProfiles(),
      settings: await this.getAllSettings(),
    };
  }

  async importData(data: {
    connections?: ConnectionInput[];
    profiles?: ProfileInput[];
    settings?: Record<string, string | null>;
  }): Promise<void> {
    if (data.connections) {
      for (const conn of data.connections) {
        const existing = await this.getConnectionByName(conn.name);
        if (!existing) {
          await this.addConnection(conn);
        }
      }
    }

    if (data.profiles) {
      for (const profile of data.profiles) {
        const existing = await this.getProfileByName(profile.name);
        if (!existing) {
          await this.addProfile(profile);
        }
      }
    }

    if (data.settings) {
      for (const [key, value] of Object.entries(data.settings)) {
        await this.setSetting(key, value);
      }
    }
  }
}
