import type { ReactNode } from 'react';
import { useAtomValue } from 'jotai';
import { useTranslation } from 'react-i18next';
import { isMainlandStockSymbol } from '@finagent/core';
import { activeSymbolAtom } from '../../atoms';
import { useFinagentClient } from '../../client';
import { TusharePanel } from './TusharePanel';
import { profileRows, valuationRows, ValuationDate, TushareError } from './TushareData';
import { useSecurityFundamentals } from './useSecurityFundamentals';

const DASH = '—';
const percent = (value?: number) => value == null ? DASH : value.toFixed(2) + '%';

function Metrics({ title, note, rows, error }: {
  title: string;
  note?: ReactNode;
  rows: { label: string; value: string }[];
  error?: string | null;
}) {
  return <section className="min-w-0 rounded-[14px] border border-border bg-surface p-4 shadow-sm">
    <h3 className="mb-2 text-xs font-semibold text-foreground">{title}</h3>
    {note}
    {error ? <TushareError code={error} testId="tushare-metric-error" /> :
      <table className="w-full"><tbody>
        {rows.map(({ label, value }) => <tr key={label} className="border-b border-border last:border-b-0">
          <td className="py-2 pr-3 text-xs text-text-muted">{label}</td>
          <td className="break-words py-2 text-right text-[13px] font-medium tabular-nums text-foreground">{value}</td>
        </tr>)}
      </tbody></table>}
  </section>;
}

export function FinancialsView() {
  const { t } = useTranslation();
  const client = useFinagentClient();
  const symbol = useAtomValue(activeSymbolAtom);
  const { calcIndex, staticInfo, valuationError, profileError } = useSecurityFundamentals(symbol);
  if (!symbol) return null;
  const channel = isMainlandStockSymbol(symbol) ? client.tushare : undefined;
  const valuation = calcIndex?.source === 'tushare' ? valuationRows(calcIndex, t) : [
    { label: t('security.financials.pe'), value: calcIndex?.pe?.toFixed(2) ?? DASH },
    { label: t('security.financials.pb'), value: calcIndex?.pb?.toFixed(2) ?? DASH },
    { label: t('security.financials.dpsRate'), value: percent(calcIndex?.dpsRate) },
    { label: t('security.financials.turnoverRate'), value: percent(calcIndex?.turnoverRate) },
    { label: t('security.financials.totalMarketValue'), value: calcIndex?.totalMarketValue?.toLocaleString() ?? DASH },
  ];
  const profile = staticInfo?.source === 'tushare' ? profileRows(staticInfo, t) : [
    { label: t('security.financials.eps'), value: staticInfo?.eps?.toFixed(2) ?? DASH },
    { label: t('security.financials.epsTtm'), value: staticInfo?.epsTtm?.toFixed(2) ?? DASH },
    { label: t('security.financials.dps'), value: staticInfo?.dividend?.toFixed(4) ?? DASH },
    { label: t('security.financials.bps'), value: staticInfo?.bps?.toFixed(2) ?? DASH },
    { label: t('security.financials.totalShares'), value: staticInfo?.totalShares?.toLocaleString() ?? DASH },
    { label: t('security.financials.circulatingShares'), value: staticInfo?.circulatingShares?.toLocaleString() ?? DASH },
  ];

  return <div className="space-y-3 p-4">
    {channel ? <TusharePanel key={symbol} channel={channel} symbol={symbol} /> :
      <div className="rounded-[12px] border border-[var(--mac-blue)]/15 bg-[var(--mac-blue-soft)] px-4 py-3 text-[12px] leading-5 text-foreground/70">
        {t('security.financials.banner')}
      </div>}
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,280px),1fr))] items-start gap-3">
      <Metrics title={t('security.financials.valuationMetrics')} rows={valuation} error={channel && valuationError}
        note={calcIndex?.source === 'tushare' ? <ValuationDate timestamp={calcIndex.timestamp} />
          : channel && valuationError && <p className="mb-1 text-xs">{t('security.tushare.valuationMissing')}</p>} />
      <Metrics title={t('security.financials.staticInfo')} rows={profile} error={channel && profileError} />
    </div>
  </div>;
}
