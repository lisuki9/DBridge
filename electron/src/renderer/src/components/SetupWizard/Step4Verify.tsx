import React from 'react';
import { Alert, Steps, Card, Button, Space, Typography, Divider } from 'antd';
import { CheckCircleOutlined, ExclamationCircleOutlined, LinkOutlined } from '@ant-design/icons';
import { useTheme } from '../../themes/ThemeContext';

const { Text, Paragraph } = Typography;

interface Step4Props {
  selectedTools: string[];
  configApplied: boolean;
}

const verificationSteps: Record<string, any> = {
  kiro: {
    name: 'Kiro (OpenCode)',
    steps: [
      '完全退出 Kiro（不是最小化）',
      '重新打开 Kiro',
      '在对话中输入：/mcp',
      '应该能看到 mysql-* 出现在列表中',
    ],
  },
  'claude-desktop': {
    name: 'Claude Desktop',
    steps: [
      '完全退出 Claude Desktop',
      '重新打开 Claude Desktop',
      '点击左下角的 ⚙️ 设置',
      '查看 MCP 服务器列表，应该能看到 mysql-* 服务',
    ],
  },
  'claude-code': {
    name: 'Claude Code (CLI)',
    steps: [
      '在终端中运行：claude-code --version',
      '然后运行：claude-code --mcp',
      '应该能看到 mysql-* 出现在列表中',
    ],
  },
  codex: {
    name: 'Codex',
    steps: [
      '完全退出 Codex',
      '重新打开 Codex',
      '在设置中查看 MCP 服务器',
      '应该能看到 mysql-* 服务已连接',
    ],
  },
};

const Step4Verify: React.FC<Step4Props> = ({ selectedTools, configApplied }) => {
  const { theme } = useTheme();

  const openDocumentation = (tool: string) => {
    const urls: Record<string, string> = {
      kiro: 'https://opencode.ai/docs/mcp-servers',
      'claude-desktop': 'https://claude.ai/docs/mcp',
      'claude-code': 'https://claude.ai/docs/mcp',
      codex: 'https://developers.openai.com/docs/codex',
    };
    if (urls[tool]) {
      window.open(urls[tool], '_blank');
    }
  };

  return (
    <div style={{ maxWidth: 600 }}>
      <Alert
        message="第 4 步：验证配置"
        description={
          configApplied
            ? '配置已应用。现在验证 MCP 是否在你的 AI 工具中生效。'
            : '请先完成第 3 步的配置。'
        }
        type={configApplied ? 'success' : 'warning'}
        showIcon
        style={{ marginBottom: 24 }}
      />

      <Space direction="vertical" style={{ width: '100%' }} size="large">
        {selectedTools.map((toolId) => {
          const tool = verificationSteps[toolId];
          if (!tool) return null;

          return (
            <Card key={toolId} size="small">
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontWeight: 'bold', fontSize: 16, marginBottom: 8 }}>{tool.name}</div>
                <Steps
                  direction="vertical"
                  items={tool.steps.map((step: string, index: number) => ({
                    title: `步骤 ${index + 1}`,
                    description: step,
                  }))}
                />
              </div>

              <Divider style={{ margin: '12px 0' }} />

              <Button type="link" icon={<LinkOutlined />} onClick={() => openDocumentation(toolId)}>
                查看 {tool.name} 文档
              </Button>
            </Card>
          );
        })}

        <Alert
          message="✅ 配置完成！"
          description={
            <Paragraph>
              <div>按照上述步骤验证配置是否生效。如果遇到问题：</div>
              <ul style={{ marginTop: 8 }}>
                <li>确保完全退出并重新启动 AI 工具</li>
                <li>检查配置文件是否正确保存</li>
                <li>查看 AI 工具的日志文件获取更多信息</li>
              </ul>
            </Paragraph>
          }
          type="success"
          showIcon
        />

        <Alert
          message="💡 需要帮助？"
          description={
            <div>
              如果配置不生效，请检查：
              <ul style={{ marginTop: 8 }}>
                <li>Node.js 是否已安装（运行 node --version）</li>
                <li>MCP 服务器路径是否正确</li>
                <li>查看应用的日志文件</li>
              </ul>
            </div>
          }
          type="info"
          showIcon
        />
      </Space>
    </div>
  );
};

export default Step4Verify;
