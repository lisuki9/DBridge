/**
 * Database Driver Abstraction Layer
 * Supports dynamic loading of database drivers
 */

import type { DatabaseType } from '@dbridge/common';
export type { DatabaseType };

// Database type metadata
export interface DatabaseTypeInfo {
  id: DatabaseType;
  name: string;
  description: string;
  defaultPort: number;
  icon: string; // Ant Design icon name
  npmPackage: string;
  supportsSSL: boolean;
  supportsDatabase: boolean;
  supportsSchema: boolean;
  placeholderHost: string;
}

// All supported database types
export const DATABASE_TYPES: Record<DatabaseType, DatabaseTypeInfo> = {
  mysql: {
    id: 'mysql',
    name: 'MySQL',
    description: '流行的开源关系型数据库',
    defaultPort: 3306,
    icon: 'DatabaseOutlined',
    npmPackage: 'mysql2',
    supportsSSL: true,
    supportsDatabase: true,
    supportsSchema: false,
    placeholderHost: 'localhost',
  },
  mariadb: {
    id: 'mariadb',
    name: 'MariaDB',
    description: 'MySQL 的开源分支',
    defaultPort: 3306,
    icon: 'DatabaseOutlined',
    npmPackage: 'mysql2',
    supportsSSL: true,
    supportsDatabase: true,
    supportsSchema: false,
    placeholderHost: 'localhost',
  },
  postgresql: {
    id: 'postgresql',
    name: 'PostgreSQL',
    description: '强大的开源对象关系型数据库',
    defaultPort: 5432,
    icon: 'DatabaseOutlined',
    npmPackage: 'pg',
    supportsSSL: true,
    supportsDatabase: true,
    supportsSchema: true,
    placeholderHost: 'localhost',
  },
  sqlite: {
    id: 'sqlite',
    name: 'SQLite',
    description: '轻量级嵌入式数据库',
    defaultPort: 0,
    icon: 'FileOutlined',
    npmPackage: 'better-sqlite3',
    supportsSSL: false,
    supportsDatabase: false,
    supportsSchema: false,
    placeholderHost: '',
  },
  mongodb: {
    id: 'mongodb',
    name: 'MongoDB',
    description: '流行的 NoSQL 文档数据库',
    defaultPort: 27017,
    icon: 'ClusterOutlined',
    npmPackage: 'mongodb',
    supportsSSL: true,
    supportsDatabase: true,
    supportsSchema: false,
    placeholderHost: 'localhost',
  },
};

// Get database type info
export function getDatabaseTypeInfo(type: DatabaseType): DatabaseTypeInfo {
  return DATABASE_TYPES[type] || DATABASE_TYPES.mysql;
}

// Get all database types as array
export function getAllDatabaseTypes(): DatabaseTypeInfo[] {
  return Object.values(DATABASE_TYPES);
}

// Connection test result
export interface ConnectionTestResult {
  success: boolean;
  message?: string;
  error?: string;
  version?: string;
}

// Base connection config
export interface BaseConnectionConfig {
  type: DatabaseType;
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
  // Common options
  connectTimeout?: number;
}

// Abstract database driver interface
export interface DatabaseDriver {
  type: DatabaseType;
  testConnection(config: BaseConnectionConfig): Promise<ConnectionTestResult>;
  getVersion(config: BaseConnectionConfig): Promise<string>;
}
