import React from 'react';
import { useTranslation } from 'react-i18next';

/**
 * Data-source freshness line (spec §34): "Longbridge · Updated 13:45:12".
 * Renders nothing, or `unknownLabel`, until a timestamp is available — never fabricates one.
 */
export const DataFreshness: React.FC<{
  providerName?: string;
  /** Epoch ms. */
  updatedAtMs?: number;
  delayed?: boolean;
  label?: string;
  unknownLabel?: string;
  showDate?: boolean;
  className?: string;
}> = ({ providerName, updatedAtMs, delayed = false, label, unknownLabel, showDate = false, className }) => {
  const { t, i18n } = useTranslation();
  const date = new Date(updatedAtMs && updatedAtMs > 0 ? updatedAtMs : NaN);
  // Finite values beyond the Date range (±8.64e15 ms) produce an Invalid Date.
  const known = !Number.isNaN(date.getTime());
  if (!known && !unknownLabel) return null;
  const time = known && date.toLocaleString(i18n.resolvedLanguage ?? i18n.language, {
    ...(showDate ? { year: 'numeric', month: '2-digit', day: '2-digit' } : {}),
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const source = providerName ? `${providerName} · ` : '';
  return (
    <span className={`text-[10.5px] tabular-nums text-foreground/42 ${className ?? ''}`}>
      {source}{time ? `${label ?? t('common.updated')} ${time}` : unknownLabel}
      {delayed ? ' · ' + t('common.delayed') : ''}
    </span>
  );
};
