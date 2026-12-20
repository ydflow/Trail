import React from 'react';
import { useTranslation } from 'react-i18next';
import { ModelsTab } from '../settings/ModelsTab';

export const ConnectAiStep: React.FC = () => {
  const { t } = useTranslation();
  return <div className="space-y-4">
    <h2 className="text-[18px] font-semibold text-foreground">{t('onboarding.connectAi.title')}</h2>
    <ModelsTab compact/>
  </div>;
};
