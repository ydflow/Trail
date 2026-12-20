import React from 'react';
import { useTranslation } from 'react-i18next';

/**
 * Data-source freshness line (spec §34): "Longbridge · Updated 13:45:12".
 * Renders nothing until a timestamp is available — never fabricates one.
 */
export const DataFreshness: React.FC<{
  providerName?: string;
  /** Epoch ms. */
  updatedAtMs?: number;
  delayed?: boolean;
  className?: string;
}> = ({ providerName, updatedAtMs, delayed = false, className }) => {
  const { t, i18n } = useTranslation();
  if (!updatedAtMs || !Number.isFinite(updatedAtMs) || updatedAtMs <= 0) return null;
  const date = new Date(updatedAtMs);
  // Finite values beyond the Date range (±8.64e15 ms) produce an Invalid Date.
  if (Number.isNaN(date.getTime())) return null;
  const time = date.toLocaleTimeString(i18n.resolvedLanguage ?? i18n.language, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const source = providerName ? `${providerName} · ` : '';
  return (
    <span className={`text-[10.5px] tabular-nums text-foreground/42 ${className ?? ''}`}>
      {source}{t('common.updated')} {time}
      {delayed ? ' · ' + t('common.delayed') : ''}
    </span>
  );
};
