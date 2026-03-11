/**
 * MySQL/MariaDB Driver
 */
import type { DatabaseDriver, BaseConnectionConfig, ConnectionTestResult } from './types';

export class MySQLDriver implements DatabaseDriver {
  type = 'mysql' as const;
  private mysql: typeof import('mysql2/promise') | null = null;

  private async getDriver() {
    if (!this.mysql) {
      this.mysql = await import('mysql2/promise');
    }
    return this.mysql;
  }

  async testConnection(config: BaseConnectionConfig): Promise<ConnectionTestResult> {
    const mysql = await this.getDriver();
    const fs = await import('fs');
    let connection: Awaited<ReturnType<typeof mysql.createConnection>> | null = null;

    try {
      connection = await mysql.createConnection({
        host: config.host || '127.0.0.1',
        port: config.port || 3306,
        user: config.username,
        password: config.password,
        database: config.database,
        ssl: config.sslEnabled
          ? {
              ca: config.sslCaPath ? fs.readFileSync(config.sslCaPath) : undefined,
              rejectUnauthorized: config.sslRejectUnauthorized !== false,
            }
          : undefined,
        connectTimeout: config.connectTimeout || 10000,
      });

      const [rows] = await connection.query('SELECT VERSION() as version');
      const version = (rows as any)[0]?.version || 'Unknown';

      return {
        success: true,
        message: '连接成功',
        version,
      };
    } catch (error: any) {
      return {
        success: false,
        error: error.message || '连接失败',
      };
    } finally {
      // Always close connection to prevent leaks
      if (connection) {
        try {
          await connection.end();
        } catch {
          // Ignore close errors
        }
      }
    }
  }

  async getVersion(config: BaseConnectionConfig): Promise<string> {
    const result = await this.testConnection(config);
    return result.version || 'Unknown';
  }
}

export const mysqlDriver = new MySQLDriver();
