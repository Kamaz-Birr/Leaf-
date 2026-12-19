import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type DjVuDocument from 'djvujs-dist/library/src/DjVuDocument.js';
import { AudioDock } from './components/AudioDock';
import { DjVuPageCanvas } from './components/DjVuPageCanvas';
import { PdfPageCanvas } from './components/PdfPageCanvas';
import { ReaderSidebar } from './components/ReaderSidebar';
import { ShortcutsModal } from './components/ShortcutsModal';
import { TopBar } from './components/TopBar';
import { TranscriptView } from './components/TranscriptView';
import { WelcomeScreen } from './components/WelcomeScreen';
import { WorkspaceToolbar } from './components/WorkspaceToolbar';
import { useSpeechReader } from './hooks/useSpeechReader';
import type {
  LoadedPdfDocument,
  ReaderViewMode,
  SearchMatch,
  SentenceSegment,
} from './types/pdf';
import { loadAnyDocumentFile } from './utils/documentLoader';
import {
  formatDisplayLabel,
  isFixedLayoutFormat,
  SUPPORTED_FILE_ACCEPT,
} from './utils/ebookHtml';
import { loadPdfFromBytes } from './utils/pdfEngine';
import {
  buildSamplePdfBytes,
  SAMPLE_DOCUMENTS,
  type SampleDocumentSpec,
} from './utils/samplePdf';

export default function App() {
  const [pdfDoc, setPdfDoc] = useState<LoadedPdfDocument | null>(null);
  const [pdfProxy, setPdfProxy] = useState<PDFDocumentProxy | null>(null);
  const [djvuDoc, setDjvuDoc] = useState<DjVuDocument | null>(null);
  const [currentPageNumber, setCurrentPageNumber] = useState<number>(1);
  const [viewMode, setViewMode] = useState<ReaderViewMode>('pdf');
  const [scale, setScale] = useState<number>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      return Number(Math.max(0.5, Math.min(1.0, (window.innerWidth - 32) / 612)).toFixed(2));
    }
    return 1.15;
  });
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [autoScroll, setAutoScroll] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const proxyRef = useRef<PDFDocumentProxy | null>(null);

  const allSentences = useMemo<SentenceSegment[]>(() => {
    if (!pdfDoc) return [];
    return pdfDoc.pages.flatMap((page) => page.sentences);
  }, [pdfDoc]);

  const supportsPageView = isFixedLayoutFormat(pdfDoc?.format);
  const unitLabel = supportsPageView ? 'Page' : 'Chapter';
  const formatLabel = pdfDoc ? formatDisplayLabel(pdfDoc.format) : undefined;

  const handleSentenceChange = useCallback((sentence: SentenceSegment) => {
    setCurrentPageNumber(sentence.pageNumber);
  }, []);

  const speech = useSpeechReader({
    sentences: allSentences,
    onSentenceChange: handleSentenceChange,
  });

  const activeSentence = allSentences[speech.activeIndex] ?? null;
  const activePage =
    pdfDoc?.pages.find((p) => p.pageNumber === currentPageNumber) ??
    pdfDoc?.pages[0] ??
    null;

  const closeCurrentProxy = useCallback(() => {
    if (proxyRef.current) {
      try {
        void proxyRef.current.cleanup();
      } catch {
        // Ignore cleanup errors
      }
      proxyRef.current = null;
    }
  }, []);

  const openPdfBytes = useCallback(
    async (
      bytes: Uint8Array,
      meta: { id: string; title: string; fileName: string; fileSizeBytes: number }
    ) => {
      setIsLoading(true);
      setErrorMessage(null);
      speech.stop();

      try {
        closeCurrentProxy();
        setDjvuDoc(null);
        const result = await loadPdfFromBytes(bytes, meta);
        proxyRef.current = result.proxy;
        setPdfDoc({ ...result.document, format: 'pdf' });
        setPdfProxy(result.proxy);
        setCurrentPageNumber(1);
        setViewMode('pdf');
      } catch {
        setErrorMessage(
          'Could not read this file as a valid PDF document. Please try another file.'
        );
      } finally {
        setIsLoading(false);
      }
    },
    [closeCurrentProxy, speech]
  );

  const handleSelectFile = useCallback(
    async (file: File) => {
      setIsLoading(true);
      setErrorMessage(null);
      speech.stop();

      try {
        closeCurrentProxy();
        setPdfProxy(null);
        setDjvuDoc(null);

        const loaded = await loadAnyDocumentFile(file);
        if (loaded.pdfProxy) {
          proxyRef.current = loaded.pdfProxy;
          setPdfProxy(loaded.pdfProxy);
        }
        if (loaded.djvuDoc) {
          setDjvuDoc(loaded.djvuDoc);
        }
        setPdfDoc(loaded.document);
        setCurrentPageNumber(1);
        setViewMode(isFixedLayoutFormat(loaded.format) ? 'pdf' : 'transcript');
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Could not open this document. Please check that it is a valid, DRM-free file.';
        setErrorMessage(message);
      } finally {
        setIsLoading(false);
      }
    },
    [closeCurrentProxy, speech]
  );

  const handleSelectSample = useCallback(
    async (spec: SampleDocumentSpec) => {
      const bytes = buildSamplePdfBytes(spec);
      await openPdfBytes(bytes, {
        id: spec.id,
        title: spec.title,
        fileName: spec.fileName,
        fileSizeBytes: bytes.byteLength,
      });
    },
    [openPdfBytes]
  );

  // Support ?autostart=1 for immediate workspace access
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' && !pdfDoc && !isLoading) {
      handleSelectSample(SAMPLE_DOCUMENTS[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    if (!pdfDoc) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target?.isContentEditable
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        speech.togglePlayPause();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        speech.nextSentence();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        speech.prevSentence();
      } else if (e.key === 'PageDown') {
        e.preventDefault();
        setCurrentPageNumber((p) => Math.min(pdfDoc.numPages, p + 1));
      } else if (e.key === 'PageUp') {
        e.preventDefault();
        setCurrentPageNumber((p) => Math.max(1, p - 1));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pdfDoc, speech]);

  // Keep mobile layout responsive when viewport resizes across breakpoints
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 768) {
        setSidebarOpen(false);
        const fitScale = Number(
          Math.max(0.5, Math.min(1.0, (window.innerWidth - 32) / 612)).toFixed(2)
        );
        setScale(fitScale);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Clean up PDF proxy on unmount
  useEffect(() => {
    return () => {
      closeCurrentProxy();
    };
  }, [closeCurrentProxy]);

  const handleGoLibrary = useCallback(() => {
    speech.stop();
    closeCurrentProxy();
    setPdfDoc(null);
    setPdfProxy(null);
    setDjvuDoc(null);
    setErrorMessage(null);
  }, [closeCurrentProxy, speech]);

  const handleReadPage = useCallback(
    (pageNumber: number) => {
      if (!pdfDoc) return;
      const page = pdfDoc.pages.find((p) => p.pageNumber === pageNumber);
      const firstSentence = page?.sentences[0];
      setCurrentPageNumber(pageNumber);
      if (firstSentence) {
        speech.playFrom(firstSentence.globalIndex);
      }
    },
    [pdfDoc, speech]
  );

  const handleSelectSearchMatch = useCallback(
    (match: SearchMatch) => {
      setCurrentPageNumber(match.pageNumber);
      speech.selectSentence(match.globalSentenceIndex);
    },
    [speech]
  );

  return (
    <div className="h-screen w-full flex flex-col bg-[#F7F7F8] text-[#111827] overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        accept={SUPPORTED_FILE_ACCEPT}
        className="hidden"
        aria-label="Upload document file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleSelectFile(file);
          e.currentTarget.value = '';
        }}
      />

      <TopBar
        hasDocument={Boolean(pdfDoc)}
        supportsPageView={supportsPageView}
        viewMode={viewMode}
        onSelectViewMode={(mode) => {
          if (mode === 'pdf' && !supportsPageView) return;
          setViewMode(mode);
        }}
        onGoLibrary={handleGoLibrary}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onTriggerUpload={() => fileInputRef.current?.click()}
      />

      {!pdfDoc || !activePage ? (
        <WelcomeScreen
          isLoading={isLoading}
          errorMessage={errorMessage}
          onDismissError={() => setErrorMessage(null)}
          onSelectFile={handleSelectFile}
          onSelectSample={handleSelectSample}
        />
      ) : (
        <div className="flex-1 flex flex-col min-h-0">
          <WorkspaceToolbar
            title={pdfDoc.title}
            currentPage={currentPageNumber}
            numPages={pdfDoc.numPages}
            scale={scale}
            viewMode={viewMode}
            supportsPageView={supportsPageView}
            formatLabel={formatLabel}
            sidebarOpen={sidebarOpen}
            onToggleSidebar={() => setSidebarOpen((open) => !open)}
            onPrevPage={() =>
              setCurrentPageNumber((p) => Math.max(1, p - 1))
            }
            onNextPage={() =>
              setCurrentPageNumber((p) => Math.min(pdfDoc.numPages, p + 1))
            }
            onZoomOut={() =>
              setScale((s) => Math.max(0.6, Number((s - 0.15).toFixed(2))))
            }
            onZoomIn={() =>
              setScale((s) => Math.min(2.0, Number((s + 0.15).toFixed(2))))
            }
            onResetZoom={() => setScale(1.0)}
            onChangeViewMode={setViewMode}
            onReadCurrentPage={() => handleReadPage(currentPageNumber)}
          />

          <div className="flex-1 flex min-h-0 relative">
            <ReaderSidebar
              document={pdfDoc}
              currentPageNumber={currentPageNumber}
              isOpen={sidebarOpen}
              onCloseMobile={() => {
                if (window.innerWidth < 768) {
                  setSidebarOpen(false);
                }
              }}
              onSelectPage={(pageNum) => setCurrentPageNumber(pageNum)}
              onSelectSearchMatch={handleSelectSearchMatch}
              searchInputRef={searchInputRef}
            />

            <main className="flex-1 flex flex-col min-w-0 min-h-0">
              {viewMode === 'pdf' && pdfProxy ? (
                <PdfPageCanvas
                  proxy={pdfProxy}
                  page={activePage}
                  scale={scale}
                  activeGlobalSentenceIndex={speech.activeIndex}
                  playbackStatus={speech.status}
                  autoScroll={autoScroll}
                  onSelectSentence={(idx) => speech.playFrom(idx)}
                />
              ) : viewMode === 'pdf' && djvuDoc ? (
                <DjVuPageCanvas
                  djvuDoc={djvuDoc}
                  page={activePage}
                  scale={scale}
                  activeGlobalSentenceIndex={speech.activeIndex}
                  playbackStatus={speech.status}
                  autoScroll={autoScroll}
                  onSelectSentence={(idx) => speech.playFrom(idx)}
                />
              ) : (
                <TranscriptView
                  pages={pdfDoc.pages}
                  currentPageNumber={currentPageNumber}
                  activeGlobalSentenceIndex={speech.activeIndex}
                  activeWordRange={speech.activeWordRange}
                  playbackStatus={speech.status}
                  autoScroll={autoScroll}
                  unitLabel={unitLabel}
                  onSelectSentence={(idx) => speech.playFrom(idx)}
                  onReadPage={handleReadPage}
                />
              )}
            </main>
          </div>

          <AudioDock
            status={speech.status}
            isBuffering={speech.isBuffering}
            audioError={speech.audioError}
            onDismissError={speech.clearError}
            activeSentence={activeSentence}
            activeIndex={speech.activeIndex}
            totalSentences={allSentences.length}
            rate={speech.rate}
            voices={speech.voices}
            selectedVoiceURI={speech.selectedVoiceURI}
            orpheusAvailable={speech.orpheusStatus.available}
            autoScroll={autoScroll}
            onTogglePlayPause={speech.togglePlayPause}
            onStop={speech.stop}
            onPrevSentence={speech.prevSentence}
            onNextSentence={speech.nextSentence}
            onChangeRate={speech.setRate}
            onChangeVoice={speech.setVoice}
            onToggleAutoScroll={() => setAutoScroll((v) => !v)}
          />
        </div>
      )}

      <ShortcutsModal
        isOpen={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </div>
  );
}
