import React, { useCallback, useState } from 'react';
import { Alert, Button, Card, Divider, List, Steps, Tag, Typography } from 'antd';
import {
  CheckCircleFilled,
  CloseCircleFilled,
  ExclamationCircleFilled,
  LinkOutlined,
  LoadingOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import { useTheme } from '../../themes/ThemeContext';

import type { Platform, VerifyCheckItem, VerifyResult, WindowsDeployMode } from '@dbridge/common';

const { Paragraph, Text } = Typography;

interface StepVerifyProps {
  platform: Platform;
  profileId: string;
  applied: boolean;
  isWindows: boolean;
  windowsMode: WindowsDeployMode;
}

function terminalHint(isWindows: boolean, windowsMode: WindowsDeployMode): string {
  if (!isWindows) return '打开终端';
  return windowsMode === 'wsl' ? '打开终端（Windows 用户请打开 WSL 终端）' : '打开终端（PowerShell 或 CMD）';
}

function getVerificationData(
  isWindows: boolean,
  windowsMode: WindowsDeployMode,
): Record<Platform, { name: string; steps: string[]; docUrl: string }> {
  const terminal = terminalHint(isWindows, windowsMode);
  return {
    kiro: {
      name: 'Kiro',
      steps: [
        '完全退出 Kiro（不是最小化）',
        '重新打开 Kiro',
        '在对话中输入：/mcp',
        '应该能看到 mysql-* 出现在 MCP 服务器列表中',
      ],
      docUrl: 'https://kiro.dev/docs/mcp/',
    },
    'claude-desktop': {
      name: 'Claude Desktop',
      steps: [
        '完全退出 Claude Desktop',
        '重新打开 Claude Desktop',
        '点击左下角的设置图标',
        '查看 MCP 服务器列表，应该能看到 mysql-* 服务',
      ],
      docUrl: 'https://claude.ai/docs/mcp',
    },
    'claude-code': {
      name: 'Claude Code (CLI)',
      steps: [
        terminal,
        '运行：claude --version 确认已安装',
        '运行：claude 启动 Claude Code',
        '在对话中询问数据库相关问题，验证 MCP 工具可用',
      ],
      docUrl: 'https://docs.anthropic.com/en/docs/claude-code',
    },
    codex: {
      name: 'Codex',
      steps: [
        terminal,
        '运行：codex --version 确认已安装',
        '运行：codex 启动 Codex',
        '在对话中询问数据库相关问题，验证 MCP 工具可用',
      ],
      docUrl: 'https://developers.openai.com/docs/codex',
    },
  };
}

function CheckIcon({ status }: { status: VerifyCheckItem['status'] }) {
  switch (status) {
    case 'pass':
      return <CheckCircleFilled style={{ color: '#52c41a', fontSize: 18 }} />;
    case 'fail':
      return <CloseCircleFilled style={{ color: '#ff4d4f', fontSize: 18 }} />;
    case 'skip':
      return <ExclamationCircleFilled style={{ color: '#faad14', fontSize: 18 }} />;
    case 'running':
      return <LoadingOutlined style={{ color: '#1890ff', fontSize: 18 }} />;
    default:
      return <div style={{ width: 18, height: 18, borderRadius: '50%', border: '2px solid #d9d9d9' }} />;
  }
}

const StepVerify: React.FC<StepVerifyProps> = ({
  platform,
  profileId,
  applied,
  isWindows,
  windowsMode,
}) => {
  const { theme } = useTheme();
  const data = getVerificationData(isWindows, windowsMode)[platform];
  const [verifying, setVerifying] = useState(false);
  const [result, setResult] = useState<VerifyResult | null>(null);

  const handleVerify = useCallback(async () => {
    setVerifying(true);
    setResult(null);
    try {
      const res = await window.api.export.verifyConfig(
        platform,
        profileId,
        isWindows ? windowsMode : undefined,
      );
      if (res.success) {
        setResult(res.data);
      } else {
        setResult({
          success: false,
          checks: [{ id: 'error', label: '验证失败', status: 'fail', detail: res.error }],
        });
      }
    } catch (err: any) {
      setResult({
        success: false,
        checks: [{ id: 'error', label: '验证异常', status: 'fail', detail: err.message }],
      });
    } finally {
      setVerifying(false);
    }
  }, [platform, profileId, isWindows, windowsMode]);

  const openDoc = () => {
    window.open(data.docUrl, '_blank');
  };

  return (
    <div style={{ maxWidth: 600 }}>
      <Alert
        message="第 5 步：验证配置"
        description={
          applied
            ? '配置已应用成功！点击下方按钮自动验证，或按照手动步骤确认。'
            : '请先完成上一步的配置应用。'
        }
        type={applied ? 'success' : 'warning'}
        showIcon
        style={{ marginBottom: 24 }}
      />

      {applied && (
        <Card
          size="small"
          title="自动验证"
          style={{
            marginBottom: 16,
            borderColor: result?.success ? theme.colors.colorSuccess : undefined,
          }}
        >
          <Button
            type="primary"
            icon={<SafetyCertificateOutlined />}
            onClick={handleVerify}
            loading={verifying}
            disabled={verifying}
            style={{ marginBottom: 16 }}
            block
          >
            {verifying ? '正在验证...' : result ? '重新验证' : '开始自动验证'}
          </Button>

          {result && (
            <List
              size="small"
              dataSource={result.checks}
              renderItem={(item) => (
                <List.Item style={{ padding: '8px 0' }}>
                  <List.Item.Meta
                    avatar={<CheckIcon status={item.status} />}
                    title={<Text>{item.label}</Text>}
                    description={
                      item.detail && (
                        <Text
                          type={item.status === 'fail' ? 'danger' : 'secondary'}
                          style={{ fontSize: 12 }}
                        >
                          {item.detail}
                        </Text>
                      )
                    }
                  />
                </List.Item>
              )}
            />
          )}

          {result && (
            <div style={{ marginTop: 12 }}>
              {result.success ? (
                <Tag color="success" style={{ fontSize: 14, padding: '4px 12px' }}>
                  全部验证通过
                </Tag>
              ) : (
                <Tag color="error" style={{ fontSize: 14, padding: '4px 12px' }}>
                  验证未通过，请检查上方失败项
                </Tag>
              )}
            </div>
          )}
        </Card>
      )}

      <Card size="small" title={`手动验证 ${data.name}`} style={{ marginBottom: 16 }}>
        <Steps
          direction="vertical"
          size="small"
          items={data.steps.map((step, i) => ({
            title: `步骤 ${i + 1}`,
            description: step,
          }))}
        />
        <Divider style={{ margin: '12px 0' }} />
        <Button type="link" icon={<LinkOutlined />} onClick={openDoc} style={{ padding: 0 }}>
          查看 {data.name} 官方文档
        </Button>
      </Card>

      <Alert
        message="遇到问题？"
        description={
          <Paragraph style={{ marginBottom: 0 }}>
            <ul style={{ margin: 0, paddingLeft: 20 }}>
              <li>确保完全退出并重新启动 AI 工具</li>
              <li>检查 Node.js 是否已安装（运行 <code>node --version</code>）</li>
              {isWindows && windowsMode === 'wsl' && (
                <li>Windows 用户：确保 WSL 已启动且 Node.js 已在 WSL 中安装</li>
              )}
              <li>查看本应用的「MCP 服务」页面日志获取更多信息</li>
            </ul>
          </Paragraph>
        }
        type="info"
        showIcon
      />
    </div>
  );
};

export default StepVerify;
