import React, { useState, useEffect } from 'react';
import { Modal, Steps, Button, Space, message } from 'antd';
import { ArrowRightOutlined, CheckCircleOutlined } from '@ant-design/icons';
import Step1AddConnection from './Step1AddConnection';
import Step2SelectTools from './Step2SelectTools';
import Step3ApplyConfig from './Step3ApplyConfig';
import Step4Verify from './Step4Verify';
import { useTheme } from '../../themes/ThemeContext';

interface SetupWizardProps {
  visible: boolean;
  onClose: () => void;
}

export interface WizardState {
  connectionId?: string;
  selectedTools: string[];
  configApplied: boolean;
}

export const SetupWizard: React.FC<SetupWizardProps> = ({ visible, onClose }) => {
  const [currentStep, setCurrentStep] = useState(0);
  const [state, setState] = useState<WizardState>({
    selectedTools: [],
    configApplied: false,
  });
  const [loading, setLoading] = useState(false);
  const { theme } = useTheme();

  const steps = [
    {
      title: '添加数据库连接',
      description: '配置你的第一个数据库连接',
    },
    {
      title: '选择 AI 工具',
      description: '选择你要使用的 AI 工具',
    },
    {
      title: '一键配置',
      description: '自动配置到选定的 AI 工具',
    },
    {
      title: '验证配置',
      description: '确认配置是否生效',
    },
  ];

  const handleNext = async () => {
    if (currentStep < steps.length - 1) {
      setCurrentStep(currentStep + 1);
    } else {
      onClose();
    }
  };

  const handlePrev = () => {
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1);
    }
  };

  const renderStepContent = () => {
    switch (currentStep) {
      case 0:
        return (
          <Step1AddConnection
            onConnectionCreated={(connectionId: string) => {
              setState({ ...state, connectionId });
            }}
          />
        );
      case 1:
        return (
          <Step2SelectTools
            selectedTools={state.selectedTools}
            onToolsSelected={(tools: string[]) => {
              setState({ ...state, selectedTools: tools });
            }}
          />
        );
      case 2:
        return (
          <Step3ApplyConfig
            connectionId={state.connectionId}
            selectedTools={state.selectedTools}
            onConfigApplied={() => {
              setState({ ...state, configApplied: true });
            }}
            loading={loading}
            setLoading={setLoading}
          />
        );
      case 3:
        return (
          <Step4Verify selectedTools={state.selectedTools} configApplied={state.configApplied} />
        );
      default:
        return null;
    }
  };

  const isStepValid = () => {
    switch (currentStep) {
      case 0:
        return !!state.connectionId;
      case 1:
        return state.selectedTools.length > 0;
      case 2:
        return state.configApplied;
      case 3:
        return true;
      default:
        return false;
    }
  };

  return (
    <Modal
      title="MCP 配置向导"
      open={visible}
      onCancel={onClose}
      width={800}
      footer={null}
      styles={{
        body: {
          background: theme.colors.colorBgContainer,
          padding: '32px',
        },
      }}
    >
      <Steps current={currentStep} items={steps} style={{ marginBottom: 32 }} />

      <div style={{ minHeight: 300, marginBottom: 32 }}>{renderStepContent()}</div>

      <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
        <Button onClick={handlePrev} disabled={currentStep === 0}>
          上一步
        </Button>
        <Button
          type="primary"
          onClick={handleNext}
          disabled={!isStepValid() || loading}
          icon={currentStep === steps.length - 1 ? <CheckCircleOutlined /> : <ArrowRightOutlined />}
        >
          {currentStep === steps.length - 1 ? '完成' : '下一步'}
        </Button>
      </Space>
    </Modal>
  );
};

export default SetupWizard;
