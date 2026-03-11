import React, { useCallback, useEffect, useState } from 'react';
import {
  Card,
  Select,
  Button,
  Space,
  message,
  Typography,
  Alert,
  Modal,
  Divider,
  Radio,
  Tag,
  List,
  Row,
  Col,
  theme,
} from 'antd';
import {
  CopyOutlined,
  DownloadOutlined,
  FolderOpenOutlined,
  CloudUploadOutlined,
  CheckCircleOutlined,
  CheckCircleFilled,
  CloseCircleFilled,
  ExclamationCircleFilled,
  WindowsOutlined,
  SafetyCertificateOutlined,
  LoadingOutlined,
  ArrowLeftOutlined,
} from '@ant-design/icons';
import type {
  WindowsDeployMode,
  VerifyResult,
  VerifyCheckItem,
  Platform,
} from '@dbridge/common';
import ExportWizard from '../components/ExportWizard';
import ChangePreview from '../components/ExportWizard/ChangePreview';

import type { ChangePreviewData } from '../components/ExportWizard/ChangePreview';

const { Text } = Typography;
const { useToken } = theme;

interface Profile {
  id: string;
  name: string;
  description: string | null;
}

type ExportMode = 'select' | 'wizard' | 'quick';

const platformInfo: Record<Platform, { name: string; description: string }> = {
  kiro: { name: 'Kiro', description: '开源 AI 编码助手' },
  'claude-code': { name: 'Claude Code (CLI)', description: 'Claude 命令行编码工具' },
  'claude-desktop': { name: 'Claude Desktop', description: 'Anthropic 官方桌面应用' },
  codex: { name: 'Codex', description: 'OpenAI 代码生成工具' },
};

const platformList: { id: Platform; icon: string }[] = [
  { id: 'kiro', icon: '🚀' },
  { id: 'claude-desktop', icon: '💬' },
  { id: 'claude-code', icon: '⌨️' },
  { id: 'codex', icon: '✨' },
];

function ModeSelectView({ onSelect }: { onSelect: (mode: ExportMode) => void }) {
  return (
    <div style={{ maxWidth: 700, margin: '0 auto', padding: '40px 0' }}>
      <div style={{ textAlign: 'center', marginBottom: 40 }}>
        <Typography.Title level={3} style={{ marginBottom: 8 }}>
          导出配置
        </Typography.Title>
        <Text type="secondary">选择一种方式，将 MCP 配置导出到你的 AI 工具中</Text>
      </div>

      <Row gutter={24}>
        <Col xs={24} sm={12}>
          <Card
            hoverable
            style={{
              height: '100%',
              borderWidth: 2,
              textAlign: 'center',
              cursor: 'pointer',
            }}
            onClick={() => onSelect('wizard')}
          >
            <div style={{ fontSize: 48, marginBottom: 16 }}>🧙</div>
            <Typography.Title level={4} style={{ marginBottom: 8 }}>
              向导模式
            </Typography.Title>
            <Text type="secondary">
              适合新手，一步步引导你完成配置。
              <br />
              自动检测系统环境，选择工具和配置组，预览并应用。
            </Text>
            <div style={{ marginTop: 16 }}>
              <Tag color="blue">推荐新用户</Tag>
            </div>
          </Card>
        </Col>
        <Col xs={24} sm={12}>
          <Card
            hoverable
            style={{
              height: '100%',
              borderWidth: 2,
              textAlign: 'center',
              cursor: 'pointer',
            }}
            onClick={() => onSelect('quick')}
          >
            <div style={{ fontSize: 48, marginBottom: 16 }}>⚡</div>
            <Typography.Title level={4} style={{ marginBottom: 8 }}>
              快速配置
            </Typography.Title>
            <Text type="secondary">
              适合老手，直接选择平台和配置组，一键应用。
              <br />
              支持复制、下载、打开目录等操作。
            </Text>
            <div style={{ marginTop: 16 }}>
              <Tag color="green">快速高效</Tag>
            </div>
          </Card>
        </Col>
      </Row>
    </div>
  );
}

function QuickConfigPanel({
  onBack,
  onApplied,
}: {
  onBack: () => void;
  onApplied: (data: {
    platform: Platform;
    profileId: string;
    isWindows: boolean;
    windowsMode: WindowsDeployMode;
    changePreview: ChangePreviewData;
  }) => void;
}) {
  const { token } = useToken();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [selectedProfile, setSelectedProfile] = useState<string | null>(null);
  const [selectedPlatform, setSelectedPlatform] = useState<Platform>('kiro');
  const [config, setConfig] = useState<string>('');
  const [platformPath, setPlatformPath] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [applyLoading, setApplyLoading] = useState(false);
  const [configExists, setConfigExists] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [isWindows, setIsWindows] = useState(false);
  const [windowsMode, setWindowsMode] = useState<WindowsDeployMode>('wsl');
  const [changePreview, setChangePreview] = useState<ChangePreviewData | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const winResult = await window.api.settings.isWindows();
        if (winResult.success && winResult.data) {
          setIsWindows(true);
          const [modeResult] = await Promise.all([window.api.export.getWindowsDeployMode()]);
          if (modeResult.success) setWindowsMode(modeResult.data);
        }
      } finally {
        setIsReady(true);
      }
    })();
  }, []);

  const handleWindowsModeChange = async (mode: WindowsDeployMode) => {
    setWindowsMode(mode);
    await window.api.export.setWindowsDeployMode(mode);
  };

  const loadProfiles = useCallback(async () => {
    const result = await window.api.profiles.list();
    if (result.success) {
      setProfiles(result.data);
      setSelectedProfile((prev) => prev ?? result.data[0]?.id ?? null);
    }
  }, []);

  const loadPlatformPath = useCallback(async () => {
    if (!isReady) return;
    const result = await window.api.export.getPlatformPath(
      selectedPlatform,
      isWindows ? windowsMode : undefined,
    );
    if (result.success) setPlatformPath(result.data);
  }, [isReady, selectedPlatform, isWindows, windowsMode]);

  const checkConfigExists = useCallback(async () => {
    if (!isReady) return;
    const result = await window.api.export.checkConfigExists(
      selectedPlatform,
      isWindows ? windowsMode : undefined,
    );
    if (result.success) setConfigExists(result.data.exists);
  }, [isReady, selectedPlatform, isWindows, windowsMode]);

  const generateConfig = useCallback(async () => {
    if (!isReady || !selectedProfile) return;
    setLoading(true);
    try {
      const result = await window.api.export.generate(
        selectedPlatform,
        selectedProfile,
        isWindows ? windowsMode : undefined,
      );
      if (result.success) {
        setConfig(result.data.content);
      } else {
        message.error(result.error);
      }
    } finally {
      setLoading(false);
    }
  }, [isReady, selectedPlatform, selectedProfile, isWindows, windowsMode]);

  useEffect(() => {
    loadProfiles();
  }, [loadProfiles]);
  useEffect(() => {
    generateConfig();
  }, [generateConfig]);
  useEffect(() => {
    loadPlatformPath();
    checkConfigExists();
  }, [loadPlatformPath, checkConfigExists]);

  const handleCopy = async () => {
    const result = await window.api.export.copyToClipboard(config);
    if (result.success) message.success('已复制到剪贴板');
    else message.error(result.error);
  };

  const handleSave = async () => {
    const ext = selectedPlatform === 'codex' ? 'toml' : 'json';
    const result = await window.api.dialog.saveFile({
      title: '保存配置文件',
      defaultPath: `mcp-${selectedPlatform}-config.${ext}`,
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
    });
    if (!result.canceled && result.filePath) {
      const saveResult = await window.api.export.saveToFile(config, result.filePath);
      if (saveResult.success) message.success('保存成功');
      else message.error(saveResult.error);
    }
  };

  const handleOpenFolder = async () => {
    await window.api.shell.showItemInFolder(platformPath);
  };

  const doApply = async (profileId?: string) => {
    setApplyLoading(true);
    try {
      const result = await window.api.export.applyToFile(
        selectedPlatform,
        profileId,
        isWindows ? windowsMode : undefined,
      );
      if (result.success) {
        message.success(`配置已成功应用到 ${result.data.path}`);
        await checkConfigExists();

        const preview: ChangePreviewData = {
          filePath: result.data.path,
          configContent: config,
          isNewFile: !configExists,
          platformName: platformInfo[selectedPlatform].name,
        };
        setChangePreview(preview);

        if (selectedProfile) {
          onApplied({
            platform: selectedPlatform,
            profileId: selectedProfile,
            isWindows,
            windowsMode,
            changePreview: preview,
          });
        }
      } else {
        message.error(result.error);
      }
    } finally {
      setApplyLoading(false);
    }
  };

  const handleApplyToFile = () => {
    Modal.confirm({
      title: '确认应用配置',
      content: (
        <div>
          <p>将把 MCP 配置写入到:</p>
          <Text code>{platformPath}</Text>
          <p style={{ marginTop: 12 }}>
            {configExists
              ? '配置文件已存在，将会合并配置（不会覆盖其他配置）。'
              : '配置文件不存在，将会创建新文件。'}
          </p>
        </div>
      ),
      okText: '确认应用',
      cancelText: '取消',
      onOk: () => doApply(selectedProfile || undefined),
    });
  };

  const handleApplyAllToFile = () => {
    Modal.confirm({
      title: '确认应用所有配置',
      content: (
        <div>
          <p>将把所有配置组的 MCP 配置写入到:</p>
          <Text code>{platformPath}</Text>
          <p style={{ marginTop: 12 }}>共 {profiles.length} 个配置组将被添加。</p>
        </div>
      ),
      okText: '确认应用',
      cancelText: '取消',
      onOk: () => doApply(undefined),
    });
  };

  return (
    <Card>
      <Space style={{ marginBottom: 24 }}>
        <Button icon={<ArrowLeftOutlined />} onClick={onBack}>
          返回选择
        </Button>
        <span style={{ fontSize: 16, fontWeight: 600 }}>⚡ 快速配置</span>
      </Space>

      <Space direction="vertical" style={{ width: '100%' }} size="large">
        {isWindows && (
          <Alert
            type="warning"
            showIcon
            icon={<WindowsOutlined />}
            message={
              <Space>
                <span>检测到 Windows 系统，请选择部署方式：</span>
                <Radio.Group
                  value={windowsMode}
                  onChange={(e) => handleWindowsModeChange(e.target.value)}
                  size="small"
                >
                  <Radio.Button value="wsl">
                    WSL 模式{' '}
                    <Tag color="green" style={{ marginLeft: 4 }}>
                      推荐
                    </Tag>
                  </Radio.Button>
                  <Radio.Button value="native">Windows 原生模式</Radio.Button>
                </Radio.Group>
              </Space>
            }
          />
        )}

        <div>
          <Text strong style={{ display: 'block', marginBottom: 8 }}>
            选择 AI 工具：
          </Text>
          <Row gutter={[12, 12]}>
            {platformList.map((p) => (
              <Col key={p.id} xs={12} sm={6}>
                <Card
                  hoverable
                  size="small"
                  style={{
                    textAlign: 'center',
                    borderColor: selectedPlatform === p.id ? token.colorPrimary : undefined,
                    borderWidth: selectedPlatform === p.id ? 2 : 1,
                  }}
                  onClick={() => setSelectedPlatform(p.id)}
                >
                  <div style={{ fontSize: 24 }}>{p.icon}</div>
                  <div style={{ fontSize: 12, fontWeight: selectedPlatform === p.id ? 600 : 400 }}>
                    {platformInfo[p.id].name}
                  </div>
                </Card>
              </Col>
            ))}
          </Row>
        </div>

        <div>
          <Text strong style={{ display: 'block', marginBottom: 8 }}>
            选择配置组：
          </Text>
          <Select
            style={{ width: 300 }}
            value={selectedProfile}
            onChange={setSelectedProfile}
            options={profiles.map((p) => ({
              value: p.id,
              label: p.description ? `${p.name} — ${p.description}` : p.name,
            }))}
            placeholder="选择配置组"
          />
        </div>

        <Space direction="vertical" size="small" style={{ width: '100%' }}>
          <Text type="secondary">
            配置文件路径：<Text code>{platformPath}</Text>
          </Text>
          <Text type="secondary">
            文件状态：
            {configExists ? (
              <Text type="success">
                <CheckCircleOutlined /> 已存在
              </Text>
            ) : (
              <Text type="warning">不存在（将创建）</Text>
            )}
          </Text>
        </Space>

        <Divider style={{ margin: '8px 0' }}>一键配置</Divider>

        <Space>
          <Button
            type="primary"
            icon={<CloudUploadOutlined />}
            onClick={handleApplyToFile}
            loading={applyLoading}
            disabled={!selectedProfile}
          >
            应用当前配置组到 {platformInfo[selectedPlatform].name}
          </Button>
          <Button
            icon={<CloudUploadOutlined />}
            onClick={handleApplyAllToFile}
            loading={applyLoading}
            disabled={profiles.length === 0}
          >
            应用所有配置组
          </Button>
        </Space>

        {changePreview && <ChangePreview data={changePreview} />}

        <Divider style={{ margin: '8px 0' }}>预览配置</Divider>

        <Card
          title="生成的配置"
          size="small"
          loading={loading}
          extra={
            <Space>
              <Button
                icon={<CopyOutlined />}
                onClick={handleCopy}
                disabled={!config || loading}
                size="small"
              >
                复制
              </Button>
              <Button
                icon={<DownloadOutlined />}
                onClick={handleSave}
                disabled={!config || loading}
                size="small"
              >
                保存
              </Button>
              <Button icon={<FolderOpenOutlined />} onClick={handleOpenFolder} size="small">
                打开目录
              </Button>
            </Space>
          }
        >
          <pre
            style={{
              background: token.colorFillTertiary,
              color: token.colorText,
              border: `1px solid ${token.colorBorderSecondary}`,
              padding: 16,
              borderRadius: token.borderRadius,
              overflow: 'auto',
              maxHeight: 300,
              fontSize: 12,
              fontFamily: 'Monaco, Menlo, Consolas, monospace',
              margin: 0,
            }}
          >
            {config || '请选择配置组'}
          </pre>
        </Card>
      </Space>
    </Card>
  );
}

function VerifySection({
  platform,
  profileId,
  isWindows,
  windowsMode,
  changePreview,
}: {
  platform: Platform;
  profileId: string;
  isWindows: boolean;
  windowsMode: WindowsDeployMode;
  changePreview: ChangePreviewData;
}) {
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<VerifyResult | null>(null);

  const handleVerify = async () => {
    setVerifying(true);
    setVerifyResult(null);
    try {
      const res = await window.api.export.verifyConfig(
        platform,
        profileId,
        isWindows ? windowsMode : undefined,
      );
      if (res.success) {
        setVerifyResult(res.data);
      } else {
        message.error(res.error);
      }
    } finally {
      setVerifying(false);
    }
  };

  return (
    <Card style={{ marginTop: 16 }}>
      <Space direction="vertical" style={{ width: '100%' }} size="middle">
        <div style={{ fontSize: 16, fontWeight: 600 }}>
          <SafetyCertificateOutlined style={{ marginRight: 8 }} />
          配置验证
        </div>

        <ChangePreview data={changePreview} compact />

        <Alert
          message="验证配置是否可用"
          description="点击验证按钮自动检查配置文件、Node.js 环境、MCP Server 启动和数据库连通性。"
          type="info"
          showIcon
        />

        <Button
          type="primary"
          icon={<SafetyCertificateOutlined />}
          onClick={handleVerify}
          loading={verifying}
        >
          {verifying ? '正在验证...' : verifyResult ? '重新验证' : '开始自动验证'}
        </Button>

        {verifyResult && (
          <Card size="small">
            <List
              size="small"
              dataSource={verifyResult.checks}
              renderItem={(item: VerifyCheckItem) => (
                <List.Item style={{ padding: '6px 0' }}>
                  <Space>
                    {item.status === 'pass' && <CheckCircleFilled style={{ color: '#52c41a' }} />}
                    {item.status === 'fail' && <CloseCircleFilled style={{ color: '#ff4d4f' }} />}
                    {item.status === 'skip' && (
                      <ExclamationCircleFilled style={{ color: '#faad14' }} />
                    )}
                    {item.status === 'running' && <LoadingOutlined style={{ color: '#1890ff' }} />}
                    <Text>{item.label}</Text>
                    {item.detail && (
                      <Text
                        type={item.status === 'fail' ? 'danger' : 'secondary'}
                        style={{ fontSize: 12 }}
                      >
                        {item.detail}
                      </Text>
                    )}
                  </Space>
                </List.Item>
              )}
            />
            {verifyResult.success ? (
              <Tag color="success" style={{ marginTop: 8 }}>
                全部验证通过
              </Tag>
            ) : (
              <Tag color="error" style={{ marginTop: 8 }}>
                验证未通过
              </Tag>
            )}
          </Card>
        )}
      </Space>
    </Card>
  );
}

function ExportPage() {
  const [mode, setMode] = useState<ExportMode>('select');
  const [applyResult, setApplyResult] = useState<{
    platform: Platform;
    profileId: string;
    isWindows: boolean;
    windowsMode: WindowsDeployMode;
    changePreview: ChangePreviewData;
  } | null>(null);

  const handleModeSelect = (selected: ExportMode) => {
    setMode(selected);
    setApplyResult(null);
  };

  const handleBack = () => {
    setMode('select');
    setApplyResult(null);
  };

  const handleApplied = (result: {
    platform: Platform;
    profileId: string;
    isWindows: boolean;
    windowsMode: WindowsDeployMode;
    changePreview: ChangePreviewData;
  }) => {
    setApplyResult(result);
  };

  return (
    <div>
      {mode === 'select' && <ModeSelectView onSelect={handleModeSelect} />}

      {mode === 'wizard' && <ExportWizard onBack={handleBack} onApplied={handleApplied} />}

      {mode === 'quick' && <QuickConfigPanel onBack={handleBack} onApplied={handleApplied} />}

      {applyResult && (
        <VerifySection
          platform={applyResult.platform}
          profileId={applyResult.profileId}
          isWindows={applyResult.isWindows}
          windowsMode={applyResult.windowsMode}
          changePreview={applyResult.changePreview}
        />
      )}
    </div>
  );
}

export default ExportPage;
