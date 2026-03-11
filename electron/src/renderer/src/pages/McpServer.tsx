import React, { useCallback, useEffect, useState, useRef } from 'react';
import {
  Card,
  Select,
  Button,
  Space,
  message,
  Typography,
  Tag,
  Alert,
} from 'antd';
import {
  PlayCircleOutlined,
  PauseCircleOutlined,
  ReloadOutlined,
  ClearOutlined,
} from '@ant-design/icons';

const { Text } = Typography;

interface Profile {
  id: string;
  name: string;
}

interface McpStatus {
  running: boolean;
  pid: number | null;
  profileId: string | null;
}

function McpServerPage() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [selectedProfile, setSelectedProfile] = useState<string | null>(null);
  const [status, setStatus] = useState<McpStatus>({ running: false, pid: null, profileId: null });
  const [logs, setLogs] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const logContainerRef = useRef<HTMLDivElement>(null);

  const loadProfiles = useCallback(async () => {
    const result = await window.api.profiles.list();
    if (result.success) {
      setProfiles(result.data);
      setSelectedProfile((prev) => prev ?? result.data[0]?.id ?? null);
    }
  }, []);

  const loadStatus = useCallback(async () => {
    const result = await window.api.mcp.status();
    if (result.success) {
      setStatus(result.data);
      if (result.data.profileId) {
        setSelectedProfile(result.data.profileId);
      }
    }
  }, []);

  useEffect(() => {
    loadProfiles();
    loadStatus();

    // Subscribe to logs
    const unsubscribe = window.api.mcp.onLog((log: string) => {
      setLogs(prev => [...prev.slice(-500), log]); // Keep last 500 logs
    });

    // Poll status
    const interval = setInterval(loadStatus, 5000);

    return () => {
      unsubscribe();
      clearInterval(interval);
    };
  }, [loadProfiles, loadStatus]);

  useEffect(() => {
    // Auto-scroll to bottom
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logs]);

  const handleStart = async () => {
    if (!selectedProfile) {
      message.warning('请先选择配置组');
      return;
    }

    setLoading(true);
    try {
      const result = await window.api.mcp.start(selectedProfile);
      if (result.success) {
        message.success('MCP 服务已启动');
        loadStatus();
      } else {
        message.error(result.error);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleStop = async () => {
    setLoading(true);
    try {
      const result = await window.api.mcp.stop();
      if (result.success) {
        message.success('MCP 服务已停止');
        loadStatus();
      } else {
        message.error(result.error);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRestart = async () => {
    setLoading(true);
    try {
      const result = await window.api.mcp.restart();
      if (result.success) {
        message.success('MCP 服务已重启');
        loadStatus();
      } else {
        message.error(result.error);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleClearLogs = () => {
    setLogs([]);
  };

  const getLogColor = (log: string): string => {
    if (log.includes('[error]')) return '#ff4d4f';
    if (log.includes('[stderr]')) return '#faad14';
    if (log.includes('[system]')) return '#1890ff';
    return '#d4d4d4';
  };

  return (
    <div>
      <Card title="MCP 服务管理">
        <Space direction="vertical" style={{ width: '100%' }} size="large">
          {/* Status */}
          <Card size="small">
            <Space>
              <Text strong>状态:</Text>
              {status.running ? (
                <Tag color="success">运行中</Tag>
              ) : (
                <Tag>已停止</Tag>
              )}
              {status.pid && <Text type="secondary">PID: {status.pid}</Text>}
              {status.profileId && (
                <Text type="secondary">
                  配置组: {profiles.find(p => p.id === status.profileId)?.name}
                </Text>
              )}
            </Space>
          </Card>

          {/* Controls */}
          <Space>
            <Select
              style={{ width: 200 }}
              value={selectedProfile}
              onChange={setSelectedProfile}
              options={profiles.map(p => ({
                value: p.id,
                label: p.name,
              }))}
              placeholder="选择配置组"
              disabled={status.running}
            />

            {!status.running ? (
              <Button
                type="primary"
                icon={<PlayCircleOutlined />}
                onClick={handleStart}
                loading={loading}
              >
                启动
              </Button>
            ) : (
              <>
                <Button
                  danger
                  icon={<PauseCircleOutlined />}
                  onClick={handleStop}
                  loading={loading}
                >
                  停止
                </Button>
                <Button
                  icon={<ReloadOutlined />}
                  onClick={handleRestart}
                  loading={loading}
                >
                  重启
                </Button>
              </>
            )}
          </Space>

          {/* Info */}
          <Alert
            message="MCP 服务说明"
            description="MCP 服务用于与 AI 工具 (Kiro, Claude, Codex) 通信。启动服务后，AI 工具可以通过 MCP 协议访问你的数据库。"
            type="info"
            showIcon
          />

          {/* Logs */}
          <Card
            title="日志"
            size="small"
            extra={
              <Button
                size="small"
                icon={<ClearOutlined />}
                onClick={handleClearLogs}
              >
                清空
              </Button>
            }
          >
            <div
              ref={logContainerRef}
              style={{
                height: 300,
                overflow: 'auto',
                background: '#1e1e1e',
                padding: 12,
                borderRadius: 4,
                fontFamily: 'Monaco, Menlo, monospace',
                fontSize: 12,
              }}
            >
              {logs.length === 0 ? (
                <Text style={{ color: '#666' }}>暂无日志</Text>
              ) : (
                logs.map((log, index) => (
                  <div
                    key={index}
                    style={{
                      color: getLogColor(log),
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-all',
                    }}
                  >
                    {log}
                  </div>
                ))
              )}
            </div>
          </Card>
        </Space>
      </Card>
    </div>
  );
}

export default McpServerPage;
