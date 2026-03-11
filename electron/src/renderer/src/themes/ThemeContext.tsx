import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  ReactNode,
} from 'react';
import { ThemeConfig, lightTheme, darkTheme, themes } from './index';

type ThemeMode = 'light' | 'dark' | 'system';

interface ThemeContextType {
  theme: ThemeConfig;
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  themes: ThemeConfig[];
  setTheme: (themeId: string) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const THEME_STORAGE_KEY = 'mcp-mysql-theme';

function resolveTheme(mode: ThemeMode): ThemeConfig {
  if (mode === 'system') {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    return prefersDark ? darkTheme : lightTheme;
  }
  return mode === 'dark' ? darkTheme : lightTheme;
}

function applyThemeToDOM(theme: ThemeConfig) {
  const root = document.documentElement;
  const { colors } = theme;

  root.style.setProperty('--color-primary', colors.colorPrimary);
  root.style.setProperty('--color-bg-container', colors.colorBgContainer);
  root.style.setProperty('--color-bg-elevated', colors.colorBgElevated);
  root.style.setProperty('--color-bg-layout', colors.colorBgLayout);
  root.style.setProperty('--color-border', colors.colorBorder);
  root.style.setProperty('--color-text', colors.colorText);
  root.style.setProperty('--color-text-secondary', colors.colorTextSecondary);
  root.style.setProperty('--sider-bg', colors.siderBg);
  root.style.setProperty('--sider-border', colors.siderBorder);
  root.style.setProperty('--card-bg', colors.cardBg);
  root.style.setProperty('--code-bg', colors.codeBg);
  root.style.setProperty('--primary-gradient', colors.primaryGradient || colors.colorPrimary);
  root.style.setProperty('--accent-gradient', colors.accentGradient || colors.colorPrimary);

  if (theme.isDark) {
    root.classList.add('dark');
    root.classList.remove('light');
  } else {
    root.classList.add('light');
    root.classList.remove('dark');
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
    return 'system';
  });
  const [theme, setThemeState] = useState<ThemeConfig>(() =>
    resolveTheme(
      (() => {
        const saved = localStorage.getItem(THEME_STORAGE_KEY);
        if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
        return 'system';
      })(),
    ),
  );

  const setMode = useCallback((newMode: ThemeMode) => {
    setModeState(newMode);
    localStorage.setItem(THEME_STORAGE_KEY, newMode);
    const resolved = resolveTheme(newMode);
    setThemeState(resolved);
    applyThemeToDOM(resolved);
  }, []);

  const setTheme = useCallback(
    (themeId: string) => {
      if (themeId === 'light' || themeId === 'dark' || themeId === 'system') {
        setMode(themeId);
      }
    },
    [setMode],
  );

  useEffect(() => {
    applyThemeToDOM(theme);
  }, [theme]);

  useEffect(() => {
    if (mode !== 'system') return;

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => {
      const resolved = e.matches ? darkTheme : lightTheme;
      setThemeState(resolved);
      applyThemeToDOM(resolved);
    };
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [mode]);

  return (
    <ThemeContext.Provider value={{ theme, mode, setMode, themes, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
