import React from 'react';
import { useTranslation } from 'react-i18next';
import type { SkillReadiness } from '@finagent/core';
import { readinessVisual } from '../../atoms/skillReadinessAtoms';

interface SkillReadinessBadgeProps {
  /** Readiness entry for the skill; undefined renders the graceful gray state. */
  readiness?: SkillReadiness;
}

/**
 * Compact per-skill readiness indicator: colored status glyph (ready ●,
 * partial ◐, unavailable ○), a capability summary ("6/6 capabilities"), and
 * chips for each missing (required-but-unregistered) capability.
 */
export const SkillReadinessBadge: React.FC<SkillReadinessBadgeProps> = ({ readiness }) => {
  const { t } = useTranslation();
  const visual = readinessVisual(readiness?.status);

  const summary = readiness && [
    t('settings.skills.availableCount', { n: readiness.availableRequired, total: readiness.required.length }),
    readiness.optional.length ? t('settings.skills.optionalCount', { n: readiness.availableOptional, total: readiness.optional.length }) : '',
  ].filter(Boolean).join(' · ');

  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-[11px] [overflow-wrap:anywhere]" title={visual.label}>
      <span aria-hidden="true" style={{ color: visual.color }}>
        {visual.icon}
      </span>
      <span className="text-foreground/56">{summary || t('settings.skills.unavailable')}</span>
      {readiness && readiness.missing.length > 0 && (
        <span className="flex min-w-0 flex-wrap gap-1">
          {readiness.missing.map((capability) => (
            <span
              key={capability}
              className="rounded-[5px] border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] text-amber-600"
            >
              {capability}
            </span>
          ))}
        </span>
      )}
    </span>
  );
};
