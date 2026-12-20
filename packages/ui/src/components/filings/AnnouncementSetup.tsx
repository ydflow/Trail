import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useOpenSettings } from '../layout/desktop/DeskMode';
import { BellRing } from 'lucide-react';
import type { AnnouncementCommand, AnnouncementStatus } from '@finagent/core';

const today = () => new Intl.DateTimeFormat('sv-SE', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Shanghai',
}).format(new Date());

export function Connections({ status }: { status: AnnouncementStatus }) {
  const { t } = useTranslation();
  const settings = useOpenSettings();
  return <div className="ta-connections">
    <span data-testid="announcement-connection" data-state={status.connections.tushare} data-source="tushare">
      {t('announcements.tushare')} <b>{t('announcements.connection.' + status.connections.tushare)}</b>
    </span>
    {status.connections.tushare !== 'ready' && <button className="td-link" data-testid="announcement-connect"
      onClick={() => settings('connections')}>{t('workspaceStart.connect')}</button>}
  </div>;
}

export function AnnouncementSetup({ status, busy, send, cancel }: {
  status: AnnouncementStatus;
  busy: boolean;
  send: (command: AnnouncementCommand) => Promise<void>;
  cancel: () => void;
}) {
  const { t } = useTranslation();
  const [from, setFrom] = useState(() => status.from ?? today());
  const [through, setThrough] = useState(status.through ?? '');
  const [consent, setConsent] = useState(false);
  const [allowHostedPdf, allowPdf] = useState(false);
  const resetScope = () => { setConsent(false); allowPdf(false); };
  const max = today();
  const range = !!from && from <= max && (!through || (through >= from && through <= max));
  const valid = range && status.connections.tushare === 'ready' && !busy;
  return <form className="ta-setup" onSubmit={event => {
    event.preventDefault();
    if (!valid || !consent) return;
    resetScope();
    void send({ action: 'enable', symbol: status.symbol, source: 'tushare', from,
      ...(through && { through }), consent: true, allowHostedPdf });
  }}>
    <div className="ta-fields">
      <label>{t('announcements.source')}
        <input data-testid="announcement-source" data-source="tushare" value={t('announcements.tushare')} readOnly />
      </label>
      <label>{t('announcements.from')}
        <input type="date" data-testid="announcement-from" value={from} max={max} disabled={busy} required
          onChange={e => { resetScope(); setFrom(e.target.value); }} />
      </label>
      <label>{t('announcements.through')}
        <input type="date" data-testid="announcement-through" value={through} min={from} max={max} disabled={busy}
          onChange={e => { resetScope(); setThrough(e.target.value); }} />
      </label>
    </div>
    <p className={range ? '' : 'ta-error'}>{t(range ? 'announcements.range' : 'announcements.invalidRange')}</p>
    <p className="ta-provider" data-ready={status.connections.tushare === 'ready'}>{t('announcements.provider')}</p>
    <p>{t('announcements.transfer')}</p>
    <p>{t('announcements.cadence')} {t('announcements.retention')}</p>
    <label className="ta-consent">
      <input data-testid="announcement-hosted-pdf" type="checkbox" disabled={!valid} checked={allowHostedPdf}
        onChange={event => { setConsent(false); allowPdf(event.target.checked); }} />
      {t('announcements.download')}
    </label>
    <label className="ta-consent">
      <input data-testid="announcement-consent" type="checkbox" disabled={!valid} checked={consent}
        onChange={event => setConsent(event.target.checked)} />
      {t('announcements.consent', { symbol: status.symbol })}
    </label>
    <div className="td-actions">
      <button className="td-outline" type="button" disabled={busy} onClick={cancel}>{t('common.cancel')}</button>
      <button type="submit" className="td-primary" data-testid="announcement-enable" disabled={!valid || !consent}>
        <BellRing size={16} />{t('announcements.enable')}
      </button>
    </div>
  </form>;
}
