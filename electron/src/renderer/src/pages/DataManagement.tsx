import React, { Suspense, lazy } from 'react';
import { Tabs, Spin } from 'antd';
import { DatabaseOutlined, ProfileOutlined } from '@ant-design/icons';

const ConnectionsPage = lazy(() => import('./Connections'));
const ProfilesPage = lazy(() => import('./Profiles'));

const fallback = <Spin style={{ display: 'block', margin: '80px auto' }} />;

function DataManagement() {
  return (
    <Tabs
      defaultActiveKey="connections"
      destroyInactiveTabPane
      items={[
        {
          key: 'connections',
          label: (
            <span>
              <DatabaseOutlined /> 连接
            </span>
          ),
          children: (
            <Suspense fallback={fallback}>
              <ConnectionsPage />
            </Suspense>
          ),
        },
        {
          key: 'profiles',
          label: (
            <span>
              <ProfileOutlined /> 配置组
            </span>
          ),
          children: (
            <Suspense fallback={fallback}>
              <ProfilesPage />
            </Suspense>
          ),
        },
      ]}
    />
  );
}

export default DataManagement;
