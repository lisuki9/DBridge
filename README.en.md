<div align="center">

# DBridge

**Let AI Query Your Database Safely**

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node.js Version](https://img.shields.io/badge/node-%3E%3D18-brightgreen)](https://nodejs.org/)
[![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-blue)](https://github.com)
[![MCP](https://img.shields.io/badge/MCP-Compatible-purple)](https://modelcontextprotocol.io/)

English | [日本語](./README.ja.md) | [한국어](./README.ko.md) | [简体中文](./README.md)

</div>

---

## 📖 Introduction

DBridge is a cross-platform database MCP (Model Context Protocol) configuration management tool. It creates a security barrier between AI assistants (Claude, Kiro, Codex, etc.) and your database, ensuring AI can only execute read-only queries and cannot modify or delete any data.

Supported database types:

- MySQL / MariaDB
- PostgreSQL
- SQLite (MCP uses `better-sqlite3` when available)
- MongoDB

### Why Do You Need It?

When you want AI assistants to help query your database, giving them direct database credentials is extremely dangerous. DBridge provides:

- **4-Layer Security Protection** - Comprehensive protection from database layer to result layer
- **AST-Level SQL Validation** - More reliable security checks than regular expressions
- **Encrypted Password Storage** - AES-256-GCM encryption, no more plaintext passwords
- **One-Click Config Export** - Easy integration with various AI tools

---

## ✨ Features

| Feature                         | Description                                                     |
| ------------------------------- | --------------------------------------------------------------- |
| 🔒 **Secure Password Storage**  | Store database passwords with AES-256-GCM encryption            |
| 🛡️ **AST-Level SQL Validation** | Syntax tree-based read-only SQL validation, safer than regex    |
| 📁 **Profile Management**       | Organize database connections by environment (dev/staging/prod) |
| 🚀 **Multi-Platform Export**    | One-click config generation for Kiro, Claude Desktop, Codex     |
| 💻 **Cross-Platform Support**   | Supports macOS, Windows, Linux                                  |
| 🖥️ **Desktop Application**      | Optional Electron GUI interface                                 |
| 📊 **SQL Coach**                | Query optimization suggestions and execution plan analysis      |

---

## 🚀 Quick Start

### Prerequisites

- Node.js >= 18
- MySQL / MariaDB / PostgreSQL / SQLite / MongoDB (as needed)

### Installation

```bash
# Clone the project
git clone https://github.com/lisuki9/DBridge.git
cd DBridge

# Install dependencies (this repo uses npm workspaces; run from repo root)
npm install

# Build Node side (CLI + MCP Server)
npm run build:node

# (Optional) Build Electron desktop app
npm run build:electron
```

### Basic Usage

```bash
cd node

# 1. Add database connection
node dist/cli.js connection add \
  --name dev-mysql \
  --host 127.0.0.1 \
  --port 3306 \
  --user root \
  --password your-password \
  --database mydb

# 2. Create profile
node dist/cli.js profile add \
  --name dev \
  --description "Development Environment" \
  --connections dev-mysql \
  --default dev-mysql

# 3. Export config to AI tools
node dist/cli.js export kiro dev      # Kiro
node dist/cli.js export claude dev    # Claude Desktop
node dist/cli.js export codex dev     # Codex
```

---

## 🔧 Configuration Methods

### Method 1: CLI (Recommended)

Store configuration in SQLite database with encrypted passwords:

```bash
# Connection management
node dist/cli.js connection list              # List all connections
node dist/cli.js connection add -n name ...   # Add connection
node dist/cli.js connection show <name>       # Show connection details
node dist/cli.js connection remove <name>     # Remove connection

# Profile management
node dist/cli.js profile list                 # List all profiles
node dist/cli.js profile add -n name ...      # Create profile
node dist/cli.js profile show <name>          # Show profile details
node dist/cli.js profile remove <name>        # Remove profile

# Export configuration
node dist/cli.js export kiro <profile>        # Export Kiro config
node dist/cli.js export claude <profile>      # Export Claude Desktop config
node dist/cli.js export codex <profile>       # Export Codex config
```

### Method 2: Environment Variables

```bash
# Single connection configuration
export MYSQL_HOST=127.0.0.1
export MYSQL_PORT=3306
export MYSQL_USER=root
export MYSQL_PASSWORD=password
export MYSQL_DATABASE=testdb
```

### Method 3: JSON Configuration File

```bash
export MYSQL_CONNECTIONS_FILE=/path/to/connections.json
```

<details>
<summary>View JSON configuration example</summary>

```json
{
  "connections": {
    "dev-mysql": {
      "host": "127.0.0.1",
      "port": 3306,
      "user": "readonly_user",
      "password": "password",
      "database": "mydb"
    }
  },
  "default": "dev-mysql"
}
```

</details>

### Configuration Storage Locations

| Platform | Path                                     |
| -------- | ---------------------------------------- |
| macOS    | `~/Library/Application Support/DBridge/` |
| Windows  | `%APPDATA%\DBridge\`                     |
| Linux    | `~/.config/dbridge/`                     |

> In the Electron desktop app, you can customize the configuration storage directory in "Settings -> Storage". This will affect where `config.db` / `master.key` are read and written, where exports are generated, and the `MCP_CONFIG_DB` / `MCP_MASTER_KEY_FILE` values used when starting the MCP server. When switching directories, the app will copy existing `config.db` / `master.key` into the new directory if they do not already exist there (it will not delete the old directory).

---

## 🤖 AI Tool Integration

### Kiro

```bash
node dist/cli.js export kiro dev
# Add output to your project's .kiro/mcp.json
```

### Claude Desktop

```bash
node dist/cli.js export claude dev
# Merge config into:
# macOS: ~/Library/Application Support/Claude/claude_desktop_config.json
# Windows: %APPDATA%\Claude\claude_desktop_config.json
```

### Codex

```bash
node dist/cli.js export codex dev
# Merge config into ~/.codex/config.toml
```

### MCP Tools List

After integration, AI can use these tools:

| Tool                     | Function                      |
| ------------------------ | ----------------------------- |
| `mysql_list_connections` | List all connections          |
| `mysql_list_schemas`     | List databases                |
| `mysql_list_tables`      | List tables and views         |
| `mysql_describe_table`   | Show table structure          |
| `mysql_query`            | Execute read-only query       |
| `mysql_query_page`       | Paginated query               |
| `mysql_explain_json`     | Query execution plan analysis |

> Notes:
>
> - A single profile cannot mix database types (one MCP server instance is single-dialect).
> - For SQL databases (MySQL/MariaDB/PostgreSQL/SQLite), tool names remain `mysql_*` for backward compatibility, but they execute against the profile's database type.
> - For MongoDB, separate `mongo_*` tools are provided:
>   - `mongo_list_connections` / `mongo_list_databases` / `mongo_list_collections`
>   - `mongo_find` / `mongo_aggregate` (read-only; blocks `$out`/`$merge`, etc.)

---

## 🖥️ Electron Desktop Application

Provides a visual interface for managing connections and configurations.

```bash
# Run from repo root (recommended)
npm run dev:electron   # Development mode
npm run build:electron # Production build
```

### Features

- Connection Management - Add, edit, delete, test database connections
- Profile Management - Create environment profiles, associate connections
- Config Export - Select platform, preview and export configuration
- MCP Service Management - Start/stop service, view real-time logs
- SQL Coach - Query optimization suggestions

### Build for Distribution

```bash
npm run dist:mac    # macOS
npm run dist:win    # Windows
npm run dist:linux  # Linux
```

---

## 🔒 Security Mechanism

### 4-Layer Protection

```
┌─────────────────────────────────────────────────────────┐
│  Layer 1: Database - Use read-only permission account   │
├─────────────────────────────────────────────────────────┤
│  Layer 2: Session - SET SESSION TRANSACTION READ ONLY   │
├─────────────────────────────────────────────────────────┤
│  Layer 3: Query - AST-level SQL validation              │
├─────────────────────────────────────────────────────────┤
│  Layer 4: Result - Limit returned rows (default 200)    │
└─────────────────────────────────────────────────────────┘
```

### Allowed Operations

✅ SELECT, SHOW, DESCRIBE, EXPLAIN, WITH (CTE)

### Forbidden Operations

❌ INSERT, UPDATE, DELETE, REPLACE
❌ CREATE, ALTER, DROP, TRUNCATE
❌ GRANT, REVOKE
❌ LOCK, FOR UPDATE
❌ INTO OUTFILE, LOAD DATA

### Password Encryption

- Algorithm: AES-256-GCM
- Key Derivation: scrypt
- Random IV for each encryption

---

## ❓ FAQ

<details>
<summary><b>Database connection failed</b></summary>

**Symptoms**: `Error: connect ECONNREFUSED` or `Access denied`

**Solutions**:

1. Check if database service is running
2. Verify host, port, username, password are correct
3. Check if firewall allows the connection
4. Ensure user has remote connection permission:
   ```sql
   GRANT SELECT ON database.* TO 'user'@'%';
   FLUSH PRIVILEGES;
   ```

</details>

<details>
<summary><b>SQL query rejected</b></summary>

**Symptoms**: `Query rejected: Only read-only queries are allowed`

**Solutions**:

- This is the security mechanism working correctly
- Only SELECT, SHOW, DESCRIBE, EXPLAIN, WITH statements are allowed
- Write operations are not supported

</details>

<details>
<summary><b>MCP server failed to start</b></summary>

**Solutions**:

1. Check Node.js version >= 18
2. Verify configuration file path is correct
3. Test startup manually:
   ```bash
   cd node && node dist/index.js
   ```

</details>

<details>
<summary><b>Password decryption failed</b></summary>

**Solutions**:

1. Database file may be corrupted, try re-adding the connection
2. Check data directory permissions
3. If problem persists, delete data directory and reconfigure

</details>

<details>
<summary><b>Query results truncated</b></summary>

**Solutions**:

- This is a security limit, default maximum is 200 rows
- Use `mysql_query_page` tool for paginated queries
- Adjust via environment variable: `MYSQL_MAX_RESULT_ROWS=500`

</details>

<details>
<summary><b>better-sqlite3 installation failed on Windows</b></summary>

**Solutions**:

1. Install Visual Studio Build Tools
2. Or use: `npm install -g windows-build-tools`
3. Reinstall dependencies

</details>

---

## 📁 Project Structure

```
dbridge/
├── node/                    # Node.js MCP Server
│   ├── src/
│   │   ├── index.ts        # MCP server entry
│   │   ├── cli.ts          # CLI tool
│   │   ├── sql/            # SQL validation module
│   │   └── storage/        # Storage module
│   └── tests/              # Unit tests
├── electron/               # Electron Desktop App
│   ├── src/
│   │   ├── main/          # Main process
│   │   ├── preload/       # Preload scripts
│   │   └── renderer/      # Renderer process (React)
│   └── dist/              # Build output
└── docs/                   # Documentation
```

---

## 🧪 Dev Scripts

Run from the repo root:

```bash
npm run typecheck   # TypeScript strict typecheck (node + electron)
npm run lint        # ESLint
npm run format      # Prettier formatting
npm test            # Node unit tests
npm run build       # Build node + electron
```

---

## 🔧 Environment Variables

| Variable                | Description           | Default             |
| ----------------------- | --------------------- | ------------------- |
| `MCP_CONFIG_DB`         | SQLite database path  | System default path |
| `MCP_PROFILE`           | Profile name          | -                   |
| `MCP_MASTER_KEY_FILE`   | Master key file path  | System default path |
| `MYSQL_HOST`            | MySQL host            | `127.0.0.1`         |
| `MYSQL_PORT`            | MySQL port            | `3306`              |
| `MYSQL_USER`            | MySQL username        | -                   |
| `MYSQL_PASSWORD`        | MySQL password        | -                   |
| `MYSQL_DATABASE`        | Default database      | -                   |
| `MYSQL_MAX_RESULT_ROWS` | Maximum returned rows | `200`               |

---

## 🤝 Contributing

Issues and Pull Requests are welcome!

---

## 📄 License

[MIT License](LICENSE)

---

<div align="center">

**If this project helps you, please give it a ⭐ Star!**

</div>
