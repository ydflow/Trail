import { useEffect, useState } from 'react';
import { useAtomValue } from 'jotai';
import { useTranslation } from 'react-i18next';
import { RefreshCw } from 'lucide-react';
import type { TushareMoneyflow } from '@finagent/core';
import type { FinancialReport } from '@finagent/core/market-data';
import type { FinagentClient } from '../../client';
import { workspaceRefreshAtom } from '../../atoms';
import { Button } from '../primitives/Button';
import { TabPanel, Tabs, TabsList, TabsTrigger, tabTriggerProps } from '../ui/tabs';
import { beijingDate, TushareClose, TushareError } from './TushareData';

type Channel = NonNullable<FinagentClient['tushare']>;
const tabs = ['IS', 'BS', 'CF', 'moneyflow'] as const;
type View = typeof tabs[number];
type Statement = Exclude<View, 'moneyflow'>;
type Result = FinancialReport | TushareMoneyflow | { error: string };
const periodNotes = { IS: 'cumulative', BS: 'balance', CF: 'cashFlow' } as const;
const cell = 'border-b border-border px-3 py-2.5';
const rowHead = cell + ' sticky left-0 text-left';
const table = 'w-full whitespace-nowrap text-right text-xs tabular-nums';

export function TusharePanel({ channel, symbol }: { channel: Channel; symbol: string }) {
  const { t } = useTranslation();
  const revision = useAtomValue(workspaceRefreshAtom);
  const [view, setView] = useState<View>('IS');
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    let cancelled = false;
    setResult(null);
    async function load() {
      const status = await channel.status();
      if (cancelled) return;
      if (!status.ok) return setResult({ error: status.error.code });
      if (!status.data.configured) return setResult({ error: 'CONFIG_MISSING' });
      if (!status.data.enabled) return setResult({ error: 'TUSHARE_DISABLED' });

      const response = view === 'moneyflow'
        ? await channel.moneyflow(symbol)
        : await channel.financials(symbol, view);
      if (cancelled) return;
      if (!response.ok) return setResult({ error: response.error.code });
      setResult(response.data.symbol === symbol ? response.data : { error: 'PARSE_FAILURE' });
    }
    void load().catch(() => { if (!cancelled) setResult({ error: 'NETWORK_ERROR' }); });
    return () => { cancelled = true; };
  }, [channel, symbol, view, retry, revision]);

  return <section data-testid="tushare-panel" aria-busy={!result}
    className="min-w-0 overflow-hidden rounded-[14px] border border-border bg-surface text-foreground">
    <div className="flex flex-wrap items-center justify-between gap-x-2 border-b border-border px-2">
      <Tabs activationMode="manual" value={view} onValueChange={value => { setResult(null); setView(value as View); }} className="min-w-0">
        <TabsList aria-label="Tushare Pro" className="border-0">
          {tabs.map(tab => <TabsTrigger key={tab} value={tab} {...tabTriggerProps('tushare', tab)} className="px-2.5 py-3">
            {t('security.tushare.tabs.' + tab)}
          </TabsTrigger>)}
        </TabsList>
      </Tabs>
      <Button variant="ghost" size="sm" data-testid="tushare-refresh" disabled={!result}
        onClick={() => setRetry(value => value + 1)}>
        <RefreshCw size={13} />{t('common.refresh')}
      </Button>
    </div>
    <TabPanel idPrefix="tushare" value={view}>
      {!result ? <p role="status" className="p-4 text-xs text-text-muted">{t('common.loading')}</p>
        : 'error' in result ? <div className="p-4"><TushareError code={result.error} /></div>
        : 'grades' in result ? <MoneyflowTable data={result} />
        : view !== 'moneyflow' && <StatementTable report={result} kind={view} />}
    </TabPanel>
  </section>;
}

function StatementTable({ report, kind }: { report: FinancialReport; kind: Statement }) {
  const { t, i18n } = useTranslation();
  const amount = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 });
  const accounts = report.statements[kind]?.indicators.flatMap(indicator => indicator.accounts) ?? [];
  // Missing values vary by account. Align on the fiscal end date, never by array position.
  const dates = new Map<number, number | undefined>();
  const rows = accounts.map(account => {
    const values = new Map<number, number>();
    for (const { fpEnd, announcedAt, value } of account.values) {
      dates.set(fpEnd, announcedAt ?? dates.get(fpEnd));
      if (value !== undefined) values.set(fpEnd, value);
    }
    return { account, values };
  });
  const periods = [...dates.keys()].sort((a, b) => b - a);
  if (!periods.length) return <div className="p-4"><TushareError code="NO_DATA" /></div>;

  return <>
    <p className="px-4 py-2 text-[11px] leading-5 text-text-muted">
      Tushare Pro · {t('security.tushare.statementUnit')} · {t('security.tushare.' + periodNotes[kind])}
    </p>
    <div className="overflow-x-auto">
      <table className={table} data-testid="tushare-financial-table" aria-label={t('security.tushare.tabs.' + kind)}>
        <thead><tr>
          <th scope="col" className={rowHead}>{t('security.tushare.periodEnd')}
            <div className="text-[11px] font-normal">{t('security.tushare.disclosed')}</div>
          </th>
          {periods.map(end => <th key={end} scope="col" className={cell}>{beijingDate(end)}
            <div className="text-[11px] font-normal">{beijingDate(dates.get(end))}</div>
          </th>)}
        </tr></thead>
        <tbody>
          {rows.map(({ account, values }) => <tr key={account.field}>
            <th scope="row" className={rowHead + ' min-w-28 max-w-36 whitespace-normal'}>
              {t('security.tushare.metrics.' + account.field, { defaultValue: account.name })}
            </th>
            {periods.map(end => {
              const value = values.get(end);
              return <td key={end} className={cell}>{value == null ? '—' : amount.format(value)}</td>;
            })}
          </tr>)}
        </tbody>
      </table>
    </div>
  </>;
}

function MoneyflowTable({ data }: { data: TushareMoneyflow }) {
  const { t, i18n } = useTranslation();
  const amount = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 });
  const net = (value: number) => <span className={value > 0 ? 'text-positive' : value < 0 ? 'text-negative' : ''}>
    {value > 0 ? '+' : ''}{amount.format(value)}
  </span>;
  return <>
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
      <div className="flex flex-wrap items-baseline gap-2 text-xs text-text-muted">
        {t('security.tushare.netAmount')}
        <strong className="text-base tabular-nums text-foreground">{net(data.netAmount)}</strong>
      </div>
      <TushareClose timestamp={data.timestamp} />
    </div>
    <div className="overflow-x-auto">
      <table className={table} data-testid="tushare-moneyflow-table" aria-label={t('security.tushare.tabs.moneyflow')}>
        <thead><tr>
          <th scope="col" className={rowHead}>{t('security.tushare.size')}</th>
          <th scope="col" className={cell}>{t('security.tushare.buy')}</th>
          <th scope="col" className={cell}>{t('security.tushare.sell')}</th>
          <th scope="col" className={cell}>{t('security.tushare.net')}</th>
        </tr></thead>
        <tbody>
          {data.grades.map(({ size, buy, sell }) => <tr key={size}>
            <th scope="row" className={rowHead}>{t('security.tushare.' + size)}</th>
            <td className={cell}>{amount.format(buy)}</td>
            <td className={cell}>{amount.format(sell)}</td>
            <td className={cell}>{net(buy - sell)}</td>
          </tr>)}
        </tbody>
      </table>
    </div>
    <p className="px-4 py-2 text-[11px] leading-5 text-text-muted">{t('security.tushare.flowNote')}</p>
  </>;
}
