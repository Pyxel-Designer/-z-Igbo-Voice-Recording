import { AlertCircle, ArrowLeft, CheckCircle2, Eye, EyeOff, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  createUsernameAuthAccount,
  normalizeUsername,
  signInWithUsernameAuth,
} from '../lib/firebase';
import { checkUsernameAvailable, claimUsernameAndCreateProfile } from '../lib/recordings';
import {
  AGE_GROUP_OPTIONS,
  AgeGroup,
  ContributorProfile,
  DIALECT_SUGGESTIONS,
  GENDER_OPTIONS,
  VALIDATION,
} from '../types';

interface AuthPageProps {
  initialMode?: 'signup' | 'signin';
  onBack: () => void;
  onProfileCreated: (profile: ContributorProfile) => void;
  onSignedIn: (message: string) => void;
}

type AvailabilityState = 'idle' | 'invalid' | 'checking' | 'available' | 'taken' | 'error';

export function AuthPage({
  initialMode = 'signup',
  onBack,
  onProfileCreated,
  onSignedIn,
}: AuthPageProps) {
  const [mode, setMode] = useState<'signup' | 'signin'>(initialMode);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState<'female' | 'male' | ''>('');
  const [ageGroup, setAgeGroup] = useState<AgeGroup>('');
  const [region, setRegion] = useState('Standard Igbo (Izugbe)');
  const [customRegion, setCustomRegion] = useState('');
  const [availability, setAvailability] = useState<AvailabilityState>('idle');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsConsoleEnable, setNeedsConsoleEnable] = useState(false);

  const normalized = normalizeUsername(username);
  const isCustomRegion = region === '__other__';
  const effectiveRegion = isCustomRegion ? customRegion.trim() : region;

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  // Debounced live uniqueness check while creating an account
  useEffect(() => {
    if (mode !== 'signup') {
      setAvailability('idle');
      return;
    }
    if (!normalized) {
      setAvailability('idle');
      return;
    }
    if (!VALIDATION.USERNAME_PATTERN.test(normalized)) {
      setAvailability('invalid');
      return;
    }
    setAvailability('checking');
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const free = await checkUsernameAvailable(normalized);
        if (!cancelled) setAvailability(free ? 'available' : 'taken');
      } catch {
        if (!cancelled) setAvailability('error');
      }
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [mode, normalized]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNeedsConsoleEnable(false);

    if (!VALIDATION.USERNAME_PATTERN.test(normalized)) {
      setError('Choose a username with 3–24 lowercase letters, numbers, or underscores.');
      return;
    }
    if (password.length < VALIDATION.PASSWORD_MIN) {
      setError(`Your passcode must be at least ${VALIDATION.PASSWORD_MIN} characters.`);
      return;
    }

    if (mode === 'signup') {
      if (!fullName.trim()) {
        setError('Please enter your name.');
        return;
      }
      if (!gender) {
        setError('Please select your gender (Female or Male).');
        return;
      }
      if (!ageGroup) {
        setError('Please select your age group (Youth, Adult, or Elder).');
        return;
      }
      if (!effectiveRegion) {
        setError('Please select or type your Igbo region of origin.');
        return;
      }
    }

    setBusy(true);
    try {
      if (mode === 'signin') {
        await signInWithUsernameAuth(normalized, password);
        onSignedIn(`Welcome back, @${normalized}!`);
        return;
      }

      // Final pre-flight check before creating auth account
      const isFree = await checkUsernameAvailable(normalized);
      if (!isFree) {
        setAvailability('taken');
        setError(`@${normalized} is already taken. Please pick another username.`);
        setBusy(false);
        return;
      }

      const displayName = fullName.trim();
      const cred = await createUsernameAuthAccount({
        username: normalized,
        password,
        displayName,
      });

      try {
        const profile = await claimUsernameAndCreateProfile({
          uid: cred.user.uid,
          username: normalized,
          displayName,
          dialect: effectiveRegion,
          voiceType: gender,
          ageGroup,
        });
        onProfileCreated(profile);
        onSignedIn(`Welcome to Olu Igbo, ${profile.displayName} (@${profile.username})!`);
      } catch (profileErr) {
        await cred.user.delete().catch(() => {});
        throw profileErr;
      }
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
        setNeedsConsoleEnable(true);
        setError(
          'Username sign-up is almost ready: Email/Password sign-in needs to be turned on once in Firebase Console.'
        );
      } else if (code === 'auth/email-already-in-use') {
        setAvailability('taken');
        setError(`@${normalized} is already registered. Switch to "Sign in" if this is your account.`);
      } else if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setError('Incorrect username or passcode. Double-check both and try again.');
      } else if (code === 'auth/too-many-requests') {
        setError('Too many attempts. Please wait a moment and try again.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not complete sign-in. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  const consoleAuthUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:py-12">
      <button
        type="button"
        onClick={onBack}
        className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-[#495446] hover:text-[#172114] transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back</span>
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-[0.88fr_1.12fr] rounded-3xl overflow-hidden border border-[#DBE0D4] bg-white shadow-sm">
        {/* Left warm welcome panel with Tortoise mascot */}
        <div className="p-8 sm:p-10 bg-gradient-to-br from-[#ECF6E7] via-[#F6FAF2] to-[#FBF2E6] border-b lg:border-b-0 lg:border-r border-[#E7EBE1] flex flex-col justify-between gap-8">
          <div className="space-y-5">
            <img
              src="/assets/aistudio/Friendly_Tortoise_Mascot_with_Staff_ae06bc6a.png"
              alt="Friendly Igbo tortoise mascot welcoming new voice volunteers"
              className="w-32 sm:w-36 h-auto object-contain mix-blend-multiply"
            />
            <div className="space-y-2.5">
              <h1
                className="font-display text-3xl sm:text-[2rem] font-bold tracking-tight text-[#172114] leading-tight igbo-phrase"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {mode === 'signup' ? 'Nnọọ! Create your voice profile' : 'Nnọọ! Welcome back'}
              </h1>
              <p className="text-sm text-[#495446] leading-relaxed">
                {mode === 'signup'
                  ? 'Every Igbo region, gender, and generation brings our language to life. Create a unique username in seconds to start recording phrases for Ụzọ.'
                  : 'Sign back in with your unique username and passcode to keep recording and manage your saved takes.'}
              </p>
            </div>
          </div>

          <div className="pt-5 border-t border-[#DCEFD4] space-y-2.5 text-xs text-[#495446]">
            <p className="font-semibold text-[#172114]">Why we ask for these details</p>
            <p>• <strong>Unique username</strong> keeps your recordings tied only to you.</p>
            <p>• <strong>Gender</strong> &amp; <strong>age group</strong> ensure balanced male, female, youth, adult, and elder voices.</p>
            <p>• <strong>Region of origin</strong> captures rich dialects across Igboland and the diaspora.</p>
          </div>
        </div>

        {/* Right full sign-up / sign-in form */}
        <div className="p-6 sm:p-10 space-y-6">
          <div
            role="tablist"
            aria-label="Account mode"
            className="grid grid-cols-2 p-1 rounded-xl bg-[#EEF1E9] text-sm font-semibold"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className={`min-h-[42px] rounded-lg transition-colors cursor-pointer ${
                mode === 'signup'
                  ? 'bg-white text-[#172114] shadow-xs'
                  : 'text-[#637060] hover:text-[#172114]'
              }`}
            >
              Create account
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signin'}
              onClick={() => {
                setMode('signin');
                setError(null);
              }}
              className={`min-h-[42px] rounded-lg transition-colors cursor-pointer ${
                mode === 'signin'
                  ? 'bg-white text-[#172114] shadow-xs'
                  : 'text-[#637060] hover:text-[#172114]'
              }`}
            >
              Sign in
            </button>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl bg-[#FDF2F2] border border-[#F5D2D2] text-xs text-[#9C1717] leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <p>{error}</p>
                {needsConsoleEnable && (
                  <p className="text-[#495446]">
                    Open{' '}
                    <a
                      href={consoleAuthUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold text-[#2A850E] underline underline-offset-2"
                    >
                      Firebase Auth → Sign-in method
                    </a>{' '}
                    and enable <strong>Email/Password</strong> so contributors can register with usernames and passcodes.
                  </p>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Unique username */}
            <div>
              <label htmlFor="page-username" className="block text-xs font-semibold text-[#172114] mb-1.5">
                Username <span className="text-[#D42020]">*</span>
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-[#637060] select-none">
                  @
                </span>
                <input
                  id="page-username"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  required
                  maxLength={VALIDATION.USERNAME_MAX}
                  value={username}
                  onChange={(e) =>
                    setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))
                  }
                  placeholder="e.g. chidi_enugu"
                  className="w-full min-h-[46px] pl-8 pr-28 text-sm text-[#172114] bg-[#F7F8F4] border border-[#DBE0D4] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2A850E] focus:bg-white"
                />
                {mode === 'signup' && availability !== 'idle' && (
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-medium flex items-center gap-1">
                    {availability === 'checking' && (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#637060]" />
                        <span className="text-[#637060]">Checking…</span>
                      </>
                    )}
                    {availability === 'available' && (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#2A850E]" />
                        <span className="text-[#2A850E]">Available</span>
                      </>
                    )}
                    {availability === 'taken' && (
                      <span className="text-[#D42020]">Taken</span>
                    )}
                    {availability === 'invalid' && (
                      <span className="text-[#A85411]">3+ chars</span>
                    )}
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] text-[#637060]">
                Unique to one person. Lowercase letters, numbers, and underscores (3–24 characters).
              </p>
            </div>

            {mode === 'signup' && (
              <>
                {/* Full name */}
                <div>
                  <label htmlFor="page-fullname" className="block text-xs font-semibold text-[#172114] mb-1.5">
                    Full name <span className="text-[#D42020]">*</span>
                  </label>
                  <input
                    id="page-fullname"
                    type="text"
                    required
                    autoComplete="name"
                    maxLength={VALIDATION.DISPLAY_NAME_MAX}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Chidi Okafor"
                    className="w-full min-h-[46px] px-3.5 text-sm text-[#172114] bg-[#F7F8F4] border border-[#DBE0D4] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2A850E] focus:bg-white"
                  />
                </div>

                {/* Gender (separate from age) */}
                <div>
                  <span className="block text-xs font-semibold text-[#172114] mb-1.5">
                    Gender <span className="text-[#D42020]">*</span>
                  </span>
                  <div className="grid grid-cols-2 gap-3">
                    {GENDER_OPTIONS.map((opt) => {
                      const active = gender === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setGender(opt.value)}
                          className={`min-h-[46px] px-4 rounded-xl text-sm font-semibold border transition-all cursor-pointer ${
                            active
                              ? 'bg-[#ECF6E7] border-[#2A850E] text-[#1D5E08] ring-1 ring-[#2A850E]'
                              : 'bg-[#F7F8F4] border-[#DBE0D4] text-[#495446] hover:bg-white hover:border-[#2A850E]/60'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Age group (separate from gender) */}
                <div>
                  <span className="block text-xs font-semibold text-[#172114] mb-1.5">
                    Age group <span className="text-[#D42020]">*</span>
                  </span>
                  <div className="grid grid-cols-3 gap-2.5">
                    {AGE_GROUP_OPTIONS.map((opt) => {
                      const active = ageGroup === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setAgeGroup(opt.value)}
                          className={`min-h-[54px] px-2.5 py-2 rounded-xl border transition-all cursor-pointer flex flex-col items-center justify-center ${
                            active
                              ? 'bg-[#ECF6E7] border-[#2A850E] text-[#1D5E08] ring-1 ring-[#2A850E]'
                              : 'bg-[#F7F8F4] border-[#DBE0D4] text-[#495446] hover:bg-white hover:border-[#2A850E]/60'
                          }`}
                        >
                          <span className="text-sm font-semibold">{opt.label}</span>
                          <span className="text-[11px] opacity-75">{opt.hint}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Region of origin */}
                <div>
                  <label htmlFor="page-region" className="block text-xs font-semibold text-[#172114] mb-1.5">
                    Igbo region of origin / dialect <span className="text-[#D42020]">*</span>
                  </label>
                  <select
                    id="page-region"
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    className="w-full min-h-[46px] px-3.5 text-sm text-[#172114] bg-[#F7F8F4] border border-[#DBE0D4] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2A850E] focus:bg-white"
                  >
                    {DIALECT_SUGGESTIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                    <option value="__other__">Other town / LGA / state…</option>
                  </select>

                  {isCustomRegion && (
                    <input
                      type="text"
                      required
                      maxLength={VALIDATION.DIALECT_MAX}
                      value={customRegion}
                      onChange={(e) => setCustomRegion(e.target.value)}
                      placeholder="Type your town, LGA, or state"
                      className="mt-2.5 w-full min-h-[44px] px-3.5 text-sm text-[#172114] bg-[#F7F8F4] border border-[#DBE0D4] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2A850E] focus:bg-white"
                    />
                  )}
                </div>
              </>
            )}

            {/* Passcode */}
            <div>
              <label htmlFor="page-password" className="block text-xs font-semibold text-[#172114] mb-1.5">
                Passcode <span className="text-[#D42020]">*</span>
              </label>
              <div className="relative">
                <input
                  id="page-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  required
                  minLength={VALIDATION.PASSWORD_MIN}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full min-h-[46px] pl-3.5 pr-11 text-sm text-[#172114] bg-[#F7F8F4] border border-[#DBE0D4] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#2A850E] focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide passcode' : 'Show passcode'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 inline-flex items-center justify-center rounded-lg text-[#637060] hover:text-[#172114] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="mt-1 text-[11px] text-[#637060]">
                Save your passcode so you can sign back into your username on any phone or computer.
              </p>
            </div>

            <button
              type="submit"
              disabled={busy || (mode === 'signup' && (availability === 'taken' || availability === 'checking'))}
              className="w-full min-h-[50px] px-6 inline-flex items-center justify-center gap-2 rounded-xl bg-[#2A850E] hover:bg-[#216B0A] disabled:opacity-50 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{mode === 'signup' ? 'Create my contributor account' : 'Sign in'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
