/**
 * IPC Handlers for Masking Rules Management
 */
import { ipcMain } from 'electron';
import {
  listMaskingRules,
  getMaskingRule,
  addMaskingRule,
  updateMaskingRule,
  deleteMaskingRule,
  waitForStorageReady,
  type MaskingRuleInput,
} from '../services/storage';
import { createErrorResponse, isValidUUID } from '../utils/security';

function validateMaskingRuleInput(input: Record<string, unknown>): string | null {
  if (typeof input.name !== 'string' || !input.name.trim()) {
    return '规则名称不能为空';
  }
  if (input.name.length > 255) {
    return '规则名称过长';
  }
  const validMatchModes = ['column', 'pattern', 'column_and_table'];
  if (input.matchMode && !validMatchModes.includes(input.matchMode as string)) {
    return '无效的匹配模式';
  }
  const validMaskTypes = ['partial', 'replace'];
  if (input.maskType && !validMaskTypes.includes(input.maskType as string)) {
    return '无效的脱敏方式';
  }
  if (input.valuePattern && typeof input.valuePattern === 'string') {
    try {
      new RegExp(input.valuePattern);
    } catch {
      return '值正则表达式格式无效';
    }
  }
  return null;
}

export function setupMaskingRuleHandlers() {
  ipcMain.handle('maskingRules:list', async () => {
    try {
      await waitForStorageReady();
      return { success: true, data: listMaskingRules() };
    } catch (error: unknown) {
      return createErrorResponse(error);
    }
  });

  ipcMain.handle('maskingRules:get', async (_, id: string) => {
    try {
      await waitForStorageReady();
      if (!id || typeof id !== 'string' || !isValidUUID(id)) {
        return { success: false, error: 'Invalid rule ID' };
      }
      const rule = getMaskingRule(id);
      if (!rule) {
        return { success: false, error: '规则不存在' };
      }
      return { success: true, data: rule };
    } catch (error: unknown) {
      return createErrorResponse(error);
    }
  });

  ipcMain.handle('maskingRules:create', async (_, data: MaskingRuleInput) => {
    try {
      await waitForStorageReady();
      const validationError = validateMaskingRuleInput(data as unknown as Record<string, unknown>);
      if (validationError) {
        return { success: false, error: validationError };
      }
      const id = addMaskingRule(data);
      return { success: true, data: { id } };
    } catch (error: unknown) {
      return createErrorResponse(error);
    }
  });

  ipcMain.handle('maskingRules:update', async (_, id: string, data: Partial<MaskingRuleInput>) => {
    try {
      await waitForStorageReady();
      if (!id || typeof id !== 'string' || !isValidUUID(id)) {
        return { success: false, error: 'Invalid rule ID' };
      }
      const existing = getMaskingRule(id);
      if (!existing) {
        return { success: false, error: '规则不存在' };
      }
      if (data.name !== undefined || data.matchMode !== undefined || data.maskType !== undefined) {
        const validationError = validateMaskingRuleInput({
          name: data.name ?? existing.name,
          matchMode: data.matchMode ?? existing.matchMode,
          maskType: data.maskType ?? existing.maskType,
          ...data,
        } as unknown as Record<string, unknown>);
        if (validationError) {
          return { success: false, error: validationError };
        }
      }
      updateMaskingRule(id, data);
      return { success: true };
    } catch (error: unknown) {
      return createErrorResponse(error);
    }
  });

  ipcMain.handle('maskingRules:delete', async (_, id: string) => {
    try {
      await waitForStorageReady();
      if (!id || typeof id !== 'string' || !isValidUUID(id)) {
        return { success: false, error: 'Invalid rule ID' };
      }
      deleteMaskingRule(id);
      return { success: true };
    } catch (error: unknown) {
      return createErrorResponse(error);
    }
  });
}
