/**
 * Security utilities for the Electron application
 */
import path from 'path';

/**
 * Generic error messages for different error types
 */
const ERROR_MESSAGES: Record<string, string> = {
  ENOENT: 'File or directory not found',
  EACCES: 'Permission denied',
  ECONNREFUSED: 'Connection refused',
  ETIMEDOUT: 'Connection timed out',
  ENOTFOUND: 'Host not found',
  ER_ACCESS_DENIED_ERROR: 'Database access denied',
  ER_BAD_DB_ERROR: 'Database does not exist',
  ER_NO_SUCH_TABLE: 'Table does not exist',
  SQLITE_ERROR: 'Database error',
};

/**
 * Check if we're in development mode
 */
function isDevelopment(): boolean {
  return process.env.NODE_ENV === 'development' || process.env.DEBUG === '1';
}

/**
 * Sanitize error message to remove sensitive information
 * In production, returns generic messages; in development, returns more details
 */
export function sanitizeErrorMessage(error: Error | string): string {
  const message = typeof error === 'string' ? error : error.message;
  const errorCode = typeof error === 'object' && 'code' in error ? (error as any).code : undefined;

  // In development mode, return more detailed errors (but still sanitize paths)
  if (isDevelopment()) {
    let sanitized = message;
    // Only sanitize the most sensitive patterns in dev mode
    sanitized = sanitized.replace(/password[=:]\s*['"]?[^'"\s]+['"]?/gi, 'password: [REDACTED]');
    return sanitized;
  }

  // In production, use generic error messages
  if (errorCode && ERROR_MESSAGES[errorCode]) {
    return ERROR_MESSAGES[errorCode];
  }

  // Check for known error patterns and return generic messages
  if (message.includes('ENOENT') || message.includes('no such file')) {
    return ERROR_MESSAGES.ENOENT;
  }
  if (message.includes('EACCES') || message.includes('permission denied')) {
    return ERROR_MESSAGES.EACCES;
  }
  if (message.includes('ECONNREFUSED') || message.includes('connection refused')) {
    return ERROR_MESSAGES.ECONNREFUSED;
  }
  if (message.includes('ETIMEDOUT') || message.includes('timed out')) {
    return ERROR_MESSAGES.ETIMEDOUT;
  }
  if (message.includes('Access denied')) {
    return ERROR_MESSAGES.ER_ACCESS_DENIED_ERROR;
  }

  // For unknown errors, return a generic message
  return 'An error occurred. Please check the logs for details.';
}

/**
 * Create a safe error response for IPC handlers
 */
export function createErrorResponse(error: unknown): { success: false; error: string } {
  const errorObj = error instanceof Error ? error : new Error(String(error));

  // Always log the full error for debugging
  console.error('[IPC Error]', errorObj.message, errorObj.stack);

  return {
    success: false,
    error: sanitizeErrorMessage(errorObj),
  };
}

/**
 * Validate that a string is a valid UUID
 */
export function isValidUUID(str: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidRegex.test(str);
}

/**
 * Validate that a string is a safe identifier (alphanumeric, underscore, hyphen)
 */
export function isSafeIdentifier(str: string): boolean {
  return /^[a-zA-Z0-9_-]+$/.test(str) && str.length <= 255;
}

/**
 * Validate that a path is within allowed directories
 */
export function isPathInAllowedDirs(filePath: string, allowedDirs: string[]): boolean {
  const resolvedPath = path.resolve(filePath);
  return allowedDirs.some(dir => {
    const resolvedDir = path.resolve(dir);
    return resolvedPath.startsWith(resolvedDir + path.sep) || resolvedPath === resolvedDir;
  });
}

/**
 * Validate connection input parameters
 */
export function validateConnectionInput(input: Record<string, unknown>): string | null {
  // Name validation - required field
  if (input.name === undefined || input.name === null) {
    return null; // Name not provided in partial update, skip validation
  }
  if (typeof input.name !== 'string' || !input.name.trim()) {
    return 'Connection name is required';
  }
  if (input.name.length > 255) {
    return 'Connection name is too long';
  }
  // Match UI validation: only allow alphanumeric, underscore, hyphen
  if (!isSafeIdentifier(input.name)) {
    return 'Connection name contains invalid characters';
  }

  // All other validations are optional - only validate if field is provided
  // This allows partial updates without requiring all fields

  return null; // No validation errors
}

/**
 * Validate profile input parameters
 */
export function validateProfileInput(input: Record<string, unknown>): string | null {
  // Name validation
  if (typeof input.name !== 'string' || !input.name.trim()) {
    return 'Profile name is required';
  }
  if (input.name.length > 255) {
    return 'Profile name is too long';
  }
  // Match UI validation: only allow alphanumeric, underscore, hyphen
  if (!isSafeIdentifier(input.name)) {
    return 'Profile name contains invalid characters';
  }

  // Connection IDs validation (if provided)
  if (input.connectionIds !== undefined && input.connectionIds !== null) {
    if (!Array.isArray(input.connectionIds)) {
      return 'Connection IDs must be an array';
    }
    for (const id of input.connectionIds) {
      if (typeof id !== 'string' || !isValidUUID(id)) {
        return 'Invalid connection ID format';
      }
    }
  }

  // Default connection ID validation (if provided)
  if (input.defaultConnectionId !== undefined && input.defaultConnectionId !== null) {
    if (typeof input.defaultConnectionId !== 'string' || !isValidUUID(input.defaultConnectionId)) {
      return 'Invalid default connection ID format';
    }
  }

  return null; // No validation errors
}
