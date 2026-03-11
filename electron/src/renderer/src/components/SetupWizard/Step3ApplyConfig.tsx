import React, { useState, useEffect } from 'react';
import { Alert, Button, Space, Spin, Steps, message, Card, Typography, Divider } from 'antd';
import {
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  FolderOpenOutlined,
} from '@ant-design/icons';
import { useTheme } from '../../themes/ThemeContext';

const { Text } = Typography;

interface Step3Props {
  connectionId?: string;
  selectedTools: string[];
  onConfigApplied: () => void;
  loading: boolean;
  setLoading: (loading: boolean) => void;
}

interface ToolConfig {
  id: string;
  name: string;
  path: string;
  exists: boolean;
  status: 'pending' | 'applying' | 'success' | 'error';
  message?: string;
}

const Step3ApplyConfig: React.FC<Step3Props> = ({
  connectionId,
  selectedTools,
  onConfigApplied,
  loading,
  setLoading,
}) => {
  const [toolConfigs, setToolConfigs] = useState<ToolConfig[]>([]);
  const [allSuccess, setAllSuccess] = useState(false);
  const { theme } = useTheme();

  useEffect(() => {
    // Initialize tool configs
    const configs = selectedTools.map((toolId) => ({
      id: toolId,
      name: getToolName(toolId),
      path: '',
      exists: false,
      status: 'pending' as const,
    }));
    setToolConfigs(configs);
    loadPaths(configs);
  }, [selectedTools]);

  const getToolName = (toolId: string) => {
    const names: Record<string, string> = {
      kiro: 'Kiro (OpenCode)',
      'claude-desktop': 'Claude Desktop',
      'claude-code': 'Claude Code (CLI)',
      codex: 'Codex',
    };
    return names[toolId] || toolId;
  };

  const loadPaths = async (configs: ToolConfig[]) => {
    for (const config of configs) {
      try {
        const result = await window.api.export.getPlatformPath(config.id as any);
        if (result.success) {
          const existsResult = await window.api.export.checkConfigExists(config.id as any);
          setToolConfigs((prev) =>
            prev.map((c) =>
              c.id === config.id
                ? {
                    ...c,
                    path: result.data,
                    exists: existsResult.success ? existsResult.data.exists : false,
                  }
                : c,
            ),
          );
        }
      } catch (error) {
        console.error(`Failed to load path for ${config.id}:`, error);
      }
    }
  };

  const handleApplyAll = async () => {
    setLoading(true);
    let successCount = 0;
    // Snapshot the current list so comparisons below are stable
    const configs = [...toolConfigs];

    for (const config of configs) {
      try {
        setToolConfigs((prev) =>
          prev.map((c) => (c.id === config.id ? { ...c, status: 'applying' } : c)),
        );

        const result = await window.api.export.applyToFile(config.id as any);
        if (result.success) {
          setToolConfigs((prev) =>
            prev.map((c) =>
              c.id === config.id
                ? {
                    ...c,
                    status: 'success',
                    message: `配置已写入到 ${result.data.path}`,
                  }
                : c,
            ),
          );
          successCount++;
        } else {
          setToolConfigs((prev) =>
            prev.map((c) =>
              c.id === config.id ? { ...c, status: 'error', message: result.error } : c,
            ),
          );
        }
      } catch (error: any) {
        setToolConfigs((prev) =>
          prev.map((c) =>
            c.id === config.id ? { ...c, status: 'error', message: error.message } : c,
          ),
        );
      }
    }

    setLoading(false);
    if (successCount === configs.length) {
      setAllSuccess(true);
      message.success('所有配置已成功应用！');
      onConfigApplied();
    } else {
      message.warning(`${successCount}/${toolConfigs.length} 个工具配置成功`);
    }
  };

  const handleOpenFolder = async (path: string) => {
    try {
      await window.api.shell.showItemInFolder(path);
    } catch (error) {
      message.error('无法打开文件夹');
    }
  };

  return (
    <Spin spinning={loading}>
      <div style={{ maxWidth: 600 }}>
        <Alert
          message="第 3 步：一键配置"
          description="点击下方按钮，自动将配置写入到选定的 AI 工具配置文件中。"
          type="info"
          showIcon
          style={{ marginBottom: 24 }}
        />

        <Space direction="vertical" style={{ width: '100%' }} size="large">
          {toolConfigs.map((config) => (
            <Card
              key={config.id}
              size="small"
              style={{
                borderColor:
                  config.status === 'success'
                    ? theme.colors.colorSuccess
                    : config.status === 'error'
                      ? theme.colors.colorError
                      : undefined,
              }}
            >
              <div
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
              >
                <div>
                  <div style={{ fontWeight: 'bold', marginBottom: 4 }}>{config.name}</div>
                  <Text code style={{ fontSize: 12 }}>
                    {config.path}
                  </Text>
                  {config.exists && (
                    <div
                      style={{ fontSize: 12, color: theme.colors.colorTextSecondary, marginTop: 4 }}
                    >
                      文件已存在（将合并配置）
                    </div>
                  )}
                  {config.message && (
                    <div
                      style={{
                        fontSize: 12,
                        color:
                          config.status === 'success'
                            ? theme.colors.colorSuccess
                            : theme.colors.colorError,
                        marginTop: 4,
                      }}
                    >
                      {config.message}
                    </div>
                  )}
                </div>
                <div>
                  {config.status === 'success' && (
                    <CheckCircleOutlined
                      style={{ fontSize: 24, color: theme.colors.colorSuccess }}
                    />
                  )}
                  {config.status === 'error' && (
                    <ExclamationCircleOutlined
                      style={{ fontSize: 24, color: theme.colors.colorError }}
                    />
                  )}
                </div>
              </div>
            </Card>
          ))}

          <Divider />

          <Button
            type="primary"
            size="large"
            onClick={handleApplyAll}
            loading={loading}
            disabled={allSuccess}
            block
          >
            {allSuccess ? '✓ 配置已完成' : '立即应用配置'}
          </Button>

          {allSuccess && (
            <Alert
              message="配置成功！"
              description="配置已写入到所有选定的 AI 工具。请在下一步验证配置是否生效。"
              type="success"
              showIcon
            />
          )}
        </Space>
      </div>
    </Spin>
  );
};

export default Step3ApplyConfig;
