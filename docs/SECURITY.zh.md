# MCP MySQL RO - 安全审计报告

[English](../SECURITY.md) | [日本語](./SECURITY.ja.md) | [한국어](./SECURITY.ko.md) | 简体中文

**版本:** 1.2
**日期:** 2026-02-16
**审计员:** 安全审查代理
**状态:** 所有已识别问题已修复

---

## 执行摘要

本文档提供了 DBridge 项目的全面安全审计，这是一个具有只读强制执行的数据库 MCP（Model Context Protocol）服务器。审计涵盖凭证管理、SQL 注入防护、文件系统安全、网络安全和依赖漏洞。

**整体安全评级: A（优秀）**

所有已识别的安全问题均已解决。该项目现在实施了行业标准的安全实践，包括随机盐生成、路径遍历防护、环境变量清理、日志过滤、错误消息清理和 IPC 参数验证。

---

## 1. 架构概述

### 技术栈

- **后端:** Node.js + TypeScript + mysql2/promise
- **前端:** React + Ant Design + Electron
- **存储:** SQLite (sql.js) + AES-256-GCM 加密
- **配置:** JSON/环境变量

### 安全关键组件

| 组件            | 位置                                    | 用途                 |
| --------------- | --------------------------------------- | -------------------- |
| 加密模块        | `electron/src/main/services/storage.ts` | 密码加密/解密        |
| SQL 验证器      | `node/src/sql/validator.ts`             | 只读 SQL 强制执行    |
| 配置加载器      | `node/src/config.ts`                    | 带路径验证的凭证加载 |
| 存储服务        | `electron/src/main/services/storage.ts` | 加密 SQLite 存储     |
| Electron 主进程 | `electron/src/main/index.ts`            | 应用程序安全         |
| MCP 处理器      | `electron/src/main/ipc/mcp.ts`          | 带环境清理的进程管理 |
| 安全工具        | `electron/src/main/utils/security.ts`   | 输入验证和错误清理   |

---

## 2. 已应用的安全修复 (v1.2)

### 2.1 随机盐实现 ✅ 已修复

**位置:** `electron/src/main/services/storage.ts`, `node/src/config.ts`

**之前的问题:** 所有密钥派生使用固定盐 `'mcp-mysql-ro-salt-v1'`。

**应用的修复:**

```typescript
// 新格式: salt:iv:authTag:ciphertext（4 部分，随机盐）
function encrypt(plaintext: string, masterKey: string): string {
  const salt = crypto.randomBytes(SALT_LENGTH); // 随机 16 字节盐
  const key = deriveKey(masterKey, salt);
  const iv = crypto.randomBytes(IV_LENGTH);
  // ... 加密逻辑
  return `${salt.toString('hex')}:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
}
```

**向后兼容:** 解密函数支持新格式（4 部分）和旧格式（3 部分）。

---

### 2.2 路径遍历防护 ✅ 已修复

**位置:** `node/src/config.ts`

**之前的问题:** `passwordFile` 和 `sslCaPath` 可以读取任意文件。

**应用的修复:**

```typescript
// 安全：敏感文件访问的允许目录
const ALLOWED_SECRET_DIRS = [
  path.join(os.homedir(), '.secrets'),
  path.join(os.homedir(), '.config'),
  path.join(os.homedir(), '.ssh'),
  '/etc/secrets',
  '/etc/ssl',
  '/etc/pki',
];

function validateSecretPath(filePath: string, fieldName: string): string {
  // 验证路径在允许的目录内
  // 防止 ".." 目录遍历序列
}
```

---

### 2.3 环境变量清理 ✅ 已修复

**位置:** `electron/src/main/ipc/mcp.ts`

**之前的问题:** `...process.env` 将所有环境变量继承给子进程。

**应用的修复:**

```typescript
function createSanitizedEnv(additionalEnv: Record<string, string>): NodeJS.ProcessEnv {
  // 要继承的安全环境变量白名单
  const ALLOWED_ENV_VARS = [
    'PATH',
    'HOME',
    'USER',
    'SHELL',
    'LANG',
    'LC_ALL',
    'LC_CTYPE',
    'TERM',
    'NODE_ENV',
    'TMPDIR',
    'TMP',
    'TEMP',
    // 平台特定...
  ];
  // 只复制白名单中的环境变量
}
```

---

### 2.4 日志过滤 ✅ 已修复 (v1.2)

**位置:** `electron/src/main/ipc/mcp.ts`

**之前的问题:** MCP 服务器 stdout/stderr 可能包含敏感信息。

**应用的修复:**

```typescript
const SENSITIVE_PATTERNS = [
  /password[=:]\s*['"]?[^'"\s]+['"]?/gi,
  /secret[=:]\s*['"]?[^'"\s]+['"]?/gi,
  /token[=:]\s*['"]?[^'"\s]+['"]?/gi,
  /api[_-]?key[=:]\s*['"]?[^'"\s]+['"]?/gi,
  /mysql:\/\/[^:]+:[^@]+@/gi,
  /MCP_MASTER_KEY[=:]\s*['"]?[^'"\s]+['"]?/gi,
];

function sanitizeLogMessage(message: string): string {
  // 用 [REDACTED] 替换敏感模式
}
```

---

### 2.5 错误消息清理 ✅ 已修复 (v1.2)

**位置:** `electron/src/main/utils/security.ts`

**之前的问题:** 错误消息可能泄露系统信息。

**应用的修复:**

```typescript
export function sanitizeErrorMessage(error: Error | string): string {
  // 开发环境：返回详细错误（带密码编辑）
  // 生产环境：返回通用错误消息
  // 将错误代码映射到用户友好的消息
}

export function createErrorResponse(error: unknown): { success: false; error: string } {
  // IPC 处理器的标准化错误响应
}
```

---

### 2.6 IPC 参数验证 ✅ 已修复 (v1.2)

**位置:** `electron/src/main/ipc/connections.ts`, `electron/src/main/ipc/profiles.ts`

**之前的问题:** IPC 处理器缺少输入验证。

**应用的修复:**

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

// 连接输入验证
export function validateConnectionInput(input: Record<string, unknown>): string | null {
  // 验证 name, host, port, username, database
}

// 配置组输入验证
export function validateProfileInput(input: Record<string, unknown>): string | null {
  // 验证 name, connectionIds, defaultConnectionId
}
```

---

## 3. 安全优势

### 3.1 加密实现（优秀）

**算法:** AES-256-GCM（认证加密）

- 密钥长度：256 位
- IV 长度：128 位（每次加密随机生成）
- 认证标签：128 位

**密钥派生:** scrypt（内存困难函数）

- 抵抗 GPU/ASIC 攻击
- 正确的密钥长度（32 字节）

**文件权限:**

```typescript
fs.writeFileSync(keyFilePath, masterKey, { mode: 0o600 }); // 仅所有者读/写
fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); // 仅所有者访问
```

### 3.2 SQL 注入防护（优秀）

**多层防御:**

1. **基于 AST 的验证** (`sql/validator.ts`)
   - 使用 node-sql-parser 解析 SQL
   - 根据白名单验证语句类型
   - 检查禁止的子句

2. **关键字白名单:**

   ```typescript
   const ALLOWED_TYPES = new Set(['SELECT', 'SHOW', 'DESCRIBE', 'DESC', 'EXPLAIN', 'USE']);
   ```

3. **禁止的操作:**

   ```typescript
   const FORBIDDEN_TYPES = new Set([
     'INSERT',
     'UPDATE',
     'DELETE',
     'REPLACE',
     'ALTER',
     'DROP',
     'CREATE',
     'TRUNCATE',
     'GRANT',
     'REVOKE',
     'RENAME',
     'LOCK',
     'UNLOCK',
     'CALL',
     'PREPARE',
     'EXECUTE',
     'DEALLOCATE',
     'LOAD',
     'HANDLER',
     'ANALYZE',
     'OPTIMIZE',
     'REPAIR',
     'SHUTDOWN',
     'KILL',
     'SET',
     'COMMIT',
     'ROLLBACK',
   ]);
   ```

4. **禁止的子句:**
   - `FOR UPDATE` / `LOCK IN SHARE MODE`（行锁定）
   - `INTO OUTFILE` / `INTO DUMPFILE`（文件输出）

5. **多语句防护:**

   ```typescript
   if (sql.includes(';')) {
     return { valid: false, error: 'Semicolons are not allowed' };
   }
   ```

6. **连接加固:**
   ```typescript
   await conn.query('SET SESSION TRANSACTION READ ONLY');
   ```

### 3.3 Electron 安全（优秀）

**安全配置:**

```typescript
webPreferences: {
  contextIsolation: true,      // 将渲染器与 Node.js 隔离
  nodeIntegration: false,      // 在渲染器中禁用 Node.js
  sandbox: true,               // 启用 Chromium 沙箱
}
```

**导航保护:**

```typescript
mainWindow.webContents.on('will-navigate', (event, url) => {
  const allowed = isDev ? url.startsWith('http://localhost:5173') : url.startsWith('file:');
  if (!allowed) {
    event.preventDefault();
    shell.openExternal(url).catch(() => {});
  }
});
```

**IPC 隔离:**

- 使用 `contextBridge` 进行安全 API 暴露
- 渲染器无法直接访问 Node.js

### 3.4 参数化查询（良好）

所有数据库操作使用参数化查询：

```typescript
const stmt = db.prepare('SELECT * FROM profiles WHERE name = ?');
stmt.bind([profileName]);
```

---

## 4. 剩余建议

### 4.1 依赖更新（建议）

```bash
# 更新 electron-builder（高严重性）
npm update electron-builder@26.7.0

# 更新 electron（中等 - ASAR 完整性绕过）
npm update electron@40.4.1

# 更新 vite（中等 - esbuild 漏洞）
npm update vite@7.3.1
```

### 4.2 未来增强（低优先级）

1. **实现密钥轮换**
   - 添加主密钥轮换机制
   - 使用新密钥重新加密所有密码

2. **添加审计日志**
   - 记录所有数据库查询
   - 跟踪连接尝试

3. **速率限制**
   - 实现每个连接的查询速率限制

---

## 5. 凭证备份和恢复

### 5.1 备份脚本

项目在 `scripts/` 中包含备份和恢复脚本：

```bash
# 创建备份
./scripts/backup-credentials.sh backup

# 创建加密备份
./scripts/backup-credentials.sh backup-encrypt

# 列出现有备份
./scripts/backup-credentials.sh list

# 从备份恢复
./scripts/restore-credentials.sh <backup-path>
```

### 5.2 存储位置

| 文件   | 位置                           | 权限 |
| ------ | ------------------------------ | ---- |
| 主密钥 | `~/.config/dbridge/master.key` | 0600 |
| 数据库 | `~/.config/dbridge/config.db`  | 0600 |
| 备份   | `~/.dbridge-backup/`           | 0700 |

---

## 6. 安全检查清单

### 开发者

- [x] 所有数据库操作使用参数化查询
- [x] 读取前验证所有文件路径
- [x] 使用随机盐进行密钥派生
- [x] 为子进程清理环境变量
- [x] 启用 Electron 安全功能（contextIsolation, sandbox）
- [x] 从日志中过滤敏感信息
- [x] 在生产环境中清理错误消息
- [x] 验证所有 IPC 参数
- [ ] 定期更新依赖

### 用户

- [ ] 将主密钥备份存储在安全位置
- [ ] 为数据库连接使用强大、唯一的密码
- [ ] 为远程数据库连接启用 SSL
- [ ] 定期更新应用程序
- [ ] 定期审查连接配置

---

## 7. OWASP Top 10 合规性

| 漏洞                | 状态      | 备注                           |
| ------------------- | --------- | ------------------------------ |
| A01: 访问控制失效   | ✅ 已缓解 | 只读强制执行，IPC 验证         |
| A02: 加密失败       | ✅ 已修复 | 已实现随机盐                   |
| A03: 注入           | ✅ 已缓解 | 基于 AST 的 SQL 验证，输入验证 |
| A04: 不安全设计     | ✅ 良好   | 深度防御                       |
| A05: 安全配置错误   | ✅ 良好   | 正确的默认值                   |
| A06: 易受攻击的组件 | ⚠️ 监控   | 更新依赖                       |
| A07: 认证失败       | ✅ 良好   | 加密凭证                       |
| A08: 数据完整性失败 | ✅ 良好   | AES-GCM 认证                   |
| A09: 日志记录失败   | ✅ 已修复 | 已实现日志过滤                 |
| A10: SSRF           | ✅ 不适用 | 无外部请求                     |

---

## 8. 联系和报告

对于安全问题，请：

1. 不要为安全漏洞创建公开的 GitHub issue
2. 直接联系维护者
3. 在披露前给予合理的修复时间

---

**文档版本:** 1.2
**最后更新:** 2026-02-16
**已应用的安全修复:** 6（随机盐、路径验证、环境清理、日志过滤、错误清理、IPC 验证）
