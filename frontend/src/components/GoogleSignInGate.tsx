import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Lock,
  MailPlus,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import authWelcomeImg from '../assets/illustrations/auth-welcome.png';
import { ApiError, getGoogleLoginUrl, submitAccessRequest } from '../services/api';
import { BrandLogo } from './BrandLogo';
import { LoginLiquidBackground } from './LoginLiquidBackground';
import { ThemeToggle } from './ThemeToggle';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  access_restricted:
    'Access is restricted to approved email addresses. Please contact an administrator to request access.',
  account_disabled:
    'Your access has been disabled. Please contact an administrator for assistance.',
  oauth_cancelled:
    'Google sign-in was cancelled. Click below whenever you are ready to try again.',
  invalid_state:
    'Your sign-in session expired or could not be verified. Please try signing in again.',
  invalid_token:
    'We could not verify your Google sign-in response. Please try again.',
  config_error:
    'Google Sign-In is not fully configured on the backend. Please check OAuth environment settings.',
  identity_mismatch:
    'This email is associated with a different Google identity. Please contact an administrator.',
  session_expired:
    'Your session has expired or was revoked. Please sign in again with Google.',
};

interface GoogleSignInGateProps {
  externalErrorCode?: string | null;
}

export function GoogleSignInGate({ externalErrorCode }: GoogleSignInGateProps) {
  const [urlErrorCode] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('auth_error');
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('auth_error')) {
      params.delete('auth_error');
      const next = params.toString();
      const cleanUrl = `${window.location.pathname}${next ? `?${next}` : ''}`;
      window.history.replaceState({}, '', cleanUrl);
    }
  }, []);

  const errorCode = externalErrorCode ?? urlErrorCode;
  const isAccessRestricted = errorCode === 'access_restricted';

  const [requestOpen, setRequestOpen] = useState(isAccessRestricted);
  const [requestEmail, setRequestEmail] = useState('');
  const [isSubmittingRequest, setIsSubmittingRequest] = useState(false);
  const [requestSuccess, setRequestSuccess] = useState<string | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);

  const errorMessage = errorCode
    ? AUTH_ERROR_MESSAGES[errorCode] ??
      'Authentication failed. Please sign in with an approved Google account.'
    : null;

  const handleGoogleSignIn = () => {
    window.location.assign(getGoogleLoginUrl());
  };

  const handleSubmitRequest = async (event: FormEvent) => {
    event.preventDefault();
    if (isSubmittingRequest) return;

    const normalizedEmail = requestEmail.trim().toLowerCase();
    if (!normalizedEmail || !EMAIL_PATTERN.test(normalizedEmail)) {
      setRequestError('Please enter a valid email address.');
      setRequestSuccess(null);
      return;
    }

    setIsSubmittingRequest(true);
    setRequestError(null);
    setRequestSuccess(null);
    try {
      const response = await submitAccessRequest(normalizedEmail);
      setRequestSuccess(response.message);
      setRequestEmail('');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 429) {
          setRequestError(
            'Too many access requests. Please wait a moment and try again.',
          );
        } else if (err.status === 422) {
          setRequestError('Please enter a valid email address.');
        } else {
          setRequestError('Unable to submit your access request right now. Please try again.');
        }
      } else {
        setRequestError('Network error. Please check your connection and try again.');
      }
    } finally {
      setIsSubmittingRequest(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-x-hidden px-4 py-10">
      <LoginLiquidBackground />
      <div className="surface-3d animate-surface-in relative z-10 w-full max-w-md rounded-2xl border border-[#D9C9B5] p-7 shadow-[0_24px_56px_-16px_rgba(0,45,55,0.18),0_4px_14px_-4px_rgba(0,45,55,0.08)] backdrop-blur-xl dark:border-[#263248]/90 dark:bg-[#111827]/88 dark:shadow-[0_24px_60px_-15px_rgba(2,6,23,0.75)]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <BrandLogo />
            <div>
              <h1 className="font-editorial text-xl font-semibold tracking-tight text-[#002D37] dark:font-sans dark:text-lg dark:text-[#F1F5F9]">
                Vaakya
              </h1>
              <p className="text-xs font-medium text-[#435C61] dark:text-indigo-400">
                Write better. Express clearly.
              </p>
            </div>
          </div>
          <ThemeToggle variant="compact" />
        </div>

        <div className="mt-5 overflow-hidden rounded-xl border border-[#D9C9B5] bg-white dark:border-[#263248] dark:bg-[#0D1526]">
          <img
            src={authWelcomeImg}
            alt="Layered manuscript cards and calligraphy stroke representing your writing workspace"
            className="h-36 w-full object-cover"
          />
        </div>

        <div className="mt-5 space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#F7A724] px-3 py-0.5 text-[11px] font-bold text-[#002D37] shadow-2xs dark:bg-indigo-950/60 dark:text-indigo-300">
            AI Writing Workspace
          </div>
          <h2 className="font-editorial text-2xl font-semibold tracking-tight text-[#002D37] dark:font-sans dark:text-lg dark:text-[#F1F5F9]">
            Sign in to continue
          </h2>
          <p className="text-xs leading-relaxed text-[#435C61] dark:text-[#94A3B8]">
            AI-powered writing assistance to help you communicate clearly and
            confidently.
          </p>
          <p className="text-xs leading-relaxed text-[#435C61] dark:text-[#94A3B8]">
            Access to Vaakya is limited to approved accounts. Sign in with your
            Google account to open your writing workspace.
          </p>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs leading-relaxed text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleSignIn}
          className="btn-3d-primary mt-5 flex w-full items-center justify-center gap-2.5 rounded-xl px-4 py-3 text-sm font-semibold text-white"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="h-4 w-4 shrink-0"
          >
            <path
              fill="#ffffff"
              d="M21.35 11.1h-9.17v2.98h5.27c-.23 1.48-1.72 4.34-5.27 4.34-3.17 0-5.76-2.63-5.76-5.87s2.59-5.87 5.76-5.87c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.8 4.15 14.69 3.2 12.18 3.2 7.21 3.2 3.2 7.21 3.2 12.18s4.01 8.98 8.98 8.98c5.18 0 8.62-3.64 8.62-8.77 0-.59-.06-1.04-.15-1.29Z"
            />
          </svg>
          Continue with Google
        </button>

        <div className="mt-4">
          <button
            type="button"
            aria-expanded={requestOpen}
            onClick={() => {
              setRequestOpen((prev) => !prev);
              setRequestError(null);
            }}
            className="btn-3d-secondary inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#D9C9B5] bg-[#FFF8EE] px-3.5 py-2 text-xs font-semibold text-[#002D37] transition dark:border-[#263248] dark:bg-[#111827] dark:text-[#F1F5F9] dark:hover:bg-[#1E293B]"
          >
            <MailPlus className="h-3.5 w-3.5 text-[#002D37] dark:text-indigo-400" />
            <span>Request Access</span>
            {requestOpen ? (
              <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            )}
          </button>

          {requestOpen && (
            <form
              onSubmit={(e) => void handleSubmitRequest(e)}
              noValidate
              className="mt-3 space-y-2.5 rounded-xl border border-[#D9C9B5] bg-[#FFF8EE] p-4 dark:border-[#263248] dark:bg-[#0D1526]"
            >
              <p className="text-[11px] leading-relaxed text-[#435C61] dark:text-[#94A3B8]">
                {isAccessRestricted
                  ? 'Your Google account is not yet on the approved list. Submit your email below to request access.'
                  : 'Need an account? Submit your email address and an administrator will review your request.'}
              </p>
              <div>
                <label htmlFor="request-access-email" className="sr-only">
                  Email address
                </label>
                <input
                  id="request-access-email"
                  type="email"
                  value={requestEmail}
                  disabled={isSubmittingRequest}
                  onChange={(e) => {
                    setRequestEmail(e.target.value);
                    if (requestError) setRequestError(null);
                  }}
                  placeholder="name@example.com"
                  className="w-full rounded-xl border border-[#D9C9B5] bg-white px-3 py-2 text-xs text-[#002D37] placeholder:text-[#435C61]/60 focus:border-[#002D37] focus:outline-none disabled:opacity-60 dark:border-[#263248] dark:bg-[#111827] dark:text-[#F1F5F9] dark:placeholder:text-slate-500"
                />
              </div>
              <button
                type="submit"
                disabled={isSubmittingRequest}
                className="btn-3d-secondary inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#D9C9B5] bg-[#FEF0DD] px-3 py-2 text-xs font-semibold text-[#002D37] disabled:cursor-not-allowed disabled:opacity-60 dark:border-indigo-500/40 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
              >
                {isSubmittingRequest ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Submitting…
                  </>
                ) : (
                  'Submit Request'
                )}
              </button>

              {requestSuccess && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] leading-relaxed text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                >
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>{requestSuccess}</span>
                </div>
              )}

              {requestError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] leading-relaxed text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                  <span>{requestError}</span>
                </div>
              )}
            </form>
          )}
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-[#D9C9B5] pt-4 text-[11px] text-[#435C61] dark:border-[#263248] dark:text-[#94A3B8]">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-[#002D37] dark:text-indigo-400" />
            Allowlist Protected
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 text-[#F7A724] dark:text-slate-400" />
            Verified Google OIDC
          </span>
        </div>
      </div>
    </div>
  );
}
