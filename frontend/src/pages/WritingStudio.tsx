import { Loader2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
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
import { ToneAnalyzerPage } from './ToneAnalyzerPage';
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
import { measureAsync } from '../utils/timing';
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
  const [correctionDurationMs, setCorrectionDurationMs] = useState<number | null>(null);
  const [transformResult, setTransformResult] = useState<TransformationResponse | null>(
    null,
  );
  const [transformDurationMs, setTransformDurationMs] = useState<number | null>(null);
  const [explanationResult, setExplanationResult] = useState<ExplanationResponse | null>(
    null,
  );
  const [explanationDurationMs, setExplanationDurationMs] = useState<number | null>(null);
  const [isExplaining, setIsExplaining] = useState(false);
  const submitRequestIdRef = useRef(0);
  const explainRequestIdRef = useRef(0);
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
  const [pendingToneText, setPendingToneText] = useState<string | null>(null);

  const handleAnalyzeToneFromResult = (generatedText: string) => {
    if (!generatedText.trim()) {
      return;
    }
    setPendingToneText(generatedText);
    setActivePage('tone-analyzer');
  };

  const handleInitialToneTextConsumed = useCallback(() => {
    setPendingToneText(null);
  }, []);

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
    submitRequestIdRef.current += 1;
    explainRequestIdRef.current += 1;
    setInputText('');
    setValidationError(null);
    setInstructionsError(null);
    setApiError(null);
    setResult(null);
    setCorrectionDurationMs(null);
    setTransformResult(null);
    setTransformDurationMs(null);
    setExplanationResult(null);
    setExplanationDurationMs(null);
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

    const reqId = ++submitRequestIdRef.current;
    setValidationError(null);
    setInstructionsError(null);
    setApiError(null);
    setSavedKeys({});
    setIsLoading(true);
    if (activeMode === 'grammar') {
      setCorrectionDurationMs(null);
    } else {
      setTransformDurationMs(null);
    }

    try {
      if (activeMode === 'grammar') {
        explainRequestIdRef.current += 1;
        setExplanationResult(null);
        setExplanationDurationMs(null);
        setExplanationError(null);
        setIsExplanationOpen(false);
        const { data: response, durationMs } = await measureAsync(() =>
          correctText({
            text: trimmed,
            tones: selectedTones,
          }),
        );
        if (reqId !== submitRequestIdRef.current) return;
        setResult(response);
        setCorrectionDurationMs(durationMs);
      } else {
        const { data: response, durationMs } = await measureAsync(() =>
          transformText({
            text: trimmed,
            operation: activeMode,
            ...(activeMode === 'custom' ? { instructions: trimmedInstructions } : {}),
          }),
        );
        if (reqId !== submitRequestIdRef.current) return;
        setTransformResult(response);
        setTransformDurationMs(durationMs);
      }
      setApiStatus('online');
    } catch (err) {
      if (reqId !== submitRequestIdRef.current) return;
      if (err instanceof ApiError) {
        setApiError(err.message);
      } else {
        setApiError(
          'Unable to reach the Vaakya backend. Make sure the FastAPI server is running on port 8000.',
        );
        setApiStatus('offline');
      }
    } finally {
      if (reqId === submitRequestIdRef.current) {
        setIsLoading(false);
      }
    }
  };

  const handleExplain = async () => {
    if (!result) return;
    const reqId = ++explainRequestIdRef.current;
    setIsExplanationOpen(true);
    setExplanationError(null);
    setExplanationDurationMs(null);
    setIsExplaining(true);

    try {
      const { data: explanation, durationMs } = await measureAsync(() =>
        explainCorrections({
          original_text: result.original_text,
          corrected_text: result.grammar_only,
        }),
      );
      if (reqId !== explainRequestIdRef.current) return;
      setExplanationResult(explanation);
      setExplanationDurationMs(durationMs);
    } catch (err) {
      if (reqId !== explainRequestIdRef.current) return;
      if (err instanceof ApiError) {
        setExplanationError(err.message);
      } else {
        setExplanationError(
          'Unable to reach the Vaakya backend for explanations.',
        );
      }
    } finally {
      if (reqId === explainRequestIdRef.current) {
        setIsExplaining(false);
      }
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
      <div className="vaakya-light-canvas flex min-h-screen items-center justify-center px-4 dark:bg-[#0B1120]">
        <div className="surface-3d flex items-center gap-3 rounded-xl border px-6 py-4 text-sm font-semibold text-[#002D37] dark:text-[#F1F5F9]">
          <Loader2 className="h-4 w-4 animate-spin text-[#002D37] dark:text-indigo-400" />
          <span>Verifying session…</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <GoogleSignInGate />;
  }

  return (
    <div className="vaakya-light-canvas flex min-h-screen dark:bg-[#0B1120]">
      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        activePage={activePage}
        onNavigate={(page) => {
          setPendingToneText(null);
          setActivePage(page);
        }}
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
                durationMs={
                  activeMode === 'grammar' ? correctionDurationMs : transformDurationMs
                }
                isLoading={isLoading}
                error={apiError}
                onRetry={() => void handleSubmit()}
                explanationResult={explanationResult}
                explanationDurationMs={explanationDurationMs}
                isExplaining={isExplaining}
                explanationError={explanationError}
                isExplanationOpen={isExplanationOpen}
                onExplain={() => void handleExplain()}
                onToggleExplanation={() => setIsExplanationOpen((prev) => !prev)}
                savedKeys={savedKeys}
                onSaveResult={(key, payload) => void handleSaveResult(key, payload)}
                onAnalyzeTone={handleAnalyzeToneFromResult}
              />
            </>
          )}

          {activePage === 'email' && <EmailWriterPage />}

          {activePage === 'smart-reply' && <SmartReplyPage />}

          {activePage === 'tone-analyzer' && (
            <ToneAnalyzerPage
              initialText={pendingToneText}
              onInitialTextConsumed={handleInitialToneTextConsumed}
              onProceedToRewrite={(text) => {
                setInputText(text);
                setActivePage('studio');
              }}
            />
          )}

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
