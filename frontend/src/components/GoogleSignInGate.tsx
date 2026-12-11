import { AlertCircle, Lock, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import authWelcomeImg from '../assets/illustrations/auth-welcome.png';
import { getGoogleLoginUrl } from '../services/api';
import { BrandLogo } from './BrandLogo';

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

  const errorMessage = errorCode
    ? AUTH_ERROR_MESSAGES[errorCode] ??
      'Authentication failed. Please sign in with an approved Google account.'
    : null;

  const handleGoogleSignIn = () => {
    window.location.assign(getGoogleLoginUrl());
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F8F9FB] px-4 py-10">
      <div className="surface-3d animate-surface-in w-full max-w-md rounded-3xl border p-7 shadow-xl">
        <div className="flex items-center gap-3">
          <BrandLogo />
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-slate-900">
              Akshara Spudatha
            </h1>
            <p className="text-xs text-slate-500">
              AI Grammar Correction &amp; Writing Assistant
            </p>
          </div>
        </div>

        <div className="mt-5 overflow-hidden rounded-2xl border border-slate-100 bg-[#F8F9FB]">
          <img
            src={authWelcomeImg}
            alt="Layered manuscript cards and calligraphy stroke representing your writing workspace"
            className="h-36 w-full object-cover"
          />
        </div>

        <div className="mt-5 space-y-2">
          <h2 className="text-base font-semibold text-slate-900">
            Sign in to continue
          </h2>
          <p className="text-xs leading-relaxed text-slate-600">
            Access to Akshara Spudatha is limited to approved accounts. Sign in
            with your Google account to open your writing workspace.
          </p>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs leading-relaxed text-rose-700"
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

        <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-indigo-600" />
            Allowlist Protected
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 text-slate-400" />
            Verified Google OIDC
          </span>
        </div>
      </div>
    </div>
  );
}
