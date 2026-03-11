import React, { useState, useEffect } from 'react';
import { Card, Button, Space, Progress, Alert, Spin, Divider, Typography, Badge } from 'antd';
import {
  DownloadOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import type { UpdateState } from '@dbridge/common';
import { useTheme } from '../themes/ThemeContext';

const { Text, Paragraph } = Typography;

const UpdateManager: React.FC = () => {
  const [updateState, setUpdateState] = useState<UpdateState>({
    status: 'idle',
    currentVersion: '',
  });
  const [loading, setLoading] = useState(false);
  const { theme } = useTheme();

  useEffect(() => {
    // Get initial state
    loadUpdateState();

    // Listen for update state changes
    const unsubscribe = window.api.app.update.onStateChanged((state) => {
      setUpdateState(state);
    });

    return unsubscribe;
  }, []);

  const loadUpdateState = async () => {
    try {
      const result = await window.api.app.update.getState();
      if (result.success) {
        setUpdateState(result.data);
      }
    } catch (error) {
      console.error('Failed to load update state:', error);
    }
  };

  const handleCheckForUpdates = async () => {
    setLoading(true);
    try {
      const result = await window.api.app.update.checkForUpdates();
      if (result.success) {
        setUpdateState(result.data);
      }
    } catch (error) {
      console.error('Failed to check for updates:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadAndInstall = async () => {
    setLoading(true);
    try {
      const result = await window.api.app.update.downloadAndInstall();
      if (result.success) {
        setUpdateState(result.data);
      }
    } catch (error) {
      console.error('Failed to download and install update:', error);
    } finally {
      setLoading(false);
    }
  };

  const getStatusColor = () => {
    switch (updateState.status) {
      case 'available':
        return theme.colors.colorWarning;
      case 'ready':
        return theme.colors.colorSuccess;
      case 'error':
        return theme.colors.colorError;
      default:
        return theme.colors.colorTextSecondary;
    }
  };

  const getStatusText = () => {
    switch (updateState.status) {
      case 'checking':
        return '检查更新中...';
      case 'available':
        return `发现新版本: ${updateState.availableVersion}`;
      case 'downloading':
        return '下载中...';
      case 'ready':
        return '更新已准备好，重启应用后生效';
      case 'error':
        return `更新失败: ${updateState.error}`;
      default:
        return '已是最新版本';
    }
  };

  return (
    <Card title="应用更新">
      <Space direction="vertical" style={{ width: '100%' }} size="large">
        {/* Current Version */}
        <div>
          <Text strong>当前版本:</Text>
          <Text style={{ marginLeft: 8 }}>{updateState.currentVersion}</Text>
        </div>

        {/* Update Status */}
        <Alert
          message={getStatusText()}
          type={
            updateState.status === 'error'
              ? 'error'
              : updateState.status === 'ready'
                ? 'success'
                : updateState.status === 'available'
                  ? 'warning'
                  : 'info'
          }
          showIcon
          icon={
            updateState.status === 'ready' ? (
              <CheckCircleOutlined />
            ) : updateState.status === 'error' ? (
              <ExclamationCircleOutlined />
            ) : undefined
          }
        />

        {/* Download Progress */}
        {updateState.status === 'downloading' && updateState.downloadProgress !== undefined && (
          <div>
            <Text>下载进度:</Text>
            <Progress
              percent={updateState.downloadProgress}
              status={updateState.downloadProgress === 100 ? 'success' : 'active'}
              style={{ marginTop: 8 }}
            />
          </div>
        )}

        <Divider />

        {/* Action Buttons */}
        <Space>
          <Button
            icon={<ReloadOutlined />}
            onClick={handleCheckForUpdates}
            loading={loading && updateState.status === 'checking'}
            disabled={updateState.status === 'downloading' || updateState.status === 'ready'}
          >
            检查更新
          </Button>

          {updateState.status === 'available' && (
            <Button
              type="primary"
              icon={<DownloadOutlined />}
              onClick={handleDownloadAndInstall}
              loading={loading}
            >
              下载并安装
            </Button>
          )}

          {updateState.status === 'ready' && (
            <Button type="primary" onClick={() => window.api.app.update.quitAndInstall()}>
              重启并安装
            </Button>
          )}
        </Space>

        {/* Info */}
        <Alert
          message="💡 提示"
          description={
            <Paragraph>
              <ul style={{ marginTop: 8 }}>
                <li>应用会自动检查更新</li>
                <li>下载完成后需要重启应用才能安装</li>
                <li>更新过程中请勿关闭应用</li>
              </ul>
            </Paragraph>
          }
          type="info"
          showIcon
        />
      </Space>
    </Card>
  );
};

export default UpdateManager;
