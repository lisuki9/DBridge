import React, { useState, useEffect } from 'react';
import {
  Card,
  Row,
  Col,
  Button,
  Space,
  Alert,
  Spin,
  Badge,
  Divider,
  Typography,
  Modal,
  message,
} from 'antd';
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  ExclamationCircleOutlined,
  ReloadOutlined,
  SettingOutlined,
  CopyOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useTheme } from '../themes/ThemeContext';
import type { WindowsDeployMode } from '@dbridge/common';

const { Text, Paragraph } = Typography;

interface ToolStatus {
  id: string;
  name: string;
  icon: string;
  status: 'configured' | 'not-configured' | 'error';
  configPath: string;
  message?: string;
}

const tools = [
  {
    id: 'kiro',
    name: 'Kiro (OpenCode)',
    icon: '🚀',
    description: '开源 AI 编码助手',
  },
  {
    id: 'claude-desktop',
    name: 'Claude Desktop',
    icon: '💬',
    description: 'Anthropic 官方桌面应用',
  },
  {
    id: 'claude-code',
    name: 'Claude Code (CLI)',
    icon: '⌨️',
    description: 'Claude 命令行工具',
  },
  {
    id: 'codex',
    name: 'Codex',
    icon: '✨',
    description: 'AI 代码生成工具',
  },
];

const ConfigurationDashboard: React.FC = () => {
  const [toolStatuses, setToolStatuses] = useState<ToolStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTool, setSelectedTool] = useState<ToolStatus | null>(null);
  const [applying, setApplying] = useState(false);
  const [windowsMode, setWindowsMode] = useState<WindowsDeployMode | undefined>(undefined);
  const { theme } = useTheme();
  const navigate = useNavigate();

  // Detect Windows deploy mode first, then load statuses so paths are consistent
  useEffect(() => {
    (async () => {
      let mode: WindowsDeployMode | undefined;
      const winResult = await window.api.settings.isWindows();
      if (winResult.success && winResult.data) {
        const modeResult = await window.api.export.getWindowsDeployMode();
        if (modeResult.success) {
          mode = modeResult.data;
          setWindowsMode(mode);
        }
      }
      await loadToolStatuses(mode);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadToolStatuses = async (mode?: WindowsDeployMode) => {
    setLoading(true);
    try {
      const result = await window.api.export.getAllPlatformPaths(mode);
      if (result.success) {
        const paths = result.data as Record<string, string>;

        // Fetch all existence checks in parallel
        const existsResults = await Promise.all(
          tools.map((tool) => window.api.export.checkConfigExists(tool.id as any, mode)),
        );

        const statuses: ToolStatus[] = tools.map((tool, i) => ({
          id: tool.id,
          name: tool.name,
          icon: tool.icon,
          status:
            existsResults[i].success && existsResults[i].data.exists
              ? 'configured'
              : 'not-configured',
          configPath: paths[tool.id] || '',
        }));

        setToolStatuses(statuses);
      }
    } catch (error) {
      console.error('Failed to load tool statuses:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleApplyConfig = async () => {
    if (!selectedTool) return;
    setApplying(true);
    try {
      const result = await window.api.export.applyToFile(
        selectedTool.id as any,
        undefined,
        windowsMode,
      );
      if (result.success) {
        message.success(`已成功配置 ${selectedTool.name}`);
        setSelectedTool(null);
        await loadToolStatuses(windowsMode);
      } else {
        message.error(result.error ?? '配置失败');
      }
    } catch (error: any) {
      message.error(error.message ?? '配置失败');
    } finally {
      setApplying(false);
    }
  };

  const getStatusColor = (status: ToolStatus['status']) => {
    switch (status) {
      case 'configured':
        return theme.colors.colorSuccess;
      case 'not-configured':
        return theme.colors.colorWarning;
      case 'error':
        return theme.colors.colorError;
      default:
        return theme.colors.colorTextSecondary;
    }
  };

  const getStatusIcon = (status: ToolStatus['status']) => {
    switch (status) {
      case 'configured':
        return <CheckCircleOutlined />;
      case 'not-configured':
        return <ExclamationCircleOutlined />;
      case 'error':
        return <CloseCircleOutlined />;
      default:
        return null;
    }
  };

  const getStatusText = (status: ToolStatus['status']) => {
    switch (status) {
      case 'configured':
        return '已配置';
      case 'not-configured':
        return '未配置';
      case 'error':
        return '配置错误';
      default:
        return '未知';
    }
  };

  const handleCopyPath = (path: string) => {
    navigator.clipboard.writeText(path);
    message.success('路径已复制到剪贴板');
  };

  const handleReconfigure = (tool: ToolStatus) => {
    setSelectedTool(tool);
  };

  const handleOpenFolder = async (path: string) => {
    try {
      await window.api.shell.showItemInFolder(path);
    } catch (error) {
      message.error('无法打开文件夹');
    }
  };

  const configuredCount = toolStatuses.filter((t) => t.status === 'configured').length;
  const totalCount = toolStatuses.length;

  return (
    <div>
      <Card title="AI 工具连接状态">
        <Space direction="vertical" style={{ width: '100%' }} size="large">
          {/* Summary */}
          <Alert
            message={`配置进度: ${configuredCount}/${totalCount} 个工具已配置`}
            description={
              configuredCount === totalCount
                ? '✅ 所有工具都已配置完成！'
                : `还有 ${totalCount - configuredCount} 个工具需要配置。`
            }
            type={configuredCount === totalCount ? 'success' : 'info'}
            showIcon
          />

          <Divider />

          {/* Tool Status Cards */}
          <Spin spinning={loading}>
            <Row gutter={[16, 16]}>
              {toolStatuses.map((tool) => (
                <Col key={tool.id} xs={24} sm={12} lg={6}>
                  <Card
                    hoverable
                    style={{
                      borderColor: getStatusColor(tool.status),
                      borderWidth: 2,
                      background:
                        tool.status === 'configured'
                          ? theme.colors.colorBgSpotlight
                          : theme.colors.colorBgContainer,
                    }}
                  >
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: 32, marginBottom: 8 }}>{tool.icon}</div>

                      <div style={{ marginBottom: 12 }}>
                        <Badge
                          count={
                            <span
                              style={{
                                backgroundColor: getStatusColor(tool.status),
                                color: 'white',
                                padding: '2px 8px',
                                borderRadius: 4,
                                fontSize: 12,
                                fontWeight: 'bold',
                              }}
                            >
                              {getStatusText(tool.status)}
                            </span>
                          }
                        >
                          <div style={{ fontWeight: 'bold', fontSize: 14 }}>{tool.name}</div>
                        </Badge>
                      </div>

                      <Space direction="vertical" style={{ width: '100%' }} size="small">
                        {tool.status === 'configured' ? (
                          <>
                            <Button
                              type="primary"
                              size="small"
                              icon={<ReloadOutlined />}
                              onClick={() => handleReconfigure(tool)}
                              block
                            >
                              重新配置
                            </Button>
                            <Button
                              size="small"
                              icon={<CopyOutlined />}
                              onClick={() => handleCopyPath(tool.configPath)}
                              block
                            >
                              复制路径
                            </Button>
                          </>
                        ) : (
                          <Button
                            type="primary"
                            size="small"
                            icon={<SettingOutlined />}
                            onClick={() => handleReconfigure(tool)}
                            block
                          >
                            立即配置
                          </Button>
                        )}
                      </Space>
                    </div>
                  </Card>
                </Col>
              ))}
            </Row>
          </Spin>

          <Divider />

          {/* Action Buttons */}
          <Space>
            <Button icon={<ReloadOutlined />} onClick={() => loadToolStatuses(windowsMode)}>
              刷新状态
            </Button>
            <Button type="primary" onClick={() => navigate('/export')}>
              前往导出页面
            </Button>
          </Space>

          {/* Help Section */}
          <Alert
            message="💡 需要帮助？"
            description={
              <Paragraph>
                <ul style={{ marginTop: 8 }}>
                  <li>点击「立即配置」按钮为未配置的工具添加 MCP 配置</li>
                  <li>点击「重新配置」按钮更新已配置工具的设置</li>
                  <li>点击「复制路径」快速复制配置文件位置</li>
                  <li>配置后需要重启相应的 AI 工具才能生效</li>
                </ul>
              </Paragraph>
            }
            type="info"
            showIcon
          />
        </Space>
      </Card>

      {/* Reconfigure confirmation modal */}
      <Modal
        title={selectedTool ? `配置 ${selectedTool.name}` : ''}
        open={!!selectedTool}
        onOk={handleApplyConfig}
        onCancel={() => setSelectedTool(null)}
        confirmLoading={applying}
        okText="立即配置"
        cancelText="取消"
      >
        {selectedTool && (
          <div>
            <p>将自动把 MCP 配置写入到以下文件：</p>
            <Text code style={{ fontSize: 12 }}>
              {selectedTool.configPath}
            </Text>
            {selectedTool.status === 'configured' && (
              <p style={{ marginTop: 12, color: theme.colors.colorWarning }}>
                该工具已有配置，将合并更新（不会删除现有配置）。
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};

export default ConfigurationDashboard;
