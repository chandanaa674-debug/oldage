import { useState, type FormEvent } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { ClipboardList, Cloud, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../api/client';
import { auth, googleProvider } from '../firebase';
import { resolveFirebaseUserProfile } from '../services/firestoreRepo';
import type { AuthUser } from '../types';

interface AuthPageProps {
  setupRequired: boolean;
  onAuthenticated: (token: string, user: AuthUser, mode: 'server' | 'firestore') => void;
}

export function AuthPage({ setupRequired, onAuthenticated }: AuthPageProps) {
  const [name, setName] = useState('Home Administrator');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loadSampleData, setLoadSampleData] = useState(true);
  const [sampleCaretakerPassword, setSampleCaretakerPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  async function handleGoogleSignIn() {
    setError(null);
    setGoogleLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const userProfile = await resolveFirebaseUserProfile(cred.user);
      onAuthenticated('', userProfile, 'firestore');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      if (msg.includes('popup-closed-by-user')) {
        setError('Google sign-in window was closed before completing.');
      } else {
        setError(msg);
      }
    } finally {
      setGoogleLoading(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (setupRequired) {
      if (name.trim().length < 2) {
        setError('Please enter your name.');
        return;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      if (loadSampleData && sampleCaretakerPassword && sampleCaretakerPassword.length < 8) {
        setError('Sample caretaker password must be at least 8 characters (or leave blank).');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (setupRequired) {
        const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/setup', {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            email: email.trim(),
            password,
            loadSampleData,
            sampleCaretakerPassword: sampleCaretakerPassword.trim(),
          }),
        });
        onAuthenticated(res.token, res.user, 'server');
      } else {
        const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: email.trim(), password }),
        });
        onAuthenticated(res.token, res.user, 'server');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-cream flex items-stretch">
      {/* Left Calm Visual Column */}
      <div className="hidden lg:flex lg:w-[46%] relative bg-teal-deep overflow-hidden flex-col justify-between p-12">
        <img
          src="/src/assets/images/login_care_home_1797963893252.jpg"
          alt="Sunlit senior care home courtyard garden"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-teal-deep via-teal-deep/65 to-teal-deep/40" />

        <div className="relative z-10 flex items-center gap-3">
          <span className="h-11 w-11 rounded-xl bg-white/15 flex items-center justify-center">
            <ClipboardList className="h-6 w-6 text-white" aria-hidden="true" />
          </span>
          <span className="font-display text-2xl font-semibold text-white tracking-tight">MedMinder</span>
        </div>

        <div className="relative z-10 max-w-md space-y-5">
          <h1 className="font-display text-4xl font-semibold text-white leading-tight">
            Clear, safe daily medication care.
          </h1>
          <p className="text-base text-white/90 leading-relaxed">
            Organize resident profiles, allergies, prescriptions, daily dose schedules, and PDF
            reports for your care home — backed by Cloud Firestore so records stay safe across restarts.
          </p>
          <div className="pt-2 flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/85">
            <span className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              Allergy conflict warnings
            </span>
            <span className="flex items-center gap-2">
              <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
              Duplicate dose prevention
            </span>
          </div>
        </div>
      </div>

      {/* Right Form Column */}
      <div className="flex-1 flex items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-md">
          <div className="lg:hidden flex items-center gap-3 mb-8">
            <span className="h-10 w-10 rounded-xl bg-teal-brand text-white flex items-center justify-center">
              <ClipboardList className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="font-display text-2xl font-semibold text-ink">MedMinder</span>
          </div>

          <div className="rounded-2xl bg-surface border border-line p-7 sm:p-8 shadow-sm space-y-5">
            <div>
              <h2 className="font-display text-2xl font-semibold text-ink">Sign in to MedMinder</h2>
              <p className="mt-1.5 text-sm text-ink-muted">
                Use Google Sign-In to save all data permanently in Cloud Firestore, or sign in with your
                Email &amp; Password below.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-status-alert-border bg-status-alert-bg px-4 py-3 text-sm font-medium text-status-alert"
              >
                {error}
              </div>
            )}

            {/* Primary Cloud Firestore Sign-In */}
            <button
              type="button"
              disabled={googleLoading || submitting}
              onClick={handleGoogleSignIn}
              className="w-full h-12 rounded-xl bg-teal-brand text-white font-semibold text-[15px] hover:bg-teal-hover disabled:opacity-60 inline-flex items-center justify-center gap-2.5 transition-colors"
            >
              <Cloud className="h-5 w-5 shrink-0" aria-hidden="true" />
              {googleLoading ? 'Connecting to Google...' : 'Continue with Google (Cloud Firestore)'}
            </button>

            <div className="flex items-center gap-3 text-xs text-ink-subtle">
              <span className="h-px flex-1 bg-line" />
              <span>or use email &amp; password</span>
              <span className="h-px flex-1 bg-line" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {setupRequired && (
                <div>
                  <label htmlFor="admin-name" className="block text-sm font-semibold text-ink mb-1.5">
                    First Admin name
                  </label>
                  <input
                    id="admin-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Anita Sharma"
                    className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-4 text-[15px] text-ink placeholder:text-ink-subtle focus:border-teal-brand"
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-sm font-semibold text-ink mb-1.5">
                  Email address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@yourcarehome.org"
                  className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-4 text-[15px] text-ink placeholder:text-ink-subtle focus:border-teal-brand"
                />
              </div>

              <div>
                <label htmlFor="auth-password" className="block text-sm font-semibold text-ink mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={setupRequired ? 'new-password' : 'current-password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={setupRequired ? 'Minimum 8 characters' : 'Enter your password'}
                    className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft pl-4 pr-12 text-[15px] text-ink placeholder:text-ink-subtle focus:border-teal-brand"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 h-9 w-9 rounded-lg text-ink-muted hover:text-ink hover:bg-cream flex items-center justify-center"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {setupRequired && (
                <>
                  <div>
                    <label htmlFor="auth-confirm" className="block text-sm font-semibold text-ink mb-1.5">
                      Confirm password
                    </label>
                    <input
                      id="auth-confirm"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-4 text-[15px] text-ink placeholder:text-ink-subtle focus:border-teal-brand"
                    />
                  </div>
                  <div className="rounded-xl border border-line bg-cream-soft p-3.5 space-y-2.5">
                    <label className="flex items-start gap-2.5 cursor-pointer text-sm">
                      <input
                        type="checkbox"
                        checked={loadSampleData}
                        onChange={(e) => setLoadSampleData(e.target.checked)}
                        className="mt-0.5 h-4 w-4 accent-teal-brand"
                      />
                      <span className="text-ink">
                        <span className="font-semibold block">Load clearly fake sample records</span>
                        <span className="text-xs text-ink-muted">Adds 5 sample residents, 3 doctors, and 3 caretakers.</span>
                      </span>
                    </label>
                    {loadSampleData && (
                      <input
                        type="password"
                        value={sampleCaretakerPassword}
                        onChange={(e) => setSampleCaretakerPassword(e.target.value)}
                        placeholder="Optional password for sample caretakers (min 8)"
                        className="w-full h-10 rounded-lg border border-line-strong bg-surface px-3 text-sm"
                      />
                    )}
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={submitting || googleLoading}
                className="w-full h-11 rounded-xl border border-teal-border bg-teal-soft text-teal-deep font-semibold text-[15px] hover:bg-teal-border/40 disabled:opacity-60 transition-colors"
              >
                {submitting
                  ? setupRequired
                    ? 'Setting up...'
                    : 'Signing in...'
                  : setupRequired
                    ? 'Create First Admin (Email & Password)'
                    : 'Sign in with Email & Password'}
              </button>
            </form>

            <p className="text-xs text-ink-subtle text-center">
              Doctors are stored as records only and do not sign in. MedMinder never suggests medicines or changes doses.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
