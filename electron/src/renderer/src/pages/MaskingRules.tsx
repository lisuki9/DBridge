import React, { useState, useEffect, useCallback, useMemo, memo } from 'react';
import {
  Card, Table, Button, Modal, Form, Input, Select, Switch, Space,
  message, Tooltip, Popconfirm, InputNumber, Tag,
} from 'antd';
import {
  PlusOutlined, EditOutlined, DeleteOutlined, SafetyOutlined,
} from '@ant-design/icons';
import type { MaskingRulePublic, MaskingRuleInput, MaskingPreset, MaskingMatchMode, MaskingType } from '@dbridge/common';

const PRESETS: Record<MaskingPreset, Omit<MaskingRuleInput, 'name'>> = {
  phone: {
    matchMode: 'column',
    columnPattern: '*phone*,*mobile*,*tel*',
    valuePattern: '^(1[3-9]\\d)\\d{4}(\\d{4})$',
    maskType: 'partial',
    maskTemplate: '$1****$2',
    preset: 'phone',
    priority: 10,
  },
  email: {
    matchMode: 'column',
    columnPattern: '*email*,*mail*',
    valuePattern: '^(.)[^@]*(@.+)$',
    maskType: 'partial',
    maskTemplate: '$1***$2',
    preset: 'email',
    priority: 20,
  },
  id_card: {
    matchMode: 'column',
    columnPattern: '*id_card*,*idcard*,*identity*,*id_no*',
    valuePattern: '^(.{3})\\d+(.{4})$',
    maskType: 'partial',
    maskTemplate: '$1***********$2',
    preset: 'id_card',
    priority: 30,
  },
// PLACEHOLDER_CONTINUE
  bank_card: {
    matchMode: 'column',
    columnPattern: '*bank*,*card_no*,*account_no*',
    valuePattern: '^(\\d{4})\\d+(\\d{4})$',
    maskType: 'partial',
    maskTemplate: '$1 **** **** $2',
    preset: 'bank_card',
    priority: 40,
  },
  name: {
    matchMode: 'column',
    columnPattern: '*name*,*real_name*,*username*',
    valuePattern: '^(.).+$',
    maskType: 'partial',
    maskTemplate: '$1**',
    preset: 'name',
    priority: 50,
  },
  address: {
    matchMode: 'column',
    columnPattern: '*address*,*addr*',
    maskType: 'replace',
    replaceWith: '[MASKED]',
    preset: 'address',
    priority: 60,
  },
  custom: {
    matchMode: 'column',
    maskType: 'replace',
    replaceWith: '***',
    preset: 'custom',
    priority: 100,
  },
};

const PRESET_LABELS: Record<MaskingPreset, string> = {
  phone: '手机号',
  email: '邮箱',
  id_card: '身份证',
  bank_card: '银行卡',
  name: '姓名',
  address: '地址',
  custom: '自定义',
};

const MATCH_MODE_LABELS: Record<MaskingMatchMode, string> = {
  column: '列名匹配',
  pattern: '正则匹配',
  column_and_table: '表+列匹配',
};

const MASK_TYPE_LABELS: Record<MaskingType, string> = {
  partial: '部分遮掩',
  replace: '完全替换',
};

// PLACEHOLDER_COMPONENT

function MaskingRulesPage() {
  const [rules, setRules] = useState<MaskingRulePublic[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingRule, setEditingRule] = useState<MaskingRulePublic | null>(null);
  const [form] = Form.useForm();

  const loadRules = useCallback(async () => {
    setLoading(true);
    try {
      const result = await window.api.maskingRules.list();
      if (result.success) {
        setRules(result.data);
      } else {
        message.error(result.error);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadRules(); }, [loadRules]);

  const handlePresetChange = useCallback((preset: MaskingPreset) => {
    if (preset && PRESETS[preset]) {
      const p = PRESETS[preset];
      form.setFieldsValue({
        matchMode: p.matchMode,
        columnPattern: p.columnPattern,
        tablePattern: p.tablePattern,
        valuePattern: p.valuePattern,
        maskType: p.maskType,
        maskTemplate: p.maskTemplate,
        replaceWith: p.replaceWith,
        priority: p.priority,
      });
    }
  }, [form]);

  const handleAdd = useCallback(() => {
    setEditingRule(null);
    form.resetFields();
    form.setFieldsValue({ enabled: true, matchMode: 'column', maskType: 'replace', replaceWith: '***', priority: 100, preset: 'custom' });
    setModalVisible(true);
  }, [form]);

// PLACEHOLDER_HANDLERS

  const handleAddPreset = useCallback((preset: MaskingPreset) => {
    setEditingRule(null);
    form.resetFields();
    const p = PRESETS[preset];
    form.setFieldsValue({ name: PRESET_LABELS[preset] + '脱敏', enabled: true, ...p });
    setModalVisible(true);
  }, [form]);

  const handleEdit = useCallback((record: MaskingRulePublic) => {
    setEditingRule(record);
    form.setFieldsValue({
      name: record.name,
      enabled: record.enabled,
      matchMode: record.matchMode,
      columnPattern: record.columnPattern,
      tablePattern: record.tablePattern,
      valuePattern: record.valuePattern,
      maskType: record.maskType,
      maskTemplate: record.maskTemplate,
      replaceWith: record.replaceWith,
      preset: record.preset || 'custom',
      priority: record.priority,
    });
    setModalVisible(true);
  }, [form]);

  const handleDelete = useCallback(async (id: string) => {
    const result = await window.api.maskingRules.delete(id);
    if (result.success) {
      message.success('已删除');
      loadRules();
    } else {
      message.error(result.error);
    }
  }, [loadRules]);

  const handleToggle = useCallback(async (id: string, enabled: boolean) => {
    const result = await window.api.maskingRules.update(id, { enabled });
    if (result.success) {
      loadRules();
    } else {
      message.error(result.error);
    }
  }, [loadRules]);

  const handleSubmit = useCallback(async () => {
    try {
      const values = await form.validateFields();
      const result = editingRule
        ? await window.api.maskingRules.update(editingRule.id, values)
        : await window.api.maskingRules.create(values);
      if (result.success) {
        message.success(editingRule ? '更新成功' : '创建成功');
        setModalVisible(false);
        loadRules();
      } else {
        message.error(result.error);
      }
    } catch { /* validation error */ }
  }, [form, editingRule, loadRules]);

// PLACEHOLDER_COLUMNS

  const columns = useMemo(() => [
    {
      title: '名称',
      dataIndex: 'name',
      key: 'name',
      render: (text: string, record: MaskingRulePublic) => (
        <Space>
          <SafetyOutlined />
          <strong>{text}</strong>
          {record.preset && record.preset !== 'custom' && (
            <Tag color="blue">{PRESET_LABELS[record.preset as MaskingPreset] || record.preset}</Tag>
          )}
        </Space>
      ),
    },
    {
      title: '匹配模式',
      dataIndex: 'matchMode',
      key: 'matchMode',
      width: 120,
      render: (mode: MaskingMatchMode) => MATCH_MODE_LABELS[mode] || mode,
    },
    {
      title: '列名匹配',
      dataIndex: 'columnPattern',
      key: 'columnPattern',
      ellipsis: true,
    },
    {
      title: '脱敏方式',
      dataIndex: 'maskType',
      key: 'maskType',
      width: 100,
      render: (type: MaskingType) => (
        <Tag color={type === 'partial' ? 'orange' : 'red'}>
          {MASK_TYPE_LABELS[type] || type}
        </Tag>
      ),
    },
    {
      title: '优先级',
      dataIndex: 'priority',
      key: 'priority',
      width: 80,
      sorter: (a: MaskingRulePublic, b: MaskingRulePublic) => a.priority - b.priority,
    },
    {
      title: '启用',
      dataIndex: 'enabled',
      key: 'enabled',
      width: 70,
      render: (enabled: boolean, record: MaskingRulePublic) => (
        <Switch size="small" checked={enabled} onChange={(v) => handleToggle(record.id, v)} />
      ),
    },
    {
      title: '操作',
      key: 'actions',
      width: 100,
      render: (_: unknown, record: MaskingRulePublic) => (
        <Space>
          <Tooltip title="编辑">
            <Button type="text" icon={<EditOutlined />} onClick={() => handleEdit(record)} />
          </Tooltip>
          <Popconfirm title="确定删除此规则?" onConfirm={() => handleDelete(record.id)}>
            <Tooltip title="删除">
              <Button type="text" danger icon={<DeleteOutlined />} />
            </Tooltip>
          </Popconfirm>
        </Space>
      ),
    },
  ], [handleEdit, handleDelete, handleToggle]);

  const watchMaskType = Form.useWatch('maskType', form);
  const watchMatchMode = Form.useWatch('matchMode', form);

// PLACEHOLDER_RENDER

  return (
    <div>
      <Card
        title="数据脱敏规则"
        extra={
          <Space>
            <Select
              placeholder="快速添加预设"
              style={{ width: 160 }}
              onChange={handleAddPreset}
              value={undefined}
              options={Object.entries(PRESET_LABELS).filter(([k]) => k !== 'custom').map(([value, label]) => ({ value, label }))}
            />
            <Button type="primary" icon={<PlusOutlined />} onClick={handleAdd}>
              自定义规则
            </Button>
          </Space>
        }
      >
        <Table
          columns={columns}
          dataSource={rules}
          rowKey="id"
          loading={loading}
          pagination={false}
          locale={{ emptyText: '暂无脱敏规则，点击上方按钮添加' }}
        />
      </Card>

      <Modal
        title={editingRule ? '编辑脱敏规则' : '添加脱敏规则'}
        open={modalVisible}
        onOk={handleSubmit}
        onCancel={() => setModalVisible(false)}
        okText="保存"
        cancelText="取消"
        width={600}
        destroyOnClose
      >
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="规则名称" rules={[{ required: true, message: '请输入规则名称' }]}>
            <Input placeholder="如：手机号脱敏" />
          </Form.Item>

          <Form.Item name="preset" label="预设类型">
            <Select onChange={handlePresetChange} options={Object.entries(PRESET_LABELS).map(([value, label]) => ({ value, label }))} />
          </Form.Item>

          <Form.Item name="matchMode" label="匹配模式" rules={[{ required: true }]}>
            <Select options={Object.entries(MATCH_MODE_LABELS).map(([value, label]) => ({ value, label }))} />
          </Form.Item>

          <Form.Item name="columnPattern" label="列名匹配" tooltip="支持通配符 *，多个用逗号分隔，如 *phone*,*mobile*">
            <Input placeholder="*phone*,*mobile*" />
          </Form.Item>

// PLACEHOLDER_FORM_REST

          {watchMatchMode === 'column_and_table' && (
            <Form.Item name="tablePattern" label="表名匹配" tooltip="支持通配符 *，如 users,order*">
              <Input placeholder="users,order*" />
            </Form.Item>
          )}

          <Form.Item name="valuePattern" label="值正则匹配（可选）" tooltip="对值内容做正则匹配，双重保障">
            <Input placeholder="如 ^1[3-9]\d{9}$" />
          </Form.Item>

          <Form.Item name="maskType" label="脱敏方式" rules={[{ required: true }]}>
            <Select options={Object.entries(MASK_TYPE_LABELS).map(([value, label]) => ({ value, label }))} />
          </Form.Item>

          {watchMaskType === 'partial' && (
            <Form.Item name="maskTemplate" label="遮掩模板" tooltip="使用正则捕获组，如 $1****$2">
              <Input placeholder="$1****$2" />
            </Form.Item>
          )}

          {watchMaskType === 'replace' && (
            <Form.Item name="replaceWith" label="替换字符串">
              <Input placeholder="***" />
            </Form.Item>
          )}

          <Form.Item name="priority" label="优先级" tooltip="数字越小优先级越高">
            <InputNumber min={0} max={9999} style={{ width: '100%' }} />
          </Form.Item>

          <Form.Item name="enabled" label="启用" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}

export default memo(MaskingRulesPage);
