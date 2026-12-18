import { X } from 'lucide-react';
import { useEffect } from 'react';

interface ShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { key: 'Space', action: 'Play or pause read-aloud' },
  { key: 'Left Arrow', action: 'Jump to previous sentence' },
  { key: 'Right Arrow', action: 'Jump to next sentence' },
  { key: 'Page Up', action: 'Go to previous PDF page' },
  { key: 'Page Down', action: 'Go to next PDF page' },
  { key: 'Escape', action: 'Close modal' },
];

export function ShortcutsModal({ isOpen, onClose }: ShortcutsModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white border border-[#E5E7EB] rounded-xl p-6 space-y-5 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-[#F3F4F6] pb-3">
          <h2 id="shortcuts-title" className="text-base font-semibold text-[#111827]">
            Keyboard Shortcuts
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts dialog"
            className="p-1.5 text-[#6B7280] hover:text-[#111827] rounded-md focus-visible:outline-2 focus-visible:outline-[#2563EB]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <ul className="divide-y divide-[#F3F4F6]">
          {SHORTCUTS.map((item) => (
            <li
              key={item.key}
              className="py-2.5 flex items-center justify-between gap-4 text-sm"
            >
              <span className="text-[#374151]">{item.action}</span>
              <kbd className="px-2 py-1 text-xs font-mono bg-[#F3F4F6] border border-[#E5E7EB] rounded text-[#111827] whitespace-nowrap">
                {item.key}
              </kbd>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
