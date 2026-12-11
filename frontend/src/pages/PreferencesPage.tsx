import { BarChart3, Check, Loader2, Palette, Save, Sliders } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ThemeToggle } from '../components/ThemeToggle';
import {
  ApiError,
  fetchAvailableModels,
  fetchPreferences,
  fetchUsageSummary,
  updatePreferences,
} from '../services/api';
import type {
  AIModelUserItem,
  ToneId,
  UsageSummary,
  UserPreferences,
  WorkspaceMode,
} from '../types/writing';
import { AVAILABLE_TONES } from '../utils/tones';

interface PreferencesPageProps {
  isAuthenticated: boolean;
  onOpenAuth: () => void;
  onPreferencesSaved: (prefs: UserPreferences) => void;
}

export function PreferencesPage({
  isAuthenticated,
  onOpenAuth,
  onPreferencesSaved,
}: PreferencesPageProps) {
  const [preferredTones, setPreferredTones] = useState<ToneId[]>([
    'natural',
    'polite',
    'professional',
  ]);
  const [defaultMode, setDefaultMode] = useState<WorkspaceMode>('grammar');
  const [preferredModel, setPreferredModel] = useState('');
  const [availableModels, setAvailableModels] = useState<AIModelUserItem[]>([]);
  const [defaultModelId, setDefaultModelId] = useState<string>('');
  const [autoExplain, setAutoExplain] = useState(false);
  const [compactView, setCompactView] = useState(false);
  const [usage, setUsage] = useState<UsageSummary | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!isAuthenticated) return;
    setIsLoading(true);
    setError(null);
    try {
      const [prefs, usageData, modelsData] = await Promise.all([
        fetchPreferences(),
        fetchUsageSummary(),
        fetchAvailableModels().catch(() => null),
      ]);
      setPreferredTones(prefs.preferred_tones);
      setDefaultMode(prefs.default_mode);
      setPreferredModel(prefs.preferred_model ?? '');
      if (modelsData) {
        setAvailableModels(modelsData.items);
        setDefaultModelId(modelsData.default_model_id);
      }
      setAutoExplain(prefs.auto_explain);
      setCompactView(prefs.compact_view);
      setUsage(usageData);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load preferences.');
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) void loadData();
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [isAuthenticated, loadData]);

  const toggleTone = (tone: ToneId) => {
    setPreferredTones((prev) =>
      prev.includes(tone) ? prev.filter((t) => t !== tone) : [...prev, tone],
    );
  };

  const handleSave = async () => {
    setIsSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      const updated = await updatePreferences({
        preferred_tones: preferredTones,
        default_mode: defaultMode,
        preferred_model: preferredModel.trim() || null,
        auto_explain: autoExplain,
        compact_view: compactView,
      });
      onPreferencesSaved(updated);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2000);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save preferences.');
    } finally {
      setIsSaving(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-[#263248] dark:bg-[#111827]">
        <Sliders className="mx-auto h-8 w-8 text-slate-400 dark:text-slate-500" />
        <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-[#F1F5F9]">
          Sign in to manage Preferences &amp; Usage
        </h2>
        <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-[#94A3B8]">
          Customize your default writing tones, workspace mode, and track your AI token usage.
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="mt-4 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
        >
          Sign In / Create Account
        </button>
      </section>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12 text-xs text-slate-500 dark:text-[#94A3B8]">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading preferences…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="surface-3d rounded-2xl border p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Palette className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
              Appearance
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
              Choose Light, Dark, or System to automatically follow your device theme.
            </p>
          </div>
        </div>
        <ThemeToggle variant="cards" />
      </section>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      <section className="surface-3d rounded-2xl border p-5 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-[#263248]">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">Writing Preferences</h2>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
              Defaults applied automatically when you open Writing Studio.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={isSaving}
            className="btn-3d-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium text-white disabled:opacity-60"
          >
            {savedNotice ? (
              <>
                <Check className="h-3.5 w-3.5" /> Saved
              </>
            ) : (
              <>
                <Save className="h-3.5 w-3.5" /> {isSaving ? 'Saving…' : 'Save Preferences'}
              </>
            )}
          </button>
        </div>

        <div>
          <p className="text-xs font-medium text-slate-700 dark:text-slate-300">Preferred Writing Tones</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {AVAILABLE_TONES.map((tone) => {
              const active = preferredTones.includes(tone.id);
              return (
                <button
                  key={tone.id}
                  type="button"
                  onClick={() => toggleTone(tone.id)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-800 dark:border-indigo-500/60 dark:bg-indigo-950/70 dark:text-indigo-200'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-[#263248] dark:bg-[#111827] dark:text-slate-300 dark:hover:bg-[#1C263B]'
                  }`}
                >
                  {tone.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Default Workspace Mode
            </label>
            <select
              value={defaultMode}
              onChange={(e) => setDefaultMode(e.target.value as WorkspaceMode)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-[#263248] dark:bg-[#0D1526] dark:text-[#F1F5F9]"
            >
              <option value="grammar">Grammar Correction</option>
              <option value="rephrase">Rephrase</option>
              <option value="shorten">Shorten</option>
              <option value="expand">Expand</option>
              <option value="improve_clarity">Improve Clarity</option>
              <option value="custom">Custom Instructions</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="preferred-ai-model"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Preferred AI Model
            </label>
            <select
              id="preferred-ai-model"
              value={preferredModel}
              onChange={(e) => setPreferredModel(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-[#263248] dark:bg-[#0D1526] dark:text-[#F1F5F9]"
            >
              <option value="">
                Use System Default{defaultModelId ? ` (${defaultModelId})` : ''}
              </option>
              {availableModels.map((model) => (
                <option key={model.id} value={model.model_id}>
                  {model.display_name} — {model.provider}
                  {model.is_default ? ' (Default)' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-6 pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={autoExplain}
              onChange={(e) => setAutoExplain(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 dark:border-[#263248] dark:bg-[#0D1526]"
            />
            Auto-load Grammar Explanations
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={compactView}
              onChange={(e) => setCompactView(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 dark:border-[#263248] dark:bg-[#0D1526]"
            />
            Compact Result Cards
          </label>
        </div>
      </section>

      {usage && (
        <section className="surface-3d rounded-2xl border p-5 space-y-4">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">AI Usage Summary</h2>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="inset-3d rounded-xl border border-slate-200/70 p-3 dark:border-[#263248]">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Total Requests</p>
              <p className="mt-1 text-base font-semibold text-slate-900 dark:text-[#F1F5F9]">
                {usage.total_requests}
              </p>
            </div>
            <div className="inset-3d rounded-xl border border-slate-200/70 p-3 dark:border-[#263248]">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Prompt Tokens</p>
              <p className="mt-1 text-base font-semibold text-slate-900 dark:text-[#F1F5F9]">
                {usage.total_prompt_tokens.toLocaleString()}
              </p>
            </div>
            <div className="inset-3d rounded-xl border border-slate-200/70 p-3 dark:border-[#263248]">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Completion Tokens</p>
              <p className="mt-1 text-base font-semibold text-slate-900 dark:text-[#F1F5F9]">
                {usage.total_completion_tokens.toLocaleString()}
              </p>
            </div>
            <div className="inset-3d rounded-xl border border-slate-200/70 p-3 dark:border-[#263248]">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Known Cost</p>
              <p className="mt-1 text-base font-semibold text-slate-900 dark:text-[#F1F5F9]">
                {usage.total_known_cost !== null && usage.total_known_cost !== undefined
                  ? `$${usage.total_known_cost.toFixed(6)}`
                  : 'N/A'}
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
