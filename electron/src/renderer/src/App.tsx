import React, { Suspense, lazy, useEffect, useState } from 'react';
import { ConfigProvider, Layout, Menu, Spin, theme as antTheme } from 'antd';
import {
  DatabaseOutlined,
  ApiOutlined,
  SettingOutlined,
  SafetyOutlined,
  FileSearchOutlined,
} from '@ant-design/icons';
import { HashRouter, Routes, Route, useNavigate, useLocation } from 'react-router-dom';
import zhCN from 'antd/locale/zh_CN';
import { ThemeProvider, useTheme } from './themes/ThemeContext';
import SetupWizard from './components/SetupWizard';
import UpdateIndicator from './components/UpdateIndicator';

// Lazy load pages for faster initial render
const DataManagementPage = lazy(() => import('./pages/DataManagement'));
const McpConfigPage = lazy(() => import('./pages/McpConfig'));
const SettingsPage = lazy(() => import('./pages/Settings'));
const MaskingRulesPage = lazy(() => import('./pages/MaskingRules'));
const OpenObservePage = lazy(() => import('./pages/OpenObserve'));

const { Sider, Content } = Layout;

const menuItems = [
  { key: '/data', icon: <DatabaseOutlined />, label: '数据管理' },
  { key: '/mcp', icon: <ApiOutlined />, label: '配置 MCP' },
  { key: '/masking', icon: <SafetyOutlined />, label: '数据脱敏' },
  { key: '/openobserve', icon: <FileSearchOutlined />, label: '日志查询' },
  { type: 'divider' as const },
  { key: '/settings', icon: <SettingOutlined />, label: '设置' },
];

// Page loading fallback
function PageLoader() {
  const { theme } = useTheme();
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        height: '100%',
        background: theme.colors.colorBgLayout,
      }}
    >
      <Spin size="large" />
    </div>
  );
}

function AppLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { theme } = useTheme();
  const { colors } = theme;
  const [showWizard, setShowWizard] = useState(false);

  useEffect(() => {
    // Check if setup wizard has been completed
    const checkSetupWizard = async () => {
      try {
        const result = await window.api.settings.isSetupWizardCompleted();
        if (result.success && !result.data) {
          setShowWizard(true);
        }
      } catch (error) {
        console.error('Failed to check setup wizard status:', error);
      }
    };

    checkSetupWizard();
  }, []);

  const handleWizardClose = async () => {
    try {
      await window.api.settings.markSetupWizardCompleted();
    } catch (error) {
      console.error('Failed to mark setup wizard as completed:', error);
    }
    // Close regardless of whether persistence succeeded — user intent is clear
    setShowWizard(false);
  };

  return (
    <>
      <Layout style={{ height: '100vh', background: colors.colorBgLayout }}>
        <Sider
          width={220}
          style={{
            background: colors.siderBg,
            borderRight: `1px solid ${colors.siderBorder}`,
          }}
        >
          <div
            style={{
              height: 60,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderBottom: `1px solid ${colors.siderBorder}`,
              padding: '0 16px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <img src="./icon.svg" alt="" style={{ width: 28, height: 28, borderRadius: 6 }} />
              <h1 className="app-logo" style={{ fontSize: 14, margin: 0 }}>
                DBridge
              </h1>
            </div>
            <UpdateIndicator />
          </div>
          <Menu
            mode="inline"
            selectedKeys={[location.pathname || '/connections']}
            items={menuItems}
            onClick={({ key }) => navigate(key)}
            style={{
              background: 'transparent',
              borderRight: 0,
              padding: '8px 0',
            }}
          />
        </Sider>
        <Layout style={{ background: colors.colorBgLayout }}>
          <Content
            style={{
              padding: 24,
              overflow: 'auto',
            }}
            className="animate-fade-in"
          >
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="/" element={<DataManagementPage />} />
                <Route path="/data" element={<DataManagementPage />} />
                <Route path="/mcp" element={<McpConfigPage />} />
                <Route path="/masking" element={<MaskingRulesPage />} />
                <Route path="/openobserve" element={<OpenObservePage />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Routes>
            </Suspense>
          </Content>
        </Layout>
      </Layout>
      <SetupWizard visible={showWizard} onClose={handleWizardClose} />
    </>
  );
}

function ThemedApp() {
  const { theme } = useTheme();
  const { colors, borderRadius, isDark } = theme;

  return (
    <ConfigProvider
      locale={zhCN}
      theme={{
        algorithm: isDark ? antTheme.darkAlgorithm : antTheme.defaultAlgorithm,
        token: {
          colorPrimary: colors.colorPrimary,
          colorSuccess: colors.colorSuccess,
          colorWarning: colors.colorWarning,
          colorError: colors.colorError,
          colorInfo: colors.colorInfo,
          colorBgContainer: colors.colorBgContainer,
          colorBgElevated: colors.colorBgElevated,
          colorBgLayout: colors.colorBgLayout,
          colorBgSpotlight: colors.colorBgSpotlight,
          colorBorder: colors.colorBorder,
          colorBorderSecondary: colors.colorBorderSecondary,
          colorText: colors.colorText,
          colorTextSecondary: colors.colorTextSecondary,
          colorTextTertiary: colors.colorTextTertiary,
          colorTextQuaternary: colors.colorTextQuaternary,
          borderRadius: borderRadius,
        },
        components: {
          Layout: {
            siderBg: colors.siderBg,
            bodyBg: colors.colorBgLayout,
          },
          Menu: {
            itemBg: 'transparent',
            itemSelectedBg: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)',
            itemHoverBg: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.02)',
            itemSelectedColor: colors.colorPrimary,
            itemColor: colors.colorTextSecondary,
            itemHoverColor: colors.colorText,
          },
          Card: {
            colorBgContainer: colors.cardBg,
            colorBorderSecondary: colors.colorBorder,
          },
          Table: {
            colorBgContainer: colors.cardBg,
            headerBg: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.02)',
            rowHoverBg: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.02)',
          },
          Modal: {
            contentBg: colors.colorBgElevated,
            headerBg: colors.colorBgElevated,
          },
          Input: {
            colorBgContainer: isDark ? 'rgba(255,255,255,0.04)' : '#ffffff',
            activeBorderColor: colors.colorPrimary,
            hoverBorderColor: colors.colorPrimary,
          },
          Select: {
            colorBgContainer: isDark ? 'rgba(255,255,255,0.04)' : '#ffffff',
            optionSelectedBg: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)',
          },
          Button: {
            primaryShadow: 'none',
            defaultShadow: 'none',
          },
          Tabs: {
            itemSelectedColor: colors.colorPrimary,
            itemHoverColor: colors.colorPrimary,
            inkBarColor: colors.colorPrimary,
          },
        },
      }}
    >
      <HashRouter>
        <AppLayout />
      </HashRouter>
    </ConfigProvider>
  );
}

function App() {
  return (
    <ThemeProvider>
      <ThemedApp />
    </ThemeProvider>
  );
}

export default App;
