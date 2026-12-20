import {
  AlertCircle,
  Loader2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import type { PlaybackStatus, SentenceSegment } from '../types/pdf';
import type { SpeechVoiceOption } from '../hooks/useSpeechReader';

interface AudioDockProps {
  status: PlaybackStatus;
  isBuffering: boolean;
  audioError: string | null;
  onDismissError: () => void;
  activeSentence: SentenceSegment | null;
  activeIndex: number;
  totalSentences: number;
  rate: number;
  voices: SpeechVoiceOption[];
  selectedVoiceURI: string;
  orpheusAvailable: boolean;
  autoScroll: boolean;
  onTogglePlayPause: () => void;
  onStop: () => void;
  onPrevSentence: () => void;
  onNextSentence: () => void;
  onChangeRate: (rate: number) => void;
  onChangeVoice: (voiceURI: string) => void;
  onToggleAutoScroll: () => void;
}

const SPEED_OPTIONS = [0.75, 0.9, 1.0, 1.15, 1.25, 1.5, 1.75, 2.0];

export function AudioDock({
  status,
  isBuffering,
  audioError,
  onDismissError,
  activeSentence,
  activeIndex,
  totalSentences,
  rate,
  voices,
  selectedVoiceURI,
  orpheusAvailable,
  autoScroll,
  onTogglePlayPause,
  onStop,
  onPrevSentence,
  onNextSentence,
  onChangeRate,
  onChangeVoice,
  onToggleAutoScroll,
}: AudioDockProps) {
  const progressPercent =
    totalSentences > 0
      ? Math.min(100, Math.round(((activeIndex + 1) / totalSentences) * 100))
      : 0;

  const isDisabled = totalSentences === 0;
  const orpheusVoices = voices.filter((v) => v.group === 'orpheus');
  const editorialVoices = voices.filter((v) => v.group === 'editorial');
  const deviceVoices = voices.filter((v) => v.group === 'device');

  return (
    <footer
      aria-label="Read-aloud controls"
      className="relative shrink-0 bg-white dark:bg-[#17191E] border-t border-[#E5E7EB] dark:border-[#272A32]"
    >
      {/* Error strip when narration service reports an issue */}
      {audioError && (
        <div
          role="alert"
          className="px-4 sm:px-6 py-2 bg-[#FEF2F2] dark:bg-[#3B1517] border-b border-[#FECACA] dark:border-[#7F1D1D] text-[#991B1B] dark:text-[#FCA5A5] text-xs flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{audioError}</span>
          </div>
          <button
            type="button"
            onClick={onDismissError}
            aria-label="Dismiss narration error"
            className="p-1 text-[#991B1B] dark:text-[#FCA5A5] hover:text-[#7F1D1D] dark:hover:text-white rounded focus-visible:outline-2 focus-visible:outline-[#991B1B] shrink-0"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Progress hairline */}
      <div className="h-0.5 w-full bg-[#F3F4F6] dark:bg-[#23262F]">
        <div
          className="h-full bg-[#2563EB] transition-all duration-150"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      <div className="px-3 sm:px-6 py-2.5 flex items-center justify-between gap-3">
        {/* Left: Active Reading Position */}
        <div className="hidden md:flex items-center gap-3 min-w-0 flex-1">
          <Volume2
            className={`w-4 h-4 shrink-0 ${
              status === 'playing' ? 'text-[#2563EB] dark:text-[#60A5FA]' : 'text-[#6B7280] dark:text-[#9CA3AF]'
            }`}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <div className="text-xs font-mono text-[#111827] dark:text-[#F3F4F6] tabular-nums whitespace-nowrap">
              {totalSentences > 0
                ? `Sentence ${activeIndex + 1} of ${totalSentences} · Page ${
                    activeSentence?.pageNumber ?? 1
                  }`
                : 'No readable text found'}
            </div>
            {activeSentence && (
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] truncate max-w-xs">
                {activeSentence.text}
              </p>
            )}
          </div>
        </div>

        {/* Center: Transport Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            disabled={isDisabled || activeIndex <= 0}
            onClick={onPrevSentence}
            aria-label="Previous sentence"
            className="p-2 text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F3F4F6] dark:hover:bg-[#23262F] disabled:text-[#D1D5DB] dark:disabled:text-[#4B5563] disabled:hover:bg-transparent rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB]"
          >
            <SkipBack className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={isDisabled}
            onClick={onTogglePlayPause}
            aria-label={
              status === 'playing'
                ? 'Pause reading'
                : status === 'paused'
                  ? 'Resume reading'
                  : 'Play reading'
            }
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-[#9CA3AF] rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
          >
            {status === 'playing' && isBuffering ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Preparing</span>
              </>
            ) : status === 'playing' ? (
              <>
                <Pause className="w-4 h-4" aria-hidden="true" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4" aria-hidden="true" />
                <span>{status === 'paused' ? 'Resume' : 'Listen'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isDisabled || activeIndex >= totalSentences - 1}
            onClick={onNextSentence}
            aria-label="Next sentence"
            className="p-2 text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F3F4F6] dark:hover:bg-[#23262F] disabled:text-[#D1D5DB] dark:disabled:text-[#4B5563] disabled:hover:bg-transparent rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB]"
          >
            <SkipForward className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={isDisabled || status === 'idle'}
            onClick={onStop}
            aria-label="Stop reading"
            className="p-2 text-[#4B5563] dark:text-[#9CA3AF] hover:text-[#111827] dark:hover:text-[#F9FAFB] hover:bg-[#F3F4F6] dark:hover:bg-[#23262F] disabled:text-[#D1D5DB] dark:disabled:text-[#4B5563] disabled:hover:bg-transparent rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB]"
          >
            <Square className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Right: Speed, Voice, Auto-scroll */}
        <div className="flex items-center justify-end gap-2 sm:gap-3 flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <label htmlFor="reading-speed" className="sr-only">
              Reading speed
            </label>
            <select
              id="reading-speed"
              aria-label="Reading speed"
              value={rate}
              onChange={(e) => onChangeRate(Number(e.target.value))}
              className="text-xs font-mono bg-[#F9FAFB] dark:bg-[#101217] border border-[#E5E7EB] dark:border-[#2F3340] rounded-lg px-2 py-1.5 text-[#111827] dark:text-[#F3F4F6] tabular-nums focus:outline-none focus:border-[#2563EB]"
            >
              {SPEED_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}x
                </option>
              ))}
            </select>
          </div>

          <div className="hidden sm:flex items-center">
            <label htmlFor="reading-voice" className="sr-only">
              Reading voice
            </label>
            <select
              id="reading-voice"
              aria-label="Reading voice"
              value={selectedVoiceURI}
              onChange={(e) => onChangeVoice(e.target.value)}
              className="text-xs bg-[#F9FAFB] dark:bg-[#101217] border border-[#E5E7EB] dark:border-[#2F3340] rounded-lg px-2.5 py-1.5 text-[#111827] dark:text-[#F3F4F6] max-w-[220px] truncate focus:outline-none focus:border-[#2563EB]"
            >
              {orpheusVoices.length > 0 && (
                <optgroup
                  label={
                    orpheusAvailable
                      ? 'Orpheus 3B · Local GPU'
                      : 'Orpheus 3B · Desktop GPU (Offline)'
                  }
                >
                  {orpheusVoices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Editorial Voices · Cloud">
                {editorialVoices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </optgroup>
              {deviceVoices.length > 0 && (
                <optgroup label="Device Voices">
                  {deviceVoices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <button
            type="button"
            onClick={onToggleAutoScroll}
            aria-pressed={autoScroll}
            className={`hidden lg:inline-flex items-center px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
              autoScroll
                ? 'bg-[#EFF6FF] dark:bg-[#1E3A8A]/35 border-[#BFDBFE] dark:border-[#3B82F6]/45 text-[#1D4ED8] dark:text-[#93C5FD]'
                : 'bg-white dark:bg-transparent border-[#E5E7EB] dark:border-[#2F3340] text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#111827] dark:hover:text-[#F3F4F6]'
            }`}
          >
            Auto-scroll
          </button>
        </div>
      </div>
    </footer>
  );
}
