import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, Space, Typography, message, theme } from 'antd';
import { CheckCircleOutlined, CloudUploadOutlined, CopyOutlined } from '@ant-design/icons';
import ChangePreview from './ChangePreview';

import type { ChangePreviewData } from './ChangePreview';
import type { Platform, WindowsDeployMode } from '@dbridge/common';

const { Text } = Typography;
const { useToken } = theme;

interface StepPreviewApplyProps {
  platform: Platform;
  profileId: string;
  isWindows: boolean;
  windowsMode: WindowsDeployMode;
  platformPath: string;
  configExists: boolean;
  onApplied: () => void;
  changePreview?: ChangePreviewData | null;
}

const platformNames: Record<Platform, string> = {
  kiro: 'Kiro',
  'claude-code': 'Claude Code',
  'claude-desktop': 'Claude Desktop',
  codex: 'Codex',
};

const StepPreviewApply: React.FC<StepPreviewApplyProps> = ({
  platform,
  profileId,
  isWindows,
  windowsMode,
  platformPath,
  configExists,
  onApplied,
  changePreview,
}) => {
  const { token } = useToken();
  const [config, setConfig] = useState('');
  const [loading, setLoading] = useState(false);
  const [applyLoading, setApplyLoading] = useState(false);
  const [applied, setApplied] = useState(false);

  const generateConfig = useCallback(async () => {
    setLoading(true);
    try {
      const result = await window.api.export.generate(
        platform,
        profileId,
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
  }, [platform, profileId, isWindows, windowsMode]);

  useEffect(() => {
    generateConfig();
  }, [generateConfig]);

  const handleCopy = async () => {
    const result = await window.api.export.copyToClipboard(config);
    if (result.success) {
      message.success('已复制到剪贴板');
    }
  };

  const handleApply = async () => {
    setApplyLoading(true);
    try {
      const result = await window.api.export.applyToFile(
        platform,
        profileId,
        isWindows ? windowsMode : undefined,
      );
      if (result.success) {
        setApplied(true);
        message.success(`配置已写入 ${result.data.path}`);
        onApplied();
      } else {
        message.error(result.error);
      }
    } finally {
      setApplyLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: 600 }}>
      <Alert
        message="第 4 步：预览并应用配置"
        description={`以下配置将写入到 ${platformNames[platform]} 的配置文件中。`}
        type="info"
        showIcon
        style={{ marginBottom: 24 }}
      />

      <Card
        size="small"
        title="生成的配置"
        loading={loading}
        style={{ marginBottom: 16 }}
        extra={
          <Button size="small" icon={<CopyOutlined />} onClick={handleCopy} disabled={!config}>
            复制
          </Button>
        }
      >
        <pre
          style={{
            background: token.colorFillTertiary,
            color: token.colorText,
            border: `1px solid ${token.colorBorderSecondary}`,
            padding: 12,
            borderRadius: token.borderRadius,
            overflow: 'auto',
            maxHeight: 200,
            fontSize: 12,
            fontFamily: 'Monaco, Menlo, Consolas, monospace',
            margin: 0,
          }}
        >
          {config || '生成中...'}
        </pre>
      </Card>

      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Card size="small">
          <Space direction="vertical" size="small">
            <Text>
              目标文件：
              <Text code style={{ fontSize: 12 }}>
                {platformPath}
              </Text>
            </Text>
            <Text type="secondary">
              {configExists
                ? '文件已存在，将智能合并配置（不会覆盖你的其他配置）。'
                : '文件不存在，将自动创建。'}
            </Text>
          </Space>
        </Card>

        <Button
          type="primary"
          size="large"
          icon={applied ? <CheckCircleOutlined /> : <CloudUploadOutlined />}
          onClick={handleApply}
          loading={applyLoading}
          disabled={applied || !config}
          block
        >
          {applied ? '配置已成功应用' : '一键应用配置'}
        </Button>

        {applied && changePreview && <ChangePreview data={changePreview} />}

        {applied && !changePreview && (
          <Alert
            message="配置写入成功！"
            description="请继续下一步验证配置是否生效。"
            type="success"
            showIcon
          />
        )}
      </Space>
    </div>
  );
};

export default StepPreviewApply;
