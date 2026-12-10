import { Bookmark, Check, Copy } from 'lucide-react';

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
}: ResultCardProps) {
  const isGrammar = variant === 'grammar';

  return (
    <article
      className={`rounded-2xl border bg-white p-5 shadow-xs transition ${
        isGrammar ? 'border-emerald-200 ring-1 ring-emerald-500/10' : 'border-slate-200'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
            {badge && (
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  isGrammar
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {badge}
              </span>
            )}
          </div>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
        </div>

        <div className="flex items-center gap-2">
          {onSave && (
            <button
              type="button"
              onClick={onSave}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                isSaved
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Bookmark className={`h-3.5 w-3.5 ${isSaved ? 'fill-indigo-600' : ''}`} />
              {isSaved ? 'Saved' : 'Save'}
            </button>
          )}

          <button
            type="button"
            onClick={onCopy}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              isCopied
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900'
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

      <p className="mt-3.5 whitespace-pre-wrap text-[15px] leading-relaxed text-slate-800">
        {text}
      </p>
    </article>
  );
}
