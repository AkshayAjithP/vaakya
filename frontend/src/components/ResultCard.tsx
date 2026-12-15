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
      className={`surface-3d surface-3d-interactive animate-surface-in rounded-xl border border-l-4 p-5 ${
        isGrammar
          ? 'border-[#B7C8C2] border-l-[#002D37] dark:border-emerald-700/60 dark:border-l-emerald-500'
          : 'border-[#D9C9B5] border-l-[#F7A724] dark:border-[#263248] dark:border-l-indigo-500'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-editorial text-base font-semibold text-[#002D37] dark:font-sans dark:text-sm dark:text-[#F1F5F9]">{title}</h3>
            {badge && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  isGrammar
                    ? 'bg-[#B7C8C2]/45 text-[#002D37] dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-[#F5E2C8] text-[#002D37] dark:bg-slate-800 dark:text-[#94A3B8]'
                }`}
              >
                {badge}
              </span>
            )}
          </div>
          {subtitle && <p className="mt-0.5 text-xs text-[#435C61] dark:text-[#94A3B8]">{subtitle}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onAnalyzeTone && text.trim().length > 0 && (
            <button
              type="button"
              onClick={onAnalyzeTone}
              className="btn-3d-secondary inline-flex items-center gap-1.5 rounded-lg border border-[#D9C9B5] px-3 py-1.5 text-xs font-semibold text-[#002D37] dark:border-[#263248] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]"
            >
              <Activity className="h-3.5 w-3.5 text-[#002D37] dark:text-indigo-400" />
              Analyze Tone
            </button>
          )}

          {onSave && (
            <button
              type="button"
              onClick={onSave}
              className={`btn-3d-secondary inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                isSaved
                  ? 'border-[#002D37] bg-[#F7A724] text-[#002D37] dark:border-indigo-500/40 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : 'border-[#D9C9B5] text-[#002D37] dark:border-[#263248] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]'
              }`}
            >
              <Bookmark className={`h-3.5 w-3.5 ${isSaved ? 'fill-[#002D37] text-[#002D37] dark:fill-indigo-400 dark:text-indigo-300' : ''}`} />
              {isSaved ? 'Saved' : 'Save'}
            </button>
          )}

          <button
            type="button"
            onClick={onCopy}
            className={`btn-3d-secondary inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              isCopied
                ? 'border-[#002D37] bg-[#B7C8C2]/55 text-[#002D37] dark:border-emerald-700/60 dark:bg-emerald-950/50 dark:text-emerald-300'
                : 'border-[#D9C9B5] text-[#002D37] dark:border-[#263248] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]'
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

      <p className="mt-3.5 whitespace-pre-wrap rounded-xl border border-[#D9C9B5] bg-white/95 p-3.5 text-[15px] leading-relaxed text-[#002D37] shadow-2xs dark:border-[#263248] dark:bg-[#0D1526]/70 dark:text-slate-200 dark:shadow-none">
        {text}
      </p>
    </article>
  );
}
