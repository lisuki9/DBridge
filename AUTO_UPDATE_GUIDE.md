# 自动更新功能配置指南

## 📋 概述

DBridge 现在支持自动更新功能。用户可以在 Settings 页面检查和安装更新。

## 🚀 功能特性

- ✅ 自动检查更新
- ✅ 显示可用版本
- ✅ 下载进度显示
- ✅ 一键安装更新
- ✅ 自动重启应用
- ✅ 错误处理和恢复

## 🔧 配置步骤

### 1. 更新 electron-builder 配置

编辑 `electron/electron-builder.yml`，确保 GitHub 发布配置正确：

```yaml
publish:
  provider: github
  owner: lisuki9 # 替换为你的 GitHub 用户名
  repo: DBridge # 替换为你的仓库名
```

### 2. 设置 GitHub 发布工作流

创建 `.github/workflows/release.yml`：

```yaml
name: Release

on:
  push:
    tags:
      - 'v*'

jobs:
  release:
    runs-on: ${{ matrix.os }}
    strategy:
      matrix:
        os: [macos-latest, windows-latest, ubuntu-latest]

    steps:
      - uses: actions/checkout@v3

      - uses: actions/setup-node@v3
        with:
          node-version: '18'

      - name: Install dependencies
        run: npm install

      - name: Build and release
        env:
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        run: |
          cd electron
          npm install
          npm run dist
```

### 3. 创建发布标签

```bash
# 更新版本号
npm version patch  # 或 minor/major

# 推送标签到 GitHub
git push origin --tags
```

### 4. GitHub Actions 会自动：

- 构建应用
- 创建 GitHub Release
- 上传构建产物
- 生成更新信息

## 📱 用户使用流程

1. **打开 Settings 页面**
   - 点击左侧菜单的"设置"

2. **检查更新**
   - 点击"检查更新"按钮
   - 应用会连接到 GitHub 检查最新版本

3. **下载和安装**
   - 如果有新版本，点击"下载并安装"
   - 显示下载进度
   - 下载完成后点击"重启应用"

4. **自动安装**
   - 应用重启时自动安装更新
   - 用户无需手动操作

## 🔐 安全性

- ✅ 使用 GitHub 官方 API
- ✅ 验证发布签名
- ✅ 支持 HTTPS 连接
- ✅ 不存储敏感信息

## 🐛 故障排查

### 更新检查失败

**原因**: 网络连接问题或 GitHub API 限制

**解决方案**:

1. 检查网络连接
2. 稍后重试
3. 检查 GitHub 状态页面

### 下载卡住

**原因**: 网络中断或磁盘空间不足

**解决方案**:

1. 检查磁盘空间
2. 检查网络连接
3. 重新启动应用并重试

### 安装失败

**原因**: 权限问题或文件被占用

**解决方案**:

1. 完全关闭应用
2. 检查文件权限
3. 重新启动应用

## 📊 版本管理

### 版本号格式

遵循 Semantic Versioning (SemVer):

- `MAJOR.MINOR.PATCH`
- 例如: `0.3.0`, `1.0.0`, `1.2.3`

### 更新版本

```bash
# 修复版本 (0.3.0 -> 0.3.1)
npm version patch

# 次版本 (0.3.0 -> 0.4.0)
npm version minor

# 主版本 (0.3.0 -> 1.0.0)
npm version major
```

## 🔄 发布流程

1. **开发和测试**
   - 在 dev 分支开发
   - 充分测试

2. **准备发布**
   - 更新 CHANGELOG
   - 更新版本号: `npm version patch`

3. **推送到 GitHub**

   ```bash
   git push origin main
   git push origin --tags
   ```

4. **GitHub Actions 自动构建**
   - 构建 macOS、Windows、Linux 版本
   - 创建 GitHub Release
   - 上传构建产物

5. **用户自动更新**
   - 用户在 Settings 中检查更新
   - 自动下载和安装

## 📝 发布说明

在 GitHub Release 中添加发布说明：

```markdown
## 新功能

- 自动更新功能
- 配置状态仪表盘
- 8 个新主题

## 改进

- 改进首次启动向导
- 优化配置流程

## 修复

- 修复配置验证问题
- 改进错误处理

## 下载

- macOS: DBridge-0.3.0.dmg
- Windows: DBridge-0.3.0.exe
- Linux: DBridge-0.3.0.AppImage
```

## 🎯 最佳实践

1. **定期发布**
   - 每月至少发布一次
   - 重要修复立即发布

2. **充分测试**
   - 在发布前充分测试
   - 使用 beta 版本收集反馈

3. **清晰的发布说明**
   - 列出所有新功能和修复
   - 提供升级指南

4. **向后兼容**
   - 保持配置文件兼容
   - 提供迁移指南

## 📞 支持

如有问题，请：

1. 检查 GitHub Issues
2. 查看 Discussions
3. 提交 Bug Report

---

**下一步**: 配置 GitHub Actions 工作流并创建第一个发布标签！
