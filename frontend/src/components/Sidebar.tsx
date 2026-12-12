import {
  Activity,
  Bookmark,
  BookOpen,
  Clock,
  Info,
  Languages,
  LogIn,
  LogOut,
  Mail,
  PenLine,
  Reply,
  ShieldCheck,
  Sliders,
  X,
} from 'lucide-react';
import type { AppPage, User } from '../types/writing';
import { SAMPLE_PROMPTS } from '../utils/tones';
import { BrandLogo } from './BrandLogo';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  activePage: AppPage;
  onNavigate: (page: AppPage) => void;
  onSelectSample: (text: string) => void;
  user: User | null;
  onOpenAuth: () => void;
  onLogout: () => void;
}

const NAV_ITEMS: { id: AppPage; label: string; icon: typeof PenLine }[] = [
  { id: 'studio', label: 'Writing Studio', icon: PenLine },
  { id: 'email', label: 'Email Writer', icon: Mail },
  { id: 'smart-reply', label: 'Smart Reply', icon: Reply },
  { id: 'tone-analyzer', label: 'Tone Analyzer', icon: Activity },
  { id: 'translate', label: 'Translate', icon: Languages },
  { id: 'history', label: 'History', icon: Clock },
  { id: 'saved', label: 'Saved Results', icon: Bookmark },
  { id: 'preferences', label: 'Preferences & Usage', icon: Sliders },
  { id: 'about', label: 'About', icon: Info },
];

const ADMIN_NAV_ITEM: { id: AppPage; label: string; icon: typeof PenLine } = {
  id: 'admin',
  label: 'Admin',
  icon: ShieldCheck,
};

export function Sidebar({
  isOpen,
  onClose,
  activePage,
  onNavigate,
  onSelectSample,
  user,
  onOpenAuth,
  onLogout,
}: SidebarProps) {
  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/20 backdrop-blur-[1px] lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200/90 bg-gradient-to-b from-white via-white to-slate-50/70 shadow-[2px_0_16px_-4px_rgba(15,23,42,0.06)] transition-transform duration-200 ease-out dark:border-[#263248] dark:from-[#111827] dark:via-[#111827] dark:to-[#0B1120] dark:shadow-[2px_0_20px_-4px_rgba(2,6,23,0.65)] lg:static lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-[#263248]">
          <div className="flex items-center gap-3">
            <BrandLogo />
            <div>
              <p className="text-sm font-semibold tracking-tight text-slate-900 dark:text-[#F1F5F9]">
                Vaakya
              </p>
              <p className="text-[11px] leading-tight text-slate-500 dark:text-[#94A3B8]">
                Write better. Express clearly.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-[#161F33] dark:hover:text-[#F1F5F9] lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto px-4 py-5">
          <div>
            <p className="mb-2 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Workspace
            </p>
            <div className="space-y-1">
              {(user?.role === 'admin'
                ? [...NAV_ITEMS, ADMIN_NAV_ITEM]
                : NAV_ITEMS
              ).map((item) => {
                const Icon = item.icon;
                const isActive = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      onClose();
                    }}
                    className={`group flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left text-sm font-medium transition-all duration-150 ${
                      isActive
                        ? 'surface-3d border-slate-200/90 text-slate-900 dark:text-[#F1F5F9]'
                        : 'border-transparent text-slate-600 hover:border-slate-200/60 hover:bg-white/80 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:border-[#263248] dark:hover:bg-[#161F33]/80 dark:hover:text-[#F1F5F9]'
                    }`}
                  >
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-lg transition-colors ${
                        isActive
                          ? 'bg-indigo-50 text-indigo-600 shadow-2xs dark:bg-indigo-950/70 dark:text-indigo-400'
                          : 'text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="mb-2 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Sample Prompts
            </p>
            <div className="space-y-1.5">
              {SAMPLE_PROMPTS.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => {
                    onSelectSample(sample.text);
                    onNavigate('studio');
                    onClose();
                  }}
                  className="surface-3d-interactive group flex w-full flex-col rounded-xl border border-transparent px-2.5 py-2 text-left hover:border-slate-200 hover:bg-white dark:hover:border-[#263248] dark:hover:bg-[#161F33]"
                >
                  <span className="flex items-center gap-1.5 text-xs font-medium text-slate-700 group-hover:text-slate-900 dark:text-slate-300 dark:group-hover:text-[#F1F5F9]">
                    <BookOpen className="h-3.5 w-3.5 text-slate-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400" />
                    {sample.label}
                  </span>
                  <span className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-500 dark:text-[#94A3B8]">
                    {sample.text}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </nav>

        <div className="border-t border-slate-200 p-4 dark:border-[#263248]">
          {user ? (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-[#263248] dark:bg-[#161F33]">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-900 dark:text-[#F1F5F9]">
                  {user.full_name}
                </p>
                <p className="truncate text-[11px] text-slate-500 dark:text-[#94A3B8]">
                  {user.email}
                </p>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#263248] dark:bg-[#0D1526] dark:text-[#F1F5F9] dark:hover:bg-[#1E293B]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="btn-3d-primary inline-flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-white"
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign In / Register
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
