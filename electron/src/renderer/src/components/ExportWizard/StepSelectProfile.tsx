import React, { useEffect, useState, useCallback } from 'react';
import { Alert, Select, Space, Typography } from 'antd';

const { Text } = Typography;

interface Profile {
  id: string;
  name: string;
  description: string | null;
}

interface StepSelectProfileProps {
  selectedProfile: string | null;
  onSelect: (profileId: string) => void;
}

const StepSelectProfile: React.FC<StepSelectProfileProps> = ({ selectedProfile, onSelect }) => {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);

  const loadProfiles = useCallback(async () => {
    setLoading(true);
    try {
      const result = await window.api.profiles.list();
      if (result.success) {
        setProfiles(result.data);
        if (result.data.length === 1 && !selectedProfile) {
          onSelect(result.data[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [selectedProfile, onSelect]);

  useEffect(() => {
    loadProfiles();
  }, [loadProfiles]);

  return (
    <div style={{ maxWidth: 600 }}>
      <Alert
        message="第 3 步：选择配置组"
        description="配置组包含你的数据库连接信息。选择一个配置组来生成 MCP 配置。"
        type="info"
        showIcon
        style={{ marginBottom: 24 }}
      />

      {profiles.length === 0 && !loading ? (
        <Alert
          message="没有找到配置组"
          description="请先在「配置组」页面创建一个配置组，然后再回来导出。"
          type="warning"
          showIcon
        />
      ) : (
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <div>
            <Text strong style={{ display: 'block', marginBottom: 8 }}>
              选择配置组：
            </Text>
            <Select
              style={{ width: '100%' }}
              value={selectedProfile}
              onChange={onSelect}
              loading={loading}
              placeholder="请选择配置组"
              options={profiles.map((p) => ({
                value: p.id,
                label: p.description ? `${p.name} — ${p.description}` : p.name,
              }))}
            />
          </div>

          {profiles.length === 1 && (
            <Alert
              message="已自动选择唯一的配置组"
              type="success"
              showIcon
            />
          )}
        </Space>
      )}
    </div>
  );
};

export default StepSelectProfile;
