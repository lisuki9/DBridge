import React, { useEffect, useState, useCallback, useMemo, memo } from 'react';
import type {
  ConnectionInput,
  ConnectionPublic,
  DatabaseType,
  DatabaseTypeInfo,
} from '@dbridge/common';
import {
  Card,
  Table,
  Button,
  Space,
  Modal,
  Form,
  Input,
  InputNumber,
  Switch,
  Select,
  message,
  Popconfirm,
  Tag,
  Tooltip,
  Divider,
  Alert,
  Segmented,
} from 'antd';
import {
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  CheckCircleOutlined,
  LoadingOutlined,
  CopyOutlined,
  ImportOutlined,
} from '@ant-design/icons';
import { getDatabaseIcon, getDatabaseColor } from '../components/DatabaseIcons';

const { TextArea } = Input;

// Local database type definitions (fallback if API fails)
const FALLBACK_DATABASE_TYPES: Record<DatabaseType, DatabaseTypeInfo> = {
  mysql: {
    id: 'mysql',
    name: 'MySQL',
    description: '流行的开源关系型数据库',
    defaultPort: 3306,
    icon: 'DatabaseOutlined',
    npmPackage: 'mysql2',
    supportsSSL: true,
    supportsDatabase: true,
    supportsSchema: false,
    placeholderHost: 'localhost',
  },
  mariadb: {
    id: 'mariadb',
    name: 'MariaDB',
    description: 'MySQL 的开源分支',
    defaultPort: 3306,
    icon: 'DatabaseOutlined',
    npmPackage: 'mysql2',
    supportsSSL: true,
    supportsDatabase: true,
    supportsSchema: false,
    placeholderHost: 'localhost',
  },
  postgresql: {
    id: 'postgresql',
    name: 'PostgreSQL',
    description: '强大的开源对象关系型数据库',
    defaultPort: 5432,
    icon: 'DatabaseOutlined',
    npmPackage: 'pg',
    supportsSSL: true,
    supportsDatabase: true,
    supportsSchema: true,
    placeholderHost: 'localhost',
  },
  sqlite: {
    id: 'sqlite',
    name: 'SQLite',
    description: '轻量级嵌入式数据库',
    defaultPort: 0,
    icon: 'FileOutlined',
    npmPackage: 'better-sqlite3',
    supportsSSL: false,
    supportsDatabase: false,
    supportsSchema: false,
    placeholderHost: '',
  },
  mongodb: {
    id: 'mongodb',
    name: 'MongoDB',
    description: '流行的 NoSQL 文档数据库',
    defaultPort: 27017,
    icon: 'ClusterOutlined',
    npmPackage: 'mongodb',
    supportsSSL: true,
    supportsDatabase: true,
    supportsSchema: false,
    placeholderHost: 'localhost',
  },
};

type Connection = ConnectionPublic;

// Get icon component for database type
function getDbIcon(type?: DatabaseType) {
  return getDatabaseIcon(type);
}

// Get color for database type tag
function getDbTagColor(type?: DatabaseType): string {
  return getDatabaseColor(type);
}

function ConnectionsPage() {
  const [connections, setConnections] = useState<Connection[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [batchModalVisible, setBatchModalVisible] = useState(false);
  const [editingConnection, setEditingConnection] = useState<Connection | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [batchLoading, setBatchLoading] = useState(false);
  const [selectedDbType, setSelectedDbType] = useState<DatabaseType>('mysql');
  const [form] = Form.useForm();
  const [batchForm] = Form.useForm();
  const [databaseTypes, setDatabaseTypes] =
    useState<Record<DatabaseType, DatabaseTypeInfo>>(FALLBACK_DATABASE_TYPES);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const result = await window.api.connections.getDatabaseTypes();
      if (!cancelled && result.success) {
        const remote = result.data.reduce(
          (acc, t) => {
            acc[t.id] = t;
            return acc;
          },
          {} as Record<DatabaseType, DatabaseTypeInfo>,
        );

        // Merge to guarantee we always have a complete map (fallback values as a baseline).
        setDatabaseTypes({ ...FALLBACK_DATABASE_TYPES, ...remote });
      }
    })().catch(() => {
      // Keep fallback DB types if IPC fails.
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const loadConnections = useCallback(async () => {
    setLoading(true);
    try {
      const result = await window.api.connections.list();
      if (result.success) {
        setConnections(result.data);
      } else {
        message.error(result.error);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConnections();
  }, [loadConnections]);

  // Handle database type change
  const handleDbTypeChange = useCallback(
    (type: DatabaseType) => {
      setSelectedDbType(type);
      const typeInfo = databaseTypes[type];
      form.setFieldsValue({
        type,
        port: typeInfo.defaultPort,
        host: type === 'sqlite' ? undefined : '127.0.0.1',
      });
    },
    [databaseTypes, form],
  );

  const handleAdd = useCallback(() => {
    setEditingConnection(null);
    setSelectedDbType('mysql');
    form.resetFields();
    form.setFieldsValue({
      type: 'mysql',
      host: '127.0.0.1',
      port: 3306,
      sslEnabled: false,
      poolSize: 4,
      selectLimit: 1000,
      maxResultRows: 200,
      queryTimeoutMs: 30000,
    });
    setModalVisible(true);
  }, [form]);

  const handleEdit = useCallback(
    (record: Connection) => {
      setEditingConnection(record);
      setSelectedDbType(record.type);
      // Don't prefill password on edit. Empty means "no change".
      form.setFieldsValue({ ...record, password: '' });
      setModalVisible(true);
    },
    [form],
  );

  const handleCopy = useCallback(
    (record: Connection) => {
      setEditingConnection(null);
      setSelectedDbType(record.type);
      form.resetFields();
      form.setFieldsValue({
        ...record,
        name: `${record.name}-copy`,
        password: '',
      });
      setModalVisible(true);
    },
    [form],
  );

  const handleDelete = useCallback(
    async (id: string) => {
      const result = await window.api.connections.delete(id);
      if (result.success) {
        message.success('删除成功');
        loadConnections();
      } else {
        message.error(result.error);
      }
    },
    [loadConnections],
  );

  const handleTest = useCallback(async (id: string) => {
    setTestingId(id);
    try {
      const result = await window.api.connections.test(id);
      if (result.success) {
        const msg = result.data.message || '连接成功';
        const version = result.data.version;
        message.success(version ? `${msg} (${version})` : msg);
      } else {
        message.error(`连接失败: ${result.error}`);
      }
    } finally {
      setTestingId(null);
    }
  }, []);

  const handleSubmit = useCallback(async () => {
    try {
      const values = (await form.validateFields()) as ConnectionInput;
      let result:
        | Awaited<ReturnType<typeof window.api.connections.create>>
        | Awaited<ReturnType<typeof window.api.connections.update>>;

      if (editingConnection) {
        const payload: Partial<ConnectionInput> = { ...values };
        if (typeof payload.password === 'string' && payload.password.trim() === '') {
          delete payload.password;
        }
        result = await window.api.connections.update(editingConnection.id, payload);
      } else {
        result = await window.api.connections.create(values);
      }

      if (result.success) {
        message.success(editingConnection ? '更新成功' : '创建成功');
        setModalVisible(false);
        loadConnections();
      } else {
        message.error(result.error);
      }
    } catch {
      // Form validation error
    }
  }, [form, editingConnection, loadConnections]);

  const handleBatchAdd = useCallback(() => {
    batchForm.resetFields();
    batchForm.setFieldsValue({
      type: 'mysql',
      host: '127.0.0.1',
      port: 3306,
      username: 'root',
      sslEnabled: false,
      poolSize: 4,
      selectLimit: 1000,
      maxResultRows: 200,
      queryTimeoutMs: 30000,
    });
    setBatchModalVisible(true);
  }, [batchForm]);

  const handleBatchSubmit = useCallback(async () => {
    try {
      const values = await batchForm.validateFields();
      const { connectionList, ...commonConfig } = values;

      const lines = connectionList
        .split('\n')
        .map((line: string) => line.trim())
        .filter((line: string) => line.length > 0);

      if (lines.length === 0) {
        message.error('请输入至少一个连接配置');
        return;
      }

      setBatchLoading(true);
      let successCount = 0;
      let failCount = 0;
      const errors: string[] = [];

      for (const line of lines) {
        try {
          let name = '';
          let password = commonConfig.password || '';
          let host = commonConfig.host;
          let port = commonConfig.port;
          let database = commonConfig.database || '';
          let username = commonConfig.username;

          const urlMatch = line.match(/^([^:]+):([^@]*)@([^:/]+)(?::(\d+))?(?:\/(.+))?$/);
          if (urlMatch) {
            const [, user, pass, h, p, db] = urlMatch;
            username = user;
            password = pass;
            host = h;
            port = p ? parseInt(p) : port;
            database = db || '';
            name = db || `${host}-${username}`;
          } else if (line.includes(':')) {
            const atIndex = line.indexOf('@');
            if (atIndex > 0) {
              const [namePart, hostPart] = [line.slice(0, atIndex), line.slice(atIndex + 1)];
              const colonIndex = namePart.indexOf(':');
              name = namePart.slice(0, colonIndex);
              password = namePart.slice(colonIndex + 1);

              const hostMatch = hostPart.match(/^([^:/]+)(?::(\d+))?(?:\/(.+))?$/);
              if (hostMatch) {
                host = hostMatch[1];
                port = hostMatch[2] ? parseInt(hostMatch[2]) : port;
                database = hostMatch[3] || database;
              }
            } else {
              const colonIndex = line.indexOf(':');
              name = line.slice(0, colonIndex);
              password = line.slice(colonIndex + 1);
            }
          } else {
            name = line;
          }

          const result = await window.api.connections.create({
            name,
            type: commonConfig.type,
            host,
            port,
            username,
            password,
            database: database || undefined,
            sslEnabled: commonConfig.sslEnabled,
            poolSize: commonConfig.poolSize,
            selectLimit: commonConfig.selectLimit,
            maxResultRows: commonConfig.maxResultRows,
            queryTimeoutMs: commonConfig.queryTimeoutMs,
          });

          if (result.success) {
            successCount++;
          } else {
            failCount++;
            errors.push(`${name}: ${result.error}`);
          }
        } catch (err: any) {
          failCount++;
          errors.push(`${line}: ${err.message}`);
        }
      }

      setBatchLoading(false);

      if (successCount > 0) {
        message.success(`成功添加 ${successCount} 个连接`);
      }
      if (failCount > 0) {
        Modal.error({
          title: `${failCount} 个连接添加失败`,
          content: (
            <div style={{ maxHeight: 300, overflow: 'auto' }}>
              {errors.map((err, i) => (
                <div key={i} style={{ color: 'red', marginBottom: 4 }}>
                  {err}
                </div>
              ))}
            </div>
          ),
        });
      }

      if (successCount > 0) {
        setBatchModalVisible(false);
        loadConnections();
      }
    } catch {
      setBatchLoading(false);
    }
  }, [batchForm, loadConnections]);

  // Memoize columns to prevent re-creation on every render
  const columns = useMemo(
    () => [
      {
        title: '名称',
        dataIndex: 'name',
        key: 'name',
        sorter: (a: Connection, b: Connection) => a.name.localeCompare(b.name),
        render: (text: string, record: Connection) => (
          <Space>
            {getDbIcon(record.type)}
            <strong>{text}</strong>
          </Space>
        ),
      },
      {
        title: '类型',
        dataIndex: 'type',
        key: 'type',
        sorter: (a: Connection, b: Connection) => a.type.localeCompare(b.type),
        filters: Object.entries(databaseTypes).map(([key, info]) => ({
          text: info.name,
          value: key,
        })),
        onFilter: (value: unknown, record: Connection) => record.type === value,
        render: (type: DatabaseType) => (
          <Tag color={getDbTagColor(type)}>{databaseTypes[type]?.name || type}</Tag>
        ),
      },
      {
        title: '主机',
        dataIndex: 'host',
        key: 'host',
        sorter: (a: Connection, b: Connection) => (a.host || '').localeCompare(b.host || ''),
        render: (host: string, record: Connection) =>
          record.type === 'sqlite' ? (
            <Tooltip title={record.filePath}>
              <span style={{ color: '#888' }}>{record.filePath?.split('/').pop() || '-'}</span>
            </Tooltip>
          ) : (
            host || '-'
          ),
      },
      {
        title: '端口',
        dataIndex: 'port',
        key: 'port',
        render: (port: number, record: Connection) => (record.type === 'sqlite' ? '-' : port),
      },
      {
        title: '用户名',
        dataIndex: 'username',
        key: 'username',
        render: (username: string, record: Connection) =>
          record.type === 'sqlite' ? '-' : username || '-',
      },
      {
        title: '数据库',
        dataIndex: 'database',
        key: 'database',
        render: (text: string, record: Connection) =>
          record.type === 'sqlite' ? '-' : text || <Tag>全部</Tag>,
      },
      {
        title: 'SSL',
        dataIndex: 'sslEnabled',
        key: 'sslEnabled',
        render: (enabled: boolean, record: Connection) =>
          record.type === 'sqlite' ? (
            '-'
          ) : enabled ? (
            <Tag color="green">启用</Tag>
          ) : (
            <Tag>禁用</Tag>
          ),
      },
      {
        title: '操作',
        key: 'actions',
        render: (_: unknown, record: Connection) => (
          <Space>
            <Tooltip title="测试连接">
              <Button
                type="text"
                icon={testingId === record.id ? <LoadingOutlined /> : <CheckCircleOutlined />}
                onClick={() => handleTest(record.id)}
                disabled={testingId !== null}
              />
            </Tooltip>
            <Tooltip title="编辑">
              <Button type="text" icon={<EditOutlined />} onClick={() => handleEdit(record)} />
            </Tooltip>
            <Tooltip title="复制">
              <Button type="text" icon={<CopyOutlined />} onClick={() => handleCopy(record)} />
            </Tooltip>
            <Popconfirm
              title="确定删除此连接?"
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
    ],
    [databaseTypes, testingId, handleTest, handleEdit, handleCopy, handleDelete],
  );

  // Get current database type info
  const currentDbType = databaseTypes[selectedDbType];
  const isSQLite = selectedDbType === 'sqlite';
  const isMongoDB = selectedDbType === 'mongodb';

  // Memoize modal close handlers
  const handleModalClose = useCallback(() => setModalVisible(false), []);
  const handleBatchModalClose = useCallback(() => setBatchModalVisible(false), []);

  return (
    <div>
      <Card
        title="连接管理"
        extra={
          <Space>
            <Button icon={<ImportOutlined />} onClick={handleBatchAdd}>
              批量添加
            </Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={handleAdd}>
              添加连接
            </Button>
          </Space>
        }
      >
        <Table
          columns={columns}
          dataSource={connections}
          rowKey="id"
          loading={loading}
          pagination={false}
        />
      </Card>

      {/* Single connection modal */}
      <Modal
        title={editingConnection ? '编辑连接' : '添加连接'}
        open={modalVisible}
        onOk={handleSubmit}
        onCancel={handleModalClose}
        width={650}
        okText="保存"
        cancelText="取消"
      >
        <Form form={form} layout="vertical">
          {/* Database Type Selector */}
          <Form.Item name="type" label="数据库类型">
            <Segmented
              options={Object.values(databaseTypes).map((t) => ({
                label: (
                  <Space>
                    {getDatabaseIcon(t.id)}
                    {t.name}
                  </Space>
                ),
                value: t.id,
              }))}
              onChange={(value) => handleDbTypeChange(value as DatabaseType)}
              block
            />
          </Form.Item>

          <Form.Item
            name="name"
            label="连接名称"
            extra="只允许英文字母、数字、连字符和下划线，例如: dev-mysql"
            rules={[
              { required: true, message: '请输入连接名称' },
              {
                pattern: /^[a-zA-Z0-9_-]+$/,
                message: '名称只能包含英文字母、数字、连字符(-)和下划线(_)',
              },
            ]}
          >
            <Input placeholder="例如: dev-mysql" />
          </Form.Item>

          {/* SQLite specific fields */}
          {isSQLite ? (
            <Form.Item
              name="filePath"
              label="数据库文件路径"
              rules={[{ required: true, message: '请输入数据库文件路径' }]}
            >
              <Input placeholder="/path/to/database.db" />
            </Form.Item>
          ) : (
            <>
              {/* Host and Port */}
              <Space style={{ width: '100%' }} size="large">
                <Form.Item
                  name="host"
                  label="主机"
                  rules={[{ required: true, message: '请输入主机地址' }]}
                  style={{ flex: 1 }}
                >
                  <Input placeholder={currentDbType.placeholderHost} />
                </Form.Item>

                <Form.Item
                  name="port"
                  label="端口"
                  rules={[{ required: true, message: '请输入端口' }]}
                >
                  <InputNumber min={1} max={65535} style={{ width: 120 }} />
                </Form.Item>
              </Space>

              {/* Username and Password */}
              <Space style={{ width: '100%' }} size="large">
                <Form.Item name="username" label="用户名" style={{ flex: 1 }}>
                  <Input placeholder={isMongoDB ? 'admin' : 'root'} />
                </Form.Item>

                <Form.Item name="password" label="密码" style={{ flex: 1 }}>
                  <Input.Password placeholder="留空则不修改" />
                </Form.Item>
              </Space>

              {/* Database */}
              {currentDbType.supportsDatabase && (
                <Form.Item name="database" label="默认数据库">
                  <Input placeholder={isMongoDB ? 'admin' : '留空则可访问所有数据库'} />
                </Form.Item>
              )}

              {/* PostgreSQL Schema */}
              {currentDbType.supportsSchema && (
                <Form.Item name="schema" label="Schema">
                  <Input placeholder="public" />
                </Form.Item>
              )}

              {/* MongoDB specific */}
              {isMongoDB && (
                <Space style={{ width: '100%' }} size="large">
                  <Form.Item name="authSource" label="认证数据库" style={{ flex: 1 }}>
                    <Input placeholder="admin" />
                  </Form.Item>
                  <Form.Item name="replicaSet" label="副本集" style={{ flex: 1 }}>
                    <Input placeholder="可选" />
                  </Form.Item>
                </Space>
              )}

              {/* SSL */}
              {currentDbType.supportsSSL && (
                <>
                  <Form.Item name="sslEnabled" label="启用 SSL" valuePropName="checked">
                    <Switch />
                  </Form.Item>

                  <Form.Item
                    noStyle
                    shouldUpdate={(prev, curr) => prev.sslEnabled !== curr.sslEnabled}
                  >
                    {({ getFieldValue }) =>
                      getFieldValue('sslEnabled') && (
                        <Form.Item name="sslCaPath" label="SSL CA 证书路径">
                          <Input placeholder="/path/to/ca.pem" />
                        </Form.Item>
                      )
                    }
                  </Form.Item>
                </>
              )}
            </>
          )}

          {/* Advanced Settings */}
          <Card title="高级设置" size="small" style={{ marginTop: 16 }}>
            <Space style={{ width: '100%' }} size="large">
              <Form.Item name="poolSize" label="连接池大小">
                <InputNumber min={1} max={100} />
              </Form.Item>

              <Form.Item name="selectLimit" label="SELECT 限制">
                <InputNumber min={0} max={100000} />
              </Form.Item>
            </Space>

            <Space style={{ width: '100%' }} size="large">
              <Form.Item name="maxResultRows" label="最大返回行数">
                <InputNumber min={1} max={10000} />
              </Form.Item>

              <Form.Item name="queryTimeoutMs" label="查询超时 (ms)">
                <InputNumber min={1000} max={300000} step={1000} />
              </Form.Item>
            </Space>
          </Card>
        </Form>
      </Modal>

      {/* Batch add modal */}
      <Modal
        title="批量添加连接"
        open={batchModalVisible}
        onOk={handleBatchSubmit}
        onCancel={handleBatchModalClose}
        width={700}
        okText="批量添加"
        cancelText="取消"
        confirmLoading={batchLoading}
      >
        <Alert
          message="批量添加说明"
          description={
            <div>
              <p>每行一个连接，支持以下格式：</p>
              <ul style={{ margin: '8px 0', paddingLeft: 20 }}>
                <li>
                  <code>连接名称</code> - 使用下方公共配置
                </li>
                <li>
                  <code>连接名称:密码</code> - 指定密码
                </li>
                <li>
                  <code>连接名称:密码@主机</code> - 指定密码和主机
                </li>
                <li>
                  <code>连接名称:密码@主机:端口</code> - 指定端口
                </li>
                <li>
                  <code>连接名称:密码@主机:端口/数据库</code> - 完整格式
                </li>
              </ul>
            </div>
          }
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
        />

        <Form form={batchForm} layout="vertical">
          <Form.Item
            name="connectionList"
            label="连接列表"
            rules={[{ required: true, message: '请输入连接配置' }]}
          >
            <TextArea
              rows={6}
              placeholder={`dev-db
staging-db:password123
prod-db:secret@prod.mysql.com
prod-readonly:secret@prod.mysql.com:3306/mydb`}
              style={{ fontFamily: 'Monaco, Menlo, monospace' }}
            />
          </Form.Item>

          <Divider>公共配置</Divider>

          <Form.Item name="type" label="数据库类型">
            <Select
              options={Object.values(databaseTypes)
                .filter((t) => t.id !== 'sqlite')
                .map((t) => ({
                  label: t.name,
                  value: t.id,
                }))}
            />
          </Form.Item>

          <Space style={{ width: '100%' }} size="large">
            <Form.Item
              name="host"
              label="默认主机"
              rules={[{ required: true }]}
              style={{ flex: 1 }}
            >
              <Input placeholder="127.0.0.1" />
            </Form.Item>

            <Form.Item name="port" label="默认端口" rules={[{ required: true }]}>
              <InputNumber min={1} max={65535} style={{ width: 120 }} />
            </Form.Item>
          </Space>

          <Space style={{ width: '100%' }} size="large">
            <Form.Item
              name="username"
              label="默认用户名"
              rules={[{ required: true }]}
              style={{ flex: 1 }}
            >
              <Input placeholder="root" />
            </Form.Item>

            <Form.Item name="password" label="默认密码" style={{ flex: 1 }}>
              <Input.Password placeholder="可选" />
            </Form.Item>
          </Space>

          <Form.Item name="database" label="默认数据库">
            <Input placeholder="留空则可访问所有数据库" />
          </Form.Item>

          <Form.Item name="sslEnabled" label="启用 SSL" valuePropName="checked">
            <Switch />
          </Form.Item>

          <Card title="高级设置" size="small">
            <Space style={{ width: '100%' }} size="large" wrap>
              <Form.Item name="poolSize" label="连接池大小">
                <InputNumber min={1} max={100} />
              </Form.Item>

              <Form.Item name="selectLimit" label="SELECT 限制">
                <InputNumber min={0} max={100000} />
              </Form.Item>

              <Form.Item name="maxResultRows" label="最大返回行数">
                <InputNumber min={1} max={10000} />
              </Form.Item>

              <Form.Item name="queryTimeoutMs" label="查询超时 (ms)">
                <InputNumber min={1000} max={300000} step={1000} />
              </Form.Item>
            </Space>
          </Card>
        </Form>
      </Modal>
    </div>
  );
}

export default memo(ConnectionsPage);
