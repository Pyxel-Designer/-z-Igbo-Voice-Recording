import type { User } from 'firebase/auth';
import { AlertCircle, ExternalLink, Loader2, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  signInWithGoogle,
  signInWithGoogleRedirect,
  signOutUser,
  USERNAME_EMAIL_DOMAIN,
} from '../lib/firebase';

const FIREBASE_AUTH_SETTINGS_URL =
  'https://console.firebase.google.com/project/premium-champion-27c1c/authentication/settings';

interface AuthErrorDetail {
  message: string;
  code?: string;
  showAuthorizedDomainHelp?: boolean;
  suggestRedirect?: boolean;
}

function describeGoogleAuthError(err: unknown): AuthErrorDetail {
  const code = (err as { code?: string })?.code;
  const hostname =
    typeof window !== 'undefined' && window.location.hostname
      ? window.location.hostname
      : 'this domain';

  switch (code) {
    case 'auth/unauthorized-domain':
      return {
        code,
        showAuthorizedDomainHelp: true,
        message: `Google Sign-In is blocked because "${hostname}" is not yet in Firebase Authorized domains.`,
      };
    case 'auth/popup-blocked':
      return {
        code,
        suggestRedirect: true,
        message: 'Your browser blocked the Google sign-in popup. Use redirect sign-in below instead.',
      };
    case 'auth/popup-closed-by-user':
      return {
        code,
        suggestRedirect: true,
        message:
          'The Google sign-in popup closed before finishing. If you are on a phone, use redirect sign-in below.',
      };
    case 'auth/operation-not-allowed':
      return {
        code,
        message: 'Google Sign-In is not enabled in Firebase Authentication → Sign-in method.',
      };
    case 'auth/network-request-failed':
      return {
        code,
        message: 'Network error during Google Sign-In. Check your connection and try again.',
      };
    case 'auth/cancelled-popup-request':
      return { code, message: 'Sign-in request was cancelled. Please try again.' };
    default:
      return {
        code,
        suggestRedirect: true,
        message: code
          ? `Google Sign-In failed (${code}). You can retry or use redirect sign-in below.`
          : 'Could not complete Google sign-in. Please try again or use redirect sign-in.',
      };
  }
}

interface AdminPortalProps {
  user: User | null;
  username?: string;
  authReady: boolean;
  checkingAdmin?: boolean;
  isAdmin: boolean;
  redirectError?: unknown;
  onClearRedirectError?: () => void;
  onGoHome: () => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
}

export function AdminPortal({
  user,
  username,
  authReady,
  checkingAdmin = false,
  isAdmin,
  redirectError,
  onClearRedirectError,
  onGoHome,
  onToast,
}: AdminPortalProps) {
  const [busy, setBusy] = useState<'popup' | 'redirect' | 'signout' | null>(null);
  const [errorDetail, setErrorDetail] = useState<AuthErrorDetail | null>(null);

  useEffect(() => {
    if (redirectError) {
      setErrorDetail(describeGoogleAuthError(redirectError));
      onClearRedirectError?.();
    }
  }, [redirectError, onClearRedirectError]);

  const handleGooglePopupSignIn = async () => {
    setErrorDetail(null);
    setBusy('popup');
    try {
      await signInWithGoogle();
      onToast('Checking reviewer permissions…', 'success');
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/cancelled-popup-request') return;
      setErrorDetail(describeGoogleAuthError(err));
    } finally {
      setBusy(null);
    }
  };

  const handleGoogleRedirectSignIn = async () => {
    setErrorDetail(null);
    setBusy('redirect');
    try {
      await signInWithGoogleRedirect();
    } catch (err) {
      setErrorDetail(describeGoogleAuthError(err));
      setBusy(null);
    }
  };

  const handleSignOut = async () => {
    setBusy('signout');
    setErrorDetail(null);
    try {
      await signOutUser();
    } catch {
      setErrorDetail({ message: 'Could not sign out. Please refresh and try again.' });
    } finally {
      setBusy(null);
    }
  };

  if (!authReady || (user && checkingAdmin && !isAdmin)) {
    return (
      <div className="py-24 flex items-center justify-center gap-2.5 text-sm text-[#495446]">
        <Loader2 className="w-5 h-5 animate-spin text-[#2A850E]" />
        <span>{user ? 'Verifying reviewer access…' : 'Loading…'}</span>
      </div>
    );
  }

  const isVolunteerAccount = Boolean(
    user?.email && user.email.toLowerCase().endsWith(`@${USERNAME_EMAIL_DOMAIN}`)
  );
  const accountLabel = isVolunteerAccount
    ? `@${username || user?.email?.split('@')[0] || 'contributor'}`
    : user?.email || user?.displayName || 'current account';

  return (
    <div className="max-w-md mx-auto px-4 py-16 sm:py-24">
      <div className="bg-white border border-[#DBE0D4] rounded-2xl p-8 text-center space-y-5 shadow-xs">
        <div className="w-12 h-12 rounded-xl bg-[#ECF6E7] text-[#2A850E] mx-auto flex items-center justify-center">
          <ShieldCheck className="w-6 h-6" />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-xl font-bold text-[#172114]">Reviewer Access</h1>
          <p className="text-sm text-[#495446]">
            {user && !isAdmin
              ? `Signed in as ${accountLabel}, which does not have reviewer permissions.`
              : 'Sign in with an authorized reviewer Google account to manage submissions and exports.'}
          </p>
        </div>

        {errorDetail && (
          <div className="flex flex-col gap-2 text-left px-3.5 py-3 rounded-xl bg-[#FDF2F2] text-xs text-[#9C1717]">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-medium leading-relaxed">{errorDetail.message}</p>
                {errorDetail.showAuthorizedDomainHelp && (
                  <p className="text-[#7E1616] leading-relaxed">
                    Add <span className="font-mono font-semibold">{window.location.hostname}</span>{' '}
                    under Authentication → Settings → Authorized domains in Firebase Console.
                  </p>
                )}
              </div>
            </div>
            {errorDetail.showAuthorizedDomainHelp && (
              <a
                href={FIREBASE_AUTH_SETTINGS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold text-[#9C1717] underline underline-offset-2 ml-6 hover:text-[#7E1616]"
              >
                <span>Open Firebase Authorized domains</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        )}

        {user && !isAdmin ? (
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleSignOut}
              className="w-full min-h-[46px] px-5 inline-flex items-center justify-center gap-2 rounded-xl bg-[#172114] hover:bg-[#263422] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {busy === 'signout' && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Sign out &amp; switch account</span>
            </button>
            <button
              type="button"
              onClick={onGoHome}
              className="w-full min-h-[42px] px-5 rounded-xl border border-[#DBE0D4] text-sm font-medium text-[#495446] hover:text-[#172114] transition-colors cursor-pointer"
            >
              Return home
            </button>
          </div>
        ) : (
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleGooglePopupSignIn}
              className="w-full min-h-[48px] px-5 inline-flex items-center justify-center gap-2 rounded-xl bg-[#2A850E] hover:bg-[#216B0A] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {busy === 'popup' && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Sign in with Google</span>
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleGoogleRedirectSignIn}
              className={`w-full min-h-[42px] px-5 inline-flex items-center justify-center gap-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                errorDetail?.suggestRedirect
                  ? 'border-[#2A850E] bg-[#ECF6E7] text-[#216B0A] hover:bg-[#DCEFD4]'
                  : 'border-[#DBE0D4] bg-white text-[#495446] hover:text-[#172114] hover:bg-[#F7F8F4]'
              }`}
            >
              {busy === 'redirect' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Sign in with redirect (mobile fallback)</span>
            </button>
            <button
              type="button"
              onClick={onGoHome}
              className="w-full min-h-[40px] px-5 rounded-xl text-xs font-medium text-[#637060] hover:text-[#172114] transition-colors cursor-pointer"
            >
              Return home
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
