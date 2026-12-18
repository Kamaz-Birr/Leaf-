import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { ExtractedPage, LoadedPdfDocument, RawTextItem } from '../types/pdf';
import { buildPageSentences, countWords } from './textSegmentation';

let workerInitialized = false;

export function ensurePdfWorker(): void {
  if (!workerInitialized) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    workerInitialized = true;
  }
}

export interface PdfLoadResult {
  document: LoadedPdfDocument;
  proxy: PDFDocumentProxy;
}

export async function loadPdfFromBytes(
  data: Uint8Array,
  meta: { id: string; title: string; fileName: string; fileSizeBytes: number }
): Promise<PdfLoadResult> {
  ensurePdfWorker();

  // Pass a copy of the buffer because pdf.js transfers the ArrayBuffer to its worker
  const copy = new Uint8Array(data.length);
  copy.set(data);

  const loadingTask = pdfjsLib.getDocument({ data: copy });
  const proxy = await loadingTask.promise;

  const numPages = proxy.numPages;
  const pages: ExtractedPage[] = [];
  let runningGlobalSentenceIndex = 0;
  let totalWords = 0;

  // Attempt to read PDF metadata title if caller didn't pass an explicit sample title
  let resolvedTitle = meta.title;
  try {
    const metadata = await proxy.getMetadata();
    const infoTitle = (metadata?.info as Record<string, unknown> | undefined)?.Title;
    if (typeof infoTitle === 'string' && infoTitle.trim().length > 0 && meta.title === meta.fileName.replace(/\.pdf$/i, '')) {
      resolvedTitle = infoTitle.trim();
    }
  } catch {
    // Metadata optional
  }

  for (let pageNum = 1; pageNum <= numPages; pageNum++) {
    const page = await proxy.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();

    const rawItems: RawTextItem[] = [];
    for (const item of textContent.items) {
      if (!('str' in item)) continue;
      const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
      const fontHeight = Math.hypot(tx[2], tx[3]) || item.height || 12;
      const x = tx[4];
      const yTop = tx[5] - fontHeight * 0.85;
      const width = Math.max(0, item.width);
      const height = fontHeight * 1.18;

      rawItems.push({
        str: item.str,
        nx: x / viewport.width,
        ny: yTop / viewport.height,
        nw: width / viewport.width,
        nh: height / viewport.height,
        hasEOL: item.hasEOL,
      });
    }

    const { fullText, sentences } = buildPageSentences(
      rawItems,
      pageNum,
      runningGlobalSentenceIndex
    );

    runningGlobalSentenceIndex += sentences.length;
    totalWords += countWords(fullText);

    pages.push({
      pageNumber: pageNum,
      width: viewport.width,
      height: viewport.height,
      fullText,
      sentences,
    });
  }

  return {
    proxy,
    document: {
      id: meta.id,
      title: resolvedTitle,
      fileName: meta.fileName,
      fileSizeBytes: meta.fileSizeBytes,
      numPages,
      pages,
      totalSentences: runningGlobalSentenceIndex,
      totalWords,
    },
  };
}

export async function renderPdfPageToCanvas(
  proxy: PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  scale: number,
  abortSignal?: { cancelled: boolean }
): Promise<{ width: number; height: number }> {
  const page = await proxy.getPage(pageNumber);
  if (abortSignal?.cancelled) {
    return { width: 0, height: 0 };
  }

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssViewport = page.getViewport({ scale });
  const renderViewport = page.getViewport({ scale: scale * dpr });

  canvas.width = Math.floor(renderViewport.width);
  canvas.height = Math.floor(renderViewport.height);
  canvas.style.width = `${Math.floor(cssViewport.width)}px`;
  canvas.style.height = `${Math.floor(cssViewport.height)}px`;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { width: cssViewport.width, height: cssViewport.height };
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const renderTask = page.render({
    canvasContext: ctx,
    viewport: renderViewport,
    canvas,
  });

  try {
    await renderTask.promise;
  } catch (err) {
    if (abortSignal?.cancelled) {
      return { width: cssViewport.width, height: cssViewport.height };
    }
    throw err;
  }

  return {
    width: Math.floor(cssViewport.width),
    height: Math.floor(cssViewport.height),
  };
}
