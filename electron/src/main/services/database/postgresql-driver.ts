/**
 * PostgreSQL Driver
 * Dynamically loaded - pg package is optional
 */
import type { DatabaseDriver, BaseConnectionConfig, ConnectionTestResult } from './types';

export class PostgreSQLDriver implements DatabaseDriver {
  type = 'postgresql' as const;
  private pg: any = null;

  private async getDriver(): Promise<any> {
    if (!this.pg) {
      try {
        // Use dynamic require to avoid TypeScript compile-time checks
        this.pg = require('pg');
      } catch {
        throw new Error('PostgreSQL 驱动未安装。请运行: npm install pg');
      }
    }
    return this.pg;
  }

  async testConnection(config: BaseConnectionConfig): Promise<ConnectionTestResult> {
    try {
      const pg = await this.getDriver();
      const fs = require('fs');

      const client = new pg.Client({
        host: config.host || 'localhost',
        port: config.port || 5432,
        user: config.username,
        password: config.password,
        database: config.database || 'postgres',
        ssl: config.sslEnabled
          ? {
              ca: config.sslCaPath ? fs.readFileSync(config.sslCaPath, 'utf8') : undefined,
              rejectUnauthorized: config.sslRejectUnauthorized !== false,
            }
          : undefined,
        connectionTimeoutMillis: config.connectTimeout || 10000,
      });

      await client.connect();
      const result = await client.query('SELECT version()');
      const version = result.rows[0]?.version || 'Unknown';
      await client.end();

      // Extract just the version number
      const versionMatch = version.match(/PostgreSQL ([\d.]+)/);
      const shortVersion = versionMatch ? `PostgreSQL ${versionMatch[1]}` : version;

      return {
        success: true,
        message: '连接成功',
        version: shortVersion,
      };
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

export const postgresqlDriver = new PostgreSQLDriver();
