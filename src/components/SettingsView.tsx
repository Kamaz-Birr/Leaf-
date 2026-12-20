import { FolderPlus, Moon, RefreshCw, Sun, Trash2 } from 'lucide-react';
import {
  HIGHLIGHT_COLORS,
  type AppSettings,
  type HighlightColorId,
} from '../types/library';
import type { SpeechVoiceOption } from '../hooks/useSpeechReader';

interface SettingsViewProps {
  settings: AppSettings;
  voices: SpeechVoiceOption[];
  orpheusAvailable: boolean;
  watchedFolders: string[];
  isScanningFolders: boolean;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onAddFolder: () => void;
  onRemoveFolder: (folder: string) => void;
  onRescanFolders: () => void;
}

const SPEED_OPTIONS = [0.75, 0.9, 1.0, 1.15, 1.25, 1.5, 1.75, 2.0];

const SHORTCUTS = [
  { keys: 'Space', desc: 'Play or pause read-aloud' },
  { keys: '→ / ←', desc: 'Next or previous sentence' },
  { keys: 'PgDn / PgUp', desc: 'Next or previous page / chapter' },
  { keys: 'Esc', desc: 'Close book detail modal' },
];

export function SettingsView({
  settings,
  voices,
  orpheusAvailable,
  watchedFolders,
  isScanningFolders,
  onUpdateSettings,
  onAddFolder,
  onRemoveFolder,
  onRescanFolders,
}: SettingsViewProps) {
  const orpheusVoices = voices.filter((v) => v.group === 'orpheus');
  const editorialVoices = voices.filter((v) => v.group === 'editorial');
  const deviceVoices = voices.filter((v) => v.group === 'device');

  return (
    <main className="flex-1 overflow-y-auto bg-[#F7F7F8] dark:bg-[#0F1115] px-5 sm:px-8 py-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-[#F9FAFB]">
            Settings
          </h1>
          <p className="mt-1 text-sm text-[#6B7280] dark:text-[#9CA3AF]">
            Preferences are saved automatically on this device.
          </p>
        </div>

        {/* Appearance */}
        <section className="bg-white dark:bg-[#17191E] border border-[#E5E7EB] dark:border-[#272A32] rounded-2xl p-5 sm:p-6 space-y-5">
          <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F9FAFB]">
            Appearance
          </h2>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-medium text-[#111827] dark:text-[#F3F4F6]">
                Theme
              </div>
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                Switch between light and dark reading surfaces.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.darkMode}
              onClick={() => onUpdateSettings({ darkMode: !settings.darkMode })}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                settings.darkMode
                  ? 'bg-[#2563EB] border-[#2563EB] text-white'
                  : 'bg-[#F3F4F6] border-[#E5E7EB] text-[#111827] hover:bg-[#E5E7EB]'
              }`}
            >
              {settings.darkMode ? (
                <>
                  <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Dark Mode</span>
                </>
              ) : (
                <>
                  <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Light Mode</span>
                </>
              )}
            </button>
          </div>

          <div className="pt-4 border-t border-[#F3F4F6] dark:border-[#23262F] space-y-3">
            <div>
              <div className="text-sm font-medium text-[#111827] dark:text-[#F3F4F6]">
                Highlight colour
              </div>
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                Used to illuminate the active sentence while reading aloud.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {HIGHLIGHT_COLORS.map((preset) => {
                const selected = settings.highlightColor === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ highlightColor: preset.id as HighlightColorId })
                    }
                    aria-pressed={selected}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                      selected
                        ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-[#1E3A8A]/35 text-[#1D4ED8] dark:text-[#93C5FD]'
                        : 'border-[#E5E7EB] dark:border-[#2F3340] text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F9FAFB] dark:hover:bg-[#23262F]'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full ring-1 ring-black/10"
                      style={{ backgroundColor: preset.swatch }}
                      aria-hidden="true"
                    />
                    <span>{preset.label}</span>
                  </button>
                );
              })}
            </div>
            <div
              className="mt-2 px-3.5 py-2.5 rounded-lg text-sm leading-relaxed bg-[#F9FAFB] dark:bg-[#101217] border border-[#E5E7EB] dark:border-[#272A32]"
              style={{ fontFamily: 'var(--font-serif)' }}
            >
              <span className="text-[#6B7280] dark:text-[#9CA3AF]">Preview: </span>
              <span className="leaf-sentence-playing px-1 rounded">
                The active sentence gently illuminates in your chosen highlight colour.
              </span>
            </div>
          </div>
        </section>

        {/* Reading & Typography */}
        <section className="bg-white dark:bg-[#17191E] border border-[#E5E7EB] dark:border-[#272A32] rounded-2xl p-5 sm:p-6 space-y-5">
          <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F9FAFB]">
            Reading &amp; Display
          </h2>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <label
                htmlFor="settings-text-size"
                className="font-medium text-[#111827] dark:text-[#F3F4F6]"
              >
                Text size
              </label>
              <span className="font-mono text-xs text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                {settings.textSizePx}px
              </span>
            </div>
            <input
              id="settings-text-size"
              type="range"
              min={14}
              max={26}
              step={1}
              value={settings.textSizePx}
              onChange={(e) => onUpdateSettings({ textSizePx: Number(e.target.value) })}
              className="w-full accent-[#2563EB]"
            />
            <p
              className="text-[#374151] dark:text-[#D1D5DB] pt-1"
              style={{
                fontFamily: 'var(--font-serif)',
                fontSize: `${settings.textSizePx}px`,
              }}
            >
              Sample reflowed book paragraph at {settings.textSizePx}px.
            </p>
          </div>

          <div className="pt-4 border-t border-[#F3F4F6] dark:border-[#23262F] space-y-2">
            <div className="flex items-center justify-between text-sm">
              <label
                htmlFor="settings-zoom-size"
                className="font-medium text-[#111827] dark:text-[#F3F4F6]"
              >
                Default page zoom
              </label>
              <span className="font-mono text-xs text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                {Math.round(settings.defaultZoom * 100)}%
              </span>
            </div>
            <input
              id="settings-zoom-size"
              type="range"
              min={0.6}
              max={2.0}
              step={0.05}
              value={settings.defaultZoom}
              onChange={(e) =>
                onUpdateSettings({ defaultZoom: Number(Number(e.target.value).toFixed(2)) })
              }
              className="w-full accent-[#2563EB]"
            />
          </div>

          <div className="pt-4 border-t border-[#F3F4F6] dark:border-[#23262F] flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-medium text-[#111827] dark:text-[#F3F4F6]">
                Auto-scroll while reading
              </div>
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                Keep the active sentence centered on screen during narration.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.defaultAutoScroll}
              onClick={() =>
                onUpdateSettings({ defaultAutoScroll: !settings.defaultAutoScroll })
              }
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                settings.defaultAutoScroll
                  ? 'bg-[#EFF6FF] dark:bg-[#1E3A8A]/35 border-[#BFDBFE] dark:border-[#3B82F6]/45 text-[#1D4ED8] dark:text-[#93C5FD]'
                  : 'bg-[#F3F4F6] dark:bg-[#23262F] border-[#E5E7EB] dark:border-[#2F3340] text-[#4B5563] dark:text-[#9CA3AF]'
              }`}
            >
              {settings.defaultAutoScroll ? 'On' : 'Off'}
            </button>
          </div>
        </section>

        {/* Voice & Playback */}
        <section className="bg-white dark:bg-[#17191E] border border-[#E5E7EB] dark:border-[#272A32] rounded-2xl p-5 sm:p-6 space-y-5">
          <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F9FAFB]">
            Voice &amp; Playback
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="settings-default-voice"
                className="block text-sm font-medium text-[#111827] dark:text-[#F3F4F6]"
              >
                Default reading voice
              </label>
              <select
                id="settings-default-voice"
                value={settings.defaultVoiceURI}
                onChange={(e) => onUpdateSettings({ defaultVoiceURI: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#F9FAFB] dark:bg-[#101217] border border-[#E5E7EB] dark:border-[#2F3340] rounded-lg text-[#111827] dark:text-[#F3F4F6] focus:outline-none focus:border-[#2563EB]"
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

            <div className="space-y-1.5">
              <label
                htmlFor="settings-default-rate"
                className="block text-sm font-medium text-[#111827] dark:text-[#F3F4F6]"
              >
                Default reading speed
              </label>
              <select
                id="settings-default-rate"
                value={settings.defaultRate}
                onChange={(e) => onUpdateSettings({ defaultRate: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm font-mono bg-[#F9FAFB] dark:bg-[#101217] border border-[#E5E7EB] dark:border-[#2F3340] rounded-lg text-[#111827] dark:text-[#F3F4F6] focus:outline-none focus:border-[#2563EB]"
              >
                {SPEED_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}x
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* Watched Library Folders */}
        <section className="bg-white dark:bg-[#17191E] border border-[#E5E7EB] dark:border-[#272A32] rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F9FAFB]">
                Library Folders
              </h2>
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                Leaf remembers these folders and scans them for ebooks on every launch.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {watchedFolders.length > 0 && (
                <button
                  type="button"
                  onClick={onRescanFolders}
                  disabled={isScanningFolders}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#374151] dark:text-[#D1D5DB] bg-[#F3F4F6] dark:bg-[#23262F] hover:bg-[#E5E7EB] dark:hover:bg-[#2E323E] rounded-lg transition-colors disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isScanningFolders ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Rescan</span>
                </button>
              )}
              <button
                type="button"
                onClick={onAddFolder}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors"
              >
                <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add Folder</span>
              </button>
            </div>
          </div>

          {watchedFolders.length === 0 ? (
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] italic">
              No folders configured yet.
            </p>
          ) : (
            <ul className="space-y-2">
              {watchedFolders.map((folder) => (
                <li
                  key={folder}
                  className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-[#F7F7F8] dark:bg-[#101217] border border-[#E5E7EB] dark:border-[#272A32]"
                >
                  <span className="text-xs font-mono text-[#374151] dark:text-[#D1D5DB] truncate">
                    {folder}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemoveFolder(folder)}
                    aria-label={`Remove folder ${folder}`}
                    className="p-1 text-[#6B7280] hover:text-[#DC2626] rounded transition-colors shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Keyboard shortcuts reference */}
        <section className="bg-white dark:bg-[#17191E] border border-[#E5E7EB] dark:border-[#272A32] rounded-2xl p-5 sm:p-6 space-y-3">
          <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F9FAFB]">
            Keyboard Shortcuts
          </h2>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {SHORTCUTS.map((item) => (
              <div
                key={item.keys}
                className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-[#F7F7F8] dark:bg-[#101217]"
              >
                <dt className="text-[#4B5563] dark:text-[#9CA3AF]">{item.desc}</dt>
                <dd className="font-mono font-semibold text-[#111827] dark:text-[#F3F4F6] whitespace-nowrap">
                  {item.keys}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </main>
  );
}
