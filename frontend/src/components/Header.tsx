import { LogIn, Menu } from 'lucide-react';
import type { AppPage, User } from '../types/writing';

interface HeaderProps {
  onOpenSidebar: () => void;
  apiStatus: 'checking' | 'online' | 'offline';
  apiMode?: string;
  activePage: AppPage;
  user: User | null;
  onOpenAuth: () => void;
}

const PAGE_TITLES: Record<AppPage, { title: string; subtitle: string }> = {
  studio: {
    title: 'Writing Studio',
    subtitle: 'Grammar correction, tone rewriting, and advanced transformations',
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
};

export function Header({
  onOpenSidebar,
  apiStatus,
  apiMode,
  activePage,
  user,
  onOpenAuth,
}: HeaderProps) {
  const statusStyles = {
    checking: {
      dot: 'bg-amber-400',
      badge: 'border-slate-200 bg-slate-50 text-slate-600',
      label: 'Checking API…',
    },
    online: {
      dot: 'bg-emerald-500',
      badge: 'border-emerald-200 bg-emerald-50/70 text-emerald-700',
      label:
        apiMode === 'mock'
          ? 'API Connected – Mock Mode'
          : 'API Connected – AI Mode',
    },
    offline: {
      dot: 'bg-rose-500',
      badge: 'border-rose-200 bg-rose-50 text-rose-700',
      label: 'API Disconnected',
    },
  }[apiStatus];

  const pageMeta = PAGE_TITLES[activePage];

  return (
    <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-3.5 backdrop-blur-sm sm:px-6 lg:px-8">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenSidebar}
          className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="h-4 w-4" />
        </button>
        <div>
          <h1 className="text-base font-semibold tracking-tight text-slate-900 sm:text-lg">
            {pageMeta.title}
          </h1>
          <p className="text-xs text-slate-500">{pageMeta.subtitle}</p>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        {!user && (
          <button
            type="button"
            onClick={onOpenAuth}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <LogIn className="h-3.5 w-3.5" />
            Sign In
          </button>
        )}

        <div
          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${statusStyles.badge}`}
        >
          <span className={`h-2 w-2 rounded-full ${statusStyles.dot}`} />
          <span>{statusStyles.label}</span>
        </div>
      </div>
    </header>
  );
}
