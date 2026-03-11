/**
 * Database Driver Manager
 * Handles dynamic loading of database drivers
 */
import type { DatabaseType, DatabaseDriver, BaseConnectionConfig, ConnectionTestResult } from './types';

// Driver cache
const driverCache: Map<DatabaseType, DatabaseDriver> = new Map();

// Driver loading status
const driverStatus: Map<DatabaseType, 'loading' | 'loaded' | 'error'> = new Map();
const driverErrors: Map<DatabaseType, string> = new Map();
const driverLoadPromises: Map<DatabaseType, Promise<DatabaseDriver>> = new Map();

/**
 * Dynamically load a database driver
 */
async function loadDriver(type: DatabaseType): Promise<DatabaseDriver> {
  // Check cache first
  const cached = driverCache.get(type);
  if (cached) {
    return cached;
  }

  // If already loading, return the in-flight promise (avoids polling/recursion).
  const inFlight = driverLoadPromises.get(type);
  if (inFlight) return inFlight;

  driverStatus.set(type, 'loading');

  const loadPromise = (async () => {
    try {
      let driver: DatabaseDriver;

      switch (type) {
        case 'mysql':
        case 'mariadb': {
          const { mysqlDriver } = await import('./mysql-driver');
          driver = mysqlDriver;
          break;
        }
        case 'postgresql': {
          const { postgresqlDriver } = await import('./postgresql-driver');
          driver = postgresqlDriver;
          break;
        }
        case 'sqlite': {
          const { sqliteDriver } = await import('./sqlite-driver');
          driver = sqliteDriver;
          break;
        }
        case 'mongodb': {
          const { mongodbDriver } = await import('./mongodb-driver');
          driver = mongodbDriver;
          break;
        }
        default:
          throw new Error(`不支持的数据库类型: ${type}`);
      }

      driverCache.set(type, driver);
      driverStatus.set(type, 'loaded');
      driverErrors.delete(type);
      return driver;
    } catch (error: any) {
      driverStatus.set(type, 'error');
      driverErrors.set(type, error?.message || '加载数据库驱动失败');
      throw error;
    } finally {
      driverLoadPromises.delete(type);
    }
  })();

  driverLoadPromises.set(type, loadPromise);
  return loadPromise;
}

/**
 * Test a database connection
 */
export async function testConnection(
  type: DatabaseType,
  config: BaseConnectionConfig
): Promise<ConnectionTestResult> {
  try {
    const driver = await loadDriver(type);
    return await driver.testConnection({ ...config, type });
  } catch (error: any) {
    return {
      success: false,
      error: error.message || '加载数据库驱动失败',
    };
  }
}

/**
 * Get database version
 */
export async function getDatabaseVersion(
  type: DatabaseType,
  config: BaseConnectionConfig
): Promise<string> {
  try {
    const driver = await loadDriver(type);
    return await driver.getVersion({ ...config, type });
  } catch {
    return 'Unknown';
  }
}

/**
 * Check if a driver is available (npm package installed)
 */
export async function isDriverAvailable(type: DatabaseType): Promise<boolean> {
  try {
    await loadDriver(type);
    return true;
  } catch {
    return false;
  }
}

/**
 * Get driver loading status
 */
export function getDriverStatus(type: DatabaseType): {
  status: 'loading' | 'loaded' | 'error' | 'not_loaded';
  error?: string;
} {
  const status = driverStatus.get(type);
  if (!status) {
    return { status: 'not_loaded' };
  }
  return {
    status,
    error: status === 'error' ? driverErrors.get(type) : undefined,
  };
}

/**
 * Preload commonly used drivers
 */
export async function preloadDrivers(types: DatabaseType[]): Promise<void> {
  await Promise.allSettled(types.map((type) => loadDriver(type)));
}
