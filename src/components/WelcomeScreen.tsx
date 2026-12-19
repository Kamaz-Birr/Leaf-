import { AlertCircle, BookOpen, FileUp, Volume2, X } from 'lucide-react';
import { useState, type DragEvent } from 'react';
import { SAMPLE_DOCUMENTS, type SampleDocumentSpec } from '../utils/samplePdf';
import { SUPPORTED_FILE_ACCEPT } from '../utils/ebookHtml';

interface WelcomeScreenProps {
  isLoading: boolean;
  errorMessage: string | null;
  onDismissError: () => void;
  onSelectFile: (file: File) => void;
  onSelectSample: (spec: SampleDocumentSpec) => void;
}

export function WelcomeScreen({
  isLoading,
  errorMessage,
  onDismissError,
  onSelectFile,
  onSelectSample,
}: WelcomeScreenProps) {
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onSelectFile(file);
    }
  };

  return (
    <main className="flex-1 overflow-y-auto px-4 sm:px-8 py-10 sm:py-14">
      <div className="max-w-4xl mx-auto space-y-10">
        {errorMessage && (
          <div
            role="alert"
            className="flex items-start justify-between gap-4 bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] rounded-lg px-4 py-3 text-sm"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={onDismissError}
              aria-label="Dismiss error"
              className="text-[#991B1B] hover:text-[#7F1D1D] p-1 rounded focus-visible:outline-2 focus-visible:outline-[#991B1B]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Editorial Headline */}
        <section className="space-y-3 max-w-2xl">
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#111827] text-balance">
            Read every page, hear every sentence.
          </h1>
          <p className="text-base text-[#4B5563] leading-relaxed">
            Open any PDF, EPUB, MOBI, AZW, AZW3, or DjVu book for synchronized read-aloud narration, live sentence highlighting, and instant search.
          </p>
        </section>

        {/* Dropzone Primary Focal Anchor */}
        <section aria-label="Upload Document">
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`bg-white border rounded-xl p-8 sm:p-10 transition-colors ${
              isDragging
                ? 'border-[#2563EB] bg-[#EFF6FF]/40'
                : 'border-[#E5E7EB]'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div className="space-y-2">
                <div className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-[#F3F4F6] text-[#111827]">
                  <FileUp className="w-5 h-5" aria-hidden="true" />
                </div>
                <h2 className="text-lg font-semibold text-[#111827]">
                  {isLoading ? 'Extracting text and indexing sentences...' : 'Drop a book or document here'}
                </h2>
                <p className="text-sm text-[#6B7280]">
                  Supports PDF, EPUB, MOBI, AZW, AZW3, and DjVu (.djvu, .djv). Processed locally on your device.
                </p>
              </div>

              <label className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#2563EB]">
                <span>{isLoading ? 'Loading...' : 'Choose File'}</span>
                <input
                  type="file"
                  accept={SUPPORTED_FILE_ACCEPT}
                  disabled={isLoading}
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onSelectFile(file);
                    e.currentTarget.value = '';
                  }}
                />
              </label>
            </div>
          </div>
        </section>

        {/* Built-in Sample Documents */}
        <section aria-labelledby="sample-docs-heading" className="space-y-4">
          <div className="flex items-baseline justify-between border-b border-[#E5E7EB] pb-2">
            <h2
              id="sample-docs-heading"
              className="text-base font-semibold text-[#111827]"
            >
              Sample Documents
            </h2>
            <span className="text-xs text-[#6B7280]">
              Ready for instant playback
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {SAMPLE_DOCUMENTS.map((doc) => (
              <button
                key={doc.id}
                type="button"
                disabled={isLoading}
                onClick={() => onSelectSample(doc)}
                className="text-left bg-white border border-[#E5E7EB] hover:border-[#9CA3AF] rounded-xl p-5 transition-colors flex flex-col justify-between gap-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] disabled:opacity-60"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-base font-semibold text-[#111827]">
                      {doc.title}
                    </h3>
                    <BookOpen className="w-4 h-4 text-[#6B7280] shrink-0" aria-hidden="true" />
                  </div>
                  <p className="text-sm text-[#4B5563] leading-relaxed">
                    {doc.summary}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-[#F3F4F6] text-xs text-[#6B7280] tabular-nums">
                  <span>
                    {doc.author} · {doc.pages.length} pages
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#2563EB]">
                    <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Open &amp; Listen</span>
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
