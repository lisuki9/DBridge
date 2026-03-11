/**
 * IPC Handlers for Connection Management
 */
import { ipcMain } from 'electron';
import {
  listConnections,
  getConnection,
  addConnection,
  updateConnection,
  deleteConnection,
  type ConnectionInput,
  type Connection as StoredConnection,
  waitForStorageReady,
} from '../services/storage';
import {
  testConnection as testDbConnection,
  DATABASE_TYPES,
  getAllDatabaseTypes,
} from '../services/database';
import type { DatabaseType } from '../services/database/types';
import { createErrorResponse, isValidUUID, validateConnectionInput } from '../utils/security';
import type { ConnectionPublic } from '@dbridge/common';

function toConnectionPublic(conn: StoredConnection): ConnectionPublic {
  const { password: _password, ...rest } = conn;
  return {
    ...rest,
    // Ensure required public fields are always present for the renderer.
    type: (rest.type || 'mysql') as ConnectionPublic['type'],
    sslEnabled: !!rest.sslEnabled,
    sslRejectUnauthorized: rest.sslRejectUnauthorized !== false,
    poolSize: rest.poolSize ?? 4,
    selectLimit: rest.selectLimit ?? 1000,
    maxResultRows: rest.maxResultRows ?? 200,
    queryTimeoutMs: rest.queryTimeoutMs ?? 30000,
  };
}

export function setupConnectionHandlers() {
  // List all connections
  ipcMain.handle('connections:list', async () => {
    try {
      await waitForStorageReady();
      return { success: true, data: listConnections().map(toConnectionPublic) };
    } catch (error: unknown) {
      return createErrorResponse(error);
    }
  });

  // Get a single connection
  ipcMain.handle('connections:get', async (_, id: string) => {
    try {
      await waitForStorageReady();
      // Security: validate ID format
      if (!id || typeof id !== 'string' || !isValidUUID(id)) {
        return { success: false, error: 'Invalid connection ID' };
      }
      const conn = getConnection(id);
      if (!conn) {
        return { success: false, error: 'Connection not found' };
      }
      return { success: true, data: toConnectionPublic(conn) };
    } catch (error: unknown) {
      return createErrorResponse(error);
    }
  });

  // Create a new connection
  ipcMain.handle('connections:create', async (_, data: ConnectionInput) => {
    try {
      await waitForStorageReady();

      // Security: validate input
      const validationError = validateConnectionInput(data as unknown as Record<string, unknown>);
      if (validationError) {
        return { success: false, error: validationError };
      }
      const id = addConnection(data);
      return { success: true, data: { id } };
    } catch (error: unknown) {
      return createErrorResponse(error);
    }
  });

  // Update a connection
  ipcMain.handle('connections:update', async (_, id: string, data: Partial<ConnectionInput>) => {
    try {
      await waitForStorageReady();
      // Security: validate ID format
      if (!id || typeof id !== 'string' || !isValidUUID(id)) {
        return { success: false, error: 'Invalid connection ID' };
      }
      // Security: validate input (partial validation for updates)
      if (data.name !== undefined) {
        const validationError = validateConnectionInput({ name: data.name } as Record<
          string,
          unknown
        >);
        if (validationError) {
          return { success: false, error: validationError };
        }
      }
      updateConnection(id, data);
      return { success: true };
    } catch (error: unknown) {
      return createErrorResponse(error);
    }
  });

  // Delete a connection
  ipcMain.handle('connections:delete', async (_, id: string) => {
    try {
      await waitForStorageReady();
      // Security: validate ID format
      if (!id || typeof id !== 'string' || !isValidUUID(id)) {
        return { success: false, error: 'Invalid connection ID' };
      }
      deleteConnection(id);
      return { success: true };
    } catch (error: unknown) {
      return createErrorResponse(error);
    }
  });

  // Test a connection (supports all database types)
  ipcMain.handle('connections:test', async (_, id: string) => {
    try {
      await waitForStorageReady();
      // Security: validate ID format
      if (!id || typeof id !== 'string' || !isValidUUID(id)) {
        return { success: false, error: 'Invalid connection ID' };
      }
      const conn = getConnection(id);
      if (!conn) {
        return { success: false, error: 'Connection not found' };
      }

      const dbType = (conn.type || 'mysql') as DatabaseType;
      const result = await testDbConnection(dbType, {
        type: dbType,
        host: conn.host,
        port: conn.port,
        username: conn.username,
        password: conn.password,
        database: conn.database,
        sslEnabled: conn.sslEnabled,
        sslCaPath: conn.sslCaPath,
        sslRejectUnauthorized: conn.sslRejectUnauthorized,
        schema: conn.schema,
        filePath: conn.filePath,
        authSource: conn.authSource,
        replicaSet: conn.replicaSet,
        connectTimeout: 10000,
      });

      if (result.success) {
        return {
          success: true,
          data: { message: result.message || '连接成功', version: result.version },
        };
      } else {
        return { success: false, error: result.error || '连接失败' };
      }
    } catch (error: unknown) {
      return createErrorResponse(error);
    }
  });

  // Get supported database types
  ipcMain.handle('connections:getDatabaseTypes', async () => {
    try {
      return { success: true, data: getAllDatabaseTypes() };
    } catch (error: unknown) {
      return createErrorResponse(error);
    }
  });

  // Get database type info
  ipcMain.handle('connections:getDatabaseTypeInfo', async (_, type: DatabaseType) => {
    try {
      // Security: validate type is a known database type
      if (!type || typeof type !== 'string' || !DATABASE_TYPES[type]) {
        return { success: false, error: 'Unknown database type' };
      }
      const info = DATABASE_TYPES[type];
      return { success: true, data: info };
    } catch (error: unknown) {
      return createErrorResponse(error);
    }
  });
}
