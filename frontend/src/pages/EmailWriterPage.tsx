import {
  AlertCircle,
  AlertTriangle,
  Check,
  Copy,
  Eraser,
  Loader2,
  Mail,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import writingStudioEmptyImg from '../assets/illustrations/writing-studio-empty.png';
import { ResponseTimeBadge } from '../components/ResponseTimeBadge';
import { VoiceInputButton } from '../components/VoiceInputButton';
import { VoiceStatusBanner } from '../components/VoiceStatusBanner';
import { useCopyToClipboard } from '../hooks/useCopyToClipboard';
import {
  SPEECH_LANGUAGE_CODES,
  useSpeechRecognition,
} from '../hooks/useSpeechRecognition';
import { ApiError, generateEmail } from '../services/api';
import type { EmailGenerateResponse, EmailTone } from '../types/writing';
import { measureAsync } from '../utils/timing';

const EMAIL_TONES: { id: EmailTone; label: string }[] = [
  { id: 'professional', label: 'Professional' },
  { id: 'formal', label: 'Formal' },
  { id: 'friendly', label: 'Friendly' },
  { id: 'polite', label: 'Polite' },
  { id: 'concise', label: 'Concise' },
];

const MAX_TOPIC_CHARS = 300;
const MAX_POINTS_CHARS = 3000;

export function EmailWriterPage() {
  const [topic, setTopic] = useState('');
  const [keyPoints, setKeyPoints] = useState('');
  const [tone, setTone] = useState<EmailTone>('professional');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const [generatedMeta, setGeneratedMeta] = useState<Pick<
    EmailGenerateResponse,
    'model_used' | 'is_mock' | 'tone'
  > | null>(null);
  const [responseTimeMs, setResponseTimeMs] = useState<number | null>(null);
  const [editedSubject, setEditedSubject] = useState('');
  const [editedBody, setEditedBody] = useState('');

  const { copiedKey, copyText } = useCopyToClipboard();

  const topicSpeech = useSpeechRecognition({
    value: topic,
    onTextChange: (next) => {
      setTopic(next);
      if (validationError && next.trim()) setValidationError(null);
    },
    lang: SPEECH_LANGUAGE_CODES.english,
    maxLength: MAX_TOPIC_CHARS,
  });

  const pointsSpeech = useSpeechRecognition({
    value: keyPoints,
    onTextChange: (next) => {
      setKeyPoints(next);
      if (validationError && next.trim()) setValidationError(null);
    },
    lang: SPEECH_LANGUAGE_CODES.english,
    maxLength: MAX_POINTS_CHARS,
  });

  useEffect(() => {
    if (isLoading) {
      if (topicSpeech.isListening) topicSpeech.stop();
      if (pointsSpeech.isListening) pointsSpeech.stop();
    }
  }, [isLoading, topicSpeech, pointsSpeech]);

  const handleLoadExample = () => {
    setTopic('Requesting leave for two days');
    setKeyPoints(
      '- Not feeling well\n- Need rest\n- Request leave tomorrow and Friday\n- Will complete pending work after returning',
    );
    setValidationError(null);
    setApiError(null);
  };

  const handleClear = () => {
    setTopic('');
    setKeyPoints('');
    setValidationError(null);
    setApiError(null);
    setGeneratedMeta(null);
    setResponseTimeMs(null);
    setEditedSubject('');
    setEditedBody('');
  };

  const handleGenerate = async (overrideTone?: EmailTone) => {
    if (isLoading) return;

    const cleanTopic = topic.trim();
    const cleanPoints = keyPoints.trim();
    if (!cleanTopic) {
      setValidationError('Please enter an email topic or purpose.');
      return;
    }
    if (!cleanPoints) {
      setValidationError('Please enter a few key points or rough notes for the email.');
      return;
    }

    const activeTone = overrideTone ?? tone;
    setValidationError(null);
    setApiError(null);
    setResponseTimeMs(null);
    setIsLoading(true);

    try {
      const { data: response, durationMs } = await measureAsync(() =>
        generateEmail({
          topic: cleanTopic,
          key_points: cleanPoints,
          tone: activeTone,
        }),
      );
      setGeneratedMeta({
        model_used: response.model_used,
        is_mock: response.is_mock,
        tone: response.tone,
      });
      setResponseTimeMs(durationMs);
      setEditedSubject(response.subject);
      setEditedBody(response.body);
    } catch (err) {
      setApiError(
        err instanceof ApiError
          ? err.message
          : 'Unable to generate email. Please check your connection and try again.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopyFullEmail = () => {
    const formatted = `Subject: ${editedSubject.trim()}\n\n${editedBody.trim()}`;
    void copyText('email-full', formatted);
  };

  return (
    <div className="space-y-6">
      <section className="surface-3d rounded-2xl border">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3 dark:border-[#263248]">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-[#94A3B8]">
            <Mail className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <span>Email Details</span>
          </div>

          <div className="flex items-center gap-2">
            {!topic && !keyPoints && (
              <button
                type="button"
                onClick={handleLoadExample}
                disabled={isLoading}
                className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50 dark:border-[#263248] dark:text-[#94A3B8] dark:hover:bg-[#1C263B] dark:hover:text-[#F1F5F9]"
              >
                Try Example
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (topicSpeech.isListening) topicSpeech.stop();
                if (pointsSpeech.isListening) pointsSpeech.stop();
                handleClear();
              }}
              disabled={isLoading || (!topic && !keyPoints)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#263248] dark:text-[#94A3B8] dark:hover:bg-[#1C263B] dark:hover:text-[#F1F5F9]"
            >
              <Eraser className="h-3.5 w-3.5" />
              Clear
            </button>
          </div>
        </div>

        <div className="space-y-4 p-5">
          <div>
            <label
              htmlFor="email-topic-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Email topic / subject
            </label>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                id="email-topic-input"
                type="text"
                value={topic}
                maxLength={MAX_TOPIC_CHARS}
                disabled={isLoading}
                onChange={(e) => {
                  setTopic(e.target.value);
                  if (validationError && e.target.value.trim()) setValidationError(null);
                }}
                placeholder="e.g., Requesting leave for two days"
                className="inset-3d flex-1 rounded-xl border border-slate-200/90 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15 disabled:opacity-60 dark:border-[#263248] dark:text-[#F1F5F9] dark:placeholder:text-slate-500 dark:focus:bg-[#0D1526]"
              />
              <VoiceInputButton
                status={topicSpeech.status}
                isSupported={topicSpeech.isSupported}
                disabled={isLoading}
                compact
                fieldLabel="email topic"
                onStart={topicSpeech.start}
                onStop={topicSpeech.stop}
                className="shrink-0 py-2.5 px-2.5"
              />
            </div>
            <VoiceStatusBanner
              status={topicSpeech.status}
              errorCode={topicSpeech.errorCode}
              interimTranscript={topicSpeech.interimTranscript}
              onDismiss={topicSpeech.resetStatus}
            />
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="email-points-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Key points
              </label>
              <div className="flex items-center gap-2.5">
                <VoiceInputButton
                  status={pointsSpeech.status}
                  isSupported={pointsSpeech.isSupported}
                  disabled={isLoading}
                  fieldLabel="key points"
                  onStart={pointsSpeech.start}
                  onStop={pointsSpeech.stop}
                />
                <span className="text-[11px] text-slate-400 dark:text-slate-500">
                  {keyPoints.length.toLocaleString()} / {MAX_POINTS_CHARS.toLocaleString()}
                </span>
              </div>
            </div>
            <textarea
              id="email-points-input"
              rows={5}
              value={keyPoints}
              maxLength={MAX_POINTS_CHARS}
              disabled={isLoading}
              onChange={(e) => {
                setKeyPoints(e.target.value);
                if (validationError && e.target.value.trim()) setValidationError(null);
              }}
              placeholder={
                '- Not feeling well\n- Need rest\n- Request leave tomorrow and Friday\n- Will complete pending work after returning'
              }
              className="inset-3d mt-1.5 w-full resize-y rounded-xl border border-slate-200/90 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15 disabled:opacity-60 dark:border-[#263248] dark:text-[#F1F5F9] dark:placeholder:text-slate-500 dark:focus:bg-[#0D1526]"
            />
            <VoiceStatusBanner
              status={pointsSpeech.status}
              errorCode={pointsSpeech.errorCode}
              interimTranscript={pointsSpeech.interimTranscript}
              onDismiss={pointsSpeech.resetStatus}
            />
          </div>

          <div>
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">Tone</p>
            <div
              role="group"
              aria-label="Email tone"
              className="mt-2 flex flex-wrap items-center gap-2"
            >
              {EMAIL_TONES.map((item) => {
                const isSelected = tone === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={isLoading}
                    aria-pressed={isSelected}
                    onClick={() => setTone(item.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all ${
                      isSelected
                        ? 'border-indigo-500/80 bg-gradient-to-b from-indigo-50 to-indigo-100/70 text-indigo-900 shadow-2xs ring-1 ring-indigo-500/20 dark:border-indigo-500/60 dark:from-indigo-950/90 dark:to-indigo-900/60 dark:text-indigo-200 dark:ring-indigo-400/20'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-[#263248] dark:bg-[#111827] dark:text-slate-300 dark:hover:border-slate-600 dark:hover:bg-[#1C263B]'
                    } disabled:cursor-not-allowed disabled:opacity-60`}
                  >
                    {isSelected && <Check className="h-3 w-3 text-indigo-600 dark:text-indigo-400" />}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {validationError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3.5 dark:border-[#263248]">
          <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
            Generates a refined subject line, greeting, structured body, and closing.
          </p>

          <button
            type="button"
            onClick={() => void handleGenerate()}
            disabled={isLoading}
            className="btn-3d-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium text-white focus:outline-none focus:ring-2 focus:ring-slate-900/20 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Drafting Email…
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Generate Email
              </>
            )}
          </button>
        </div>
      </section>

      {isLoading && (
        <section aria-label="Drafting email" className="animate-pulse rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-[#263248] dark:bg-[#161F33]">
          <div className="h-4 w-44 rounded bg-slate-200 dark:bg-slate-700" />
          <div className="h-10 w-full rounded-xl bg-slate-100 dark:bg-slate-800" />
          <div className="h-36 w-full rounded-xl bg-slate-100 dark:bg-slate-800" />
        </section>
      )}

      {!isLoading && apiError && (
        <section
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50/70 p-6 dark:border-rose-800/60 dark:bg-rose-950/40"
        >
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
              <div>
                <h2 className="text-sm font-semibold text-rose-900 dark:text-rose-200">
                  Could not generate email
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-rose-700 dark:text-rose-300">{apiError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleGenerate()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3.5 py-2 text-xs font-medium text-rose-700 transition hover:bg-rose-50 dark:border-rose-700/60 dark:bg-[#161F33] dark:text-rose-300 dark:hover:bg-rose-950/60"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Try Again
            </button>
          </div>
        </section>
      )}

      {!isLoading && !apiError && !generatedMeta && (
        <section className="surface-3d rounded-xl border border-dashed border-[#D9C9B5] px-6 py-10 text-center dark:border-[#263248] dark:bg-[#111827]">
          <img
            src={writingStudioEmptyImg}
            alt="Minimalist fountain pen nib over a clean sheet of paper"
            width={112}
            height={112}
            loading="lazy"
            className="mx-auto h-28 w-28 rounded-2xl object-contain dark:bg-slate-800/40 dark:p-2 dark:ring-1 dark:ring-slate-700/60"
          />
          <h2 className="mt-3 text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
            Your generated email will appear here
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-[#94A3B8]">
            Enter a topic and a few rough bullet points above, choose a tone, and click{' '}
            <span className="font-medium text-slate-700 dark:text-slate-200">Generate Email</span>.
          </p>
        </section>
      )}

      {!isLoading && !apiError && generatedMeta && (
        <section
          aria-label="Generated email preview"
          className="surface-3d animate-surface-in rounded-2xl border p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-[#263248]">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">Generated Email</h2>
                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium capitalize text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300 dark:ring-1 dark:ring-indigo-500/30">
                  {generatedMeta.tone}
                </span>
                <ResponseTimeBadge durationMs={responseTimeMs} />
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                Editable preview · Model: {generatedMeta.model_used}{' '}
                {generatedMeta.is_mock ? '(Mock)' : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleGenerate()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-[#263248] dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-[#1C263B]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Regenerate
              </button>

              <button
                type="button"
                onClick={() => void copyText('email-subject', editedSubject)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  copiedKey === 'email-subject'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-[#263248] dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-[#1C263B]'
                }`}
              >
                {copiedKey === 'email-subject' ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Copied Subject
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Subject
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleCopyFullEmail}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  copiedKey === 'email-full'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'border-slate-900 bg-slate-900 text-white hover:bg-slate-800 dark:border-indigo-500/60 dark:bg-indigo-600 dark:hover:bg-indigo-500'
                }`}
              >
                {copiedKey === 'email-full' ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Copied Email
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Email
                  </>
                )}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="generated-email-subject"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Suggested Subject
            </label>
            <input
              id="generated-email-subject"
              type="text"
              value={editedSubject}
              onChange={(e) => setEditedSubject(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/40 px-3.5 py-2 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15 dark:border-[#263248] dark:bg-[#0D1526] dark:text-[#F1F5F9] dark:focus:bg-[#0D1526]"
            />
          </div>

          <div>
            <label
              htmlFor="generated-email-body"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Email Body
            </label>
            <textarea
              id="generated-email-body"
              rows={10}
              value={editedBody}
              onChange={(e) => setEditedBody(e.target.value)}
              className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 bg-slate-50/40 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15 dark:border-[#263248] dark:bg-[#0D1526] dark:text-[#F1F5F9] dark:focus:bg-[#0D1526]"
            />
          </div>
        </section>
      )}
    </div>
  );
}
