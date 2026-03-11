import React, { useEffect, useState } from 'react';
import type { ConnectionPublic, ProfileInput, ProfilePublic } from '@dbridge/common';
import {
  Card,
  Table,
  Button,
  Space,
  Modal,
  Form,
  Input,
  Select,
  message,
  Popconfirm,
  Tag,
  Tooltip,
  Transfer,
} from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined } from '@ant-design/icons';

type Connection = ConnectionPublic;

type Profile = ProfilePublic;

function ProfilesPage() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingProfile, setEditingProfile] = useState<Profile | null>(null);
  const [selectedConnections, setSelectedConnections] = useState<string[]>([]);
  const [form] = Form.useForm();

  const loadData = async () => {
    setLoading(true);
    try {
      const [profilesResult, connectionsResult] = await Promise.all([
        window.api.profiles.list(),
        window.api.connections.list(),
      ]);

      if (profilesResult.success) {
        setProfiles(profilesResult.data);
      }
      if (connectionsResult.success) {
        setConnections(connectionsResult.data);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleAdd = () => {
    setEditingProfile(null);
    setSelectedConnections([]);
    form.resetFields();
    setModalVisible(true);
  };

  const handleEdit = (record: Profile) => {
    setEditingProfile(record);
    setSelectedConnections(record.connections?.map((c) => c.id) || []);
    form.setFieldsValue({
      name: record.name,
      description: record.description,
      defaultConnectionId: record.defaultConnectionId,
    });
    setModalVisible(true);
  };

  const handleDelete = async (id: string) => {
    const result = await window.api.profiles.delete(id);
    if (result.success) {
      message.success('删除成功');
      loadData();
    } else {
      message.error(result.error);
    }
  };

  const handleSubmit = async () => {
    try {
      const values = (await form.validateFields()) as ProfileInput;
      const data: ProfileInput = {
        ...values,
        connectionIds: selectedConnections,
      };

      let result;
      if (editingProfile) {
        result = await window.api.profiles.update(editingProfile.id, data);
      } else {
        result = await window.api.profiles.create(data);
      }

      if (result.success) {
        message.success(editingProfile ? '更新成功' : '创建成功');
        setModalVisible(false);
        loadData();
      } else {
        message.error(result.error);
      }
    } catch {
      // Form validation error
    }
  };

  const columns = [
    {
      title: '名称',
      dataIndex: 'name',
      key: 'name',
      sorter: (a: Profile, b: Profile) => a.name.localeCompare(b.name),
      render: (text: string) => <strong>{text}</strong>,
    },
    {
      title: '描述',
      dataIndex: 'description',
      key: 'description',
      sorter: (a: Profile, b: Profile) => (a.description || '').localeCompare(b.description || ''),
      render: (text: string) => text || <span style={{ color: '#999' }}>-</span>,
    },
    {
      title: '连接数',
      key: 'connectionCount',
      sorter: (a: Profile, b: Profile) =>
        (a.connections?.length || 0) - (b.connections?.length || 0),
      render: (_: unknown, record: Profile) => (
        <Tag color="blue">{record.connections?.length || 0} 个连接</Tag>
      ),
    },
    {
      title: '默认连接',
      key: 'defaultConnection',
      render: (_: unknown, record: Profile) => {
        const defaultConn = record.connections?.find((c) => c.id === record.defaultConnectionId);
        return defaultConn ? (
          <Tag color="green">{defaultConn.name}</Tag>
        ) : (
          <span style={{ color: '#999' }}>-</span>
        );
      },
    },
    {
      title: '操作',
      key: 'actions',
      render: (_: unknown, record: Profile) => (
        <Space>
          <Tooltip title="编辑">
            <Button type="text" icon={<EditOutlined />} onClick={() => handleEdit(record)} />
          </Tooltip>
          <Popconfirm
            title="确定删除此配置组?"
            onConfirm={() => handleDelete(record.id)}
            okText="确定"
            cancelText="取消"
          >
            <Tooltip title="删除">
              <Button type="text" danger icon={<DeleteOutlined />} />
            </Tooltip>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const expandedRowRender = (record: Profile) => {
    if (!record.connections || record.connections.length === 0) {
      return <div style={{ color: '#999' }}>暂无连接</div>;
    }

    return (
      <Table
        columns={[
          { title: '连接名称', dataIndex: 'name', key: 'name' },
          { title: '主机', dataIndex: 'host', key: 'host' },
          { title: '端口', dataIndex: 'port', key: 'port' },
          { title: '用户名', dataIndex: 'username', key: 'username' },
          {
            title: '数据库',
            dataIndex: 'database',
            key: 'database',
            render: (text: string) => text || '全部',
          },
        ]}
        dataSource={record.connections}
        rowKey="id"
        pagination={false}
        size="small"
      />
    );
  };

  return (
    <div>
      <Card
        title="配置组管理"
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={handleAdd}>
            添加配置组
          </Button>
        }
      >
        <Table
          columns={columns}
          dataSource={profiles}
          rowKey="id"
          loading={loading}
          pagination={false}
          expandable={{
            expandedRowRender,
            rowExpandable: (record) => (record.connections?.length ?? 0) > 0,
          }}
        />
      </Card>

      <Modal
        title={editingProfile ? '编辑配置组' : '添加配置组'}
        open={modalVisible}
        onOk={handleSubmit}
        onCancel={() => setModalVisible(false)}
        width={700}
        okText="保存"
        cancelText="取消"
      >
        <Form form={form} layout="vertical">
          <Form.Item
            name="name"
            label="配置组名称"
            extra="只允许英文字母、数字、连字符和下划线，例如: dev, staging, prod"
            rules={[
              { required: true, message: '请输入配置组名称' },
              {
                pattern: /^[a-zA-Z0-9_-]+$/,
                message: '名称只能包含英文字母、数字、连字符(-)和下划线(_)',
              },
            ]}
          >
            <Input placeholder="例如: dev, staging, prod" />
          </Form.Item>

          <Form.Item name="description" label="描述">
            <Input.TextArea placeholder="配置组描述" rows={2} />
          </Form.Item>

          <Form.Item label="选择连接">
            <Transfer
              dataSource={connections.map((c) => ({
                key: c.id,
                title: c.name,
                description:
                  c.type === 'sqlite'
                    ? c.filePath || 'sqlite'
                    : `${c.host || '-'}:${c.port || '-'}`,
              }))}
              titles={['可用连接', '已选连接']}
              targetKeys={selectedConnections}
              onChange={(targetKeys) => setSelectedConnections(targetKeys.map(String))}
              render={(item) => `${item.title} (${item.description})`}
              listStyle={{ width: 280, height: 300 }}
            />
          </Form.Item>

          <Form.Item name="defaultConnectionId" label="默认连接">
            <Select
              placeholder="选择默认连接"
              allowClear
              options={connections
                .filter((c) => selectedConnections.includes(c.id))
                .map((c) => ({
                  value: c.id,
                  label: c.name,
                }))}
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}

export default ProfilesPage;
