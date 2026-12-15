import { LogIn, Menu } from 'lucide-react';
import type { AIModelUserItem, AppPage, User } from '../types/writing';
import { ModelSelector } from './ModelSelector';
import { ThemeToggle } from './ThemeToggle';

interface HeaderProps {
  onOpenSidebar: () => void;
  apiStatus: 'checking' | 'online' | 'offline';
  apiMode?: string;
  activePage: AppPage;
  user: User | null;
  onOpenAuth: () => void;
  availableModels?: AIModelUserItem[];
  selectedModelId?: string;
  modelsLoading?: boolean;
  modelSaving?: boolean;
  modelSavedNotice?: boolean;
  modelError?: string | null;
  onSelectModel?: (modelId: string) => void;
}

const PAGE_TITLES: Record<AppPage, { title: string; subtitle: string }> = {
  studio: {
    title: 'Writing Studio',
    subtitle: 'Grammar correction, tone rewriting, and advanced transformations',
  },
  email: {
    title: 'AI Email Writer',
    subtitle: 'Turn a quick topic and rough notes into a polished, ready-to-send email',
  },
  'smart-reply': {
    title: 'Smart Reply Generator',
    subtitle: 'Generate context-aware replies from incoming messages, key points, and your intention',
  },
  'tone-analyzer': {
    title: 'Tone & Emotion Analyzer',
    subtitle: 'Understand how your message sounds before you send it.',
  },
  translate: {
    title: 'AI Translator',
    subtitle: 'Translate across English, Malayalam, Hindi, Marathi, and Manglish',
  },
  history: {
    title: 'Correction History',
    subtitle: 'Search, filter, and revisit your past writing sessions',
  },
  saved: {
    title: 'Saved Results',
    subtitle: 'Your bookmarked corrections and rewrites',
  },
  preferences: {
    title: 'Preferences & Usage',
    subtitle: 'Customize default tones, workspace settings, and view AI usage',
  },
  admin: {
    title: 'Access Administration',
    subtitle: 'Manage approved email addresses and authentication audit history',
  },
  about: {
    title: 'About Vaakya',
    subtitle: 'The human–AI collaboration behind the writing assistant',
  },
};

export function Header({
  onOpenSidebar,
  apiStatus,
  apiMode,
  activePage,
  user,
  onOpenAuth,
  availableModels = [],
  selectedModelId = '',
  modelsLoading = false,
  modelSaving = false,
  modelSavedNotice = false,
  modelError = null,
  onSelectModel,
}: HeaderProps) {
  const statusStyles = {
    checking: {
      dot: 'bg-[#F7A724]',
      badge:
        'border-[#D9C9B5] bg-[#FFF8EE] text-[#002D37] dark:border-[#263248] dark:bg-[#111827] dark:text-[#94A3B8]',
      label: 'Checking API…',
    },
    online: {
      dot: 'bg-[#B7C8C2]',
      badge:
        'border-[#002D37] bg-[#002D37] text-[#FEF0DD] dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300',
      label:
        apiMode === 'mock'
          ? 'API Connected – Mock Mode'
          : 'API Connected – AI Mode',
    },
    offline: {
      dot: 'bg-[#E5B6A3]',
      badge:
        'border-[#E5B6A3] bg-[#FFF4F0] text-[#002D37] dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300',
      label: 'API Disconnected',
    },
  }[apiStatus];

  const pageMeta = PAGE_TITLES[activePage];

  return (
    <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[#D9C9B5] bg-[#FEF0DD]/94 px-4 py-3.5 shadow-[0_2px_12px_-6px_rgba(0,45,55,0.12)] backdrop-blur-md dark:border-[#263248] dark:bg-[#111827]/90 dark:shadow-[0_1px_14px_-4px_rgba(2,6,23,0.55)] sm:px-6 lg:px-8">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenSidebar}
          className="rounded-lg border border-[#D9C9B5] bg-[#FFF8EE] p-2 text-[#002D37] hover:border-[#002D37] dark:border-[#263248] dark:bg-transparent dark:text-[#94A3B8] dark:hover:bg-[#161F33] lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="h-4 w-4" />
        </button>
        <div>
          <h1 className="font-editorial text-xl font-semibold tracking-tight text-[#002D37] dark:font-sans dark:text-lg dark:text-[#F1F5F9] sm:text-2xl">
            {pageMeta.title}
          </h1>
          <p className="text-xs font-medium text-[#435C61] dark:text-[#94A3B8]">
            {pageMeta.subtitle}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <ThemeToggle variant="compact" />

        {user && onSelectModel && (
          <ModelSelector
            models={availableModels}
            selectedModelId={selectedModelId}
            isLoading={modelsLoading}
            isSaving={modelSaving}
            savedNotice={modelSavedNotice}
            error={modelError}
            onSelectModel={onSelectModel}
          />
        )}

        {!user && (
          <button
            type="button"
            onClick={onOpenAuth}
            className="btn-3d-secondary inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 dark:text-[#F1F5F9]"
          >
            <LogIn className="h-3.5 w-3.5" />
            Sign In
          </button>
        )}

        <div
          className={`badge-3d inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${statusStyles.badge}`}
        >
          <span className={`h-2 w-2 rounded-full ${statusStyles.dot}`} />
          <span>{statusStyles.label}</span>
        </div>
      </div>
    </header>
  );
}
