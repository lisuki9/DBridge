/**
 * IPC Handlers for OpenObserve Log MCP Management
 */
import { ipcMain } from 'electron';
import {
  listOpenObserve,
  getOpenObserve,
  addOpenObserve,
  updateOpenObserve,
  deleteOpenObserve,
  getOpenObservePassword,
  waitForStorageReady,
  type OpenObserveInput,
} from '../services/storage';
import { createErrorResponse, isValidUUID } from '../utils/security';

function validateOpenObserveInput(input: Record<string, unknown>): string | null {
  if (typeof input.name !== 'string' || !input.name.trim()) {
    return '配置名称不能为空';
  }
  if (input.name.length > 255) {
    return '配置名称过长';
  }
  if (typeof input.endpoint !== 'string' || !input.endpoint.trim()) {
    return 'Endpoint 不能为空';
  }
  if (typeof input.username !== 'string' || !input.username.trim()) {
    return '用户名不能为空';
  }
  return null;
}

async function openObserveRequest(
  endpoint: string,
  path: string,
  username: string,
  password: string,
  options: { method?: string; body?: unknown; timeoutMs?: number } = {},
): Promise<unknown> {
  const url = `${endpoint.replace(/\/+$/, '')}${path}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 30000);
  try {
    const res = await fetch(url, {
      method: options.method ?? 'GET',
      headers: {
        Authorization: `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`,
        'Content-Type': 'application/json',
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`OpenObserve API error ${res.status}: ${text}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export function setupOpenObserveHandlers() {
  ipcMain.handle('openobserve:list', async () => {
    try {
      await waitForStorageReady();
      return { success: true, data: listOpenObserve() };
    } catch (error: unknown) {
      return createErrorResponse(error);
    }
  });

  ipcMain.handle('openobserve:get', async (_, id: string) => {
    try {
      await waitForStorageReady();
      if (!id || typeof id !== 'string' || !isValidUUID(id)) {
        return { success: false, error: 'Invalid config ID' };
      }
      const config = getOpenObserve(id);
      if (!config) {
        return { success: false, error: '配置不存在' };
      }
      return { success: true, data: config };
    } catch (error: unknown) {
      return createErrorResponse(error);
    }
  });

  ipcMain.handle('openobserve:create', async (_, data: OpenObserveInput) => {
    try {
      await waitForStorageReady();
      const validationError = validateOpenObserveInput(data as unknown as Record<string, unknown>);
      if (validationError) {
        return { success: false, error: validationError };
      }
      const id = addOpenObserve(data);
      return { success: true, data: { id } };
    } catch (error: unknown) {
      return createErrorResponse(error);
    }
  });

  ipcMain.handle('openobserve:update', async (_, id: string, data: Partial<OpenObserveInput>) => {
    try {
      await waitForStorageReady();
      if (!id || typeof id !== 'string' || !isValidUUID(id)) {
        return { success: false, error: 'Invalid config ID' };
      }
      const existing = getOpenObserve(id);
      if (!existing) {
        return { success: false, error: '配置不存在' };
      }
      if (data.name !== undefined || data.endpoint !== undefined || data.username !== undefined) {
        const validationError = validateOpenObserveInput({
          name: data.name ?? existing.name,
          endpoint: data.endpoint ?? existing.endpoint,
          username: data.username ?? existing.username,
          ...data,
        } as unknown as Record<string, unknown>);
        if (validationError) {
          return { success: false, error: validationError };
        }
      }
      updateOpenObserve(id, data);
      return { success: true };
    } catch (error: unknown) {
      return createErrorResponse(error);
    }
  });

  ipcMain.handle('openobserve:delete', async (_, id: string) => {
    try {
      await waitForStorageReady();
      if (!id || typeof id !== 'string' || !isValidUUID(id)) {
        return { success: false, error: 'Invalid config ID' };
      }
      deleteOpenObserve(id);
      return { success: true };
    } catch (error: unknown) {
      return createErrorResponse(error);
    }
  });

  ipcMain.handle('openobserve:test', async (_, id: string) => {
    try {
      await waitForStorageReady();
      if (!id || typeof id !== 'string' || !isValidUUID(id)) {
        return { success: false, error: 'Invalid config ID' };
      }
      const config = getOpenObserve(id);
      if (!config) {
        return { success: false, error: '配置不存在' };
      }
      const password = getOpenObservePassword(id);
      if (!password) {
        return { success: false, error: '密码未设置' };
      }
      await openObserveRequest(
        config.endpoint,
        `/api/${config.organization}/streams`,
        config.username,
        password,
        { timeoutMs: config.timeoutMs },
      );
      return { success: true };
    } catch (error: unknown) {
      return createErrorResponse(error);
    }
  });

  ipcMain.handle('openobserve:query', async (_, id: string, sql: string, startTime?: string, endTime?: string) => {
    try {
      await waitForStorageReady();
      if (!id || typeof id !== 'string' || !isValidUUID(id)) {
        return { success: false, error: 'Invalid config ID' };
      }
      if (!sql || typeof sql !== 'string') {
        return { success: false, error: 'SQL 查询不能为空' };
      }
      const config = getOpenObserve(id);
      if (!config) {
        return { success: false, error: '配置不存在' };
      }
      const password = getOpenObservePassword(id);
      if (!password) {
        return { success: false, error: '密码未设置' };
      }
      const start = Date.now();
      const body: Record<string, unknown> = {
        query: { sql, size: config.maxRows },
      };
      if (startTime) body.query = { ...(body.query as Record<string, unknown>), start_time: startTime };
      if (endTime) body.query = { ...(body.query as Record<string, unknown>), end_time: endTime };

      const result = await openObserveRequest(
        config.endpoint,
        `/api/${config.organization}/_search`,
        config.username,
        password,
        { method: 'POST', body, timeoutMs: config.timeoutMs },
      ) as { hits?: { hits?: Record<string, unknown>[]; total?: number }; columns?: string[] };

      const hits = result?.hits?.hits ?? [];
      const columns = hits.length > 0 ? Object.keys(hits[0]) : [];
      return {
        success: true,
        data: {
          columns,
          rows: hits,
          totalRows: result?.hits?.total ?? hits.length,
          truncated: (result?.hits?.total ?? 0) > config.maxRows,
          executionTimeMs: Date.now() - start,
        },
      };
    } catch (error: unknown) {
      return createErrorResponse(error);
    }
  });

  ipcMain.handle('openobserve:listStreams', async (_, id: string) => {
    try {
      await waitForStorageReady();
      if (!id || typeof id !== 'string' || !isValidUUID(id)) {
        return { success: false, error: 'Invalid config ID' };
      }
      const config = getOpenObserve(id);
      if (!config) {
        return { success: false, error: '配置不存在' };
      }
      const password = getOpenObservePassword(id);
      if (!password) {
        return { success: false, error: '密码未设置' };
      }
      const result = await openObserveRequest(
        config.endpoint,
        `/api/${config.organization}/streams`,
        config.username,
        password,
        { timeoutMs: config.timeoutMs },
      );
      return { success: true, data: result };
    } catch (error: unknown) {
      return createErrorResponse(error);
    }
  });
}
