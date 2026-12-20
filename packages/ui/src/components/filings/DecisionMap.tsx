import React from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, FileText, Info, Sparkles } from 'lucide-react';
import type { DecisionPath } from '@finagent/core';

export function DecisionMap({ path, active, pick }: { path: DecisionPath; active: number; pick: (i: number) => void }) {
  const { t } = useTranslation();
  const selected = path.rounds[active];
  return <section className="tk-flow tx-map" data-testid="decision-map" data-method={path.method} data-stop={path.stop}>
    <h2><Sparkles size={19} className="td-gem" />{t('lookup.' + path.method)}
      <small title={path.model}>{path.cloud ? path.model : path.model ? t('lookup.local') : t('lookup.modeLabel')}</small>
    </h2>
    <nav aria-label={t('lookup.method')}>
      {path.rounds.map((row, i) => {
        const anchor = row.choices.find(c => c.reason === 'keep' || c.reason === 'keyword')?.hit;
        const source = row.source && path.rounds[i - 1]?.choices.find(c => c.hit.ref.segmentId === row.source?.segmentId &&
          c.hit.ref.documentId === row.source?.documentId)?.hit;
        return <React.Fragment key={i}>
          {i > 0 && <span title={row.bridge}>
            {row.bridge}<ArrowRight size={16} />
            {source && <small>{t('lookup.from', { page: source.page })}</small>}
          </span>}
          <button type="button" data-testid="decision-round" aria-pressed={active === i} onClick={() => pick(i)}>
            <FileText size={18} />
            <small>{i ? t('lookup.round', { count: i + 1 }) : t('lookup.firstBM')}</small>
            <strong>{anchor ? (anchor.period ?? anchor.published) : t('lookup.failure')}</strong>
            <small>{anchor && 'p.' + anchor.page + ' · '}{row.elapsedMs} ms</small>
          </button>
        </React.Fragment>;
      })}
    </nav>
    <p><Info size={14} />{t('lookup.' + path.stop)}{path.rounds.length > 1 && ' · ' + t('lookup.leadWords')}</p>
    {selected && <details key={active}>
      <summary>{t('lookup.why')} · {t('lookup.round', { count: active + 1 })}</summary>
      <p>{selected.query}</p>
      <p>{t('lookup.terms')} · {selected.terms.join(' / ') || t('lookup.none')}　
        {t('lookup.expand')} · {selected.expanded.join(' / ') || t('lookup.none')}</p>
      {selected.choices.map(({ hit, reason, score }) => <p key={hit.ref.documentId + hit.ref.segmentId}>
        <b>{t('lookup.' + reason)}</b> · {hit.period ?? hit.published} · p.{hit.page}
        {score != null && ' · ' + t('lookup.score') + ' ' + score.toFixed(5)} · {hit.excerpt}
      </p>)}
      <p>{t('lookup.applied')}</p>
    </details>}
  </section>;
}
