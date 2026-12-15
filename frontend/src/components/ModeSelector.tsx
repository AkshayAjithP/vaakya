import {
  CheckCircle2,
  Lightbulb,
  Maximize2,
  Minimize2,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import type { WorkspaceMode } from '../types/writing';

interface ModeSelectorProps {
  activeMode: WorkspaceMode;
  onSelectMode: (mode: WorkspaceMode) => void;
  disabled?: boolean;
}

const MODES: {
  id: WorkspaceMode;
  label: string;
  hint: string;
  icon: typeof CheckCircle2;
}[] = [
  {
    id: 'grammar',
    label: 'Grammar',
    hint: 'Correction & Tones',
    icon: CheckCircle2,
  },
  {
    id: 'rephrase',
    label: 'Rephrase',
    hint: '3 alternatives',
    icon: RefreshCw,
  },
  {
    id: 'shorten',
    label: 'Shorten',
    hint: '3 concise options',
    icon: Minimize2,
  },
  {
    id: 'expand',
    label: 'Expand',
    hint: '2 elaborated',
    icon: Maximize2,
  },
  {
    id: 'improve_clarity',
    label: 'Improve Clarity',
    hint: '3 clear options',
    icon: Lightbulb,
  },
  {
    id: 'custom',
    label: 'Custom',
    hint: 'Your instructions',
    icon: SlidersHorizontal,
  },
];

export function ModeSelector({
  activeMode,
  onSelectMode,
  disabled = false,
}: ModeSelectorProps) {
  return (
    <div
      role="tablist"
      aria-label="Writing assistant modes"
      className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#D9C9B5] bg-[#F5E2C8] p-1.5 dark:inset-3d dark:border-[#263248] dark:bg-none sm:grid-cols-3 lg:grid-cols-6"
    >
      {MODES.map((mode) => {
        const Icon = mode.icon;
        const isActive = activeMode === mode.id;
        return (
          <button
            key={mode.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            disabled={disabled}
            onClick={() => onSelectMode(mode.id)}
            className={`flex items-center gap-2 rounded-lg px-3 py-2 text-left transition-all duration-150 ${
              isActive
                ? 'bg-[#F7A724] text-[#002D37] shadow-[0_2px_8px_-2px_rgba(0,45,55,0.2)] dark:btn-3d-primary dark:bg-none dark:text-white'
                : 'text-[#002D37] hover:bg-[#FFF8EE]/80 dark:text-[#94A3B8] dark:hover:bg-[#161F33] dark:hover:text-[#F1F5F9]'
            } disabled:cursor-not-allowed disabled:opacity-60`}
          >
            <Icon
              className={`h-4 w-4 shrink-0 ${
                isActive ? 'text-[#002D37] dark:text-indigo-200' : 'text-[#435C61] dark:text-slate-500'
              }`}
            />
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold">{mode.label}</p>
              <p
                className={`truncate text-[11px] ${
                  isActive ? 'text-[#002D37]/85 dark:text-indigo-100/80' : 'text-[#435C61] dark:text-slate-500'
                }`}
              >
                {mode.hint}
              </p>
            </div>
          </button>
        );
      })}
    </div>
  );
}
