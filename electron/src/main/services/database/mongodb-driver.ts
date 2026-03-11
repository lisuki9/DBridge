/**
 * MongoDB Driver
 * Dynamically loaded - mongodb package is optional
 */
import type { DatabaseDriver, BaseConnectionConfig, ConnectionTestResult } from './types';

export class MongoDBDriver implements DatabaseDriver {
  type = 'mongodb' as const;
  private mongodb: any = null;

  private async getDriver(): Promise<any> {
    if (!this.mongodb) {
      try {
        // Use dynamic require to avoid TypeScript compile-time checks
        this.mongodb = require('mongodb');
      } catch {
        throw new Error('MongoDB 驱动未安装。请运行: npm install mongodb');
      }
    }
    return this.mongodb;
  }

  private shouldUseSrv(config: BaseConnectionConfig, host: string): boolean {
    if (!config.sslEnabled) return false;
    const h = host.toLowerCase();
    // SRV is most commonly used for MongoDB Atlas. Avoid forcing SRV for local/IP hosts.
    if (h === 'localhost') return false;
    if (h.includes(',')) return false; // Multi-host seed lists are not SRV.
    return h.endsWith('.mongodb.net') || h.includes('.mongodb.net');
  }

  private buildConnectionString(config: BaseConnectionConfig): string {
    const host = config.host || 'localhost';
    const useSrv = this.shouldUseSrv(config, host);
    const protocol = useSrv ? 'mongodb+srv' : 'mongodb';
    const auth =
      config.username && config.password
        ? `${encodeURIComponent(config.username)}:${encodeURIComponent(config.password)}@`
        : '';
    const database = config.database || 'admin';

    let uri = `${protocol}://${auth}${host}`;
    if (!useSrv) {
      const port = config.port || 27017;
      uri += `:${port}`;
    }
    uri += `/${database}`;

    const params: string[] = [];
    if (config.authSource) {
      params.push(`authSource=${encodeURIComponent(config.authSource)}`);
    }
    if (config.replicaSet) {
      params.push(`replicaSet=${encodeURIComponent(config.replicaSet)}`);
    }
    if (params.length > 0) {
      uri += `?${params.join('&')}`;
    }

    return uri;
  }

  async testConnection(config: BaseConnectionConfig): Promise<ConnectionTestResult> {
    try {
      const mongodb = await this.getDriver();
      const uri = this.buildConnectionString(config);

      const clientOptions: any = {
        serverSelectionTimeoutMS: config.connectTimeout || 10000,
        connectTimeoutMS: config.connectTimeout || 10000,
      };
      if (config.sslEnabled) {
        clientOptions.tls = true;
        if (config.sslCaPath) {
          clientOptions.tlsCAFile = config.sslCaPath;
        }
        if (config.sslRejectUnauthorized === false) {
          clientOptions.tlsAllowInvalidCertificates = true;
        }
      }

      const client = new mongodb.MongoClient(uri, clientOptions);

      await client.connect();
      const admin = client.db().admin();
      const info = await admin.serverInfo();
      const version = `MongoDB ${info.version}`;
      await client.close();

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
    }
  }

  async getVersion(config: BaseConnectionConfig): Promise<string> {
    const result = await this.testConnection(config);
    return result.version || 'Unknown';
  }
}

export const mongodbDriver = new MongoDBDriver();
