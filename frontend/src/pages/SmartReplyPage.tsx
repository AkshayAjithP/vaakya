import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Eraser,
  ListPlus,
  Loader2,
  MessageSquareText,
  Plus,
  RefreshCw,
  Reply,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useState, type KeyboardEvent } from 'react';
import writingStudioEmptyImg from '../assets/illustrations/writing-studio-empty.png';
import { ResponseTimeBadge } from '../components/ResponseTimeBadge';
import { VoiceInputButton } from '../components/VoiceInputButton';
import { VoiceStatusBanner } from '../components/VoiceStatusBanner';
import { useCopyToClipboard } from '../hooks/useCopyToClipboard';
import {
  SPEECH_LANGUAGE_CODES,
  useSpeechRecognition,
} from '../hooks/useSpeechRecognition';
import { ApiError, generateSmartReply } from '../services/api';
import type { ReplyTone, SmartReplyResponse } from '../types/writing';
import { measureAsync } from '../utils/timing';

const REPLY_TONES: { id: ReplyTone; label: string }[] = [
  { id: 'professional', label: 'Professional' },
  { id: 'formal', label: 'Formal' },
  { id: 'friendly', label: 'Friendly' },
  { id: 'polite', label: 'Polite' },
  { id: 'casual', label: 'Casual' },
  { id: 'confident', label: 'Confident' },
  { id: 'diplomatic', label: 'Diplomatic' },
  { id: 'concise', label: 'Concise' },
];

const MAX_INCOMING_CHARS = 5000;
const MAX_INTENTION_CHARS = 2000;
const MAX_POINT_CHARS = 300;
const MAX_POINTS_COUNT = 20;

export function SmartReplyPage() {
  const [incomingMessage, setIncomingMessage] = useState('');
  const [pointDraft, setPointDraft] = useState('');
  const [keyPoints, setKeyPoints] = useState<string[]>([]);
  const [intendedReply, setIntendedReply] = useState('');
  const [tone, setTone] = useState<ReplyTone>('professional');

  const [validationError, setValidationError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const [generatedMeta, setGeneratedMeta] = useState<Pick<
    SmartReplyResponse,
    'model_used' | 'is_mock' | 'tone' | 'needs_clarification' | 'clarification_note'
  > | null>(null);
  const [responseTimeMs, setResponseTimeMs] = useState<number | null>(null);
  const [editedReply, setEditedReply] = useState('');

  const { copiedKey, copyText } = useCopyToClipboard();

  const incomingSpeech = useSpeechRecognition({
    value: incomingMessage,
    onTextChange: (next) => {
      setIncomingMessage(next);
      setValidationError(null);
    },
    lang: SPEECH_LANGUAGE_CODES.english,
    maxLength: MAX_INCOMING_CHARS,
  });

  const pointSpeech = useSpeechRecognition({
    value: pointDraft,
    onTextChange: (next) => {
      setPointDraft(next);
      setValidationError(null);
    },
    lang: SPEECH_LANGUAGE_CODES.english,
    maxLength: MAX_POINT_CHARS,
  });

  const intentionSpeech = useSpeechRecognition({
    value: intendedReply,
    onTextChange: (next) => {
      setIntendedReply(next);
      setValidationError(null);
    },
    lang: SPEECH_LANGUAGE_CODES.english,
    maxLength: MAX_INTENTION_CHARS,
  });

  useEffect(() => {
    if (isLoading) {
      if (incomingSpeech.isListening) incomingSpeech.stop();
      if (pointSpeech.isListening) pointSpeech.stop();
      if (intentionSpeech.isListening) intentionSpeech.stop();
    }
  }, [isLoading, incomingSpeech, pointSpeech, intentionSpeech]);

  const handleLoadExample = () => {
    setIncomingMessage(
      'Can you share the project status and testing completion date?',
    );
    setKeyPoints([
      'Development completed.',
      'Testing ongoing.',
      'Two issues identified.',
      'Expected completion Monday.',
      'Final update will be shared.',
    ]);
    setPointDraft('');
    setIntendedReply('');
    setValidationError(null);
    setApiError(null);
  };

  const handleClearAll = () => {
    setIncomingMessage('');
    setPointDraft('');
    setKeyPoints([]);
    setIntendedReply('');
    setValidationError(null);
    setApiError(null);
    setGeneratedMeta(null);
    setResponseTimeMs(null);
    setEditedReply('');
  };

  const handleAddPoint = () => {
    const cleaned = pointDraft.trim();
    if (!cleaned) return;
    if (keyPoints.length >= MAX_POINTS_COUNT) {
      setValidationError(`You can add up to ${MAX_POINTS_COUNT} key points.`);
      return;
    }
    if (cleaned.length > MAX_POINT_CHARS) {
      setValidationError(
        `Each key point must be ${MAX_POINT_CHARS} characters or fewer.`,
      );
      return;
    }
    setKeyPoints((prev) => [...prev, cleaned]);
    setPointDraft('');
    setValidationError(null);
  };

  const handlePointKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      handleAddPoint();
    }
  };

  const handleRemovePoint = (index: number) => {
    setKeyPoints((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleMovePoint = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= keyPoints.length) return;
    setKeyPoints((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handleGenerate = async (overrideTone?: ReplyTone) => {
    if (isLoading) return;

    const cleanIncoming = incomingMessage.trim();
    const cleanIntention = intendedReply.trim();
    const pendingDraft = pointDraft.trim();
    const effectivePoints =
      pendingDraft && keyPoints.length < MAX_POINTS_COUNT
        ? [...keyPoints, pendingDraft]
        : keyPoints;

    if (!cleanIncoming) {
      setValidationError('Please paste or enter the incoming message.');
      return;
    }
    if (!cleanIntention && effectivePoints.length === 0) {
      setValidationError(
        'Please add at least one key point or describe your intended reply.',
      );
      return;
    }

    if (pendingDraft && keyPoints.length < MAX_POINTS_COUNT) {
      setKeyPoints(effectivePoints);
      setPointDraft('');
    }

    const activeTone = overrideTone ?? tone;
    setValidationError(null);
    setApiError(null);
    setResponseTimeMs(null);
    setIsLoading(true);

    try {
      const { data: response, durationMs } = await measureAsync(() =>
        generateSmartReply({
          incoming_message: cleanIncoming,
          intended_reply: cleanIntention || null,
          key_points: effectivePoints,
          tone: activeTone,
        }),
      );
      setGeneratedMeta({
        model_used: response.model_used,
        is_mock: response.is_mock,
        tone: response.tone,
        needs_clarification: response.needs_clarification,
        clarification_note: response.clarification_note,
      });
      setResponseTimeMs(durationMs);
      setEditedReply(response.reply);
    } catch (err) {
      setApiError(
        err instanceof ApiError
          ? err.message
          : 'Unable to generate reply. Please check your connection and try again.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="surface-3d rounded-2xl border">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3 dark:border-[#263248]">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-[#94A3B8]">
            <MessageSquareText className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <span>Incoming Message</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <VoiceInputButton
              status={incomingSpeech.status}
              isSupported={incomingSpeech.isSupported}
              disabled={isLoading}
              fieldLabel="incoming message"
              onStart={incomingSpeech.start}
              onStop={incomingSpeech.stop}
            />
            {!incomingMessage && (
              <button
                type="button"
                onClick={handleLoadExample}
                disabled={isLoading}
                className="btn-3d-secondary rounded-lg px-2.5 py-1 text-xs font-medium text-slate-600 disabled:opacity-50 dark:text-[#94A3B8]"
              >
                Try Example
              </button>
            )}
            {(incomingMessage || intendedReply || keyPoints.length > 0) && (
              <button
                type="button"
                onClick={() => {
                  if (incomingSpeech.isListening) incomingSpeech.stop();
                  if (pointSpeech.isListening) pointSpeech.stop();
                  if (intentionSpeech.isListening) intentionSpeech.stop();
                  handleClearAll();
                }}
                disabled={isLoading}
                className="btn-3d-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-600 disabled:opacity-50 dark:text-[#94A3B8]"
              >
                <Eraser className="h-3.5 w-3.5" />
                Clear
              </button>
            )}
          </div>
        </div>

        <div className="p-5">
          <textarea
            id="incoming-message"
            value={incomingMessage}
            onChange={(e) => {
              setIncomingMessage(e.target.value);
              setValidationError(null);
            }}
            maxLength={MAX_INCOMING_CHARS}
            rows={4}
            disabled={isLoading}
            placeholder="Paste the email, Slack, Teams, or WhatsApp message you received..."
            className="inset-3d w-full resize-y rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:opacity-60 dark:border-[#263248] dark:text-[#F1F5F9] dark:placeholder:text-slate-500 dark:focus:border-indigo-500 dark:focus:ring-indigo-500/20"
          />
          <VoiceStatusBanner
            status={incomingSpeech.status}
            errorCode={incomingSpeech.errorCode}
            interimTranscript={incomingSpeech.interimTranscript}
            onDismiss={incomingSpeech.resetStatus}
          />
          <div className="mt-1.5 flex justify-end text-xs text-slate-400 dark:text-slate-500">
            {incomingMessage.length.toLocaleString()} /{' '}
            {MAX_INCOMING_CHARS.toLocaleString()}
          </div>
        </div>
      </section>

      <section className="surface-3d rounded-2xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ListPlus className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
              Key Points to Include
            </h2>
          </div>
          <span className="badge-3d rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-500 dark:border-[#263248] dark:bg-[#111827] dark:text-[#94A3B8]">
            Optional if intended reply is clear
          </span>
        </div>

        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input
            id="key-point-input"
            type="text"
            value={pointDraft}
            onChange={(e) => {
              setPointDraft(e.target.value);
              setValidationError(null);
            }}
            onKeyDown={handlePointKeyDown}
            maxLength={MAX_POINT_CHARS}
            disabled={isLoading}
            placeholder="Add a point (e.g., Development completed, Expected completion Monday...)"
            className="inset-3d flex-1 rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:opacity-60 dark:border-[#263248] dark:text-[#F1F5F9] dark:placeholder:text-slate-500 dark:focus:border-indigo-500 dark:focus:ring-indigo-500/20"
          />
          <div className="flex items-center gap-2">
            <VoiceInputButton
              status={pointSpeech.status}
              isSupported={pointSpeech.isSupported}
              disabled={isLoading}
              compact
              fieldLabel="key point"
              onStart={pointSpeech.start}
              onStop={pointSpeech.stop}
              className="py-2 px-2.5"
            />
            <button
              type="button"
              onClick={() => {
                if (pointSpeech.isListening) pointSpeech.stop();
                handleAddPoint();
              }}
              disabled={isLoading || !pointDraft.trim()}
              className="btn-3d-secondary inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-initial dark:text-slate-200"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Point
            </button>
          </div>
        </div>

        <VoiceStatusBanner
          status={pointSpeech.status}
          errorCode={pointSpeech.errorCode}
          interimTranscript={pointSpeech.interimTranscript}
          onDismiss={pointSpeech.resetStatus}
        />

        {keyPoints.length > 0 && (
          <ol className="mt-3 space-y-2" aria-label="Key points list">
            {keyPoints.map((point, index) => (
              <li
                key={`${index}-${point}`}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-slate-50/70 px-3 py-2 text-sm text-slate-800 dark:border-[#263248] dark:bg-[#0D1526] dark:text-[#F1F5F9]"
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-indigo-50 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
                    {index + 1}
                  </span>
                  <span className="break-words">{point}</span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleMovePoint(index, -1)}
                    disabled={isLoading || index === 0}
                    aria-label={`Move point ${index + 1} up`}
                    className="rounded-lg p-1 text-slate-400 transition hover:bg-white hover:text-slate-700 disabled:opacity-30 dark:text-slate-500 dark:hover:bg-[#1C263B] dark:hover:text-[#F1F5F9]"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMovePoint(index, 1)}
                    disabled={isLoading || index === keyPoints.length - 1}
                    aria-label={`Move point ${index + 1} down`}
                    className="rounded-lg p-1 text-slate-400 transition hover:bg-white hover:text-slate-700 disabled:opacity-30 dark:text-slate-500 dark:hover:bg-[#1C263B] dark:hover:text-[#F1F5F9]"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemovePoint(index)}
                    disabled={isLoading}
                    aria-label={`Remove point ${index + 1}`}
                    className="rounded-lg p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30 dark:text-slate-500 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="surface-3d rounded-2xl border p-5 space-y-4">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="intended-reply"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]"
            >
              Your Intended Reply{' '}
              <span className="font-normal normal-case text-slate-400 dark:text-slate-500">
                (Optional if key points are added)
              </span>
            </label>
            <VoiceInputButton
              status={intentionSpeech.status}
              isSupported={intentionSpeech.isSupported}
              disabled={isLoading}
              fieldLabel="intended reply"
              onStart={intentionSpeech.start}
              onStop={intentionSpeech.stop}
            />
          </div>
          <textarea
            id="intended-reply"
            value={intendedReply}
            onChange={(e) => {
              setIntendedReply(e.target.value);
              setValidationError(null);
            }}
            maxLength={MAX_INTENTION_CHARS}
            rows={3}
            disabled={isLoading}
            placeholder="Describe your overall response or rough notes (e.g., Agree with proposal, ask for meeting tomorrow afternoon)..."
            className="inset-3d mt-1.5 w-full resize-y rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:opacity-60 dark:border-[#263248] dark:text-[#F1F5F9] dark:placeholder:text-slate-500 dark:focus:border-indigo-500 dark:focus:ring-indigo-500/20"
          />
          <VoiceStatusBanner
            status={intentionSpeech.status}
            errorCode={intentionSpeech.errorCode}
            interimTranscript={intentionSpeech.interimTranscript}
            onDismiss={intentionSpeech.resetStatus}
          />
        </div>

        <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
              Reply Tone
            </p>
            <div className="flex flex-wrap gap-2">
              {REPLY_TONES.map((item) => {
                const isSelected = tone === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTone(item.id)}
                    disabled={isLoading}
                    aria-pressed={isSelected}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-all duration-150 ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-50/90 text-indigo-700 shadow-[0_2px_6px_-1px_rgba(79,70,229,0.18),inset_0_1px_0_rgba(255,255,255,0.7)] dark:border-indigo-500/60 dark:bg-indigo-950/70 dark:text-indigo-200 dark:shadow-[0_2px_6px_-1px_rgba(99,102,241,0.25),inset_0_1px_0_rgba(255,255,255,0.08)]'
                        : 'border-slate-200/90 bg-white text-slate-600 shadow-2xs hover:-translate-y-[0.5px] hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-[#263248] dark:bg-[#111827] dark:text-slate-300 dark:hover:border-slate-600 dark:hover:bg-[#1C263B] dark:hover:text-[#F1F5F9]'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleGenerate()}
            disabled={isLoading}
            className="btn-3d-primary inline-flex shrink-0 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Generating…
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Generate Reply
              </>
            )}
          </button>
        </div>

        {validationError && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{validationError}</span>
          </div>
        )}
      </section>

      {apiError && (
        <div className="surface-3d animate-surface-in flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50/80 px-5 py-4 text-sm text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{apiError}</span>
          </div>
          <button
            type="button"
            onClick={() => void handleGenerate()}
            disabled={isLoading}
            className="btn-3d-secondary rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 dark:border-rose-700/60 dark:bg-[#161F33] dark:text-rose-300"
          >
            Retry
          </button>
        </div>
      )}

      {generatedMeta ? (
        <section className="surface-3d animate-surface-in rounded-2xl border">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5 dark:border-[#263248]">
            <div className="flex items-center gap-2">
              <Reply className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                Generated Reply
              </h2>
              <span className="badge-3d rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium capitalize text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-950/70 dark:text-indigo-300">
                {generatedMeta.tone}
              </span>
              <span className="badge-3d rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-500 dark:border-[#263248] dark:bg-[#111827] dark:text-[#94A3B8]">
                {generatedMeta.is_mock ? 'Mock' : generatedMeta.model_used}
              </span>
              <ResponseTimeBadge durationMs={responseTimeMs} />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void copyText('smart-reply', editedReply.trim())}
                disabled={!editedReply.trim()}
                className="btn-3d-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-50 dark:text-slate-200"
              >
                {copiedKey === 'smart-reply' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Reply
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleGenerate()}
                disabled={isLoading}
                className="btn-3d-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-50 dark:text-slate-200"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Regenerate
              </button>
            </div>
          </div>

          <div className="space-y-3 p-5">
            {generatedMeta.needs_clarification && generatedMeta.clarification_note && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-300">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>{generatedMeta.clarification_note}</span>
              </div>
            )}

            <textarea
              aria-label="Generated reply text"
              value={editedReply}
              onChange={(e) => setEditedReply(e.target.value)}
              rows={6}
              className="inset-3d w-full resize-y rounded-xl border border-slate-200 px-3.5 py-3 text-sm leading-relaxed text-slate-800 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100 dark:border-[#263248] dark:text-[#F1F5F9] dark:focus:border-indigo-500 dark:focus:ring-indigo-500/20"
            />
          </div>
        </section>
      ) : (
        !isLoading && (
          <section className="surface-3d flex flex-col items-center rounded-2xl border px-6 py-10 text-center">
            <img
              src={writingStudioEmptyImg}
              alt="Smart reply workspace illustration"
              loading="lazy"
              className="mb-4 h-28 w-28 rounded-2xl object-contain opacity-90 dark:bg-slate-800/40 dark:p-2 dark:ring-1 dark:ring-slate-700/60"
            />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
              Ready to craft your reply
            </h3>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500 dark:text-[#94A3B8]">
              Paste the incoming message above, add key points to include or
              describe your intended reply, choose a tone, and generate a
              ready-to-send response.
            </p>
          </section>
        )
      )}
    </div>
  );
}
