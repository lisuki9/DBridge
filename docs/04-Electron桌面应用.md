# Electron 桌面应用

DBridge 提供了一个可选的图形界面应用，方便不熟悉命令行的用户使用。

## 安装和运行

```bash
cd mcp-mysql-ro
npm install
npm run dev:electron
```

## 功能介绍

### 1. 连接管理

![连接管理](./images/connections.png)

- **添加连接**：点击"添加连接"按钮，填写连接信息
- **编辑连接**：点击连接行的编辑图标
- **删除连接**：点击连接行的删除图标
- **测试连接**：点击连接行的测试图标，验证连接是否可用

**连接配置项：**

| 配置项            | 说明                                                   |
| ----------------- | ------------------------------------------------------ |
| 数据库类型        | MySQL / MariaDB / PostgreSQL / SQLite / MongoDB        |
| 连接名称          | 唯一标识，如 `dev-mysql`                               |
| 主机              | 数据库服务器地址（SQLite 不需要）                      |
| 端口              | 数据库端口（SQLite 不需要）                            |
| 用户名            | 数据库用户名（SQLite 可选；MongoDB 可选）              |
| 密码              | 数据库密码（加密存储）                                 |
| 默认数据库        | 默认数据库（PostgreSQL/MongoDB 也适用；SQLite 不适用） |
| Schema            | PostgreSQL 默认 schema（可选）                         |
| SQLite 文件       | SQLite 数据库文件路径（SQLite 必填，需已存在）         |
| Mongo Auth Source | MongoDB `authSource`（可选）                           |
| Mongo Replica Set | MongoDB `replicaSet`（可选）                           |
| 启用 SSL          | 是否使用 SSL/TLS（SQLite 不适用）                      |
| SSL CA 证书       | CA 证书文件路径（可选）                                |

**高级设置：**

| 配置项       | 说明                 | 默认值 |
| ------------ | -------------------- | ------ |
| 连接池大小   | 同时保持的连接数     | 4      |
| SELECT 限制  | 单次查询最大行数     | 1000   |
| 最大返回行数 | 返回给 AI 的最大行数 | 200    |
| 查询超时     | 查询超时时间（毫秒） | 30000  |

---

### 2. 配置组管理

![配置组管理](./images/profiles.png)

配置组用于将多个连接组织在一起，便于按环境管理。

- **创建配置组**：点击"添加配置组"按钮
- **关联连接**：使用穿梭框选择要包含的连接
- **设置默认连接**：从已选连接中选择一个作为默认

> 注意：**一个配置组（profile）只能包含一种数据库类型**，因为单个 MCP Server 实例是“单方言”的。

**典型用法：**

```
dev 配置组
├── oms-dev (默认)
├── pms-dev
└── mks-dev

prod 配置组
├── oms-prod (默认)
└── pms-prod
```

---

### 3. 配置导出

![配置导出](./images/export.png)

一键生成 AI 工具所需的配置文件。

**操作步骤：**

1. 选择要导出的配置组
2. 选择目标平台（Kiro / Claude / Codex）
3. 预览生成的配置
4. 点击"复制"复制到剪贴板，或点击"保存"保存到文件

---

### 4. MCP 服务管理

![MCP 服务](./images/mcp-server.png)

在桌面应用中直接管理 MCP 服务。

- **启动服务**：选择配置组，点击"启动"
- **停止服务**：点击"停止"
- **重启服务**：点击"重启"
- **查看日志**：实时显示服务日志

---

### 5. 设置

![设置](./images/settings.png)

**外观设置：**

- 主题：亮色 / 暗色 / 跟随系统
- 语言：简体中文 / English

**启动设置：**

- 开机自启动

**存储设置：**

- 自定义配置存储路径：用于存放 `config.db` / `master.key` / `exports/` / `logs/` 等文件；导出与 MCP 启动会自动引用这里的路径（即 `MCP_CONFIG_DB` / `MCP_MASTER_KEY_FILE`）。
- 切换目录迁移：当切换到新目录且新目录缺少 `config.db` / `master.key` 时，应用会从旧目录复制过去（不会删除旧目录内容）。
- 查看当前路径信息

---

## 打包发布

### 打包命令

```bash
# 打包 macOS 版本
npm run dist:mac

# 打包 Windows 版本
npm run dist:win

# 打包 Linux 版本
npm run dist:linux

# 打包所有平台
npm run dist
```

### 输出目录

打包后的文件位于 `electron/dist-electron/` 目录：

```
dist-electron/
├── DBridge-1.0.0.dmg      # macOS 安装包
├── DBridge-1.0.0.zip      # macOS 压缩包
├── DBridge Setup 1.0.0.exe # Windows 安装包
├── DBridge-1.0.0.AppImage  # Linux AppImage
└── dbridge_1.0.0_amd64.deb # Linux Deb 包
```

### 支持的平台

| 平台    | 架构       | 格式           |
| ------- | ---------- | -------------- |
| macOS   | x64, arm64 | DMG, ZIP       |
| Windows | x64        | NSIS, Portable |
| Linux   | x64        | AppImage, DEB  |
