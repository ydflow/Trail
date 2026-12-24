/// <reference types="vite/client" />
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import type { FilingBounds } from '@finagent/core';
import { dragBounds } from './filings';

type Point = Pick<FilingBounds, 'x' | 'y'>;
interface Props {
  bytes: Uint8Array;
  page: number;
  bounds?: FilingBounds;
  onSelect?: (bounds: FilingBounds) => void;
}

function point(event: React.PointerEvent<HTMLDivElement>) {
  const box = event.currentTarget.getBoundingClientRect();
  return { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height };
}

export function PdfPage({ bytes, page, bounds, onSelect }: Props) {
  const { t } = useTranslation();
  const canvas = useRef<HTMLCanvasElement>(null);
  const anchor = useRef<Point>();
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [rendered, setRendered] = useState<number>();
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);

  useEffect(() => {
    let task: PDFDocumentLoadingTask | undefined;
    let disposed = false;
    setFailed(false);
    setPdf(undefined);
    setRendered(undefined);
    async function load() {
      // Chromium 142 in Electron 39 needs PDF.js's Map.getOrInsertComputed shim.
      const [renderer, worker] = await Promise.all([
        import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
      ]);
      if (disposed) return;
      renderer.GlobalWorkerOptions.workerSrc = worker.default;
      const local = (path: string) => new URL('./pdfjs/' + path + '/', document.baseURI).href;
      // Never hand the viewer a file path or URL from a document. No link or
      // script layer is created. The worker takes ownership of its own copy.
      task = renderer.getDocument({
        data: new Uint8Array(bytes), enableXfa: false, useWorkerFetch: false,
        standardFontDataUrl: local('standard_fonts'), cMapUrl: local('cmaps'), cMapPacked: true,
        wasmUrl: local('wasm'), iccUrl: local('iccs'), maxImageSize: 32_000_000,
      });
      const proxy = await task.promise;
      if (!disposed) setPdf(proxy);
    }
    void load().catch(() => { if (!disposed) setFailed(true); });
    return () => {
      disposed = true;
      void task?.destroy().catch(() => {});
    };
  }, [bytes, attempt]);

  useEffect(() => {
    const output = canvas.current;
    if (!pdf || !output) return;
    setFailed(false);
    let disposed = false;
    let render: RenderTask | undefined;
    async function paint(doc: PDFDocumentProxy, target: HTMLCanvasElement) {
      const source = await doc.getPage(page);
      if (disposed) return;
      const size = source.getViewport({ scale: 1 });
      const scale = Math.min(1740 / size.width, 2400 / size.height);
      if (!(scale > 0 && Number.isFinite(scale))) throw new Error('Invalid page size');
      const viewport = source.getViewport({ scale });
      target.width = Math.ceil(viewport.width);
      target.height = Math.ceil(viewport.height);
      render = source.render({ canvas: target, viewport });
      await render.promise;
      if (!disposed) {
        source.cleanup();
        setRendered(page);
      }
    }
    void paint(pdf, output).catch(() => { if (!disposed) setFailed(true); });
    return () => {
      disposed = true;
      render?.cancel();
      output.width = output.height = 0;
      setRendered(undefined);
    };
  }, [pdf, page]);

  const ready = rendered === page && !failed;
  useLayoutEffect(() => {
    const target = canvas.current;
    const expanded = target?.closest('.tf-expanded');
    if (!target || !ready || !bounds || !expanded) return;
    const mid = target.getBoundingClientRect().top + (bounds.y + bounds.height / 2) * target.clientHeight;
    expanded.scrollTop += mid - expanded.getBoundingClientRect().top - expanded.clientHeight / 2;
  }, [ready, bounds]);
  return <div className="tf-paper" data-testid="filing-paper" data-page={page}
    data-selectable={!!onSelect && ready}
    onPointerDown={event => {
      if (!onSelect || !ready || event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      anchor.current = point(event);
    }}
    onPointerMove={event => {
      if (!onSelect || !anchor.current) return;
      const next = dragBounds(anchor.current, point(event));
      if (next) onSelect(next);
    }}
    onLostPointerCapture={() => { anchor.current = undefined; }}>
    {failed ? <p role="alert">{t('filings.renderError')}
      <button className="td-link" onClick={() => retry(n => n + 1)}>{t('filings.retry')}</button></p>
      : !ready && <p role="status">{t('filings.loading')}</p>}
    <canvas ref={canvas} data-testid="filing-canvas" data-page={page} data-ready={ready}
      hidden={!ready} aria-label={t('filings.page', { page })} />
    {ready && bounds && <span data-testid="filing-highlight" className="tf-highlight" data-page={page}
      data-x={bounds.x} data-y={bounds.y} data-width={bounds.width} data-height={bounds.height}
      style={{ left: bounds.x * 100 + '%', top: bounds.y * 100 + '%',
        width: bounds.width * 100 + '%', height: bounds.height * 100 + '%' }} />}
  </div>;
}
