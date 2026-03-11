import React, { useState, useEffect, useCallback } from 'react';
import { Steps, Button, Space, Card } from 'antd';
import { ArrowRightOutlined, ArrowLeftOutlined, CheckCircleOutlined } from '@ant-design/icons';
import StepSelectPlatform from './StepSelectPlatform';
import StepSystemDetect from './StepSystemDetect';
import StepSelectProfile from './StepSelectProfile';
import StepPreviewApply from './StepPreviewApply';
import StepVerify from './StepVerify';

import type { ChangePreviewData } from './ChangePreview';
import type { Platform, WindowsDeployMode } from '@dbridge/common';

export interface WizardApplyResult {
  platform: Platform;
  profileId: string;
  isWindows: boolean;
  windowsMode: WindowsDeployMode;
  changePreview: ChangePreviewData;
}

interface ExportWizardProps {
  onBack: () => void;
  onApplied: (result: WizardApplyResult) => void;
}

interface WizardState {
  platform: Platform | null;
  profileId: string | null;
  applied: boolean;
}

const steps = [
  { title: '选择 AI 工具', description: '选择你要配置的工具' },
  { title: '系统环境', description: '确认路径和环境' },
  { title: '选择配置组', description: '选择数据库配置' },
  { title: '预览并应用', description: '一键写入配置' },
  { title: '验证', description: '确认配置生效' },
];

export const ExportWizard: React.FC<ExportWizardProps> = ({ onBack, onApplied }) => {
  const [currentStep, setCurrentStep] = useState(0);
  const [state, setState] = useState<WizardState>({
    platform: null,
    profileId: null,
    applied: false,
  });

  const [isWindows, setIsWindows] = useState(false);
  const [windowsMode, setWindowsMode] = useState<WindowsDeployMode>('wsl');
  const [platformPath, setPlatformPath] = useState('');
  const [configExists, setConfigExists] = useState(false);
  const [wslDistro, setWslDistro] = useState('');
  const [wslUser, setWslUser] = useState('');
  const [changePreview, setChangePreview] = useState<ChangePreviewData | null>(null);

  useEffect(() => {
    (async () => {
      const winResult = await window.api.settings.isWindows();
      if (winResult.success && winResult.data) {
        setIsWindows(true);
        const [modeResult, wslResult] = await Promise.all([
          window.api.export.getWindowsDeployMode(),
          window.api.settings.getWslInfo(),
        ]);
        if (modeResult.success) setWindowsMode(modeResult.data);
        if (wslResult.success) {
          setWslDistro(wslResult.data.distro);
          setWslUser(wslResult.data.username);
        }
      }
    })();
  }, []);

  const loadPlatformInfo = useCallback(async () => {
    if (!state.platform) return;
    const mode = isWindows ? windowsMode : undefined;
    const [pathResult, existsResult] = await Promise.all([
      window.api.export.getPlatformPath(state.platform, mode),
      window.api.export.checkConfigExists(state.platform, mode),
    ]);
    if (pathResult.success) setPlatformPath(pathResult.data);
    if (existsResult.success) setConfigExists(existsResult.data.exists);
  }, [state.platform, isWindows, windowsMode]);

  useEffect(() => {
    loadPlatformInfo();
  }, [loadPlatformInfo]);

  const handleWindowsModeChange = async (mode: WindowsDeployMode) => {
    setWindowsMode(mode);
    setState((prev) => ({ ...prev, applied: false }));
    await window.api.export.setWindowsDeployMode(mode);
  };

  const platformNames: Record<Platform, string> = {
    kiro: 'Kiro',
    'claude-code': 'Claude Code',
    'claude-desktop': 'Claude Desktop',
    codex: 'Codex',
  };

  const handleApplied = async () => {
    setState((prev) => ({ ...prev, applied: true }));

    if (!state.platform || !state.profileId) return;

    const configResult = await window.api.export.generate(
      state.platform,
      state.profileId,
      isWindows ? windowsMode : undefined,
    );

    const preview: ChangePreviewData = {
      filePath: platformPath,
      configContent: configResult.success ? configResult.data.content : '',
      isNewFile: !configExists,
      platformName: platformNames[state.platform],
    };

    setChangePreview(preview);
    onApplied({
      platform: state.platform,
      profileId: state.profileId,
      isWindows,
      windowsMode,
      changePreview: preview,
    });
  };

  const handleNext = () => {
    if (currentStep < steps.length - 1) {
      setCurrentStep(currentStep + 1);
    }
  };

  const handlePrev = () => {
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1);
    }
  };

  const isStepValid = (): boolean => {
    switch (currentStep) {
      case 0:
        return !!state.platform;
      case 1:
        return !!platformPath;
      case 2:
        return !!state.profileId;
      case 3:
        return state.applied;
      case 4:
        return true;
      default:
        return false;
    }
  };

  const renderStep = () => {
    switch (currentStep) {
      case 0:
        return (
          <StepSelectPlatform
            selected={state.platform}
            onSelect={(platform) => setState({ ...state, platform, applied: false })}
          />
        );
      case 1:
        return (
          <StepSystemDetect
            platform={state.platform!}
            isWindows={isWindows}
            windowsMode={windowsMode}
            onWindowsModeChange={handleWindowsModeChange}
            platformPath={platformPath}
            configExists={configExists}
            wslDistro={wslDistro}
            wslUser={wslUser}
          />
        );
      case 2:
        return (
          <StepSelectProfile
            selectedProfile={state.profileId}
            onSelect={(profileId) => setState({ ...state, profileId, applied: false })}
          />
        );
      case 3:
        return (
          <StepPreviewApply
            platform={state.platform!}
            profileId={state.profileId!}
            isWindows={isWindows}
            windowsMode={windowsMode}
            platformPath={platformPath}
            configExists={configExists}
            onApplied={handleApplied}
            changePreview={changePreview}
          />
        );
      case 4:
        return (
          <StepVerify
            platform={state.platform!}
            profileId={state.profileId!}
            applied={state.applied}
            isWindows={isWindows}
            windowsMode={windowsMode}
          />
        );
      default:
        return null;
    }
  };

  return (
    <Card>
      <Space style={{ marginBottom: 24 }}>
        <Button onClick={onBack}>← 返回选择</Button>
        <span style={{ fontSize: 16, fontWeight: 600 }}>🧙 向导模式</span>
      </Space>

      <Steps current={currentStep} items={steps} size="small" style={{ marginBottom: 32 }} />

      <div style={{ minHeight: 300, marginBottom: 32 }}>{renderStep()}</div>

      <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
        <Button icon={<ArrowLeftOutlined />} onClick={handlePrev} disabled={currentStep === 0}>
          上一步
        </Button>
        {currentStep < steps.length - 1 && (
          <Button
            type="primary"
            onClick={handleNext}
            disabled={!isStepValid()}
            icon={<ArrowRightOutlined />}
          >
            下一步
          </Button>
        )}
        {currentStep === steps.length - 1 && (
          <Button type="primary" onClick={onBack} icon={<CheckCircleOutlined />}>
            完成
          </Button>
        )}
      </Space>
    </Card>
  );
};

export default ExportWizard;
