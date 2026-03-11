/**
 * IPC Handlers for Profile Management
 */
import { ipcMain } from 'electron';
import {
  listProfiles,
  getProfile,
  getConnection,
  addProfile,
  updateProfile,
  deleteProfile,
  type ProfileInput,
  type Profile as StoredProfile,
  type Connection as StoredConnection,
  waitForStorageReady,
} from '../services/storage';
import {
  createErrorResponse,
  isValidUUID,
  validateProfileInput,
} from '../utils/security';
import type { ConnectionPublic, ProfilePublic } from '@dbridge/common';

function normalizeConnectionType(type: unknown): string {
  const t = typeof type === 'string' ? type : '';
  // Treat MariaDB as MySQL dialect for the "no mixing types in a profile" rule.
  if (t === 'mariadb') return 'mysql';
  return t || 'mysql';
}

function validateProfileConnectionTypes(connectionIds: string[] | undefined): string | null {
  if (!connectionIds || connectionIds.length === 0) return null;

  const types = new Set<string>();

  for (const id of connectionIds) {
    const conn = getConnection(id);
    if (!conn) return `Connection not found: ${id}`;
    types.add(normalizeConnectionType(conn.type));
  }

  if (types.size > 1) {
    return `A profile cannot mix database types. Got: ${Array.from(types).sort().join(', ')}`;
  }

  return null;
}

function toConnectionPublic(conn: StoredConnection): ConnectionPublic {
  const { password: _password, ...rest } = conn;
  return {
    ...rest,
    type: (rest.type || 'mysql') as ConnectionPublic['type'],
    sslEnabled: !!rest.sslEnabled,
    sslRejectUnauthorized: rest.sslRejectUnauthorized !== false,
    poolSize: rest.poolSize ?? 4,
    selectLimit: rest.selectLimit ?? 1000,
    maxResultRows: rest.maxResultRows ?? 200,
    queryTimeoutMs: rest.queryTimeoutMs ?? 30000,
  };
}

function toProfilePublic(profile: StoredProfile): ProfilePublic {
  const { connections, ...rest } = profile;
  return {
    ...rest,
    connections: connections ? connections.map(toConnectionPublic) : undefined,
  };
}

export function setupProfileHandlers() {
  // List all profiles
  ipcMain.handle('profiles:list', async () => {
    try {
      await waitForStorageReady();
      return { success: true, data: listProfiles().map(toProfilePublic) };
    } catch (error: unknown) {
      return createErrorResponse(error);
    }
  });

  // Get a single profile
  ipcMain.handle('profiles:get', async (_, id: string) => {
    try {
      await waitForStorageReady();
      // Security: validate ID format
      if (!id || typeof id !== 'string' || !isValidUUID(id)) {
        return { success: false, error: 'Invalid profile ID' };
      }
      const profile = getProfile(id);
      if (!profile) {
        return { success: false, error: 'Profile not found' };
      }
      return { success: true, data: toProfilePublic(profile) };
    } catch (error: unknown) {
      return createErrorResponse(error);
    }
  });

  // Create a new profile
  ipcMain.handle('profiles:create', async (_, data: ProfileInput) => {
    try {
      await waitForStorageReady();
      // Security: validate input
      const validationError = validateProfileInput(data as unknown as Record<string, unknown>);
      if (validationError) {
        return { success: false, error: validationError };
      }

      // Architecture: profiles cannot mix database types (MCP server is single-dialect per profile).
      const typeError = validateProfileConnectionTypes(data.connectionIds);
      if (typeError) {
        return { success: false, error: typeError };
      }

      const id = addProfile(data);
      return { success: true, data: { id } };
    } catch (error: unknown) {
      return createErrorResponse(error);
    }
  });

  // Update a profile
  ipcMain.handle('profiles:update', async (_, id: string, data: Partial<ProfileInput>) => {
    try {
      await waitForStorageReady();
      // Security: validate ID format
      if (!id || typeof id !== 'string' || !isValidUUID(id)) {
        return { success: false, error: 'Invalid profile ID' };
      }
      const existing = getProfile(id);
      if (!existing) {
        return { success: false, error: 'Profile not found' };
      }
      // Security: validate input (partial validation for updates)
      if (data.name !== undefined) {
        const nameError = validateProfileInput({ name: data.name } as Record<string, unknown>);
        if (nameError) return { success: false, error: nameError };
      }
      if (data.connectionIds !== undefined || data.defaultConnectionId !== undefined) {
        const validationError = validateProfileInput({
          name: 'placeholder',
          connectionIds: data.connectionIds,
          defaultConnectionId: data.defaultConnectionId,
        } as Record<string, unknown>);
        if (validationError && !validationError.includes('name')) {
          return { success: false, error: validationError };
        }
      }

      // Architecture: profiles cannot mix database types.
      const effectiveConnectionIds =
        data.connectionIds ?? existing.connections?.map((c) => c.id) ?? [];
      const typeError = validateProfileConnectionTypes(effectiveConnectionIds);
      if (typeError) {
        return { success: false, error: typeError };
      }

      updateProfile(id, data);
      return { success: true };
    } catch (error: unknown) {
      return createErrorResponse(error);
    }
  });

  // Delete a profile
  ipcMain.handle('profiles:delete', async (_, id: string) => {
    try {
      await waitForStorageReady();
      // Security: validate ID format
      if (!id || typeof id !== 'string' || !isValidUUID(id)) {
        return { success: false, error: 'Invalid profile ID' };
      }
      deleteProfile(id);
      return { success: true };
    } catch (error: unknown) {
      return createErrorResponse(error);
    }
  });
}
