# DBridge - 架构设计文档

[English](./ARCHITECTURE.en.md) | [日本語](./ARCHITECTURE.ja.md) | [한국어](./ARCHITECTURE.ko.md) | 简体中文

---

## 目录

- [项目概述](#项目概述)
- [系统架构](#系统架构)
- [核心模块](#核心模块)
- [数据流](#数据流)
- [安全机制](#安全机制)
- [设计模式](#设计模式)
- [性能优化](#性能优化)

---

## 项目概述

DBridge 是一个安全的 MySQL MCP (Model Context Protocol) 服务器，专为 AI 助手设计。它提供了一个安全层，确保 AI 只能执行只读查询，无法修改或删除数据。

### 技术栈

| 层级       | 技术                                             |
| ---------- | ------------------------------------------------ |
| MCP 服务器 | Node.js + TypeScript + @modelcontextprotocol/sdk |
| 数据库驱动 | mysql2/promise                                   |
| 本地存储   | SQLite (sql.js)                                  |
| 加密       | AES-256-GCM + scrypt                             |
| 桌面应用   | Electron + React + Ant Design                    |
| 状态管理   | Zustand                                          |
| 构建工具   | Vite + esbuild                                   |

---

## 系统架构

```
┌─────────────────────────────────────────────────────────────────┐
│                        AI 助手 (Claude/Kiro/Codex)               │
└─────────────────────────────────────────────────────────────────┘
                                    │
                                    │ MCP Protocol (stdio)
                                    ▼
┌─────────────────────────────────────────────────────────────────┐
│                         MCP 服务器 (Node.js)                     │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────────┐  │
│  │ SQL 验证器   │  │ 连接池管理   │  │ 配置加载器              │  │
│  │ (AST 解析)  │  │ (mysql2)    │  │ (SQLite/JSON/ENV)       │  │
│  └─────────────┘  └─────────────┘  └─────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
                                    │
                                    │ MySQL Protocol
                                    ▼
┌─────────────────────────────────────────────────────────────────┐
│                         MySQL 数据库                             │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│                    Electron 桌面应用 (可选)                      │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │                    渲染进程 (React)                      │    │
│  │  ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌─────────────┐   │    │
│  │  │连接管理  │ │配置组   │ │导出配置  │ │ SQL 教练    │   │    │
│  │  └─────────┘ └─────────┘ └─────────┘ └─────────────┘   │    │
│  └─────────────────────────────────────────────────────────┘    │
│                              │ IPC                               │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │                    主进程 (Electron)                     │    │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────────┐  │    │
│  │  │ 存储服务     │  │ MCP 进程管理 │  │ 安全工具        │  │    │
│  │  │ (加密存储)   │  │ (子进程)     │  │ (输入验证)      │  │    │
│  │  └─────────────┘  └─────────────┘  └─────────────────┘  │    │
│  └─────────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────────┘
```

---

## 核心模块

### 1. MCP 服务器 (`node/src/index.ts`)

MCP 服务器是核心组件，实现了 Model Context Protocol 规范。

```typescript
// 服务器初始化
const server = new Server(
  { name: 'mysql-readonly', version: '1.0.0' },
  { capabilities: { tools: {} } }
);

// 注册工具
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

#### 提供的 MCP 工具

| 工具                     | 功能               | 参数                                      |
| ------------------------ | ------------------ | ----------------------------------------- |
| `mysql_list_connections` | 列出所有配置的连接 | 无                                        |
| `mysql_list_schemas`     | 列出数据库         | `connection?`                             |
| `mysql_list_tables`      | 列出表和视图       | `schema`, `connection?`                   |
| `mysql_describe_table`   | 获取表结构         | `schema`, `table`, `connection?`          |
| `mysql_query`            | 执行只读查询       | `sql`, `connection?`                      |
| `mysql_query_page`       | 分页查询           | `sql`, `limit?`, `offset?`, `connection?` |
| `mysql_explain_json`     | 执行计划分析       | `sql`, `connection?`                      |

### 2. SQL 验证器 (`node/src/sql/validator.ts`)

SQL 验证器实现了多层安全检查，确保只有只读查询能够执行。

```typescript
// 验证流程
export function validateReadOnlySQL(sql: string): ValidationResult {
  // 1. 预处理：移除注释、规范化空格
  const normalized = normalizeSQL(sql);

  // 2. 检查分号（防止多语句）
  if (normalized.includes(';')) {
    return { valid: false, error: 'Semicolons are not allowed' };
  }

  // 3. AST 解析验证
  const parseResult = parseSQL(normalized);
  if (parseResult.success && parseResult.ast) {
    return validateAST(parseResult, normalized);
  }

  // 4. 回退：关键字验证
  return validateByKeyword(normalized);
}
```

#### 允许的语句类型

```typescript
const ALLOWED_TYPES = new Set(['SELECT', 'SHOW', 'DESCRIBE', 'DESC', 'EXPLAIN', 'USE']);
```

#### 禁止的语句类型 (23 种)

```typescript
const FORBIDDEN_TYPES = new Set([
  'INSERT',
  'UPDATE',
  'DELETE',
  'REPLACE', // 写操作
  'ALTER',
  'DROP',
  'CREATE',
  'TRUNCATE', // DDL
  'GRANT',
  'REVOKE',
  'RENAME', // 权限
  'LOCK',
  'UNLOCK', // 锁定
  'CALL',
  'PREPARE',
  'EXECUTE',
  'DEALLOCATE', // 存储过程
  'LOAD',
  'HANDLER', // 文件操作
  'ANALYZE',
  'OPTIMIZE',
  'REPAIR', // 维护
  'SHUTDOWN',
  'KILL', // 管理
  'SET',
  'COMMIT',
  'ROLLBACK', // 事务
]);
```

### 3. SQL 解析器 (`node/src/sql/parser.ts`)

SQL 解析器使用 `node-sql-parser` 进行 AST 解析，并实现了 LRU 缓存优化。

```typescript
// LRU 缓存实现
class LRUCache<K, V> {
  private cache = new Map<K, V>();
  private readonly maxSize: number;

  get(key: K): V | undefined {
    const value = this.cache.get(key);
    if (value !== undefined) {
      // 移到末尾（最近使用）
      this.cache.delete(key);
      this.cache.set(key, value);
    }
    return value;
  }

  set(key: K, value: V): void {
    if (this.cache.size >= this.maxSize) {
      // 删除最旧的项
      const firstKey = this.cache.keys().next().value;
      this.cache.delete(firstKey);
    }
    this.cache.set(key, value);
  }
}

// 缓存 SQL 解析结果
const parseCache = new LRUCache<string, ParseResult>(100);
```

### 4. 配置加载器 (`node/src/config.ts`)

配置加载器支持多种配置源，按优先级加载。

```typescript
// 配置优先级（从高到低）
// 1. SQLite 数据库 (MCP_CONFIG_DB + MCP_PROFILE)
// 2. JSON 文件 (MYSQL_CONNECTIONS_FILE)
// 3. JSON 环境变量 (MYSQL_CONNECTIONS)
// 4. 单独环境变量 (MYSQL_HOST, MYSQL_USER, ...)

export async function loadConfig(): Promise<MysqlServerConfig> {
  // SQLite 配置
  if (process.env.MCP_CONFIG_DB && process.env.MCP_PROFILE) {
    return loadFromSqlite(
      process.env.MCP_CONFIG_DB,
      process.env.MCP_PROFILE,
      process.env.MCP_MASTER_KEY_FILE,
    );
  }

  // JSON 文件配置
  if (process.env.MYSQL_CONNECTIONS_FILE) {
    return loadFromJsonFile(process.env.MYSQL_CONNECTIONS_FILE);
  }

  // 环境变量配置
  return loadFromEnv();
}
```

### 5. 存储服务 (`node/src/storage/`)

#### 加密模块 (`crypto.ts`)

```typescript
// 加密算法配置
const ALGORITHM = 'aes-256-gcm';
const KEY_LENGTH = 32; // 256 bits
const IV_LENGTH = 16; // 128 bits
const SALT_LENGTH = 16; // 128 bits
const AUTH_TAG_LENGTH = 16; // 128 bits

// 密钥派生
function deriveKey(masterKey: string, salt: Buffer): Buffer {
  return crypto.scryptSync(masterKey, salt, KEY_LENGTH);
}

// 加密
export function encrypt(plaintext: string, masterKey: string): string {
  const salt = crypto.randomBytes(SALT_LENGTH);
  const key = deriveKey(masterKey, salt);
  const iv = crypto.randomBytes(IV_LENGTH);

  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  let encrypted = cipher.update(plaintext, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag();

  // 格式: salt:iv:authTag:ciphertext
  return `${salt.toString('hex')}:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
}
```

#### 数据库模块 (`db.ts`)

```sql
-- 连接表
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

-- 配置组表
CREATE TABLE profiles (
  id TEXT PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  description TEXT,
  default_connection_id TEXT,
  created_at TEXT,
  updated_at TEXT,
  FOREIGN KEY (default_connection_id) REFERENCES connections(id)
);

-- 关联表
CREATE TABLE profile_connections (
  profile_id TEXT NOT NULL,
  connection_id TEXT NOT NULL,
  display_order INTEGER,
  PRIMARY KEY (profile_id, connection_id),
  FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE,
  FOREIGN KEY (connection_id) REFERENCES connections(id) ON DELETE CASCADE
);
```

### 6. Electron 主进程 (`electron/src/main/`)

#### IPC 处理器架构

```typescript
// 连接管理
ipcMain.handle('connections:list', async () => { ... });
ipcMain.handle('connections:create', async (_, data) => { ... });
ipcMain.handle('connections:update', async (_, id, data) => { ... });
ipcMain.handle('connections:delete', async (_, id) => { ... });
ipcMain.handle('connections:test', async (_, id) => { ... });

// 配置组管理
ipcMain.handle('profiles:list', async () => { ... });
ipcMain.handle('profiles:create', async (_, data) => { ... });
ipcMain.handle('profiles:update', async (_, id, data) => { ... });
ipcMain.handle('profiles:delete', async (_, id) => { ... });

// 配置导出
ipcMain.handle('export:generate', async (_, platform, profileIds) => { ... });

// MCP 服务管理
ipcMain.handle('mcp:start', async (_, profileId) => { ... });
ipcMain.handle('mcp:stop', async () => { ... });
ipcMain.handle('mcp:status', async () => { ... });
```

#### 安全工具 (`utils/security.ts`)

```typescript
// UUID 验证
export function isValidUUID(str: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidRegex.test(str);
}

// 安全标识符验证
export function isSafeIdentifier(str: string): boolean {
  return /^[a-zA-Z0-9_-]+$/.test(str) && str.length <= 255;
}

// 错误消息清理
export function sanitizeErrorMessage(error: Error | string): string {
  // 生产环境返回通用错误消息
  // 开发环境返回详细错误（但过滤密码）
}
```

---

## 数据流

### 查询执行流程

```
┌─────────────┐
│  AI 助手    │
└──────┬──────┘
       │ 1. 调用 mysql_query 工具
       ▼
┌─────────────────────────────────────────────────────────────┐
│                      MCP 服务器                              │
│  ┌─────────────────────────────────────────────────────┐    │
│  │ 2. SQL 验证                                          │    │
│  │    ├─ 移除注释                                       │    │
│  │    ├─ 检查分号                                       │    │
│  │    ├─ AST 解析                                       │    │
│  │    └─ 验证语句类型                                   │    │
│  └─────────────────────────────────────────────────────┘    │
│                          │                                   │
│                          ▼                                   │
│  ┌─────────────────────────────────────────────────────┐    │
│  │ 3. 获取连接                                          │    │
│  │    ├─ 从连接池获取                                   │    │
│  │    └─ 设置会话为只读                                 │    │
│  └─────────────────────────────────────────────────────┘    │
│                          │                                   │
│                          ▼                                   │
│  ┌─────────────────────────────────────────────────────┐    │
│  │ 4. 执行查询                                          │    │
│  │    ├─ 执行 SQL                                       │    │
│  │    ├─ 限制结果行数                                   │    │
│  │    └─ 格式化结果                                     │    │
│  └─────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────┘
       │
       │ 5. 返回结果
       ▼
┌─────────────┐
│  AI 助手    │
└─────────────┘
```

### 配置导出流程

```
┌─────────────────┐
│  Electron UI    │
└────────┬────────┘
         │ 1. 选择平台和配置组
         ▼
┌─────────────────────────────────────────────────────────────┐
│                      主进程                                  │
│  ┌─────────────────────────────────────────────────────┐    │
│  │ 2. 读取配置                                          │    │
│  │    ├─ 从 SQLite 读取 Profile                         │    │
│  │    └─ 获取关联的 Connections                         │    │
│  └─────────────────────────────────────────────────────┘    │
│                          │                                   │
│                          ▼                                   │
│  ┌─────────────────────────────────────────────────────┐    │
│  │ 3. 生成配置                                          │    │
│  │    ├─ Kiro: JSON 格式                                │    │
│  │    ├─ Claude: JSON 格式                              │    │
│  │    └─ Codex: TOML 格式                               │    │
│  └─────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────┘
         │
         │ 4. 返回配置内容
         ▼
┌─────────────────┐
│  Electron UI    │
│  (预览/保存)    │
└─────────────────┘
```

---

## 安全机制

### 4 层防护架构

```
┌─────────────────────────────────────────────────────────────┐
│  Layer 1: 数据库层                                           │
│  - 使用只读权限的数据库账户                                   │
│  - 最重要的防线                                              │
├─────────────────────────────────────────────────────────────┤
│  Layer 2: 会话层                                             │
│  - SET SESSION TRANSACTION READ ONLY                        │
│  - SET SESSION sql_select_limit = N                         │
├─────────────────────────────────────────────────────────────┤
│  Layer 3: 查询层                                             │
│  - AST 级别 SQL 验证                                         │
│  - 语句类型白名单                                            │
│  - 禁止子句检查                                              │
├─────────────────────────────────────────────────────────────┤
│  Layer 4: 结果层                                             │
│  - 限制返回行数 (maxResultRows)                              │
│  - 查询超时控制 (queryTimeoutMs)                             │
└─────────────────────────────────────────────────────────────┘
```

### 密码加密流程

```
明文密码
    │
    ▼
┌─────────────────────────────────────┐
│ 1. 生成随机盐 (16 字节)              │
└─────────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────────┐
│ 2. scrypt 密钥派生                   │
│    key = scrypt(masterKey, salt)    │
└─────────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────────┐
│ 3. 生成随机 IV (16 字节)             │
└─────────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────────┐
│ 4. AES-256-GCM 加密                  │
│    cipher = AES-GCM(key, iv, data)  │
└─────────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────────┐
│ 5. 输出格式                          │
│    salt:iv:authTag:ciphertext       │
└─────────────────────────────────────┘
```

---

## 设计模式

### 1. 双层验证模式

SQL 验证采用双层验证，确保安全性：

```typescript
// 第一层：AST 解析验证
const parseResult = parseSQL(sql);
if (parseResult.success) {
  return validateAST(parseResult);
}

// 第二层：关键字回退验证
return validateByKeyword(sql);
```

### 2. 连接池模式

```typescript
const pools = new Map<string, PoolEntry>();

interface PoolEntry {
  pool: Pool;
  lastUsed: number;
  healthy: boolean;
}

// 自动清理空闲连接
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

### 3. 配置分层模式

```
SQLite 数据库 (最高优先级)
    ↓
JSON 文件
    ↓
环境变量
    ↓
默认值 (最低优先级)
```

### 4. IPC 通信模式

```typescript
// 渲染进程
const result = await window.api.connections.list();

// 主进程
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

## 性能优化

| 优化策略   | 位置       | 效果                           |
| ---------- | ---------- | ------------------------------ |
| LRU 缓存   | SQL 解析器 | 避免重复解析相同 SQL           |
| 连接池     | MCP 服务器 | 复用数据库连接                 |
| 空闲清理   | 连接池     | 释放未使用资源                 |
| sql.js     | 存储层     | 纯 JavaScript SQLite，无需编译 |
| 流式 stdio | MCP 协议   | 减少内存占用                   |

---

## 文件结构

```
dbridge/
├── node/                           # Node.js MCP 服务器
│   ├── src/
│   │   ├── index.ts               # MCP 服务器入口 (440 行)
│   │   ├── cli.ts                 # CLI 工具 (473 行)
│   │   ├── config.ts              # 配置加载 (460 行)
│   │   ├── sql/
│   │   │   ├── index.ts           # SQL 工具导出
│   │   │   ├── parser.ts          # SQL 解析器 + LRU 缓存 (178 行)
│   │   │   └── validator.ts       # SQL 验证器 (255 行)
│   │   ├── storage/
│   │   │   ├── index.ts           # 存储导出
│   │   │   ├── crypto.ts          # 加密实现 (120 行)
│   │   │   └── db.ts              # SQLite 操作 (535 行)
│   │   └── export/
│   │       ├── index.ts           # 导出工具
│   │       └── generators.ts      # 配置生成器
│   └── tests/                     # 单元测试
│
├── electron/                       # Electron 桌面应用
│   ├── src/
│   │   ├── main/
│   │   │   ├── index.ts           # 主进程入口 (148 行)
│   │   │   ├── ipc/
│   │   │   │   ├── connections.ts # 连接 IPC
│   │   │   │   ├── profiles.ts    # 配置组 IPC
│   │   │   │   ├── export.ts      # 导出 IPC
│   │   │   │   ├── mcp.ts         # MCP 进程管理 (233 行)
│   │   │   │   └── coach.ts       # SQL 教练 IPC
│   │   │   ├── services/
│   │   │   │   ├── storage.ts     # 存储服务 (714 行)
│   │   │   │   └── coach/         # SQL 教练服务
│   │   │   └── utils/
│   │   │       └── security.ts    # 安全工具
│   │   ├── preload/
│   │   │   └── index.ts           # Preload 脚本
│   │   └── renderer/
│   │       └── src/
│   │           ├── App.tsx        # 主应用
│   │           └── pages/         # 页面组件
│   └── dist/                      # 编译输出
│
└── docs/                          # 文档
    ├── ARCHITECTURE.md            # 架构文档
    └── ...
```

---

## 总结

DBridge 采用了多层安全架构和模块化设计：

1. **安全第一** - 4 层防护确保只读访问
2. **性能优化** - LRU 缓存、连接池、流式处理
3. **易于扩展** - 模块化设计，清晰的接口
4. **跨平台** - 支持 macOS、Windows、Linux
5. **用户友好** - CLI + GUI 双界面
6. **标准兼容** - 遵循 MCP 协议规范
