import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ImportSource, PortfolioImportDraft } from '@finagent/core';
import { Dialog } from '../primitives/Dialog';
import { Button } from '../primitives/Button';
import { parsePortfolioImport, confirmPortfolioImport } from '../../client/portfolioImport';
import { ImportDraftReview } from './ImportDraftReview';

/**
 * Portfolio import dialog (spec §43–49).
 *
 * Flow: pick a source (Paste | CSV file | Screenshot — coming soon) → parse in
 * the MAIN process (`import:parse`) → review the draft → confirm (`import:confirm`,
 * persists the manual portfolio). Parsing alone never persists anything
 * (spec §93); the dialog only calls the repository-backed confirm channel.
 */

type DialogStep = 'pick' | 'paste' | 'review';

export interface ImportDialogProps {
  open: boolean;
  onClose: () => void;
  /** Called after a portfolio is confirmed so the UI can refresh. */
  onImported: () => void;
}

export const ImportDialog: React.FC<ImportDialogProps> = ({ open, onClose, onImported }) => {
  const { t } = useTranslation();
  const [step, setStep] = useState<DialogStep>('pick');
  const [draft, setDraft] = useState<PortfolioImportDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const pasteRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const requestSeqRef = useRef(0);

  const switchSource = (next: 'pick' | 'paste') => {
    requestSeqRef.current += 1;
    setError(null);
    setStep(next);
  };

  const reset = () => {
    requestSeqRef.current += 1;
    setStep('pick');
    setDraft(null);
    setError(null);
    setConfirmError(null);
    setConfirming(false);
    if (pasteRef.current) pasteRef.current.value = '';
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const runParse = async (source: ImportSource, text: string, requestId: number) => {
    setError(null);
    const parsed = await parsePortfolioImport(source, text);
    if (requestId !== requestSeqRef.current) return;
    if (!parsed) {
      setError(t('portfolio.import.errorUnavailable'));
      return;
    }
    setDraft(parsed);
    setStep('review');
  };

  const handlePaste = () => {
    const requestId = ++requestSeqRef.current;
    const text = pasteRef.current?.value ?? '';
    if (text.trim() === '') {
      setError(t('portfolio.import.errorPasteEmpty'));
      return;
    }
    void runParse('paste', text, requestId);
  };

  const handleFile = (file: File) => {
    const requestId = ++requestSeqRef.current;
    const reader = new FileReader();
    reader.onload = () => {
      if (requestId !== requestSeqRef.current) return;
      const text = typeof reader.result === 'string' ? reader.result : '';
      if (text.trim() === '') {
        setError(t('portfolio.import.errorFileEmpty'));
        return;
      }
      void runParse('csv', text, requestId);
    };
    reader.onerror = () => {
      if (requestId !== requestSeqRef.current) return;
      setError(t('portfolio.import.errorFileRead'));
    };
    reader.readAsText(file);
  };

  const handleConfirm = async (name: string) => {
    if (!draft) return;
    const requestId = ++requestSeqRef.current;
    setConfirming(true);
    setConfirmError(null);
    const portfolio = await confirmPortfolioImport(draft, name);
    if (requestId !== requestSeqRef.current) return;
    setConfirming(false);
    if (!portfolio) {
      setConfirmError(t('portfolio.import.errorImportFailed'));
      return;
    }
    onImported();
    handleClose();
  };

  return (
    <Dialog open={open} onClose={handleClose} title={t('portfolio.import.title')} className="max-w-2xl">
      {step === 'pick' && (
        <div className="space-y-3">
          <p className="text-[13px] text-foreground/70">
            {t('portfolio.import.description')}
          </p>
          <div className="flex flex-col gap-2">
            <Button variant="secondary" onClick={() => switchSource('paste')}>
              {t('portfolio.import.pasteHoldings')}
            </Button>
            <Button variant="secondary" onClick={() => fileInputRef.current?.click()}>
              {t('portfolio.import.importCsv')}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) handleFile(file);
                event.target.value = '';
              }}
            />
            <Button variant="secondary" disabled title={t('portfolio.import.screenshotComingSoon')}>
              {t('portfolio.import.screenshotComingSoon')}
            </Button>
          </div>
          {error && (
            <div className="rounded-[10px] bg-[var(--mac-red)]/12 px-3 py-2 text-[12px] text-foreground/80">
              {error}
            </div>
          )}
        </div>
      )}

      {step === 'paste' && (
        <div className="space-y-3">
          <p className="text-[13px] text-foreground/70">
            {t('portfolio.import.pasteInstructions')}
          </p>
          <pre className="rounded-[10px] bg-foreground/4 px-3 py-2 text-[11px] text-foreground/60">
            {'600519.SH 100 1450\n300750.SZ, 200, 245.5\n600276.SH 45.8'}
          </pre>
          <textarea
            ref={pasteRef}
            defaultValue=""
            placeholder={t('portfolio.import.pastePlaceholder')}
            rows={6}
            className="w-full rounded-[10px] border border-[var(--mac-border)] bg-background px-3 py-2 text-[13px] text-foreground placeholder:text-foreground/38 focus:outline-none focus:ring-2 focus:ring-accent/28"
          />
          {error && (
            <div className="rounded-[10px] bg-[var(--mac-red)]/12 px-3 py-2 text-[12px] text-foreground/80">
              {error}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => switchSource('pick')}>
              {t('common.back')}
            </Button>
            <Button size="sm" onClick={handlePaste}>
              {t('portfolio.import.parse')}
            </Button>
          </div>
        </div>
      )}

      {step === 'review' && draft && (
        <ImportDraftReview
          draft={draft}
          onBack={reset}
          onCancel={handleClose}
          onConfirm={(name) => void handleConfirm(name)}
          confirming={confirming}
          confirmError={confirmError}
        />
      )}

      {step === 'review' && !draft && (
        <div className="space-y-3">
          {error && (
            <div className="rounded-[10px] bg-[var(--mac-red)]/12 px-3 py-2 text-[12px] text-foreground/80">
              {error}
            </div>
          )}
          <div className="flex justify-end">
            <Button variant="secondary" size="sm" onClick={handleClose}>
              {t('common.close')}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
};
