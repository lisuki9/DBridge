import React from 'react';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Radio,
  Space,
  Steps,
  Tag,
  Typography,
} from 'antd';
import {
  AppleOutlined,
  WindowsOutlined,
  DesktopOutlined,
  FolderOpenOutlined,
  InfoCircleOutlined,
} from '@ant-design/icons';

import type { Platform, WindowsDeployMode } from '@dbridge/common';

const { Text } = Typography;

interface StepSystemDetectProps {
  platform: Platform;
  isWindows: boolean;
  windowsMode: WindowsDeployMode;
  onWindowsModeChange: (mode: WindowsDeployMode) => void;
  platformPath: string;
  configExists: boolean;
  wslDistro: string;
  wslUser: string;
}

const platformNames: Record<Platform, string> = {
  kiro: 'Kiro',
  'claude-code': 'Claude Code (CLI)',
  'claude-desktop': 'Claude Desktop',
  codex: 'Codex',
};

/** Human-friendly path descriptions per OS */
function getPathDescription(
  platform: Platform,
  isWindows: boolean,
  windowsMode: WindowsDeployMode,
): string {
  if (isWindows) {
    if (platform === 'claude-desktop') {
      return '位于 Windows 用户数据目录（%APPDATA%\\Claude\\）';
    }
    return windowsMode === 'wsl'
      ? '位于 WSL Linux 文件系统中（通过 \\\\wsl$\\ 访问）'
      : '位于 Windows 用户主目录下';
  }
  // macOS
  if (navigator.platform?.includes('Mac')) {
    if (platform === 'claude-desktop') {
      return '位于 macOS 应用支持目录（~/Library/Application Support/Claude/）';
    }
    return '位于用户主目录下的隐藏文件夹中';
  }
  // Linux
  if (platform === 'claude-desktop') {
    return '位于 Linux 配置目录（~/.config/Claude/）';
  }
  return '位于用户主目录下的隐藏文件夹中';
}

function getOsIcon(): React.ReactNode {
  if (navigator.platform?.includes('Win')) return <WindowsOutlined style={{ fontSize: 24 }} />;
  if (navigator.platform?.includes('Mac')) return <AppleOutlined style={{ fontSize: 24 }} />;
  return <DesktopOutlined style={{ fontSize: 24 }} />;
}

function getOsName(): string {
  if (navigator.platform?.includes('Win')) return 'Windows';
  if (navigator.platform?.includes('Mac')) return 'macOS';
  return 'Linux';
}

const StepSystemDetect: React.FC<StepSystemDetectProps> = ({
  platform,
  isWindows,
  windowsMode,
  onWindowsModeChange,
  platformPath,
  configExists,
  wslDistro,
  wslUser,
}) => {
  const handleOpenFolder = async () => {
    await window.api.shell.showItemInFolder(platformPath);
  };

  return (
    <div style={{ maxWidth: 600 }}>
      <Alert
        message="第 2 步：确认系统环境"
        description="我们已自动检测你的操作系统，并找到了配置文件的位置。"
        type="info"
        showIcon
        style={{ marginBottom: 24 }}
      />

      {/* OS Detection Card */}
      <Card size="small" style={{ marginBottom: 16 }}>
        <Descriptions column={1} size="small">
          <Descriptions.Item label="操作系统">
            <Space>
              {getOsIcon()}
              <Text strong>{getOsName()}</Text>
            </Space>
          </Descriptions.Item>
          <Descriptions.Item label="目标工具">
            <Text strong>{platformNames[platform]}</Text>
          </Descriptions.Item>
        </Descriptions>
      </Card>

      {/* Windows deploy mode selector */}
      {isWindows && platform !== 'claude-desktop' && (
        <Alert
          type="warning"
          showIcon
          icon={<WindowsOutlined />}
          style={{ marginBottom: 16 }}
          message={
            <Space direction="vertical" size="small" style={{ width: '100%' }}>
              <Text>请选择部署方式：</Text>
              <Radio.Group
                value={windowsMode}
                onChange={(e) => onWindowsModeChange(e.target.value)}
                size="small"
              >
                <Radio.Button value="wsl">
                  WSL 模式 <Tag color="green">推荐</Tag>
                </Radio.Button>
                <Radio.Button value="native">Windows 原生模式</Radio.Button>
              </Radio.Group>
              <Text type="secondary" style={{ fontSize: 12 }}>
                {windowsMode === 'wsl'
                  ? `Kiro / Claude Code / Codex 的 CLI 工具运行在 WSL 中。检测到发行版：${wslDistro || '未知'}，用户：${wslUser || '未知'}`
                  : '所有工具使用 Windows 原生路径，适合工具有 Windows 原生版本的情况。'}
              </Text>
            </Space>
          }
        />
      )}

      {/* Path visualization */}
      <Card
        size="small"
        title="配置文件位置"
        style={{ marginBottom: 16 }}
        extra={
          <Button
            type="link"
            size="small"
            icon={<FolderOpenOutlined />}
            onClick={handleOpenFolder}
          >
            打开目录
          </Button>
        }
      >
        <Space direction="vertical" size="small" style={{ width: '100%' }}>
          <Text type="secondary">{getPathDescription(platform, isWindows, windowsMode)}</Text>
          <Text
            code
            copyable
            style={{ fontSize: 12, wordBreak: 'break-all' }}
          >
            {platformPath}
          </Text>
          <div>
            <Text type="secondary">文件状态：</Text>
            {configExists ? (
              <Tag color="success">已存在（将智能合并）</Tag>
            ) : (
              <Tag color="warning">不存在（将自动创建）</Tag>
            )}
          </div>
        </Space>
      </Card>

      {/* WSL installation guide for Windows */}
      {isWindows && windowsMode === 'wsl' && platform !== 'claude-desktop' && (
        <Alert
          type="info"
          showIcon
          icon={<InfoCircleOutlined />}
          message="WSL 环境准备"
          description={
            <Steps
              direction="vertical"
              size="small"
              style={{ marginTop: 8 }}
              items={[
                {
                  title: '安装 WSL 2',
                  description: (
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      管理员 PowerShell 运行：<Text code>wsl --install</Text>
                    </Text>
                  ),
                  status: 'process',
                },
                {
                  title: '在 WSL 中安装 Node.js',
                  description: (
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      WSL 终端运行：<Text code>sudo apt install nodejs npm</Text>
                    </Text>
                  ),
                  status: 'process',
                },
                {
                  title: '安装 AI 工具',
                  description: (
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      在 WSL 终端中安装对应的 AI 工具 CLI
                    </Text>
                  ),
                  status: 'process',
                },
              ]}
            />
          }
        />
      )}
    </div>
  );
};

export default StepSystemDetect;
