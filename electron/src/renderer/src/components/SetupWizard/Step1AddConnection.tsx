import React, { useState } from 'react';
import { Form, Input, InputNumber, Select, Button, Space, message, Alert, Spin } from 'antd';
import { CheckCircleOutlined, ExclamationCircleOutlined } from '@ant-design/icons';
import { useTheme } from '../../themes/ThemeContext';

interface Step1Props {
  onConnectionCreated: (connectionId: string) => void;
}

const Step1AddConnection: React.FC<Step1Props> = ({ onConnectionCreated }) => {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  // ID of the connection created during test (reused when user clicks "创建连接")
  const [createdId, setCreatedId] = useState<string | null>(null);
  const { theme } = useTheme();

  const handleTest = async () => {
    try {
      const values = await form.validateFields();
      setLoading(true);
      setTestResult(null);

      // Delete any previously created temp connection before creating a new one
      if (createdId) {
        await window.api.connections.delete(createdId).catch(() => {});
        setCreatedId(null);
      }

      // Create the connection first so we have a real ID to test against
      const createResult = await window.api.connections.create(values);
      if (!createResult.success) {
        setTestResult({ success: false, message: createResult.error ?? '创建连接失败' });
        return;
      }

      const newId = createResult.data.id;

      // Now test using the real connection ID
      const testRes = await window.api.connections.test(newId);
      if (testRes.success) {
        setCreatedId(newId);
        setTestResult({ success: true, message: `连接成功！数据库版本: ${testRes.data.version}` });
      } else {
        // Clean up the connection if test failed
        await window.api.connections.delete(newId).catch(() => {});
        setTestResult({ success: false, message: testRes.error ?? '连接测试失败' });
      }
    } catch (error: any) {
      setTestResult({ success: false, message: error.message });
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = () => {
    // Connection was already created during the test step; just notify parent
    if (createdId) {
      message.success('连接已创建');
      onConnectionCreated(createdId);
    }
  };

  return (
    <Spin spinning={loading}>
      <div style={{ maxWidth: 500 }}>
        <Alert
          message="第 1 步：添加数据库连接"
          description="填写你的数据库连接信息。这是配置 MCP 的第一步。"
          type="info"
          showIcon
          style={{ marginBottom: 24 }}
        />

        <Form
          form={form}
          layout="vertical"
          initialValues={{
            name: 'default',
            host: 'localhost',
            port: 3306,
            type: 'mysql',
          }}
        >
          <Form.Item
            label="连接名称"
            name="name"
            rules={[{ required: true, message: '请输入连接名称' }]}
          >
            <Input placeholder="例如: production, dev, staging" />
          </Form.Item>

          <Form.Item label="数据库类型" name="type" rules={[{ required: true }]}>
            <Select
              options={[
                { label: 'MySQL', value: 'mysql' },
                { label: 'PostgreSQL', value: 'postgresql' },
                { label: 'SQLite', value: 'sqlite' },
                { label: 'MongoDB', value: 'mongodb' },
              ]}
            />
          </Form.Item>

          <Form.Item
            label="主机"
            name="host"
            rules={[{ required: true, message: '请输入主机地址' }]}
          >
            <Input placeholder="localhost 或 IP 地址" />
          </Form.Item>

          <Form.Item label="端口" name="port" rules={[{ required: true, type: 'number' }]}>
            <InputNumber style={{ width: '100%' }} />
          </Form.Item>

          <Form.Item label="用户名" name="username" rules={[{ required: true }]}>
            <Input />
          </Form.Item>

          <Form.Item label="密码" name="password" rules={[{ required: true }]}>
            <Input.Password />
          </Form.Item>

          <Form.Item label="数据库名" name="database">
            <Input placeholder="可选" />
          </Form.Item>
        </Form>

        {testResult && (
          <Alert
            message={testResult.success ? '连接测试成功' : '连接测试失败'}
            description={testResult.message}
            type={testResult.success ? 'success' : 'error'}
            icon={testResult.success ? <CheckCircleOutlined /> : <ExclamationCircleOutlined />}
            showIcon
            style={{ marginBottom: 16 }}
          />
        )}

        <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
          <Button onClick={handleTest} loading={loading}>
            测试连接
          </Button>
          <Button type="primary" onClick={handleCreate} loading={loading} disabled={!createdId}>
            创建连接
          </Button>
        </Space>
      </div>
    </Spin>
  );
};

export default Step1AddConnection;
