import React from 'react';
import { Card, Space, Tag, Typography, theme } from 'antd';
import {
  CheckCircleOutlined,
  CopyOutlined,
  FileAddOutlined,
  FileSyncOutlined,
  FolderOpenOutlined,
} from '@ant-design/icons';

const { Text } = Typography;
const { useToken } = theme;

export interface ChangePreviewData {
  filePath: string;
  configContent: string;
  isNewFile: boolean;
  platformName: string;
}

interface ChangePreviewProps {
  data: ChangePreviewData;
  compact?: boolean;
}

const ChangePreview: React.FC<ChangePreviewProps> = ({ data, compact }) => {
  const { token } = useToken();

  const handleCopy = async () => {
    const result = await window.api.export.copyToClipboard(data.configContent);
    if (result.success) {
      const { message: antMessage } = await import('antd');
      antMessage.success('已复制到剪贴板');
    }
  };

  const handleOpenFolder = async () => {
    await window.api.shell.showItemInFolder(data.filePath);
  };

  return (
    <Card
      size="small"
      title={
        <Space>
          <CheckCircleOutlined style={{ color: token.colorSuccess }} />
          <span>变更预览</span>
        </Space>
      }
      extra={
        !compact && (
          <Space size="small">
            <Tag icon={<CopyOutlined />} style={{ cursor: 'pointer' }} onClick={handleCopy}>
              复制
            </Tag>
            <Tag
              icon={<FolderOpenOutlined />}
              style={{ cursor: 'pointer' }}
              onClick={handleOpenFolder}
            >
              打开目录
            </Tag>
          </Space>
        )
      }
    >
      <Space direction="vertical" size="small" style={{ width: '100%' }}>
        <div>
          <Space>
            {data.isNewFile ? (
              <Tag icon={<FileAddOutlined />} color="success">
                新建文件
              </Tag>
            ) : (
              <Tag icon={<FileSyncOutlined />} color="processing">
                智能合并
              </Tag>
            )}
            <Text type="secondary">目标：{data.platformName}</Text>
          </Space>
        </div>

        <Text code copyable style={{ fontSize: 12, wordBreak: 'break-all' }}>
          {data.filePath}
        </Text>

        <pre
          style={{
            background: token.colorFillTertiary,
            color: token.colorText,
            border: `1px solid ${token.colorBorderSecondary}`,
            padding: 12,
            borderRadius: token.borderRadius,
            overflow: 'auto',
            maxHeight: 240,
            fontSize: 12,
            fontFamily: 'Monaco, Menlo, Consolas, monospace',
            margin: 0,
          }}
        >
          {data.configContent}
        </pre>
      </Space>
    </Card>
  );
};

export default ChangePreview;
