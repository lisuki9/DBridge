import React, { useState, useEffect } from 'react';
import { Badge, Button, Popover, Progress, Space, Typography } from 'antd';
import { DownloadOutlined, SyncOutlined } from '@ant-design/icons';
import type { UpdateState } from '@dbridge/common';
import { useTheme } from '../themes/ThemeContext';

const { Text } = Typography;

const UpdateIndicator: React.FC = () => {
  const [state, setState] = useState<UpdateState>({ status: 'idle', currentVersion: '' });
  const [loading, setLoading] = useState(false);
  const { theme } = useTheme();

  useEffect(() => {
    const loadState = async () => {
      try {
        const result = await window.api.app.update.getState();
        if (result.success) setState(result.data);
      } catch {
        /* non-critical */
      }
    };
    loadState();

    const unsubscribe = window.api.app.update.onStateChanged((s) => setState(s));
    return unsubscribe;
  }, []);

  const handleDownload = async () => {
    setLoading(true);
    try {
      await window.api.app.update.downloadAndInstall();
    } finally {
      setLoading(false);
    }
  };

  const handleInstall = () => {
    window.api.app.update.quitAndInstall();
  };

  const showBadge =
    state.status === 'available' || state.status === 'ready' || state.status === 'downloading';

  if (!showBadge && state.status !== 'error') {
    return null;
  }

  const popoverContent = (
    <div style={{ maxWidth: 240 }}>
      {state.status === 'available' && (
        <Space direction="vertical" size="small" style={{ width: '100%' }}>
          <Text>发现新版本 {state.availableVersion}</Text>
          <Button
            type="primary"
            size="small"
            icon={<DownloadOutlined />}
            onClick={handleDownload}
            loading={loading}
            block
          >
            下载更新
          </Button>
        </Space>
      )}

      {state.status === 'downloading' && (
        <Space direction="vertical" size="small" style={{ width: '100%' }}>
          <Text>正在下载更新...</Text>
          <Progress percent={state.downloadProgress ?? 0} size="small" status="active" />
        </Space>
      )}

      {state.status === 'ready' && (
        <Space direction="vertical" size="small" style={{ width: '100%' }}>
          <Text>更新已就绪</Text>
          <Button type="primary" size="small" onClick={handleInstall} block>
            重启并安装
          </Button>
        </Space>
      )}

      {state.status === 'error' && (
        <Text type="danger" style={{ fontSize: 12 }}>
          更新失败: {state.error?.slice(0, 80)}
        </Text>
      )}
    </div>
  );

  const badgeColor =
    state.status === 'ready'
      ? theme.colors.colorSuccess
      : state.status === 'error'
        ? theme.colors.colorError
        : theme.colors.colorWarning;

  return (
    <Popover content={popoverContent} trigger="click" placement="rightBottom">
      <div style={{ cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
        <Badge dot color={badgeColor} offset={[-2, 2]}>
          {state.status === 'downloading' ? (
            <SyncOutlined spin style={{ fontSize: 14, color: theme.colors.colorWarning }} />
          ) : (
            <DownloadOutlined style={{ fontSize: 14, color: badgeColor }} />
          )}
        </Badge>
      </div>
    </Popover>
  );
};

export default UpdateIndicator;
