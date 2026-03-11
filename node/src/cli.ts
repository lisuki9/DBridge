#!/usr/bin/env node
/**
 * MCP MySQL RO CLI
 * Command-line interface for managing MySQL MCP configurations
 */
import { Command } from 'commander';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { ConfigStorage, ensureMasterKey, type ConnectionInput } from './storage/index.js';
import {
  generateConfig,
  formatConfig,
  getDefaultPaths,
  getPlatformConfigPath,
  generateConnectionSummary,
} from './export/index.js';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const pkg = (() => {
  // In the workspace build, compiled JS lives in `dist/` so `../package.json` works.
  // In some bundled contexts, `cli.js` may be placed next to a generated package.json.
  try {
    return require('../package.json') as { version?: string };
  } catch {
    try {
      return require('./package.json') as { version?: string };
    } catch {
      return {} as { version?: string };
    }
  }
})();

const program = new Command();

// Default paths
const defaultPaths = getDefaultPaths();

async function getStorage(dbPath?: string, keyPath?: string): Promise<ConfigStorage> {
  const db = dbPath || process.env.MCP_CONFIG_DB || defaultPaths.database;
  const key = keyPath || process.env.MCP_MASTER_KEY_FILE || defaultPaths.masterKey;
  const masterKey = ensureMasterKey(key);
  return new ConfigStorage(db, masterKey);
}

function prompt(question: string): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

program
  .name('dbridge')
  .description('DBridge - Database Bridge for AI Tools CLI')
  .version(pkg.version ?? '0.0.0');

// ==================== Connection Commands ====================

const connCmd = program.command('connection').alias('conn').description('Manage MySQL connections');

connCmd
  .command('list')
  .alias('ls')
  .description('List all connections')
  .option('-d, --db <path>', 'Database path')
  .option('-k, --key <path>', 'Master key file path')
  .action(async (options) => {
    const storage = await getStorage(options.db, options.key);
    const connections = await storage.listConnections();

    if (connections.length === 0) {
      console.log('No connections configured.');
      storage.close();
      return;
    }

    console.log('Connections:');
    for (const conn of connections) {
      const ssl = conn.sslEnabled ? ' (SSL)' : '';
      console.log(
        `  ${conn.name}: ${conn.username}@${conn.host}:${conn.port}/${conn.database || '*'}${ssl}`,
      );
    }
    storage.close();
  });

connCmd
  .command('add')
  .description('Add a new connection')
  .requiredOption('-n, --name <name>', 'Connection name')
  .requiredOption('-u, --user <user>', 'MySQL username')
  .option('-h, --host <host>', 'MySQL host', '127.0.0.1')
  .option('-p, --port <port>', 'MySQL port', '3306')
  .option('-P, --password <password>', 'MySQL password')
  .option('--database <database>', 'Default database')
  .option('--ssl', 'Enable SSL')
  .option('--ssl-ca <path>', 'SSL CA certificate path')
  .option('-d, --db <path>', 'Database path')
  .option('-k, --key <path>', 'Master key file path')
  .action(async (options) => {
    const storage = await getStorage(options.db, options.key);

    // Check if connection exists
    const existing = await storage.getConnectionByName(options.name);
    if (existing) {
      console.error(`Connection '${options.name}' already exists.`);
      storage.close();
      process.exit(1);
    }

    // Prompt for password if not provided
    let password = options.password;
    if (!password) {
      password = await prompt('Password (leave empty for none): ');
    }

    const input: ConnectionInput = {
      name: options.name,
      host: options.host,
      port: parseInt(options.port, 10),
      username: options.user,
      password: password || undefined,
      database: options.database,
      sslEnabled: options.ssl || !!options.sslCa,
      sslCaPath: options.sslCa,
    };

    const id = await storage.addConnection(input);
    console.log(`Connection '${options.name}' added (id: ${id.slice(0, 8)}...)`);
    storage.close();
  });

connCmd
  .command('remove <name>')
  .alias('rm')
  .description('Remove a connection')
  .option('-d, --db <path>', 'Database path')
  .option('-k, --key <path>', 'Master key file path')
  .action(async (name, options) => {
    const storage = await getStorage(options.db, options.key);
    const conn = await storage.getConnectionByName(name);

    if (!conn) {
      console.error(`Connection '${name}' not found.`);
      storage.close();
      process.exit(1);
    }

    await storage.deleteConnection(conn.id);
    console.log(`Connection '${name}' removed.`);
    storage.close();
  });

connCmd
  .command('show <name>')
  .description('Show connection details')
  .option('-d, --db <path>', 'Database path')
  .option('-k, --key <path>', 'Master key file path')
  .action(async (name, options) => {
    const storage = await getStorage(options.db, options.key);
    const conn = await storage.getConnectionByName(name);

    if (!conn) {
      console.error(`Connection '${name}' not found.`);
      storage.close();
      process.exit(1);
    }

    console.log(`Connection: ${conn.name}`);
    console.log(`  ID: ${conn.id}`);
    console.log(`  Host: ${conn.host}`);
    console.log(`  Port: ${conn.port}`);
    console.log(`  User: ${conn.username}`);
    console.log(`  Password: ${conn.password ? '********' : '(none)'}`);
    console.log(`  Database: ${conn.database || '(any)'}`);
    console.log(`  SSL: ${conn.sslEnabled ? 'enabled' : 'disabled'}`);
    if (conn.sslCaPath) console.log(`  SSL CA: ${conn.sslCaPath}`);
    console.log(`  Pool Size: ${conn.poolSize}`);
    console.log(`  Select Limit: ${conn.selectLimit}`);
    console.log(`  Max Result Rows: ${conn.maxResultRows}`);
    console.log(`  Query Timeout: ${conn.queryTimeoutMs}ms`);
    console.log(`  Created: ${conn.createdAt}`);
    console.log(`  Updated: ${conn.updatedAt}`);
    storage.close();
  });

// ==================== Profile Commands ====================

const profileCmd = program.command('profile').description('Manage configuration profiles');

profileCmd
  .command('list')
  .alias('ls')
  .description('List all profiles')
  .option('-d, --db <path>', 'Database path')
  .option('-k, --key <path>', 'Master key file path')
  .action(async (options) => {
    const storage = await getStorage(options.db, options.key);
    const profiles = await storage.listProfiles();

    if (profiles.length === 0) {
      console.log('No profiles configured.');
      storage.close();
      return;
    }

    console.log('Profiles:');
    for (const profile of profiles) {
      const connCount = profile.connections?.length || 0;
      const defaultConn = profile.defaultConnectionId
        ? profile.connections?.find((c: any) => c.id === profile.defaultConnectionId)?.name
        : null;
      console.log(
        `  ${profile.name}: ${connCount} connection(s)${defaultConn ? ` (default: ${defaultConn})` : ''}`,
      );
      if (profile.description) {
        console.log(`    ${profile.description}`);
      }
    }
    storage.close();
  });

profileCmd
  .command('add')
  .description('Add a new profile')
  .requiredOption('-n, --name <name>', 'Profile name')
  .option('--description <desc>', 'Profile description')
  .option('--connections <names>', 'Comma-separated connection names')
  .option('--default <name>', 'Default connection name')
  .option('-d, --db <path>', 'Database path')
  .option('-k, --key <path>', 'Master key file path')
  .action(async (options) => {
    const storage = await getStorage(options.db, options.key);

    // Check if profile exists
    const existing = await storage.getProfileByName(options.name);
    if (existing) {
      console.error(`Profile '${options.name}' already exists.`);
      storage.close();
      process.exit(1);
    }

    // Resolve connection IDs
    const connectionIds: string[] = [];
    let defaultConnectionId: string | undefined;

    if (options.connections) {
      const names = options.connections.split(',').map((n: string) => n.trim());
      for (const name of names) {
        const conn = await storage.getConnectionByName(name);
        if (!conn) {
          console.error(`Connection '${name}' not found.`);
          storage.close();
          process.exit(1);
        }
        connectionIds.push(conn.id);
      }
    }

    if (options.default) {
      const conn = await storage.getConnectionByName(options.default);
      if (!conn) {
        console.error(`Default connection '${options.default}' not found.`);
        storage.close();
        process.exit(1);
      }
      defaultConnectionId = conn.id;
      if (!connectionIds.includes(conn.id)) {
        connectionIds.push(conn.id);
      }
    }

    const id = await storage.addProfile({
      name: options.name,
      description: options.description,
      connectionIds,
      defaultConnectionId,
    });

    console.log(`Profile '${options.name}' added (id: ${id.slice(0, 8)}...)`);
    storage.close();
  });

profileCmd
  .command('remove <name>')
  .alias('rm')
  .description('Remove a profile')
  .option('-d, --db <path>', 'Database path')
  .option('-k, --key <path>', 'Master key file path')
  .action(async (name, options) => {
    const storage = await getStorage(options.db, options.key);
    const profile = await storage.getProfileByName(name);

    if (!profile) {
      console.error(`Profile '${name}' not found.`);
      storage.close();
      process.exit(1);
    }

    await storage.deleteProfile(profile.id);
    console.log(`Profile '${name}' removed.`);
    storage.close();
  });

profileCmd
  .command('show <name>')
  .description('Show profile details')
  .option('-d, --db <path>', 'Database path')
  .option('-k, --key <path>', 'Master key file path')
  .action(async (name, options) => {
    const storage = await getStorage(options.db, options.key);
    const profile = await storage.getProfileByName(name);

    if (!profile) {
      console.error(`Profile '${name}' not found.`);
      storage.close();
      process.exit(1);
    }

    console.log(`Profile: ${profile.name}`);
    console.log(`  ID: ${profile.id}`);
    if (profile.description) console.log(`  Description: ${profile.description}`);
    console.log(`  Created: ${profile.createdAt}`);
    console.log(`  Updated: ${profile.updatedAt}`);
    console.log(`  Connections:`);
    if (profile.connections && profile.connections.length > 0) {
      console.log(generateConnectionSummary(profile.connections));
      const defaultConn = profile.connections.find(
        (c: any) => c.id === profile.defaultConnectionId,
      );
      if (defaultConn) {
        console.log(`  Default: ${defaultConn.name}`);
      }
    } else {
      console.log('    (none)');
    }
    storage.close();
  });

// ==================== Export Commands ====================

const exportCmd = program.command('export').description('Export configuration for AI platforms');

exportCmd
  .command('kiro <profile>')
  .description('Export Kiro MCP configuration')
  .option('-o, --output <path>', 'Output file path')
  .option('--server-path <path>', 'MCP server path')
  .option('-d, --db <path>', 'Database path')
  .option('-k, --key <path>', 'Master key file path')
  .action(async (profileName, options) => {
    const storage = await getStorage(options.db, options.key);
    const profile = await storage.getProfileByName(profileName);

    if (!profile) {
      console.error(`Profile '${profileName}' not found.`);
      storage.close();
      process.exit(1);
    }

    const serverPath =
      options.serverPath || path.join(path.dirname(new URL(import.meta.url).pathname), 'index.js');
    const config = generateConfig('kiro', {
      profile,
      serverPath,
      configDbPath: options.db || defaultPaths.database,
      masterKeyFile: options.key || defaultPaths.masterKey,
    });

    const output = formatConfig(config);

    if (options.output) {
      fs.writeFileSync(options.output, output);
      console.log(`Kiro config written to: ${options.output}`);
    } else {
      console.log(output);
    }
    storage.close();
  });

exportCmd
  .command('claude <profile>')
  .description('Export Claude Desktop MCP configuration')
  .option('-o, --output <path>', 'Output file path')
  .option('--server-path <path>', 'MCP server path')
  .option('-d, --db <path>', 'Database path')
  .option('-k, --key <path>', 'Master key file path')
  .action(async (profileName, options) => {
    const storage = await getStorage(options.db, options.key);
    const profile = await storage.getProfileByName(profileName);

    if (!profile) {
      console.error(`Profile '${profileName}' not found.`);
      storage.close();
      process.exit(1);
    }

    const serverPath =
      options.serverPath || path.join(path.dirname(new URL(import.meta.url).pathname), 'index.js');
    const config = generateConfig('claude', {
      profile,
      serverPath,
      configDbPath: options.db || defaultPaths.database,
      masterKeyFile: options.key || defaultPaths.masterKey,
    });

    const output = formatConfig(config);

    if (options.output) {
      fs.writeFileSync(options.output, output);
      console.log(`Claude config written to: ${options.output}`);
    } else {
      console.log(output);
    }
    storage.close();
  });

exportCmd
  .command('codex <profile>')
  .description('Export Codex MCP configuration')
  .option('-o, --output <path>', 'Output file path')
  .option('--server-path <path>', 'MCP server path')
  .option('-d, --db <path>', 'Database path')
  .option('-k, --key <path>', 'Master key file path')
  .action(async (profileName, options) => {
    const storage = await getStorage(options.db, options.key);
    const profile = await storage.getProfileByName(profileName);

    if (!profile) {
      console.error(`Profile '${profileName}' not found.`);
      storage.close();
      process.exit(1);
    }

    const serverPath =
      options.serverPath || path.join(path.dirname(new URL(import.meta.url).pathname), 'index.js');
    const config = generateConfig('codex', {
      profile,
      serverPath,
      configDbPath: options.db || defaultPaths.database,
      masterKeyFile: options.key || defaultPaths.masterKey,
    });

    const output = formatConfig(config);

    if (options.output) {
      fs.writeFileSync(options.output, output);
      console.log(`Codex config written to: ${options.output}`);
    } else {
      console.log(output);
    }
    storage.close();
  });

// ==================== Info Command ====================

program
  .command('info')
  .description('Show configuration paths and status')
  .action(() => {
    console.log('MCP MySQL RO Configuration');
    console.log('==========================');
    console.log(`Platform: ${process.platform}`);
    console.log(`Node.js: ${process.version}`);
    console.log('');
    console.log('Default Paths:');
    console.log(`  Config Dir: ${defaultPaths.configDir}`);
    console.log(`  Database: ${defaultPaths.database}`);
    console.log(`  Master Key: ${defaultPaths.masterKey}`);
    console.log(`  Logs: ${defaultPaths.logs}`);
    console.log(`  Exports: ${defaultPaths.exports}`);
    console.log('');
    console.log('Environment Variables:');
    console.log(`  MCP_CONFIG_DB: ${process.env.MCP_CONFIG_DB || '(not set)'}`);
    console.log(`  MCP_PROFILE: ${process.env.MCP_PROFILE || '(not set)'}`);
    console.log(`  MCP_MASTER_KEY_FILE: ${process.env.MCP_MASTER_KEY_FILE || '(not set)'}`);
    console.log('');
    console.log('Platform Config Paths:');
    console.log(`  Kiro: ${getPlatformConfigPath('kiro')}`);
    console.log(`  Claude: ${getPlatformConfigPath('claude')}`);
    console.log(`  Codex: ${getPlatformConfigPath('codex')}`);
  });

program.parse();
