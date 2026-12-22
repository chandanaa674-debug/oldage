import { useState, type FormEvent } from 'react';
import { ClipboardList, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../api/client';
import type { AuthUser } from '../types';

interface AuthPageProps {
  setupRequired: boolean;
  onAuthenticated: (token: string, user: AuthUser) => void;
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
        onAuthenticated(res.token, res.user);
      } else {
        const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: email.trim(), password }),
        });
        onAuthenticated(res.token, res.user);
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
      <div className="hidden lg:flex lg:w-[48%] relative bg-teal-deep overflow-hidden flex-col justify-between p-12">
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
            reports for your care home — with strict role-based access and full audit history.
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

          <div className="rounded-2xl bg-surface border border-line p-7 sm:p-8 shadow-sm">
            <h2 className="font-display text-2xl font-semibold text-ink">
              {setupRequired ? 'First-Run Admin Setup' : 'Sign in to MedMinder'}
            </h2>
            <p className="mt-2 text-sm text-ink-muted">
              {setupRequired
                ? 'Create the first Administrator account to lock this workspace. Passwords are stored securely hashed.'
                : 'Enter your Admin or Caretaker email and password. Doctors are records only and do not sign in.'}
            </p>

            {error && (
              <div
                role="alert"
                className="mt-5 rounded-xl border border-status-alert-border bg-status-alert-bg px-4 py-3 text-sm font-medium text-status-alert"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {setupRequired && (
                <div>
                  <label htmlFor="admin-name" className="block text-sm font-semibold text-ink mb-1.5">
                    Administrator name
                  </label>
                  <input
                    id="admin-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Anita Sharma"
                    className="w-full h-12 rounded-xl border border-line-strong bg-cream-soft px-4 text-[15px] text-ink placeholder:text-ink-subtle focus:border-teal-brand"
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
                  className="w-full h-12 rounded-xl border border-line-strong bg-cream-soft px-4 text-[15px] text-ink placeholder:text-ink-subtle focus:border-teal-brand"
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
                    className="w-full h-12 rounded-xl border border-line-strong bg-cream-soft pl-4 pr-12 text-[15px] text-ink placeholder:text-ink-subtle focus:border-teal-brand"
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
                      className="w-full h-12 rounded-xl border border-line-strong bg-cream-soft px-4 text-[15px] text-ink placeholder:text-ink-subtle focus:border-teal-brand"
                    />
                  </div>

                  <div className="rounded-xl border border-line bg-cream-soft p-4 space-y-3">
                    <label className="flex items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={loadSampleData}
                        onChange={(e) => setLoadSampleData(e.target.checked)}
                        className="mt-1 h-4 w-4 accent-teal-brand rounded"
                      />
                      <span className="text-sm text-ink">
                        <span className="font-semibold block">Load clearly fake sample records</span>
                        <span className="text-ink-muted">
                          Adds 5 sample residents, 3 doctors, 3 caretakers, allergies, conditions, and
                          7 days of medication history.
                        </span>
                      </span>
                    </label>

                    {loadSampleData && (
                      <div>
                        <label htmlFor="sample-ct-pass" className="block text-xs font-semibold text-ink-muted mb-1">
                          Optional login password for sample caretakers (Sarah &amp; David)
                        </label>
                        <input
                          id="sample-ct-pass"
                          type="password"
                          value={sampleCaretakerPassword}
                          onChange={(e) => setSampleCaretakerPassword(e.target.value)}
                          placeholder="Leave blank to set later in Caretakers"
                          className="w-full h-10 rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-ink-subtle"
                        />
                        <p className="mt-1 text-xs text-ink-subtle">
                          Sample emails: sarah.caretaker@medminder.example, david.caretaker@medminder.example
                        </p>
                      </div>
                    )}
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-12 rounded-xl bg-teal-brand text-white font-semibold text-[15px] hover:bg-teal-hover disabled:opacity-60 transition-colors mt-2"
              >
                {submitting
                  ? setupRequired
                    ? 'Setting up MedMinder...'
                    : 'Signing in...'
                  : setupRequired
                    ? 'Create Admin Account'
                    : 'Sign in'}
              </button>
            </form>

            <p className="mt-5 text-xs text-ink-subtle text-center">
              MedMinder stores schedules and dose history only. It never suggests medicines or changes doses.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
