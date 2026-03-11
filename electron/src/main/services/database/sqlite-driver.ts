/**
 * SQLite Driver
 * Uses sql.js for validation in the Electron main process (no native deps).
 *
 * Note: The MCP server uses better-sqlite3 (native) for performance. For
 * read-only safety, this driver requires the DB file to already exist.
 */
import type { DatabaseDriver, BaseConnectionConfig, ConnectionTestResult } from './types';
import initSqlJs from 'sql.js';

let sqlJsInit: ReturnType<typeof initSqlJs> | null = null;

async function getSqlJs() {
  if (!sqlJsInit) {
    sqlJsInit = initSqlJs();
  }
  return sqlJsInit;
}

export class SQLiteDriver implements DatabaseDriver {
  type = 'sqlite' as const;

  async testConnection(config: BaseConnectionConfig): Promise<ConnectionTestResult> {
    try {
      const fs = require('fs');
      const path = require('path');

      if (!config.filePath) {
        return {
          success: false,
          error: '请指定数据库文件路径',
        };
      }

      const filePath = config.filePath;
      const dir = path.dirname(filePath);

      // Ensure directory exists
      if (!fs.existsSync(dir)) {
        return {
          success: false,
          error: `目录不存在: ${dir}`,
        };
      }

      // Check if file exists
      if (!fs.existsSync(filePath)) {
        return {
          success: false,
          error: '数据库文件不存在。只读模式不支持自动创建，请选择已存在的 SQLite 文件。',
        };
      }

      const SQL = await getSqlJs();
      const buffer = fs.readFileSync(filePath);
      const db = new SQL.Database(buffer);
      try {
        const stmt = db.prepare('SELECT sqlite_version() as version');
        try {
          stmt.step();
          const row = stmt.getAsObject() as { version?: unknown };
          const v = row?.version;
          const version = typeof v === 'string' ? `SQLite ${v}` : 'SQLite';
          return {
            success: true,
            message: '连接成功',
            version,
          };
        } finally {
          stmt.free();
        }
      } finally {
        db.close();
      }
    } catch (error: any) {
      return {
        success: false,
        error: error.message || '连接失败',
      };
    }
  }

  async getVersion(config: BaseConnectionConfig): Promise<string> {
    const result = await this.testConnection(config);
    return result.version || 'Unknown';
  }
}

export const sqliteDriver = new SQLiteDriver();
