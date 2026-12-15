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
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-[#0D4653] bg-gradient-to-b from-[#002D37] via-[#00262F] to-[#001F27] shadow-[4px_0_24px_-8px_rgba(0,45,55,0.28)] transition-transform duration-200 ease-out dark:border-[#263248] dark:from-[#111827] dark:via-[#111827] dark:to-[#0B1120] dark:shadow-[2px_0_20px_-4px_rgba(2,6,23,0.65)] lg:static lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-[#0E4450] px-5 py-4 dark:border-[#263248]">
          <div className="flex items-center gap-3">
            <BrandLogo className="h-9 w-9 ring-1 ring-[#F7A724]/45" />
            <div>
              <p className="font-editorial text-base font-semibold tracking-tight text-[#FEF0DD] dark:font-sans dark:text-sm dark:text-[#F1F5F9]">
                Vaakya
              </p>
              <p className="text-[11px] font-medium leading-tight text-[#B7C8C2] dark:text-[#94A3B8]">
                Write better. Express clearly.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#B7C8C2] hover:bg-[#0A3E4A] hover:text-[#FEF0DD] dark:text-slate-400 dark:hover:bg-[#161F33] dark:hover:text-[#F1F5F9] lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto px-4 py-5">
          <div>
            <p className="mb-2 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#D9C9B5]/80 dark:text-slate-400">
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
                        ? 'border-[#F7A724] bg-[#F7A724] font-semibold text-[#002D37] shadow-[0_4px_14px_-4px_rgba(247,167,36,0.45)] dark:surface-3d dark:border-[#263248] dark:bg-none dark:text-[#F1F5F9] dark:shadow-none'
                        : 'border-transparent text-[#FEF0DD]/90 hover:border-[#0E4B59] hover:bg-[#073B47] hover:text-white dark:text-[#94A3B8] dark:hover:border-[#263248] dark:hover:bg-[#161F33]/80 dark:hover:text-[#F1F5F9]'
                    }`}
                  >
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-lg transition-colors ${
                        isActive
                          ? 'bg-[#002D37] text-[#F7A724] shadow-2xs dark:bg-indigo-950/70 dark:text-indigo-400'
                          : 'text-[#B7C8C2] group-hover:text-[#F7A724] dark:text-slate-500 dark:group-hover:text-slate-300'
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
            <p className="mb-2 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#D9C9B5]/80 dark:text-slate-400">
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
                  className="group flex w-full flex-col rounded-xl border border-transparent px-2.5 py-2 text-left transition hover:border-[#0E4B59] hover:bg-[#073B47] dark:hover:border-[#263248] dark:hover:bg-[#161F33]"
                >
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-[#FEF0DD] group-hover:text-white dark:text-slate-300 dark:group-hover:text-[#F1F5F9]">
                    <BookOpen className="h-3.5 w-3.5 text-[#B7C8C2] group-hover:text-[#F7A724] dark:text-slate-400 dark:group-hover:text-indigo-400" />
                    {sample.label}
                  </span>
                  <span className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-[#B7C8C2]/85 dark:text-[#94A3B8]">
                    {sample.text}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </nav>

        <div className="border-t border-[#0E4450] p-4 dark:border-[#263248]">
          {user ? (
            <div className="space-y-2 rounded-xl border border-[#144E5B] bg-[#073843] p-3 shadow-2xs dark:border-[#263248] dark:bg-[#161F33]">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-[#FEF0DD] dark:text-[#F1F5F9]">
                  {user.full_name}
                </p>
                <p className="truncate text-[11px] text-[#B7C8C2] dark:text-[#94A3B8]">
                  {user.email}
                </p>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#D9C9B5]/35 bg-[#002D37] px-2.5 py-1.5 text-xs font-semibold text-[#FEF0DD] transition hover:border-[#F7A724] hover:bg-[#093E4A] dark:border-[#263248] dark:bg-[#0D1526] dark:text-[#F1F5F9] dark:hover:bg-[#1E293B]"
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
