import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { CalcIndex, StaticInfo } from '@finagent/core';

// All market timestamps are seconds. Render stable exchange dates even on a non-China desktop.
const dateFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' });
const timeFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit',
});

export function beijingDate(seconds?: number) {
  return seconds && Number.isFinite(seconds) ? dateFormat.format(seconds * 1000) : '—';
}

export function mainlandChangeColor(change: number) {
  if (change === 0) return 'var(--text-muted)';
  return change > 0 ? 'var(--td-up, #d65346)' : 'var(--td-down, #159277)';
}

export function TushareClose({ timestamp }: { timestamp: number }) {
  const { t } = useTranslation();
  const date = timestamp && Number.isFinite(timestamp)
    ? beijingDate(timestamp) + ' ' + timeFormat.format(timestamp * 1000)
    : '—';
  return <span data-testid="tushare-close" className="text-[11px] font-normal normal-case leading-5 tracking-normal tabular-nums text-text-muted">
    Tushare Pro · {t('security.tushare.close', { date })}
  </span>;
}

export function TushareError({ code, testId = 'tushare-error' }: { code: string; testId?: string }) {
  const { t } = useTranslation();
  // Only render a short machine code and localized copy, never a raw provider diagnostic.
  const safeCode = /^[A-Z][A-Z0-9_]{1,48}$/.test(code) ? code : '';
  return <span role="status" data-testid={testId} className="text-xs leading-5 text-text-muted">
    {t('security.tushare.' + safeCode, { defaultValue: t('security.tushare.failed') })}
    {safeCode && <code className="ml-1.5 inline-block text-[11px]">{safeCode}</code>}
  </span>;
}

export function ValuationDate({ timestamp }: { timestamp?: number }) {
  const { t } = useTranslation();
  return <p className="text-[11px] leading-5 tabular-nums text-text-muted">
    Tushare Pro · {t('security.tushare.valuationDate', { date: beijingDate(timestamp) })}
  </p>;
}

export function valuationRows(index: CalcIndex, t: TFunction) {
  const ratio = (value?: number) => value?.toFixed(2) ?? '—';
  const percent = (value?: number) => value == null ? '—' : value.toFixed(2) + '%';
  return [
    { label: t('security.tushare.pe'), value: ratio(index.pe) },
    { label: t('security.tushare.peTtm'), value: ratio(index.peTtm) },
    { label: t('security.financials.pb'), value: ratio(index.pb) },
    { label: t('security.tushare.psTtm'), value: ratio(index.psTtm) },
    { label: t('security.tushare.dpsRate'), value: percent(index.dpsRate) },
    { label: t('security.financials.turnoverRate'), value: percent(index.turnoverRate) },
    { label: t('security.financials.totalMarketValue'), value: index.totalMarketValue?.toLocaleString() ?? '—' },
    { label: t('security.tushare.circulatingMarketValue'), value: index.circulatingMarketValue?.toLocaleString() ?? '—' },
  ];
}

export function profileRows(info: StaticInfo, t: TFunction) {
  return [
    { label: t('common.name'), value: info.name },
    ...(['exchange', 'currency', 'industry', 'area', 'listDate'] as const).map(field => ({
      label: t('security.tushare.' + field), value: info[field] ?? '—',
    })),
  ];
}
