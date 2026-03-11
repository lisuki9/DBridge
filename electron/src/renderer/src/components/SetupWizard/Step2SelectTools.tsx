import React from 'react';
import { Card, Checkbox, Alert, Space, Row, Col } from 'antd';
import { useTheme } from '../../themes/ThemeContext';

interface Step2Props {
  selectedTools: string[];
  onToolsSelected: (tools: string[]) => void;
}

const tools = [
  {
    id: 'kiro',
    name: 'Kiro (OpenCode)',
    description: '开源 AI 编码助手，支持多种 LLM',
    icon: '🚀',
  },
  {
    id: 'claude-desktop',
    name: 'Claude Desktop',
    description: 'Anthropic 官方桌面应用',
    icon: '💬',
  },
  {
    id: 'claude-code',
    name: 'Claude Code (CLI)',
    description: 'Claude 命令行工具',
    icon: '⌨️',
  },
  {
    id: 'codex',
    name: 'Codex',
    description: 'AI 代码生成工具',
    icon: '✨',
  },
];

const Step2SelectTools: React.FC<Step2Props> = ({ selectedTools, onToolsSelected }) => {
  const { theme } = useTheme();

  const handleToolChange = (toolId: string, checked: boolean) => {
    if (checked) {
      onToolsSelected([...selectedTools, toolId]);
    } else {
      onToolsSelected(selectedTools.filter((t) => t !== toolId));
    }
  };

  return (
    <div style={{ maxWidth: 600 }}>
      <Alert
        message="第 2 步：选择 AI 工具"
        description="选择你要配置的 AI 工具。你可以选择多个。"
        type="info"
        showIcon
        style={{ marginBottom: 24 }}
      />

      <Space direction="vertical" style={{ width: '100%' }} size="large">
        <Row gutter={[16, 16]}>
          {tools.map((tool) => (
            <Col key={tool.id} xs={24} sm={12}>
              <Card
                hoverable
                style={{
                  cursor: 'pointer',
                  borderColor: selectedTools.includes(tool.id)
                    ? theme.colors.colorPrimary
                    : undefined,
                  borderWidth: selectedTools.includes(tool.id) ? 2 : 1,
                  background: selectedTools.includes(tool.id)
                    ? theme.colors.colorBgSpotlight
                    : theme.colors.colorBgContainer,
                }}
                onClick={() => handleToolChange(tool.id, !selectedTools.includes(tool.id))}
              >
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 32, marginBottom: 8 }}>{tool.icon}</div>
                  <Checkbox
                    checked={selectedTools.includes(tool.id)}
                    onChange={(e) => handleToolChange(tool.id, e.target.checked)}
                    style={{ marginBottom: 8 }}
                  />
                  <div style={{ fontWeight: 'bold', marginBottom: 4 }}>{tool.name}</div>
                  <div style={{ fontSize: 12, color: theme.colors.colorTextSecondary }}>
                    {tool.description}
                  </div>
                </div>
              </Card>
            </Col>
          ))}
        </Row>

        <Alert
          message="💡 提示"
          description="如果你不确定使用哪个工具，可以先选择一个，之后可以随时添加更多。"
          type="warning"
          showIcon
        />
      </Space>
    </div>
  );
};

export default Step2SelectTools;
