import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme, type ThemePreference } from '../context/ThemeContext';

interface ThemeToggleProps {
  variant?: 'compact' | 'cards';
  className?: string;
}

const THEME_OPTIONS: {
  id: ThemePreference;
  label: string;
  description: string;
  icon: typeof Sun;
}[] = [
  {
    id: 'light',
    label: 'Light',
    description: 'Clean, bright workspace',
    icon: Sun,
  },
  {
    id: 'dark',
    label: 'Dark',
    description: 'Deep navy palette for low-light focus',
    icon: Moon,
  },
  {
    id: 'system',
    label: 'System',
    description: 'Automatically matches your OS appearance',
    icon: Monitor,
  },
];

export function ThemeToggle({
  variant = 'compact',
  className = '',
}: ThemeToggleProps) {
  const { theme, setTheme } = useTheme();

  if (variant === 'cards') {
    return (
      <div
        role="radiogroup"
        aria-label="Theme preference"
        className={`grid grid-cols-1 gap-3 sm:grid-cols-3 ${className}`.trim()}
      >
        {THEME_OPTIONS.map((option) => {
          const Icon = option.icon;
          const isSelected = theme === option.id;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => setTheme(option.id)}
              className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                isSelected
                  ? 'border-[#002D37] bg-[#F7A724] text-[#002D37] shadow-2xs dark:border-indigo-500 dark:bg-indigo-950/50 dark:text-[#F1F5F9]'
                  : 'border-[#D9C9B5] bg-[#FFF8EE] text-[#002D37] hover:border-[#002D37] hover:bg-[#FEF0DD] dark:border-[#263248] dark:bg-[#0D1526] dark:text-[#94A3B8] dark:hover:border-slate-600 dark:hover:text-[#F1F5F9]'
              }`}
            >
              <span
                className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                  isSelected
                    ? 'bg-[#002D37] text-[#F7A724] dark:bg-indigo-500 dark:text-white'
                    : 'bg-[#D9C9B5]/60 text-[#002D37] dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-bold">{option.label}</span>
                <span
                  className={`mt-0.5 block text-[11px] leading-snug ${
                    isSelected
                      ? 'text-[#002D37]/85 dark:text-indigo-300'
                      : 'text-[#435C61] dark:text-[#94A3B8]'
                  }`}
                >
                  {option.description}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="radiogroup"
      aria-label="Theme preference"
      className={`inline-flex items-center rounded-full border border-[#D9C9B5] bg-[#F5E2C8] p-0.5 dark:inset-3d dark:border-[#263248] dark:bg-[#0D1526] ${className}`.trim()}
    >
      {THEME_OPTIONS.map((option) => {
        const Icon = option.icon;
        const isSelected = theme === option.id;
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={isSelected}
            aria-label={`${option.label} theme`}
            title={`${option.label} theme`}
            onClick={() => setTheme(option.id)}
            className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold transition ${
              isSelected
                ? 'bg-[#F7A724] text-[#002D37] shadow-2xs dark:bg-[#1E293B] dark:text-[#F1F5F9]'
                : 'text-[#002D37] hover:bg-[#FFF8EE]/70 dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]'
            }`}
          >
            <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
