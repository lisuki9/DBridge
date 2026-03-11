import React from 'react';
import { Alert, Card, Checkbox, Row, Col } from 'antd';
import { useTheme } from '../../themes/ThemeContext';

import type { Platform } from '@dbridge/common';

interface StepSelectPlatformProps {
  selected: Platform | null;
  onSelect: (platform: Platform) => void;
}

const platforms: { id: Platform; name: string; icon: string; description: string }[] = [
  {
    id: 'kiro',
    name: 'Kiro',
    icon: '🚀',
    description: '开源 AI 编码助手，支持多种 LLM',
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
    description: 'Claude 命令行编码工具',
  },
  {
    id: 'codex',
    name: 'Codex',
    icon: '✨',
    description: 'OpenAI 代码生成工具',
  },
];

const StepSelectPlatform: React.FC<StepSelectPlatformProps> = ({ selected, onSelect }) => {
  const { theme } = useTheme();

  return (
    <div style={{ maxWidth: 600 }}>
      <Alert
        message="第 1 步：选择你的 AI 工具"
        description="选择你正在使用的 AI 工具，我们会帮你生成对应的配置。"
        type="info"
        showIcon
        style={{ marginBottom: 24 }}
      />

      <Row gutter={[16, 16]}>
        {platforms.map((p) => (
          <Col key={p.id} xs={24} sm={12}>
            <Card
              hoverable
              style={{
                cursor: 'pointer',
                borderColor: selected === p.id ? theme.colors.colorPrimary : undefined,
                borderWidth: selected === p.id ? 2 : 1,
                background:
                  selected === p.id
                    ? theme.colors.colorBgSpotlight
                    : theme.colors.colorBgContainer,
              }}
              onClick={() => onSelect(p.id)}
            >
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontSize: 32, marginBottom: 8 }}>{p.icon}</div>
                <Checkbox checked={selected === p.id} style={{ marginBottom: 8 }} />
                <div style={{ fontWeight: 'bold', marginBottom: 4 }}>{p.name}</div>
                <div style={{ fontSize: 12, color: theme.colors.colorTextSecondary }}>
                  {p.description}
                </div>
              </div>
            </Card>
          </Col>
        ))}
      </Row>
    </div>
  );
};

export default StepSelectPlatform;
