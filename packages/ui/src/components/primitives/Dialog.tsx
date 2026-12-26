import React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../lib/utils';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  className?: string;
}

export const Dialog: React.FC<DialogProps> = ({
  open,
  onClose,
  title,
  children,
  className,
}) => {
  const { t } = useTranslation();
  const opener = React.useRef<HTMLElement | null>(null);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(nextOpen) => !nextOpen && onClose()}>
      <DialogPrimitive.Overlay className="trail-scrim-motion fixed inset-0 z-(--z-index-modal) bg-black/32" />
      <DialogPrimitive.Content
          // A marked field owns Escape during composition, even before its value changes.
          onEscapeKeyDown={(event) => {
            const field = (event.target as Element).closest?.('[data-escape-clears]');
            if (field && (event.isComposing || field.getAttribute('data-escape-clears') === 'true')) {
              event.preventDefault();
            }
          }}
          onOpenAutoFocus={() => {
            opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          }}
          onCloseAutoFocus={(event) => {
            if (opener.current?.isConnected) {
              event.preventDefault();
              opener.current.focus({ preventScroll: true });
            }
          }}
          // Without a title Radix sets no aria-labelledby, so name the dialog directly.
          {...(title ? {} : { 'aria-label': t('common.dialog'), 'aria-describedby': undefined })}
          className={cn(
            'fixed left-1/2 top-1/2 z-(--z-index-modal) w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-[4px] border border-border bg-surface p-5 text-foreground shadow-[0_16px_40px_rgba(15,23,42,.14)]',
            'trail-surface-motion max-h-[calc(100dvh-3rem)] overflow-y-auto rounded-[var(--radius)] focus:outline-none',
            className
          )}
        >
          {title && <DialogPrimitive.Title className="mb-4 pr-8 text-[16px] font-semibold">{title}</DialogPrimitive.Title>}
          {title && <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>}
          {children}
          <DialogPrimitive.Close asChild>
            <button
              type="button"
              className="absolute right-3 top-3 inline-flex h-7 w-7 items-center justify-center rounded-[7px] text-foreground/48 transition-colors hover:bg-surface-hover hover:text-foreground"
              aria-label={t('common.closeDialog')}
            >
              <X className="h-4 w-4" />
            </button>
          </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Root>
  );
};
