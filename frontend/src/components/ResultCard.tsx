import { Activity, Bookmark, Check, Copy } from 'lucide-react';

interface ResultCardProps {
  title: string;
  subtitle?: string;
  badge?: string;
  text: string;
  variant?: 'grammar' | 'tone';
  isCopied: boolean;
  onCopy: () => void;
  isSaved?: boolean;
  onSave?: () => void;
  onAnalyzeTone?: () => void;
}

export function ResultCard({
  title,
  subtitle,
  badge,
  text,
  variant = 'tone',
  isCopied,
  onCopy,
  isSaved = false,
  onSave,
  onAnalyzeTone,
}: ResultCardProps) {
  const isGrammar = variant === 'grammar';

  return (
    <article
      className={`surface-3d surface-3d-interactive animate-surface-in rounded-2xl border p-5 ${
        isGrammar ? 'border-emerald-200/90 ring-1 ring-emerald-500/10 dark:border-emerald-700/60 dark:ring-emerald-500/20' : ''
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">{title}</h3>
            {badge && (
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  isGrammar
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-[#94A3B8]'
                }`}
              >
                {badge}
              </span>
            )}
          </div>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">{subtitle}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onAnalyzeTone && text.trim().length > 0 && (
            <button
              type="button"
              onClick={onAnalyzeTone}
              className="btn-3d-secondary inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 dark:border-[#263248] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]"
            >
              <Activity className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              Analyze Tone
            </button>
          )}

          {onSave && (
            <button
              type="button"
              onClick={onSave}
              className={`btn-3d-secondary inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                isSaved
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : 'border-slate-200 text-slate-700 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]'
              }`}
            >
              <Bookmark className={`h-3.5 w-3.5 ${isSaved ? 'fill-indigo-600 dark:fill-indigo-400' : ''}`} />
              {isSaved ? 'Saved' : 'Save'}
            </button>
          )}

          <button
            type="button"
            onClick={onCopy}
            className={`btn-3d-secondary inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
              isCopied
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-700/60 dark:bg-emerald-950/50 dark:text-emerald-300'
                : 'border-slate-200 text-slate-700 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]'
            }`}
          >
            {isCopied ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy
              </>
            )}
          </button>
        </div>
      </div>

      <p className="mt-3.5 whitespace-pre-wrap text-[15px] leading-relaxed text-slate-800 dark:text-slate-200">
        {text}
      </p>
    </article>
  );
}
