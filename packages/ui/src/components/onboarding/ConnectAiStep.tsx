import React from 'react';
import { useTranslation } from 'react-i18next';
import { ModelsTab } from '../settings/ModelsTab';

export const ConnectAiStep: React.FC<{ localMode: boolean }> = ({ localMode }) => {
  const { t } = useTranslation();
  return <div className="space-y-4">
    <h2 className="text-[18px] font-semibold text-foreground">{t('onboarding.connectAi.title')}</h2>
    {localMode && <p className="text-[13px] text-foreground/66">{t('onboarding.environment.aiLocal')}</p>}
    <ModelsTab compact/>
  </div>;
};
