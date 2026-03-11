import React, { Suspense, lazy } from 'react';
import { Tabs, Spin } from 'antd';
import { ExportOutlined, PlayCircleOutlined } from '@ant-design/icons';

const ExportPage = lazy(() => import('./Export'));
const McpServerPage = lazy(() => import('./McpServer'));

const fallback = <Spin style={{ display: 'block', margin: '80px auto' }} />;

function McpConfig() {
  return (
    <Tabs
      defaultActiveKey="export"
      destroyInactiveTabPane
      items={[
        {
          key: 'export',
          label: (
            <span>
              <ExportOutlined /> 导出配置
            </span>
          ),
          children: (
            <Suspense fallback={fallback}>
              <ExportPage />
            </Suspense>
          ),
        },
        {
          key: 'mcp-server',
          label: (
            <span>
              <PlayCircleOutlined /> MCP 服务
            </span>
          ),
          children: (
            <Suspense fallback={fallback}>
              <McpServerPage />
            </Suspense>
          ),
        },
      ]}
    />
  );
}

export default McpConfig;
