export interface ThemeConfig {
  id: string;
  name: string;
  description: string;
  isDark: boolean;
  colors: {
    colorPrimary: string;
    colorSuccess: string;
    colorWarning: string;
    colorError: string;
    colorInfo: string;
    colorBgContainer: string;
    colorBgElevated: string;
    colorBgLayout: string;
    colorBgSpotlight: string;
    colorBorder: string;
    colorBorderSecondary: string;
    colorText: string;
    colorTextSecondary: string;
    colorTextTertiary: string;
    colorTextQuaternary: string;
    siderBg: string;
    siderBorder: string;
    headerBg: string;
    cardBg: string;
    codeBg: string;
    primaryGradient?: string;
    accentGradient?: string;
  };
  borderRadius: number;
}

export const lightTheme: ThemeConfig = {
  id: 'light',
  name: '浅色',
  description: '简洁明亮',
  isDark: false,
  colors: {
    colorPrimary: '#034cff',
    colorSuccess: '#12c905',
    colorWarning: '#ca8a04',
    colorError: '#dc2626',
    colorInfo: '#0284c7',
    colorBgContainer: '#ffffff',
    colorBgElevated: '#ffffff',
    colorBgLayout: '#f8f7f7',
    colorBgSpotlight: '#f1f0f0',
    colorBorder: 'rgba(11,6,0,0.12)',
    colorBorderSecondary: 'rgba(17,0,0,0.08)',
    colorText: '#211e1e',
    colorTextSecondary: '#656363',
    colorTextTertiary: '#8e8b8b',
    colorTextQuaternary: '#a8a5a5',
    siderBg: '#f1f0f0',
    siderBorder: 'rgba(11,6,0,0.12)',
    headerBg: '#ffffff',
    cardBg: '#ffffff',
    codeBg: '#f8f7f7',
  },
  borderRadius: 6,
};

export const darkTheme: ThemeConfig = {
  id: 'dark',
  name: '深色',
  description: '护眼暗色',
  isDark: true,
  colors: {
    colorPrimary: '#89b5ff',
    colorSuccess: '#37db2e',
    colorWarning: '#fcd53a',
    colorError: '#fc533a',
    colorInfo: '#38bdf8',
    colorBgContainer: '#1c1717',
    colorBgElevated: '#252121',
    colorBgLayout: '#131010',
    colorBgSpotlight: '#2d2828',
    colorBorder: 'rgba(247,236,236,0.15)',
    colorBorderSecondary: 'rgba(245,232,232,0.10)',
    colorText: '#f1ecec',
    colorTextSecondary: '#b7b1b1',
    colorTextTertiary: '#7f7979',
    colorTextQuaternary: '#4b4646',
    siderBg: '#1c1717',
    siderBorder: 'rgba(247,236,236,0.15)',
    headerBg: '#1c1717',
    cardBg: '#252121',
    codeBg: '#131010',
  },
  borderRadius: 6,
};

export const themes: ThemeConfig[] = [lightTheme, darkTheme];

export const defaultTheme = darkTheme;

export function getThemeById(id: string): ThemeConfig {
  return themes.find((t) => t.id === id) || defaultTheme;
}
