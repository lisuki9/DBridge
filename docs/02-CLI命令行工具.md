# CLI 命令行工具

## 查看帮助

```bash
node dist/cli.js --help
node dist/cli.js connection --help
node dist/cli.js profile --help
node dist/cli.js export --help
```

---

## 连接管理

### 列出所有连接

```bash
node dist/cli.js connection list
# 或简写
node dist/cli.js conn ls
```

输出示例：

```
Connections:
  dev-mysql: root@127.0.0.1:3306/mydb
  prod-mysql: readonly@prod.example.com:3306/mydb (SSL)
```

### 添加连接

```bash
node dist/cli.js connection add \
  --name <连接名称> \
  --host <主机地址> \
  --port <端口> \
  --user <用户名> \
  --password <密码> \
  --database <数据库名> \
  --ssl \
  --ssl-ca <CA证书路径>
```

**参数说明：**

| 参数             | 必填 | 说明                       | 默认值      |
| ---------------- | ---- | -------------------------- | ----------- |
| `--name, -n`     | 是   | 连接名称                   | -           |
| `--user, -u`     | 是   | MySQL 用户名               | -           |
| `--host, -h`     | 否   | 主机地址                   | `127.0.0.1` |
| `--port, -p`     | 否   | 端口                       | `3306`      |
| `--password, -P` | 否   | 密码（不提供则交互式输入） | -           |
| `--database`     | 否   | 默认数据库                 | -           |
| `--ssl`          | 否   | 启用 SSL                   | `false`     |
| `--ssl-ca`       | 否   | SSL CA 证书路径            | -           |

**示例：**

```bash
# 添加本地开发数据库
node dist/cli.js conn add \
  -n dev-mysql \
  -u root \
  -P mypassword \
  --database testdb

# 添加带 SSL 的生产数据库
node dist/cli.js conn add \
  -n prod-mysql \
  -h prod.example.com \
  -u readonly \
  -P secret123 \
  --database proddb \
  --ssl
```

### 查看连接详情

```bash
node dist/cli.js connection show <连接名称>
```

输出示例：

```
Connection: dev-mysql
  ID: a1b2c3d4-...
  Host: 127.0.0.1
  Port: 3306
  User: root
  Password: ********
  Database: mydb
  SSL: disabled
  Pool Size: 4
  Select Limit: 1000
  Max Result Rows: 200
  Query Timeout: 30000ms
  Created: 2024-01-15T10:30:00.000Z
  Updated: 2024-01-15T10:30:00.000Z
```

### 删除连接

```bash
node dist/cli.js connection remove <连接名称>
# 或简写
node dist/cli.js conn rm <连接名称>
```

---

## 配置组管理

配置组用于将多个连接组织在一起，便于按环境管理。

### 列出所有配置组

```bash
node dist/cli.js profile list
# 或简写
node dist/cli.js profile ls
```

输出示例：

```
Profiles:
  dev: 3 connection(s) (default: oms-dev)
    开发环境数据库
  prod: 2 connection(s) (default: oms-prod)
    生产环境数据库
```

### 创建配置组

```bash
node dist/cli.js profile add \
  --name <配置组名称> \
  --description <描述> \
  --connections <连接名称列表> \
  --default <默认连接名称>
```

**参数说明：**

| 参数            | 必填 | 说明                                    |
| --------------- | ---- | --------------------------------------- |
| `--name, -n`    | 是   | 配置组名称，如 `dev`、`staging`、`prod` |
| `--description` | 否   | 配置组描述                              |
| `--connections` | 否   | 逗号分隔的连接名称列表                  |
| `--default`     | 否   | 默认连接名称                            |

**示例：**

```bash
# 创建开发环境配置组
node dist/cli.js profile add \
  --name dev \
  --description "开发环境数据库" \
  --connections "oms-dev,pms-dev,mks-dev" \
  --default oms-dev

# 创建生产环境配置组
node dist/cli.js profile add \
  --name prod \
  --description "生产环境数据库" \
  --connections "oms-prod,pms-prod" \
  --default oms-prod
```

### 查看配置组详情

```bash
node dist/cli.js profile show <配置组名称>
```

### 删除配置组

```bash
node dist/cli.js profile remove <配置组名称>
```

---

## 导出配置

### 导出 Kiro 配置

```bash
# 输出到控制台
node dist/cli.js export kiro dev

# 保存到文件
node dist/cli.js export kiro dev --output ./kiro-mcp.json
```

### 导出 Claude Desktop 配置

```bash
# 输出到控制台
node dist/cli.js export claude dev

# 保存到文件
node dist/cli.js export claude dev --output ./claude-config.json
```

### 导出 Codex 配置

```bash
# 输出到控制台
node dist/cli.js export codex dev

# 保存到文件
node dist/cli.js export codex dev --output ./codex-config.json
```

---

## 查看系统信息

```bash
node dist/cli.js info
```

输出示例：

```
MCP MySQL RO Configuration
==========================
Platform: darwin
Node.js: v20.10.0

Default Paths:
  Config Dir: /Users/xxx/Library/Application Support/DBridge
  Database: /Users/xxx/Library/Application Support/DBridge/config.db
  Master Key: /Users/xxx/Library/Application Support/DBridge/master.key

Environment Variables:
  MCP_CONFIG_DB: (not set)
  MCP_PROFILE: (not set)
  MCP_MASTER_KEY_FILE: (not set)

  Platform Config Paths:
  Kiro: /Users/xxx/project/.kiro/mcp.json
  Claude: /Users/xxx/Library/Application Support/Claude/claude_desktop_config.json
  Codex: /Users/xxx/.codex/config.toml
```
