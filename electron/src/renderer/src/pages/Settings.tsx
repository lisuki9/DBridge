import React, { useEffect, useState } from 'react';
import {
  Card,
  Form,
  Switch,
  Button,
  Space,
  message,
  Typography,
  Input,
  Radio,
  Descriptions,
  Progress,
  Tag,
} from 'antd';
import {
  FolderOpenOutlined,
  ReloadOutlined,
  SyncOutlined,
  DownloadOutlined,
  CheckCircleOutlined,
} from '@ant-design/icons';
import { useTheme } from '../themes/ThemeContext';
import type { UpdateState } from '@dbridge/common';

const { Text } = Typography;

interface UserSettings {
  configDir: string | null;
  theme: 'light' | 'dark' | 'system';
  language: 'zh-CN' | 'en-US';
  autoStart: boolean;
}

interface ConfigPaths {
  baseDir: string;
  database: string;
  masterKey: string;
  logs: string;
  exports: string;
}

const UPDATE_STATUS_MAP: Record<string, { text: string; color: string }> = {
  idle: { text: '已是最新版本', color: 'default' },
  checking: { text: '正在检查…', color: 'processing' },
  available: { text: '有新版本可用', color: 'warning' },
  downloading: { text: '正在下载…', color: 'processing' },
  ready: { text: '下载完成，重启即可安装', color: 'success' },
  error: { text: '检查失败', color: 'error' },
};

function SettingsPage() {
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [paths, setPaths] = useState<ConfigPaths | null>(null);
  const [version, setVersion] = useState<string>('');
  const [updateState, setUpdateState] = useState<UpdateState | null>(null);
  const [updateFreq, setUpdateFreq] = useState<string>('startup');
  const { mode, setMode } = useTheme();

  useEffect(() => {
    loadSettings();
    loadPaths();
    loadVersion();
    loadUpdateState();
    loadUpdateFrequency();

    const unsub = window.api.app.update.onStateChanged((state: UpdateState) => {
      setUpdateState(state);
    });
    return unsub;
  }, []);

  const loadSettings = async () => {
    const result = await window.api.settings.get();
    if (result.success) {
      setSettings(result.data);
    }
  };

  const loadPaths = async () => {
    const result = await window.api.app.getPaths();
    if (result) {
      setPaths(result);
    }
  };

  const loadVersion = async () => {
    const ver = await window.api.app.getVersion();
    setVersion(ver);
  };

  const loadUpdateState = async () => {
    const result = await window.api.app.update.getState();
    if (result.success) {
      setUpdateState(result.data);
    }
  };

  const loadUpdateFrequency = async () => {
    const result = await window.api.app.update.getFrequency();
    if (result.success) {
      setUpdateFreq(result.data);
    }
  };

  const handleSettingChange = async (key: keyof UserSettings, value: unknown) => {
    const result = await window.api.settings.set({ [key]: value });
    if (result.success) {
      setSettings((prev) => (prev ? { ...prev, [key]: value } : null));
      message.success('设置已保存');
    } else {
      message.error(result.error);
    }
  };

  const handleSelectConfigDir = async () => {
    const result = await window.api.settings.selectConfigDir();
    if (result.success) {
      setSettings((prev) => (prev ? { ...prev, configDir: result.data } : null));
      message.success('配置目录已更新');
      loadPaths();
    }
  };

  const handleResetConfigDir = async () => {
    const result = await window.api.settings.resetConfigDir();
    if (result.success) {
      setSettings((prev) => (prev ? { ...prev, configDir: null } : null));
      message.success('已恢复默认配置目录');
      loadPaths();
    }
  };

  const handleThemeChange = (newMode: 'light' | 'dark' | 'system') => {
    setMode(newMode);
    handleSettingChange('theme', newMode);
  };

  const handleCheckUpdate = async () => {
    await window.api.app.update.checkForUpdates();
  };

  const handleDownloadUpdate = async () => {
    await window.api.app.update.downloadAndInstall();
  };

  const handleQuitAndInstall = async () => {
    await window.api.app.update.quitAndInstall();
  };

  const handleFrequencyChange = async (freq: string) => {
    const result = await window.api.app.update.setFrequency(freq);
    if (result.success) {
      setUpdateFreq(freq);
    }
  };

  if (!settings || !paths) {
    return <Card loading />;
  }

  const status = updateState?.status || 'idle';
  const statusInfo = UPDATE_STATUS_MAP[status] || UPDATE_STATUS_MAP.idle;

  return (
    <Card title="设置" size="small">
      <Form layout="horizontal" labelCol={{ span: 4 }} wrapperCol={{ span: 20 }} colon={false}>
        <Form.Item label="主题">
          <Radio.Group
            value={mode}
            onChange={(e) => handleThemeChange(e.target.value)}
            optionType="button"
            buttonStyle="solid"
            size="small"
          >
            <Radio.Button value="light">☀️ 浅色</Radio.Button>
            <Radio.Button value="dark">🌙 深色</Radio.Button>
            <Radio.Button value="system">💻 跟随系统</Radio.Button>
          </Radio.Group>
        </Form.Item>

        <Form.Item label="开机自启">
          <Switch
            size="small"
            checked={settings.autoStart}
            onChange={(checked) => handleSettingChange('autoStart', checked)}
          />
        </Form.Item>

        <Form.Item label="配置目录">
          <Space size="small">
            <Input
              value={settings.configDir || paths.baseDir}
              readOnly
              style={{ width: 360 }}
              size="small"
            />
            <Button icon={<FolderOpenOutlined />} size="small" onClick={handleSelectConfigDir}>
              选择
            </Button>
            {settings.configDir && (
              <Button icon={<ReloadOutlined />} size="small" onClick={handleResetConfigDir}>
                恢复默认
              </Button>
            )}
          </Space>
        </Form.Item>

        <Form.Item label="检查更新">
          <Space size="small" direction="vertical" style={{ width: '100%' }}>
            <Space size="small">
              <Radio.Group
                value={updateFreq}
                onChange={(e) => handleFrequencyChange(e.target.value)}
                optionType="button"
                size="small"
              >
                <Radio.Button value="startup">启动时</Radio.Button>
                <Radio.Button value="daily">每天</Radio.Button>
                <Radio.Button value="manual">手动</Radio.Button>
              </Radio.Group>

              {(status === 'idle' || status === 'error' || status === 'checking') && (
                <Button
                  icon={<SyncOutlined spin={status === 'checking'} />}
                  size="small"
                  onClick={handleCheckUpdate}
                  loading={status === 'checking'}
                >
                  检查更新
                </Button>
              )}

              {status === 'available' && (
                <Button
                  type="primary"
                  icon={<DownloadOutlined />}
                  size="small"
                  onClick={handleDownloadUpdate}
                >
                  下载 v{updateState?.availableVersion}
                </Button>
              )}

              {status === 'ready' && (
                <Button
                  type="primary"
                  icon={<CheckCircleOutlined />}
                  size="small"
                  onClick={handleQuitAndInstall}
                >
                  重启安装
                </Button>
              )}

              <Tag color={statusInfo.color}>{statusInfo.text}</Tag>
            </Space>

            {status === 'downloading' && updateState?.downloadProgress != null && (
              <Progress
                percent={updateState.downloadProgress}
                size="small"
                style={{ maxWidth: 360 }}
              />
            )}

            {status === 'error' && updateState?.error && (
              <Text type="danger" style={{ fontSize: 12 }}>
                {updateState.error}
              </Text>
            )}
          </Space>
        </Form.Item>
      </Form>

      <Descriptions size="small" column={1} bordered style={{ marginTop: 8 }}>
        <Descriptions.Item label="数据库">{paths.database}</Descriptions.Item>
        <Descriptions.Item label="密钥文件">{paths.masterKey}</Descriptions.Item>
        <Descriptions.Item label="日志目录">{paths.logs}</Descriptions.Item>
        <Descriptions.Item label="导出目录">{paths.exports}</Descriptions.Item>
        <Descriptions.Item label="版本">{version}</Descriptions.Item>
        <Descriptions.Item label="平台">{navigator.platform}</Descriptions.Item>
        <Descriptions.Item label="源码">
          <Text copyable={{ text: 'https://github.com/lisuki9/DBridge' }} style={{ fontSize: 12 }}>
            github.com/lisuki9/DBridge
          </Text>
        </Descriptions.Item>
      </Descriptions>
    </Card>
  );
}

export default SettingsPage;
