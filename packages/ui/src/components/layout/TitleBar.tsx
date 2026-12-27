import React, { useState } from 'react';
import { useAtom } from 'jotai';
import { desktopEnabledAtom } from '../../atoms';
import { Info } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Dialog } from '../primitives/Dialog';
import { AboutView } from '../about/AboutView';
import { reserveTurnHeights } from './conversationLayout';

const trailLogoUrl = new URL('../../assets/trail-logo.png', import.meta.url).href;

// Keep the background chat out of modal style updates through the exit transition.
function AboutContent({ opener }: { opener: React.RefObject<HTMLButtonElement> }) {
  React.useLayoutEffect(() => {
    const body = opener.current?.closest('.mac-app-window')?.querySelector<HTMLElement>('.trail-agent-body');
    if (!body || body.clientHeight === 0 || body.scrollHeight <= body.clientHeight) return;
    const { release } = reserveTurnHeights(body);
    // Window resizing can rewrap the chat, invalidating the measured heights.
    window.addEventListener('resize', release, { once: true });
    return () => {
      window.removeEventListener('resize', release);
      requestAnimationFrame(release);
    };
  }, [opener]);
  return <AboutView />;
}

export const TitleBar: React.FC = () => {
  const { t } = useTranslation();
  const [desktop, setDesktop] = useAtom(desktopEnabledAtom);
  const [aboutOpen, setAboutOpen] = useState(false);
  const opener = React.useRef<HTMLButtonElement>(null);

  if (desktop && !/Mac/.test(navigator.platform)) return null;
  return (
    <header className="mac-titlebar z-titlebar flex items-center justify-between">
      {/* BrowserWindow owns the native macOS traffic lights. Reserve their area
          instead of drawing a second set inside the renderer. */}
      <div className="w-44 shrink-0 pl-20">
        {!desktop && <button type="button" data-testid="enable-trail-desktop" className="trail-opt-in"
          onClick={() => setDesktop(true)}>{t('navigation.tryDesktop')}</button>}
      </div>

      <div
        data-tauri-drag-region
        className="flex flex-1 items-center justify-center self-stretch"
      >
        <div className="flex items-center gap-2">
          <img
            src={trailLogoUrl}
            alt=""
            className="h-[18px] w-[18px] rounded-[5px] shadow-sm"
            draggable={false}
          />
          <span className="text-[13px] font-semibold text-foreground/78">Trail · 研迹</span>
        </div>
      </div>

      <div className="flex h-full w-44 items-center justify-end pr-3">
        <button
          type="button"
          onClick={() => setAboutOpen(true)}
          ref={opener}
          aria-label={t('navigation.aboutAria')}
          className="flex h-5 w-5 items-center justify-center rounded text-foreground/50 transition-smooth hover:bg-black/5 hover:text-foreground"
        >
          <Info className="h-3.5 w-3.5" strokeWidth={1.7} />
        </button>
      </div>

      <Dialog open={aboutOpen} onClose={() => setAboutOpen(false)} title={t('navigation.aboutTitle')}>
        <AboutContent opener={opener} />
      </Dialog>
    </header>
  );
};
