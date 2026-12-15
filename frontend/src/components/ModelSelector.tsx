import { AlertCircle, Check, Cpu, Loader2 } from 'lucide-react';
import type { AIModelUserItem } from '../types/writing';

interface ModelSelectorProps {
  models: AIModelUserItem[];
  selectedModelId: string;
  isLoading?: boolean;
  isSaving?: boolean;
  savedNotice?: boolean;
  error?: string | null;
  onSelectModel: (modelId: string) => void;
}

export function ModelSelector({
  models,
  selectedModelId,
  isLoading = false,
  isSaving = false,
  savedNotice = false,
  error = null,
  onSelectModel,
}: ModelSelectorProps) {
  if (isLoading) {
    return (
      <div
        aria-label="Loading AI models"
        className="badge-3d inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-500 dark:border-[#263248] dark:bg-[#111827] dark:text-[#94A3B8]"
      >
        <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600 dark:text-indigo-400" />
        <span>Loading models…</span>
      </div>
    );
  }

  if (models.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="badge-3d inline-flex items-center gap-1.5 rounded-full border border-[#D9C9B5] bg-[#FFF8EE] px-2.5 py-1 text-xs text-[#002D37] dark:border-[#263248] dark:bg-[#161F33] dark:text-[#F1F5F9]">
        {isSaving ? (
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#002D37] dark:text-indigo-400" />
        ) : savedNotice ? (
          <Check className="h-3.5 w-3.5 shrink-0 text-[#002D37] dark:text-emerald-400" />
        ) : (
          <Cpu className="h-3.5 w-3.5 shrink-0 text-[#002D37] dark:text-indigo-400" />
        )}
        <select
          aria-label="Select AI model"
          value={selectedModelId}
          disabled={isSaving}
          onChange={(e) => onSelectModel(e.target.value)}
          className="max-w-[180px] cursor-pointer truncate bg-transparent pr-1 text-xs font-semibold text-[#002D37] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 dark:text-[#F1F5F9] sm:max-w-[230px]"
        >
          {models.map((item) => (
            <option key={item.id} value={item.model_id}>
              {item.display_name} ({item.provider})
              {item.is_default ? ' • Default' : ''}
            </option>
          ))}
        </select>
      </div>
      {error && (
        <span
          role="alert"
          className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600"
        >
          <AlertCircle className="h-3 w-3 shrink-0" />
          {error}
        </span>
      )}
    </div>
  );
}
