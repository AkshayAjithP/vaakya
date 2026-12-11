import { Clock } from 'lucide-react';
import { formatGenerationTime } from '../utils/timing';

interface ResponseTimeBadgeProps {
  durationMs: number | null | undefined;
  className?: string;
}

export function ResponseTimeBadge({
  durationMs,
  className = '',
}: ResponseTimeBadgeProps) {
  if (durationMs === null || durationMs === undefined || !Number.isFinite(durationMs)) {
    return null;
  }

  const formatted = formatGenerationTime(durationMs);

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-slate-50/90 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:border-[#263248] dark:bg-[#111827] dark:text-[#94A3B8] ${className}`.trim()}
      aria-label={`Generated in ${formatted}`}
    >
      <Clock className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
      <span>Generated in {formatted}</span>
    </span>
  );
}
