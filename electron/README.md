<div align="center">

# 🛡️ DBridge

**让 AI 安全地访问你的数据库，而不是你的数据**

[English](#english) | [中文](#中文)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/Platform-macOS%20%7C%20Windows%20%7C%20Linux-lightgrey.svg)]()
[![MCP](https://img.shields.io/badge/MCP-Compatible-green.svg)]()

<img src="docs/screenshot.png" alt="DBridge Screenshot" width="800">

</div>

---

<a name="english"></a>

## What is this?

DBridge is a **desktop application** that lets AI assistants (Claude, Kiro, Codex, etc.) query your databases **safely**.

Think of it as a **security guard** between AI and your data:

```
┌─────────────┐     ┌──────────────────┐     ┌──────────────┐
│   Claude    │────▶│     DBridge      │────▶│   Database   │
│   (AI)      │     │  (Read-Only)     │     │   (MySQL,    │
│             │◀────│  (AST Validated) │◀────│   PG, etc)   │
└─────────────┘     └──────────────────┘     └──────────────┘
                           │
                    ✓ SELECT allowed
                    ✗ DELETE blocked
                    ✗ DROP blocked
                    ✗ UPDATE blocked
```

## Why should I care?

### The Problem

You want AI to help with database tasks, but:

- 😰 **Fear**: What if AI runs `DROP TABLE users`?
- 🔐 **Credentials**: Sharing DB passwords with AI tools feels wrong
- 🏢 **Compliance**: Your company has strict data access policies

### The Solution

DBridge provides **4 layers of protection**:

| Layer                 | Protection                           | How                                     |
| --------------------- | ------------------------------------ | --------------------------------------- |
| 🔒 **Encryption**     | Passwords never stored in plain text | AES-256-GCM encryption                  |
| 🛡️ **AST Validation** | Only read queries allowed            | SQL parsed & validated before execution |
| 📊 **Result Limits**  | No data dumps                        | Max 200 rows per query (configurable)   |
| 🔑 **Local Storage**  | Credentials stay on your machine     | SQLite database, never uploaded         |

## Is my data safe?

**Yes.** Here's why:

### What AI CAN do:

```sql
✅ SELECT * FROM users WHERE id = 1
✅ SHOW TABLES
✅ DESCRIBE users
✅ EXPLAIN SELECT * FROM orders
```

### What AI CANNOT do:

```sql
❌ DELETE FROM users
❌ DROP TABLE users
❌ UPDATE users SET admin = true
❌ INSERT INTO users VALUES (...)
❌ TRUNCATE TABLE logs
❌ SELECT * INTO OUTFILE '/etc/passwd'
```

### Where are my credentials stored?

```
macOS:   ~/Library/Application Support/DBridge/
Windows: %APPDATA%\DBridge\
Linux:   ~/.config/dbridge/

# Files:
# - config.db
# - master.key
# - logs/
# - exports/
```

**No cloud. No telemetry. No data collection.**

## Supported Databases

| Database   | Status      | Driver                                             |
| ---------- | ----------- | -------------------------------------------------- |
| MySQL      | ✅ Built-in | mysql2                                             |
| MariaDB    | ✅ Built-in | mysql2                                             |
| PostgreSQL | ✅ Built-in | pg                                                 |
| SQLite     | ✅ Built-in | sql.js (validation), better-sqlite3 (MCP optional) |
| MongoDB    | ✅ Built-in | mongodb                                            |

> **Lazy-loaded**: Drivers are imported only when you first use that database type.
>
> Notes:
>
> - A single profile cannot mix database types (one MCP server instance is single-dialect).
> - For SQL databases (MySQL/MariaDB/PostgreSQL/SQLite), tool names remain `mysql_*` for backward compatibility, but they execute against the profile's database type.
> - For MongoDB, separate `mongo_*` tools are provided.
> - SQLite is read-only: the database file must already exist. The MCP server prefers `better-sqlite3` for performance.

## Quick Start

### 1. Download & Install

```bash
# Clone
git clone https://github.com/lisuki9/DBridge.git
cd DBridge

# Install
npm install

# Run
npm run dev:electron
```

### 2. Add a Connection

1. Open the app
2. Click **"Add Connection"**
3. Select database type (MySQL, PostgreSQL, etc.)
4. Enter credentials
5. Click **"Test Connection"**

### 3. Export to AI Tool

1. Go to **"Export"** tab
2. Select your AI tool (Claude Desktop, Kiro, Codex)
3. Click **"Copy to Clipboard"**
4. Paste into your AI tool's config file

### 4. Start Using

Ask Claude:

> "Show me all tables in the dev database"

Claude will use MCP to safely query your database.

## What makes this different?

### vs. Giving AI direct database access

|                     | Direct Access      | DBridge      |
| ------------------- | ------------------ | ------------ |
| Write queries       | ⚠️ Possible        | ❌ Blocked   |
| Credential exposure | ⚠️ In config files | ✅ Encrypted |
| Query validation    | ❌ None            | ✅ AST-level |
| Audit trail         | ❌ None            | ✅ Logged    |

### vs. Other database tools

| Feature               | DBeaver | TablePlus | **DBridge**   |
| --------------------- | ------- | --------- | ------------- |
| AI Integration        | ❌      | ❌        | ✅ Native MCP |
| Read-only enforcement | Manual  | Manual    | ✅ Automatic  |
| Multi-DB support      | ✅      | ✅        | ✅            |
| Credential encryption | ❌      | ❌        | ✅ AES-256    |
| Open source           | ✅      | ❌        | ✅            |

## Themes

6 beautiful themes included:

| Dark               | Light               |
| ------------------ | ------------------- |
| 🌙 Cyber Night     | ☀️ Pure Light       |
| 🌊 Ocean Depth     | 🌿 Emerald Elegance |
| 🌌 Midnight Aurora | 🌸 Rose Gold        |

## FAQ

<details>
<summary><b>Can AI modify my data?</b></summary>

No. All write operations (INSERT, UPDATE, DELETE, DROP, etc.) are blocked at the AST level before reaching your database.

</details>

<details>
<summary><b>What if I lose my master.key?</b></summary>

You'll need to re-enter your database passwords. The encrypted credentials cannot be recovered without the key.

</details>

<details>
<summary><b>Does this send data to the cloud?</b></summary>

No. Everything runs locally. The only network traffic is between your machine and your databases.

</details>

<details>
<summary><b>Can I use this with my company's databases?</b></summary>

Yes. We recommend:

1. Use a read-only database user
2. Restrict to specific schemas/tables
3. Enable SSL for remote connections
</details>

## License

MIT - Use it however you want.

---

<a name="中文"></a>

## 这是什么？

DBridge 是一个**桌面应用**，让 AI 助手（Claude、Kiro、Codex 等）能够**安全地**查询你的数据库。

把它想象成 AI 和你数据之间的**安全卫士**：

```
┌─────────────┐     ┌──────────────────┐     ┌──────────────┐
│   Claude    │────▶│     DBridge      │────▶│    数据库    │
│   (AI)      │     │  (只读模式)       │     │   (MySQL,    │
│             │◀────│  (AST 验证)       │◀────│   PG 等)     │
└─────────────┘     └──────────────────┘     └──────────────┘
                           │
                    ✓ SELECT 允许
                    ✗ DELETE 阻止
                    ✗ DROP 阻止
                    ✗ UPDATE 阻止
```

## 为什么需要它？

### 问题

你想让 AI 帮你处理数据库任务，但是：

- 😰 **担心**：万一 AI 执行了 `DROP TABLE users` 怎么办？
- 🔐 **凭证**：把数据库密码给 AI 工具感觉不安全
- 🏢 **合规**：公司有严格的数据访问策略

### 解决方案

DBridge 提供 **4 层保护**：

| 层级            | 保护               | 方式                          |
| --------------- | ------------------ | ----------------------------- |
| 🔒 **加密**     | 密码从不明文存储   | AES-256-GCM 加密              |
| 🛡️ **AST 验证** | 只允许读取查询     | SQL 在执行前被解析和验证      |
| 📊 **结果限制** | 防止数据导出       | 每次查询最多 200 行（可配置） |
| 🔑 **本地存储** | 凭证留在你的机器上 | SQLite 数据库，从不上传       |

## 我的数据安全吗？

**是的。** 原因如下：

### AI 可以做的：

```sql
✅ SELECT * FROM users WHERE id = 1
✅ SHOW TABLES
✅ DESCRIBE users
✅ EXPLAIN SELECT * FROM orders
```

### AI 不能做的：

```sql
❌ DELETE FROM users
❌ DROP TABLE users
❌ UPDATE users SET admin = true
❌ INSERT INTO users VALUES (...)
❌ TRUNCATE TABLE logs
❌ SELECT * INTO OUTFILE '/etc/passwd'
```

### 我的凭证存储在哪里？

```
macOS:   ~/Library/Application Support/DBridge/
Windows: %APPDATA%\DBridge\
Linux:   ~/.config/dbridge/

# 文件：
# - config.db
# - master.key
# - logs/
# - exports/
```

**没有云端。没有遥测。没有数据收集。**

## 支持的数据库

| 数据库     | 状态        | 驱动                         |
| ---------- | ----------- | ---------------------------- |
| MySQL      | ✅ 内置     | mysql2                       |
| MariaDB    | ✅ 内置     | mysql2                       |
| PostgreSQL | 📦 按需加载 | `npm install pg`             |
| SQLite     | 📦 按需加载 | `npm install better-sqlite3` |
| MongoDB    | 📦 按需加载 | `npm install mongodb`        |

> **按需加载**：驱动只在你首次使用该数据库类型时才会加载。不臃肿。

## 快速开始

### 1. 下载安装

```bash
# 克隆
git clone https://github.com/lisuki9/DBridge.git
cd DBridge

# 安装
npm install

# 运行
npm run dev:electron
```

### 2. 添加连接

1. 打开应用
2. 点击 **"添加连接"**
3. 选择数据库类型（MySQL、PostgreSQL 等）
4. 输入凭证
5. 点击 **"测试连接"**

### 3. 导出到 AI 工具

1. 进入 **"导出配置"** 标签
2. 选择你的 AI 工具（Claude Desktop、Kiro、Codex）
3. 点击 **"复制到剪贴板"**
4. 粘贴到你的 AI 工具配置文件中

### 4. 开始使用

问 Claude：

> "显示 dev 数据库中的所有表"

Claude 会使用 MCP 安全地查询你的数据库。

## 有什么不同？

### 对比：直接给 AI 数据库访问权限

|          | 直接访问        | DBridge     |
| -------- | --------------- | ----------- |
| 写入查询 | ⚠️ 可能         | ❌ 阻止     |
| 凭证暴露 | ⚠️ 在配置文件中 | ✅ 加密     |
| 查询验证 | ❌ 无           | ✅ AST 级别 |
| 审计追踪 | ❌ 无           | ✅ 有日志   |

### 对比：其他数据库工具

| 功能         | DBeaver | TablePlus | **DBridge** |
| ------------ | ------- | --------- | ----------- |
| AI 集成      | ❌      | ❌        | ✅ 原生 MCP |
| 只读强制     | 手动    | 手动      | ✅ 自动     |
| 多数据库支持 | ✅      | ✅        | ✅          |
| 凭证加密     | ❌      | ❌        | ✅ AES-256  |
| 开源         | ✅      | ❌        | ✅          |

## 主题

内置 6 个精美主题：

| 深色        | 浅色        |
| ----------- | ----------- |
| 🌙 赛博之夜 | ☀️ 纯净白   |
| 🌊 深海蓝   | 🌿 翡翠优雅 |
| 🌌 极光之夜 | 🌸 玫瑰金   |

## 常见问题

<details>
<summary><b>AI 能修改我的数据吗？</b></summary>

不能。所有写操作（INSERT、UPDATE、DELETE、DROP 等）在到达数据库之前就会在 AST 级别被阻止。

</details>

<details>
<summary><b>如果我丢失了 master.key 怎么办？</b></summary>

你需要重新输入数据库密码。没有密钥，加密的凭证无法恢复。

</details>

<details>
<summary><b>这会把数据发送到云端吗？</b></summary>

不会。一切都在本地运行。唯一的网络流量是你的机器和数据库之间的通信。

</details>

<details>
<summary><b>我可以用这个连接公司的数据库吗？</b></summary>

可以。我们建议：

1. 使用只读数据库用户
2. 限制到特定的 schema/表
3. 远程连接启用 SSL
</details>

## 许可证

MIT - 随便用。

---

<div align="center">

**Built with ❤️ for developers who care about security**

[Report Bug](https://github.com/lisuki9/DBridge/issues) · [Request Feature](https://github.com/lisuki9/DBridge/issues)

</div>
