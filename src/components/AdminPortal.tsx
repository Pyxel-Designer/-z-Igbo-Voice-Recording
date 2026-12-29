import type { User } from 'firebase/auth';
import { AlertCircle, Loader2, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { signInWithGoogle, signOutUser } from '../lib/firebase';

interface AdminPortalProps {
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  onGoHome: () => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
}

export function AdminPortal({
  user,
  authReady,
  isAdmin,
  onGoHome,
  onToast,
}: AdminPortalProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setError(null);
    setBusy(true);
    try {
      await signInWithGoogle();
      onToast('Checking reviewer permissions…', 'success');
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setError('Could not complete Google sign-in. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  if (!authReady) {
    return (
      <div className="py-24 flex items-center justify-center gap-2.5 text-sm text-[#495446]">
        <Loader2 className="w-5 h-5 animate-spin text-[#2A850E]" />
        <span>Loading…</span>
      </div>
    );
  }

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
              ? 'This account does not have reviewer permissions.'
              : 'Sign in with an authorized reviewer Google account to manage submissions and exports.'}
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2 text-left px-3.5 py-2.5 rounded-xl bg-[#FDF2F2] text-xs text-[#9C1717]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {user && !isAdmin ? (
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={async () => {
                await signOutUser().catch(() => {});
              }}
              className="w-full min-h-[46px] px-5 rounded-xl bg-[#172114] hover:bg-[#263422] text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              Sign out &amp; switch account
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
              disabled={busy}
              onClick={handleGoogleSignIn}
              className="w-full min-h-[48px] px-5 inline-flex items-center justify-center gap-2 rounded-xl bg-[#2A850E] hover:bg-[#216B0A] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Sign in with Google</span>
            </button>
            <button
              type="button"
              onClick={onGoHome}
              className="w-full min-h-[42px] px-5 rounded-xl text-xs font-medium text-[#637060] hover:text-[#172114] transition-colors cursor-pointer"
            >
              Return home
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
