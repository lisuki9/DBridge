import React, { useState, useEffect, useCallback } from 'react';
import {
  Card, Table, Button, Modal, Form, Input, InputNumber, Space,
  message, Popconfirm,
} from 'antd';
import {
  PlusOutlined, EditOutlined, DeleteOutlined, ApiOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import type { OpenObservePublic, OpenObserveInput } from '@dbridge/common';

export default function OpenObservePage() {
  const [configs, setConfigs] = useState<OpenObservePublic[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form] = Form.useForm();

  const loadConfigs = useCallback(async () => {
    setLoading(true);
    try {
      const result = await window.api.openobserve.list();
      if (result.success) setConfigs(result.data ?? []);
      else message.error(result.error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadConfigs(); }, [loadConfigs]);

  const handleSave = async () => {
    try {
      const values = await form.validateFields();
      const data: OpenObserveInput = {
        name: values.name,
        endpoint: values.endpoint,
        organization: values.organization || 'default',
        username: values.username,
        password: values.password,
      };
      if (values.defaultStream) data.defaultStream = values.defaultStream;
      if (values.maxRows) data.maxRows = values.maxRows;
      if (values.timeoutMs) data.timeoutMs = values.timeoutMs;

      let result;
      if (editingId) {
        result = await window.api.openobserve.update(editingId, data);
      } else {
        result = await window.api.openobserve.create(data);
      }
      if (result.success) {
        message.success(editingId ? '更新成功' : '创建成功');
        setModalOpen(false);
        form.resetFields();
        setEditingId(null);
        loadConfigs();
      } else {
        message.error(result.error);
      }
    } catch {
      // validation failed
    }
  };

  const handleEdit = async (record: OpenObservePublic) => {
    setEditingId(record.id);
    form.setFieldsValue({
      name: record.name,
      endpoint: record.endpoint,
      organization: record.organization,
      username: record.username,
      defaultStream: record.defaultStream,
      maxRows: record.maxRows,
      timeoutMs: record.timeoutMs,
    });
    setModalOpen(true);
  };

  const handleDelete = async (id: string) => {
    const result = await window.api.openobserve.delete(id);
    if (result.success) {
      message.success('删除成功');
      loadConfigs();
    } else {
      message.error(result.error);
    }
  };

  const handleTest = async (id: string) => {
    const hide = message.loading('测试连接中...');
    try {
      const result = await window.api.openobserve.test(id);
      if (result.success) message.success('连接成功');
      else message.error(result.error);
    } finally {
      hide();
    }
  };

  const columns = [
    { title: '名称', dataIndex: 'name', key: 'name' },
    { title: 'Endpoint', dataIndex: 'endpoint', key: 'endpoint', ellipsis: true },
    { title: '组织', dataIndex: 'organization', key: 'organization' },
    { title: '用户名', dataIndex: 'username', key: 'username' },
    {
      title: '操作', key: 'actions', width: 200,
      render: (_: unknown, record: OpenObservePublic) => (
        <Space size="small">
          <Button size="small" icon={<ApiOutlined />} onClick={() => handleTest(record.id)}>测试</Button>
          <Button size="small" icon={<EditOutlined />} onClick={() => handleEdit(record)} />
          <Popconfirm title="确定删除？" onConfirm={() => handleDelete(record.id)}>
            <Button size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <Card
      title={<><SearchOutlined /> 日志查询 (OpenObserve)</>}
      extra={
        <Button type="primary" icon={<PlusOutlined />} onClick={() => { setEditingId(null); form.resetFields(); setModalOpen(true); }}>
          新建配置
        </Button>
      }
    >
      <Table dataSource={configs} columns={columns} rowKey="id" loading={loading} pagination={false} />
      <Modal
        title={editingId ? '编辑配置' : '新建配置'}
        open={modalOpen}
        onOk={handleSave}
        onCancel={() => { setModalOpen(false); setEditingId(null); form.resetFields(); }}
        destroyOnClose
      >
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="名称" rules={[{ required: true, message: '请输入名称' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="endpoint" label="Endpoint" rules={[{ required: true, message: '请输入 Endpoint' }]}>
            <Input placeholder="https://openobserve.example.com" />
          </Form.Item>
          <Form.Item name="organization" label="组织" initialValue="default">
            <Input />
          </Form.Item>
          <Form.Item name="username" label="用户名" rules={[{ required: true, message: '请输入用户名' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="password" label="密码" rules={editingId ? [] : [{ required: true, message: '请输入密码' }]}>
            <Input.Password placeholder={editingId ? '留空则不修改' : ''} />
          </Form.Item>
          <Form.Item name="defaultStream" label="默认 Stream">
            <Input />
          </Form.Item>
          <Form.Item name="maxRows" label="最大行数" initialValue={200}>
            <InputNumber min={1} max={10000} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="timeoutMs" label="超时时间 (ms)" initialValue={30000}>
            <InputNumber min={1000} max={300000} style={{ width: '100%' }} />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  );
}
