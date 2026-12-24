import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../ThemeProvider';

export function DesktopThemeToggle({ testId = 'workspace-theme-toggle' }: { testId?: string }) {
  const { t } = useTranslation();
  const { setMode } = useTheme();
  return <button type="button" className="td-icon" data-testid={testId} aria-label={t('navigation.toggleTheme')}
    title={t('navigation.toggleTheme')} onClick={() => setMode(document.documentElement.classList.contains('dark') ? 'light' : 'dark')}>
    <Moon className="trail-theme-moon" size={16} /><Sun className="trail-theme-sun" size={16} />
  </button>;
}
