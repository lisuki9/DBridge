#!/usr/bin/env node
/**
 * Migration script: Convert JSON config to SQLite database
 *
 * Usage:
 *   npx ts-node scripts/migrate-config.ts --source config/dev.json --target ~/.mcp-mysql/config.db
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { ConfigStorage, ensureMasterKey } from '../src/storage/index.js';

interface LegacyConnection {
  host?: string;
  port?: number;
  user: string;
  password?: string;
  passwordFile?: string;
  database?: string;
  ssl?: boolean | { ca?: string; rejectUnauthorized?: boolean };
  poolSize?: number;
  selectLimit?: number;
  maxResultRows?: number;
  queryTimeoutMs?: number;
}

interface LegacyConfig {
  defaultConnection?: string;
  defaults?: Partial<LegacyConnection>;
  connections: Record<string, LegacyConnection>;
}

function parseArgs(): { source: string; target: string; masterKeyFile: string; profileName?: string } {
  const args = process.argv.slice(2);
  let source = '';
  let target = '';
  let masterKeyFile = '';
  let profileName: string | undefined;

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--source':
      case '-s':
        source = args[++i];
        break;
      case '--target':
      case '-t':
        target = args[++i];
        break;
      case '--master-key-file':
      case '-k':
        masterKeyFile = args[++i];
        break;
      case '--profile':
      case '-p':
        profileName = args[++i];
        break;
      case '--help':
      case '-h':
        console.log(`
Migration script: Convert JSON config to SQLite database

Usage:
  npx ts-node scripts/migrate-config.ts [options]

Options:
  -s, --source <path>         Source JSON config file (required)
  -t, --target <path>         Target SQLite database path (default: ~/.mcp-mysql/config.db)
  -k, --master-key-file <path> Master key file path (default: ~/.mcp-mysql/master.key)
  -p, --profile <name>        Profile name to create (default: derived from source filename)
  -h, --help                  Show this help message

Examples:
  npx ts-node scripts/migrate-config.ts -s config/dev.json
  npx ts-node scripts/migrate-config.ts -s config/prod.json -p production
`);
        process.exit(0);
    }
  }

  if (!source) {
    console.error('Error: --source is required');
    process.exit(1);
  }

  // Default paths
  const mcpDir = path.join(os.homedir(), '.mcp-mysql');
  if (!target) {
    target = path.join(mcpDir, 'config.db');
  }
  if (!masterKeyFile) {
    masterKeyFile = path.join(mcpDir, 'master.key');
  }

  return { source, target, masterKeyFile, profileName };
}

function loadPassword(conn: LegacyConnection): string | undefined {
  if (conn.password) {
    return conn.password;
  }
  if (conn.passwordFile) {
    const passwordPath = conn.passwordFile.startsWith('~')
      ? path.join(os.homedir(), conn.passwordFile.slice(1))
      : conn.passwordFile;
    if (fs.existsSync(passwordPath)) {
      return fs.readFileSync(passwordPath, 'utf8').trim();
    }
  }
  return undefined;
}

function mergeDefaults(conn: LegacyConnection, defaults?: Partial<LegacyConnection>): LegacyConnection {
  if (!defaults) return conn;
  return {
    host: conn.host ?? defaults.host,
    port: conn.port ?? defaults.port,
    user: conn.user ?? defaults.user,
    password: conn.password ?? defaults.password,
    passwordFile: conn.passwordFile ?? defaults.passwordFile,
    database: conn.database ?? defaults.database,
    ssl: conn.ssl ?? defaults.ssl,
    poolSize: conn.poolSize ?? defaults.poolSize,
    selectLimit: conn.selectLimit ?? defaults.selectLimit,
    maxResultRows: conn.maxResultRows ?? defaults.maxResultRows,
    queryTimeoutMs: conn.queryTimeoutMs ?? defaults.queryTimeoutMs,
  };
}

async function main() {
  const { source, target, masterKeyFile, profileName } = parseArgs();

  // Check source exists
  if (!fs.existsSync(source)) {
    console.error(`Error: Source file not found: ${source}`);
    process.exit(1);
  }

  console.log(`Migrating config from: ${source}`);
  console.log(`Target database: ${target}`);
  console.log(`Master key file: ${masterKeyFile}`);

  // Load source config
  const configContent = fs.readFileSync(source, 'utf8');
  const config: LegacyConfig = JSON.parse(configContent);

  // Ensure master key exists
  const masterKey = ensureMasterKey(masterKeyFile);
  console.log('Master key ready');

  // Initialize storage
  const storage = new ConfigStorage(target, masterKey);
  console.log('Database initialized');

  // Migrate connections
  const connectionIdMap: Record<string, string> = {};
  const connectionNames = Object.keys(config.connections);

  console.log(`\nMigrating ${connectionNames.length} connections...`);

  for (const name of connectionNames) {
    const legacyConn = mergeDefaults(config.connections[name], config.defaults);
    const password = loadPassword(legacyConn);

    // Check if connection already exists
    const existing = storage.getConnectionByName(name);
    if (existing) {
      console.log(`  - ${name}: already exists (skipped)`);
      connectionIdMap[name] = existing.id;
      continue;
    }

    // Parse SSL config
    let sslEnabled = false;
    let sslCaPath: string | undefined;
    let sslRejectUnauthorized = true;

    if (legacyConn.ssl === true) {
      sslEnabled = true;
    } else if (typeof legacyConn.ssl === 'object') {
      sslEnabled = true;
      sslCaPath = legacyConn.ssl.ca;
      sslRejectUnauthorized = legacyConn.ssl.rejectUnauthorized !== false;
    }

    const id = storage.addConnection({
      name,
      host: legacyConn.host ?? '127.0.0.1',
      port: legacyConn.port ?? 3306,
      username: legacyConn.user,
      password,
      database: legacyConn.database,
      sslEnabled,
      sslCaPath,
      sslRejectUnauthorized,
      poolSize: legacyConn.poolSize ?? 4,
      selectLimit: legacyConn.selectLimit ?? 1000,
      maxResultRows: legacyConn.maxResultRows ?? 200,
      queryTimeoutMs: legacyConn.queryTimeoutMs ?? 30000,
    });

    connectionIdMap[name] = id;
    console.log(`  - ${name}: migrated (id: ${id.slice(0, 8)}...)`);
  }

  // Create profile
  const derivedProfileName = profileName ?? path.basename(source, path.extname(source));
  const existingProfile = storage.getProfileByName(derivedProfileName);

  if (existingProfile) {
    console.log(`\nProfile '${derivedProfileName}' already exists (skipped)`);
  } else {
    const defaultConnId = config.defaultConnection
      ? connectionIdMap[config.defaultConnection]
      : undefined;

    const profileId = storage.addProfile({
      name: derivedProfileName,
      description: `Migrated from ${source}`,
      defaultConnectionId: defaultConnId,
      connectionIds: Object.values(connectionIdMap),
    });

    console.log(`\nProfile '${derivedProfileName}' created (id: ${profileId.slice(0, 8)}...)`);
  }

  storage.close();

  console.log('\nMigration complete!');
  console.log(`\nTo use the new config, set these environment variables:`);
  console.log(`  MCP_CONFIG_DB=${target}`);
  console.log(`  MCP_PROFILE=${derivedProfileName}`);
  console.log(`  MCP_MASTER_KEY_FILE=${masterKeyFile}`);
}

main().catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});
