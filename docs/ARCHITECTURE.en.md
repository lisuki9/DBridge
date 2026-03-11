# DBridge - Architecture Document

English | [日本語](./ARCHITECTURE.ja.md) | [한국어](./ARCHITECTURE.ko.md) | [简体中文](./ARCHITECTURE.md)

---

## Table of Contents

- [Project Overview](#project-overview)
- [System Architecture](#system-architecture)
- [Core Modules](#core-modules)
- [Data Flow](#data-flow)
- [Security Mechanisms](#security-mechanisms)
- [Design Patterns](#design-patterns)
- [Performance Optimizations](#performance-optimizations)

---

## Project Overview

DBridge is a secure database MCP (Model Context Protocol) server designed for AI assistants. It provides a security layer that ensures AI can only execute read-only queries and cannot modify or delete data.

### Technology Stack

| Layer            | Technology                                       |
| ---------------- | ------------------------------------------------ |
| MCP Server       | Node.js + TypeScript + @modelcontextprotocol/sdk |
| Database Driver  | mysql2/promise                                   |
| Local Storage    | SQLite (sql.js)                                  |
| Encryption       | AES-256-GCM + scrypt                             |
| Desktop App      | Electron + React + Ant Design                    |
| State Management | Zustand                                          |
| Build Tools      | Vite + esbuild                                   |

---

## System Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    AI Assistant (Claude/Kiro/Codex)              │
└─────────────────────────────────────────────────────────────────┘
                                    │
                                    │ MCP Protocol (stdio)
                                    ▼
┌─────────────────────────────────────────────────────────────────┐
│                         MCP Server (Node.js)                     │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────────┐  │
│  │ SQL         │  │ Connection  │  │ Config Loader           │  │
│  │ Validator   │  │ Pool        │  │ (SQLite/JSON/ENV)       │  │
│  │ (AST Parse) │  │ (mysql2)    │  │                         │  │
│  └─────────────┘  └─────────────┘  └─────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
                                    │
                                    │ MySQL Protocol
                                    ▼
┌─────────────────────────────────────────────────────────────────┐
│                         MySQL Database                           │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│                    Electron Desktop App (Optional)               │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │                    Renderer Process (React)              │    │
│  │  ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌─────────────┐   │    │
│  │  │Connections│ │Profiles │ │Export   │ │ SQL Coach   │   │    │
│  │  └─────────┘ └─────────┘ └─────────┘ └─────────────┘   │    │
│  └─────────────────────────────────────────────────────────┘    │
│                              │ IPC                               │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │                    Main Process (Electron)               │    │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────────┐  │    │
│  │  │ Storage     │  │ MCP Process │  │ Security Utils  │  │    │
│  │  │ Service     │  │ Manager     │  │ (Validation)    │  │    │
│  │  └─────────────┘  └─────────────┘  └─────────────────┘  │    │
│  └─────────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────────┘
```

---

## Core Modules

### 1. MCP Server (`node/src/index.ts`)

The MCP server is the core component implementing the Model Context Protocol specification.

```typescript
// Server initialization
const server = new Server(
  { name: 'mysql-readonly', version: '1.0.0' },
  { capabilities: { tools: {} } }
);

// Register tools
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    { name: 'mysql_list_connections', ... },
    { name: 'mysql_list_schemas', ... },
    { name: 'mysql_list_tables', ... },
    { name: 'mysql_describe_table', ... },
    { name: 'mysql_query', ... },
    { name: 'mysql_query_page', ... },
    { name: 'mysql_explain_json', ... },
  ]
}));
```

#### MCP Tools Provided

| Tool                     | Function                        | Parameters                                |
| ------------------------ | ------------------------------- | ----------------------------------------- |
| `mysql_list_connections` | List all configured connections | None                                      |
| `mysql_list_schemas`     | List databases                  | `connection?`                             |
| `mysql_list_tables`      | List tables and views           | `schema`, `connection?`                   |
| `mysql_describe_table`   | Get table structure             | `schema`, `table`, `connection?`          |
| `mysql_query`            | Execute read-only query         | `sql`, `connection?`                      |
| `mysql_query_page`       | Paginated query                 | `sql`, `limit?`, `offset?`, `connection?` |
| `mysql_explain_json`     | Execution plan analysis         | `sql`, `connection?`                      |

### 2. SQL Validator (`node/src/sql/validator.ts`)

The SQL validator implements multi-layer security checks to ensure only read-only queries can execute.

```typescript
// Validation flow
export function validateReadOnlySQL(sql: string): ValidationResult {
  // 1. Preprocessing: remove comments, normalize whitespace
  const normalized = normalizeSQL(sql);

  // 2. Check semicolons (prevent multi-statement)
  if (normalized.includes(';')) {
    return { valid: false, error: 'Semicolons are not allowed' };
  }

  // 3. AST parsing validation
  const parseResult = parseSQL(normalized);
  if (parseResult.success && parseResult.ast) {
    return validateAST(parseResult, normalized);
  }

  // 4. Fallback: keyword validation
  return validateByKeyword(normalized);
}
```

#### Allowed Statement Types

```typescript
const ALLOWED_TYPES = new Set(['SELECT', 'SHOW', 'DESCRIBE', 'DESC', 'EXPLAIN', 'USE']);
```

#### Forbidden Statement Types (23 types)

```typescript
const FORBIDDEN_TYPES = new Set([
  'INSERT',
  'UPDATE',
  'DELETE',
  'REPLACE', // Write operations
  'ALTER',
  'DROP',
  'CREATE',
  'TRUNCATE', // DDL
  'GRANT',
  'REVOKE',
  'RENAME', // Permissions
  'LOCK',
  'UNLOCK', // Locking
  'CALL',
  'PREPARE',
  'EXECUTE',
  'DEALLOCATE', // Stored procedures
  'LOAD',
  'HANDLER', // File operations
  'ANALYZE',
  'OPTIMIZE',
  'REPAIR', // Maintenance
  'SHUTDOWN',
  'KILL', // Administration
  'SET',
  'COMMIT',
  'ROLLBACK', // Transaction
]);
```

### 3. SQL Parser (`node/src/sql/parser.ts`)

The SQL parser uses `node-sql-parser` for AST parsing with LRU cache optimization.

```typescript
// LRU cache implementation
class LRUCache<K, V> {
  private cache = new Map<K, V>();
  private readonly maxSize: number;

  get(key: K): V | undefined {
    const value = this.cache.get(key);
    if (value !== undefined) {
      // Move to end (most recently used)
      this.cache.delete(key);
      this.cache.set(key, value);
    }
    return value;
  }

  set(key: K, value: V): void {
    if (this.cache.size >= this.maxSize) {
      // Delete oldest item
      const firstKey = this.cache.keys().next().value;
      this.cache.delete(firstKey);
    }
    this.cache.set(key, value);
  }
}

// Cache SQL parse results
const parseCache = new LRUCache<string, ParseResult>(100);
```

### 4. Config Loader (`node/src/config.ts`)

The config loader supports multiple configuration sources with priority loading.

```typescript
// Configuration priority (high to low)
// 1. SQLite database (MCP_CONFIG_DB + MCP_PROFILE)
// 2. JSON file (MYSQL_CONNECTIONS_FILE)
// 3. JSON environment variable (MYSQL_CONNECTIONS)
// 4. Individual environment variables (MYSQL_HOST, MYSQL_USER, ...)

export async function loadConfig(): Promise<MysqlServerConfig> {
  // SQLite configuration
  if (process.env.MCP_CONFIG_DB && process.env.MCP_PROFILE) {
    return loadFromSqlite(
      process.env.MCP_CONFIG_DB,
      process.env.MCP_PROFILE,
      process.env.MCP_MASTER_KEY_FILE,
    );
  }

  // JSON file configuration
  if (process.env.MYSQL_CONNECTIONS_FILE) {
    return loadFromJsonFile(process.env.MYSQL_CONNECTIONS_FILE);
  }

  // Environment variable configuration
  return loadFromEnv();
}
```

### 5. Storage Service (`node/src/storage/`)

#### Crypto Module (`crypto.ts`)

```typescript
// Encryption algorithm configuration
const ALGORITHM = 'aes-256-gcm';
const KEY_LENGTH = 32; // 256 bits
const IV_LENGTH = 16; // 128 bits
const SALT_LENGTH = 16; // 128 bits
const AUTH_TAG_LENGTH = 16; // 128 bits

// Key derivation
function deriveKey(masterKey: string, salt: Buffer): Buffer {
  return crypto.scryptSync(masterKey, salt, KEY_LENGTH);
}

// Encryption
export function encrypt(plaintext: string, masterKey: string): string {
  const salt = crypto.randomBytes(SALT_LENGTH);
  const key = deriveKey(masterKey, salt);
  const iv = crypto.randomBytes(IV_LENGTH);

  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  let encrypted = cipher.update(plaintext, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag();

  // Format: salt:iv:authTag:ciphertext
  return `${salt.toString('hex')}:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
}
```

#### Database Module (`db.ts`)

```sql
-- Connections table
CREATE TABLE connections (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  host TEXT DEFAULT '127.0.0.1',
  port INTEGER DEFAULT 3306,
  username TEXT NOT NULL,
  password_encrypted TEXT,
  database_name TEXT,
  ssl_enabled INTEGER DEFAULT 0,
  ssl_ca_path TEXT,
  pool_size INTEGER DEFAULT 4,
  select_limit INTEGER,
  max_result_rows INTEGER DEFAULT 200,
  query_timeout_ms INTEGER DEFAULT 30000,
  created_at TEXT,
  updated_at TEXT
);

-- Profiles table
CREATE TABLE profiles (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  description TEXT,
  default_connection_id TEXT,
  created_at TEXT,
  updated_at TEXT,
  FOREIGN KEY (default_connection_id) REFERENCES connections(id)
);

-- Association table
CREATE TABLE profile_connections (
  profile_id TEXT NOT NULL,
  connection_id TEXT NOT NULL,
  display_order INTEGER,
  PRIMARY KEY (profile_id, connection_id),
  FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE,
  FOREIGN KEY (connection_id) REFERENCES connections(id) ON DELETE CASCADE
);
```

### 6. Electron Main Process (`electron/src/main/`)

#### IPC Handler Architecture

```typescript
// Connection management
ipcMain.handle('connections:list', async () => { ... });
ipcMain.handle('connections:create', async (_, data) => { ... });
ipcMain.handle('connections:update', async (_, id, data) => { ... });
ipcMain.handle('connections:delete', async (_, id) => { ... });
ipcMain.handle('connections:test', async (_, id) => { ... });

// Profile management
ipcMain.handle('profiles:list', async () => { ... });
ipcMain.handle('profiles:create', async (_, data) => { ... });
ipcMain.handle('profiles:update', async (_, id, data) => { ... });
ipcMain.handle('profiles:delete', async (_, id) => { ... });

// Config export
ipcMain.handle('export:generate', async (_, platform, profileIds) => { ... });

// MCP service management
ipcMain.handle('mcp:start', async (_, profileId) => { ... });
ipcMain.handle('mcp:stop', async () => { ... });
ipcMain.handle('mcp:status', async () => { ... });
```

#### Security Utils (`utils/security.ts`)

```typescript
// UUID validation
export function isValidUUID(str: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidRegex.test(str);
}

// Safe identifier validation
export function isSafeIdentifier(str: string): boolean {
  return /^[a-zA-Z0-9_-]+$/.test(str) && str.length <= 255;
}

// Error message sanitization
export function sanitizeErrorMessage(error: Error | string): string {
  // Production: returns generic error messages
  // Development: returns detailed errors (with password filtering)
}
```

---

## Data Flow

### Query Execution Flow

```
┌─────────────┐
│ AI Assistant│
└──────┬──────┘
       │ 1. Call mysql_query tool
       ▼
┌─────────────────────────────────────────────────────────────┐
│                      MCP Server                              │
│  ┌─────────────────────────────────────────────────────┐    │
│  │ 2. SQL Validation                                    │    │
│  │    ├─ Remove comments                                │    │
│  │    ├─ Check semicolons                               │    │
│  │    ├─ AST parsing                                    │    │
│  │    └─ Validate statement type                        │    │
│  └─────────────────────────────────────────────────────┘    │
│                          │                                   │
│                          ▼                                   │
│  ┌─────────────────────────────────────────────────────┐    │
│  │ 3. Get Connection                                    │    │
│  │    ├─ Get from pool                                  │    │
│  │    └─ Set session to read-only                       │    │
│  └─────────────────────────────────────────────────────┘    │
│                          │                                   │
│                          ▼                                   │
│  ┌─────────────────────────────────────────────────────┐    │
│  │ 4. Execute Query                                     │    │
│  │    ├─ Execute SQL                                    │    │
│  │    ├─ Limit result rows                              │    │
│  │    └─ Format results                                 │    │
│  └─────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────┘
       │
       │ 5. Return results
       ▼
┌─────────────┐
│ AI Assistant│
└─────────────┘
```

### Config Export Flow

```
┌─────────────────┐
│  Electron UI    │
└────────┬────────┘
         │ 1. Select platform and profile
         ▼
┌─────────────────────────────────────────────────────────────┐
│                      Main Process                            │
│  ┌─────────────────────────────────────────────────────┐    │
│  │ 2. Read Configuration                                │    │
│  │    ├─ Read Profile from SQLite                       │    │
│  │    └─ Get associated Connections                     │    │
│  └─────────────────────────────────────────────────────┘    │
│                          │                                   │
│                          ▼                                   │
│  ┌─────────────────────────────────────────────────────┐    │
│  │ 3. Generate Configuration                            │    │
│  │    ├─ Kiro: JSON format                              │    │
│  │    ├─ Claude: JSON format                            │    │
│  │    └─ Codex: TOML format                             │    │
│  └─────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────┘
         │
         │ 4. Return config content
         ▼
┌─────────────────┐
│  Electron UI    │
│  (Preview/Save) │
└─────────────────┘
```

---

## Security Mechanisms

### 4-Layer Protection Architecture

```
┌─────────────────────────────────────────────────────────────┐
│  Layer 1: Database Layer                                     │
│  - Use read-only permission database account                 │
│  - Most important defense line                               │
├─────────────────────────────────────────────────────────────┤
│  Layer 2: Session Layer                                      │
│  - SET SESSION TRANSACTION READ ONLY                        │
│  - SET SESSION sql_select_limit = N                         │
├─────────────────────────────────────────────────────────────┤
│  Layer 3: Query Layer                                        │
│  - AST-level SQL validation                                  │
│  - Statement type whitelist                                  │
│  - Forbidden clause checking                                 │
├─────────────────────────────────────────────────────────────┤
│  Layer 4: Result Layer                                       │
│  - Limit returned rows (maxResultRows)                       │
│  - Query timeout control (queryTimeoutMs)                    │
└─────────────────────────────────────────────────────────────┘
```

### Password Encryption Flow

```
Plaintext Password
    │
    ▼
┌─────────────────────────────────┐
│ 1. Generate random salt (16 bytes) │
└─────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────┐
│ 2. scrypt key derivation         │
│    key = scrypt(masterKey, salt) │
└─────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────┐
│ 3. Generate random IV (16 bytes) │
└─────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────┐
│ 4. AES-256-GCM encryption        │
│    cipher = AES-GCM(key, iv, data) │
└─────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────┐
│ 5. Output format                 │
│    salt:iv:authTag:ciphertext    │
└─────────────────────────────────┘
```

---

## Design Patterns

### 1. Dual-Layer Validation Pattern

SQL validation uses dual-layer validation to ensure security:

```typescript
// Layer 1: AST parsing validation
const parseResult = parseSQL(sql);
if (parseResult.success) {
  return validateAST(parseResult);
}

// Layer 2: Keyword fallback validation
return validateByKeyword(sql);
```

### 2. Connection Pool Pattern

```typescript
const pools = new Map<string, PoolEntry>();

interface PoolEntry {
  pool: Pool;
  lastUsed: number;
  healthy: boolean;
}

// Auto-cleanup idle connections
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of pools) {
    if (now - entry.lastUsed > IDLE_TIMEOUT) {
      entry.pool.end();
      pools.delete(key);
    }
  }
}, CLEANUP_INTERVAL);
```

### 3. Configuration Layering Pattern

```
SQLite Database (Highest Priority)
    ↓
JSON File
    ↓
Environment Variables
    ↓
Default Values (Lowest Priority)
```

### 4. IPC Communication Pattern

```typescript
// Renderer process
const result = await window.api.connections.list();

// Main process
ipcMain.handle('connections:list', async () => {
  try {
    const connections = await storage.listConnections();
    return { success: true, data: connections };
  } catch (error) {
    return createErrorResponse(error);
  }
});
```

---

## Performance Optimizations

| Strategy        | Location        | Effect                                        |
| --------------- | --------------- | --------------------------------------------- |
| LRU Cache       | SQL Parser      | Avoid re-parsing same SQL                     |
| Connection Pool | MCP Server      | Reuse database connections                    |
| Idle Cleanup    | Connection Pool | Release unused resources                      |
| sql.js          | Storage Layer   | Pure JavaScript SQLite, no compilation needed |
| Streaming stdio | MCP Protocol    | Reduce memory usage                           |

---

## File Structure

```
dbridge/
├── node/                           # Node.js MCP Server
│   ├── src/
│   │   ├── index.ts               # MCP server entry (440 lines)
│   │   ├── cli.ts                 # CLI tool (473 lines)
│   │   ├── config.ts              # Config loader (460 lines)
│   │   ├── sql/
│   │   │   ├── index.ts           # SQL tools export
│   │   │   ├── parser.ts          # SQL parser + LRU cache (178 lines)
│   │   │   └── validator.ts       # SQL validator (255 lines)
│   │   ├── storage/
│   │   │   ├── index.ts           # Storage export
│   │   │   ├── crypto.ts          # Encryption implementation (120 lines)
│   │   │   └── db.ts              # SQLite operations (535 lines)
│   │   └── export/
│   │       ├── index.ts           # Export tools
│   │       └── generators.ts      # Config generators
│   └── tests/                     # Unit tests
│
├── electron/                       # Electron Desktop App
│   ├── src/
│   │   ├── main/
│   │   │   ├── index.ts           # Main process entry (148 lines)
│   │   │   ├── ipc/
│   │   │   │   ├── connections.ts # Connections IPC
│   │   │   │   ├── profiles.ts    # Profiles IPC
│   │   │   │   ├── export.ts      # Export IPC
│   │   │   │   ├── mcp.ts         # MCP process management (233 lines)
│   │   │   │   └── coach.ts       # SQL Coach IPC
│   │   │   ├── services/
│   │   │   │   ├── storage.ts     # Storage service (714 lines)
│   │   │   │   └── coach/         # SQL Coach service
│   │   │   └── utils/
│   │   │       └── security.ts    # Security utils
│   │   ├── preload/
│   │   │   └── index.ts           # Preload script
│   │   └── renderer/
│   │       └── src/
│   │           ├── App.tsx        # Main app
│   │           └── pages/         # Page components
│   └── dist/                      # Build output
│
└── docs/                          # Documentation
    ├── ARCHITECTURE.md            # Architecture document
    └── ...
```

---

## Summary

DBridge adopts a multi-layer security architecture and modular design:

1. **Security First** - 4-layer protection ensures read-only access
2. **Performance Optimized** - LRU cache, connection pool, streaming
3. **Easy to Extend** - Modular design, clear interfaces
4. **Cross-Platform** - Supports macOS, Windows, Linux
5. **User Friendly** - CLI + GUI dual interface
6. **Standards Compliant** - Follows MCP protocol specification
