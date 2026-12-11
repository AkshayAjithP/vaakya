import { Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { GoogleSignInGate } from '../components/GoogleSignInGate';
import { Header } from '../components/Header';
import { ModeSelector } from '../components/ModeSelector';
import { ResultsSection } from '../components/ResultsSection';
import { Sidebar } from '../components/Sidebar';
import { ToneSelector } from '../components/ToneSelector';
import { TransformationPanel } from '../components/TransformationPanel';
import { WritingEditor } from '../components/WritingEditor';
import { AboutPage } from './AboutPage';
import { AdminPage } from './AdminPage';
import { EmailWriterPage } from './EmailWriterPage';
import { HistoryPage } from './HistoryPage';
import { PreferencesPage } from './PreferencesPage';
import { SavedPage } from './SavedPage';
import { SmartReplyPage } from './SmartReplyPage';
import { TranslatePage } from './TranslatePage';
import {
  ApiError,
  checkHealth,
  correctText,
  createSavedResult,
  explainCorrections,
  fetchAvailableModels,
  fetchPreferences,
  getCurrentUser,
  logoutUser,
  transformText,
  updatePreferences,
} from '../services/api';
import type {
  AIModelUserItem,
  AppPage,
  CorrectionResponse,
  ExplanationResponse,
  SavedResultCreate,
  ToneId,
  TransformationResponse,
  User,
  UserPreferences,
  WorkspaceMode,
} from '../types/writing';
import { AVAILABLE_TONES } from '../utils/tones';

export function WritingStudio() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activePage, setActivePage] = useState<AppPage>('studio');
  const [activeMode, setActiveMode] = useState<WorkspaceMode>('grammar');
  const [inputText, setInputText] = useState('');
  const [selectedTones, setSelectedTones] = useState<ToneId[]>([
    'natural',
    'polite',
    'professional',
  ]);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [customInstructions, setCustomInstructions] = useState('');
  const [instructionsError, setInstructionsError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<CorrectionResponse | null>(null);
  const [transformResult, setTransformResult] = useState<TransformationResponse | null>(
    null,
  );
  const [explanationResult, setExplanationResult] = useState<ExplanationResponse | null>(
    null,
  );
  const [isExplaining, setIsExplaining] = useState(false);
  const [explanationError, setExplanationError] = useState<string | null>(null);
  const [isExplanationOpen, setIsExplanationOpen] = useState(false);
  const [savedKeys, setSavedKeys] = useState<Record<string, boolean>>({});
  const [apiStatus, setApiStatus] = useState<'checking' | 'online' | 'offline'>('checking');
  const [apiMode, setApiMode] = useState<string | undefined>(undefined);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [availableModels, setAvailableModels] = useState<AIModelUserItem[]>([]);
  const [effectiveModelId, setEffectiveModelId] = useState('');
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelSaving, setModelSaving] = useState(false);
  const [modelSavedNotice, setModelSavedNotice] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);
  const [userPrefs, setUserPrefs] = useState<UserPreferences | null>(null);

  const applyPreferences = (prefs: UserPreferences) => {
    setUserPrefs(prefs);
    setSelectedTones(prefs.preferred_tones);
    setActiveMode(prefs.default_mode);
  };

  const refreshModels = async () => {
    setModelsLoading(true);
    try {
      const res = await fetchAvailableModels();
      setAvailableModels(res.items);
      setEffectiveModelId(res.effective_model_id);
      setModelError(null);
    } catch {
      // Non-fatal if models endpoint fails
    } finally {
      setModelsLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    checkHealth()
      .then((health) => {
        if (!active) return;
        setApiStatus('online');
        setApiMode(health.mode);
      })
      .catch(() => {
        if (!active) return;
        setApiStatus('offline');
      });

    getCurrentUser()
      .then(async (currentUser) => {
        if (!active) return;
        setUser(currentUser);
        try {
          const [prefs, modelRes] = await Promise.all([
            fetchPreferences().catch(() => null),
            fetchAvailableModels().catch(() => null),
          ]);
          if (!active) return;
          if (prefs) applyPreferences(prefs);
          if (modelRes) {
            setAvailableModels(modelRes.items);
            setEffectiveModelId(modelRes.effective_model_id);
          }
        } catch {
          // Non-fatal
        }
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleSelectModel = async (newModelId: string) => {
    if (modelSaving) return;
    setModelSaving(true);
    setModelError(null);
    setModelSavedNotice(false);
    try {
      const basePrefs = userPrefs ?? (await fetchPreferences());
      const updated = await updatePreferences({
        preferred_tones: basePrefs.preferred_tones,
        default_mode: basePrefs.default_mode,
        preferred_model: newModelId || null,
        auto_explain: basePrefs.auto_explain,
        compact_view: basePrefs.compact_view,
      });
      setUserPrefs(updated);
      const refreshed = await fetchAvailableModels();
      setAvailableModels(refreshed.items);
      setEffectiveModelId(refreshed.effective_model_id);
      setModelSavedNotice(true);
      window.setTimeout(() => setModelSavedNotice(false), 1800);
    } catch (err) {
      setModelError(
        err instanceof ApiError ? err.message : 'Unable to update AI model.',
      );
    } finally {
      setModelSaving(false);
    }
  };

  const handleLogout = async () => {
    try {
      await logoutUser();
    } finally {
      setUser(null);
      setActivePage('studio');
      setSavedKeys({});
    }
  };

  const handleTextChange = (value: string) => {
    setInputText(value);
    if (validationError && value.trim().length > 0) {
      setValidationError(null);
    }
  };

  const handleClearText = () => {
    setInputText('');
    setValidationError(null);
    setInstructionsError(null);
    setApiError(null);
    setResult(null);
    setTransformResult(null);
    setExplanationResult(null);
    setExplanationError(null);
    setIsExplanationOpen(false);
    setSavedKeys({});
  };

  const handleSelectMode = (mode: WorkspaceMode) => {
    setActiveMode(mode);
    setValidationError(null);
    setInstructionsError(null);
    setApiError(null);
  };

  const handleInstructionsChange = (value: string) => {
    setCustomInstructions(value);
    if (instructionsError && value.trim().length > 0) {
      setInstructionsError(null);
    }
  };

  const handleToggleTone = (tone: ToneId) => {
    setSelectedTones((prev) =>
      prev.includes(tone) ? prev.filter((item) => item !== tone) : [...prev, tone],
    );
  };

  const handleSelectAllTones = () => {
    setSelectedTones(AVAILABLE_TONES.map((tone) => tone.id));
  };

  const handleClearTones = () => {
    setSelectedTones([]);
  };

  const handleSubmit = async () => {
    const trimmed = inputText.trim();
    if (!trimmed) {
      setValidationError('Please enter a sentence or paragraph before processing.');
      return;
    }

    const trimmedInstructions = customInstructions.trim();
    if (activeMode === 'custom' && !trimmedInstructions) {
      setInstructionsError('Please enter custom instructions for how to rewrite your text.');
      return;
    }

    setValidationError(null);
    setInstructionsError(null);
    setApiError(null);
    setSavedKeys({});
    setIsLoading(true);

    try {
      if (activeMode === 'grammar') {
        setExplanationResult(null);
        setExplanationError(null);
        setIsExplanationOpen(false);
        const response = await correctText({
          text: trimmed,
          tones: selectedTones,
        });
        setResult(response);
      } else {
        const response = await transformText({
          text: trimmed,
          operation: activeMode,
          ...(activeMode === 'custom' ? { instructions: trimmedInstructions } : {}),
        });
        setTransformResult(response);
      }
      setApiStatus('online');
    } catch (err) {
      if (err instanceof ApiError) {
        setApiError(err.message);
      } else {
        setApiError(
          'Unable to reach the Akshara Spudatha backend. Make sure the FastAPI server is running on port 8000.',
        );
        setApiStatus('offline');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleExplain = async () => {
    if (!result) return;
    setIsExplanationOpen(true);
    setExplanationError(null);
    setIsExplaining(true);

    try {
      const explanation = await explainCorrections({
        original_text: result.original_text,
        corrected_text: result.grammar_only,
      });
      setExplanationResult(explanation);
    } catch (err) {
      if (err instanceof ApiError) {
        setExplanationError(err.message);
      } else {
        setExplanationError(
          'Unable to reach the Akshara Spudatha backend for explanations.',
        );
      }
    } finally {
      setIsExplaining(false);
    }
  };

  const handleSaveResult = async (key: string, payload: SavedResultCreate) => {
    if (!user) {
      return;
    }
    try {
      await createSavedResult(payload);
      setSavedKeys((prev) => ({ ...prev, [key]: true }));
    } catch {
      // Ignore transient save error
    }
  };

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F9FB] px-4">
        <div className="surface-3d flex items-center gap-3 rounded-2xl border px-6 py-4 text-sm font-medium text-slate-700">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
          <span>Verifying session…</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <GoogleSignInGate />;
  }

  return (
    <div className="flex min-h-screen bg-[#F8F9FB]">
      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        activePage={activePage}
        onNavigate={setActivePage}
        onSelectSample={(sample) => {
          setInputText(sample);
          setValidationError(null);
          setApiError(null);
        }}
        user={user}
        onOpenAuth={() => undefined}
        onLogout={() => void handleLogout()}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          onOpenSidebar={() => setSidebarOpen(true)}
          apiStatus={apiStatus}
          apiMode={apiMode}
          activePage={activePage}
          user={user}
          onOpenAuth={() => undefined}
          availableModels={availableModels}
          selectedModelId={effectiveModelId}
          modelsLoading={modelsLoading}
          modelSaving={modelSaving}
          modelSavedNotice={modelSavedNotice}
          modelError={modelError}
          onSelectModel={(id) => void handleSelectModel(id)}
        />

        <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {activePage === 'studio' && (
            <>
              <ModeSelector
                activeMode={activeMode}
                onSelectMode={handleSelectMode}
                disabled={isLoading}
              />

              <WritingEditor
                value={inputText}
                onChange={handleTextChange}
                onClear={handleClearText}
                validationError={validationError}
                disabled={isLoading}
              />

              {activeMode === 'grammar' ? (
                <ToneSelector
                  selectedTones={selectedTones}
                  onToggleTone={handleToggleTone}
                  onSelectAll={handleSelectAllTones}
                  onClearSelection={handleClearTones}
                  onSubmit={() => void handleSubmit()}
                  isLoading={isLoading}
                />
              ) : (
                <TransformationPanel
                  operation={activeMode}
                  instructions={customInstructions}
                  onInstructionsChange={handleInstructionsChange}
                  instructionsError={instructionsError}
                  onSubmit={() => void handleSubmit()}
                  isLoading={isLoading}
                />
              )}

              <ResultsSection
                mode={activeMode}
                result={result}
                transformResult={transformResult}
                isLoading={isLoading}
                error={apiError}
                onRetry={() => void handleSubmit()}
                explanationResult={explanationResult}
                isExplaining={isExplaining}
                explanationError={explanationError}
                isExplanationOpen={isExplanationOpen}
                onExplain={() => void handleExplain()}
                onToggleExplanation={() => setIsExplanationOpen((prev) => !prev)}
                savedKeys={savedKeys}
                onSaveResult={(key, payload) => void handleSaveResult(key, payload)}
              />
            </>
          )}

          {activePage === 'email' && <EmailWriterPage />}

          {activePage === 'smart-reply' && <SmartReplyPage />}

          {activePage === 'translate' && <TranslatePage />}

          {activePage === 'history' && (
            <HistoryPage
              isAuthenticated={Boolean(user)}
              onOpenAuth={() => undefined}
            />
          )}

          {activePage === 'saved' && (
            <SavedPage
              isAuthenticated={Boolean(user)}
              onOpenAuth={() => undefined}
            />
          )}

          {activePage === 'preferences' && (
            <PreferencesPage
              isAuthenticated={Boolean(user)}
              onOpenAuth={() => undefined}
              onPreferencesSaved={(prefs) => {
                applyPreferences(prefs);
                void refreshModels();
              }}
            />
          )}

          {activePage === 'admin' && user.role === 'admin' && (
            <AdminPage
              currentUserEmail={user.email}
              onModelsChanged={() => void refreshModels()}
            />
          )}

          {activePage === 'about' && <AboutPage />}
        </main>
      </div>
    </div>
  );
}
