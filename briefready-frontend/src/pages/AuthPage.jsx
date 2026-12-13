import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Play,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import Logo from '../components/Logo';
import SegmentedControl from '../components/ui/SegmentedControl';
import { SpotlightCard } from '../components/motion/PageTransition';
import { useAuth } from '../hooks/AuthContext';
import { useProjects } from '../hooks/ProjectsContext';
import { useToast } from '../hooks/ToastContext';
import { cx } from '../utils/helpers';

const Workspace3DStage = lazy(() => import('../components/three/Workspace3DStage'));

function evaluatePassword(pw) {
  const hasLen = pw.length >= 8;
  const hasMix = /[a-zA-Z]/.test(pw) && /\d/.test(pw);
  const hasSymbol = /[^a-zA-Z0-9]/.test(pw);
  const score = [hasLen, hasMix, hasSymbol].filter(Boolean).length;
  const label = !pw ? '' : score <= 1 ? 'Weak' : score === 2 ? 'Fair' : 'Strong';
  const color = score <= 1 ? '#F21D36' : score === 2 ? '#F4B544' : '#25D98A';
  return { hasLen, hasMix, hasSymbol, score, label, color };
}

export default function AuthPage({ initialMode = 'login' }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, login, register, enterDemo } = useAuth();
  const { updateSettings } = useProjects();
  const { toast } = useToast();
  const [demoLoading, setDemoLoading] = useState(false);

  const mode = location.pathname === '/register' ? 'register' : initialMode === 'register' ? 'register' : 'login';

  // Form fields
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Visual / interactive states synced to the 3D Optical Sentinel Vault
  const [authState, setAuthState] = useState('idle'); // 'idle' | 'loading' | 'error' | 'success'
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
    if (authState === 'error') setAuthState('idle');
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const pwCheck = useMemo(() => evaluatePassword(password), [password]);
  const passwordsMatch = Boolean(confirmPassword) && password === confirmPassword;

  function switchMode(next) {
    if (next === mode) return;
    setError('');
    setConfirmPassword('');
    navigate(next === 'register' ? '/register' : '/login', { replace: true });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (mode === 'register' && password !== confirmPassword) {
      setError('Passwords do not match. Please re-enter to confirm.');
      setAuthState('error');
      return;
    }

    setAuthState('loading');
    try {
      const signedUser =
        mode === 'register'
          ? await register({ name, role, email, password })
          : await login({ email, password });

      updateSettings({
        displayName: signedUser.name,
        role: signedUser.role,
      });

      setAuthState('success');
      toast(
        mode === 'register' ? `Welcome to BREIFLEY, ${signedUser.name}` : `Welcome back, ${signedUser.name}`,
        {
          description: 'Authenticated session active.',
          tone: 'success',
        }
      );

      const dest = location.state?.from || '/app';
      setTimeout(() => {
        navigate(dest, { replace: true });
      }, 350);
    } catch (err) {
      setError(err.message || 'Could not complete authentication.');
      setAuthState('error');
    }
  }

  async function handleTryDemo() {
    if (demoLoading || authState === 'loading' || authState === 'success') return;
    setError('');
    setDemoLoading(true);
    setAuthState('loading');
    try {
      const res = await enterDemo();
      setAuthState('success');
      toast('Demo workspace active', {
        description: 'Exploring UrbanCart sample in read-only demo mode.',
        tone: 'info',
      });
      const dest = res?.demoProjectId ? `/app/analysis/${res.demoProjectId}` : '/app';
      setTimeout(() => {
        navigate(dest, { replace: true });
      }, 250);
    } catch (err) {
      setError(err.message || 'Unable to launch demo session right now.');
      setAuthState('error');
    } finally {
      setDemoLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-canvas text-ink lg:grid lg:grid-cols-12">
      {/* LEFT CINEMATIC 3D OPTICAL VAULT STAGE (Desktop) */}
      <aside className="relative hidden flex-col justify-between overflow-hidden border-r border-edge bg-[#070709] lg:col-span-6 lg:flex">
        {/* Interactive Photorealistic 3D Brushed-Titanium Optical Vault */}
        <div className="absolute inset-0 z-0">
          <Suspense fallback={null}>
            <Workspace3DStage
              mode="auth"
              authState={authState}
              hideChrome
              heightClass="h-full"
            />
          </Suspense>
        </div>

        {/* Top Branding Overlay */}
        <div className="relative z-10 flex items-center justify-between p-8">
          <Logo to="/" />
          <span
            className={cx(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium backdrop-blur-md transition-colors',
              authState === 'success'
                ? 'border-[#25D98A]/45 bg-[#25D98A]/12 text-[#25D98A]'
                : authState === 'error'
                  ? 'border-[#F21D36]/55 bg-[#F21D36]/15 text-[#FF6678]'
                  : 'border-edge bg-surface/75 text-muted'
            )}
          >
            <span
              className={cx(
                'h-1.5 w-1.5 rounded-full',
                authState === 'success'
                  ? 'bg-[#25D98A] shadow-[0_0_8px_#25D98A]'
                  : authState === 'loading'
                    ? 'animate-pulse bg-[#F4B544]'
                    : 'bg-[#F21D36] shadow-[0_0_8px_#F21D36]'
              )}
            />
            {authState === 'success'
              ? 'Vault unlocked · Entering workspace'
              : authState === 'loading'
                ? 'Verifying workspace profile…'
                : authState === 'error'
                  ? 'Verification failed'
                  : 'Scope Sentinel · Optical vault ready'}
          </span>
        </div>

        {/* Bottom Editorial Story Overlay */}
        <div
          className="relative z-10 mt-auto p-8 pt-20"
          style={{
            background: 'linear-gradient(to top, rgba(7,7,9,0.96) 28%, rgba(7,7,9,0.65) 68%, transparent 100%)',
          }}
        >
          <p className="text-xs font-semibold text-[#FF6678]">BREIFLEY Workspace</p>
          <h2 className="mt-2 max-w-md text-3xl font-bold leading-tight tracking-[-0.03em] text-ink">
            {mode === 'login' ? (
              <>
                Make vague ideas.{' '}
                <span className="bg-gradient-to-r from-[#FF6678] to-[#F21D36] bg-clip-text text-transparent">
                  Buildable.
                </span>
              </>
            ) : (
              <>
                Start every build with{' '}
                <span className="bg-gradient-to-r from-[#FF6678] to-[#F21D36] bg-clip-text text-transparent">
                  verified scope.
                </span>
              </>
            )}
          </h2>
          <p className="mt-2.5 max-w-md text-xs leading-relaxed text-muted">
            Turn informal client messages into quote-verified requirements, ScopeGuard exclusion clauses, and editable project briefs—stored privately in your browser.
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-3 text-[11px] text-muted">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-edge bg-surface/80 px-2.5 py-1">
              <CheckCircle2 className="h-3 w-3 text-[#25D98A]" />
              Verbatim quote proof
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-edge bg-surface/80 px-2.5 py-1">
              <ShieldCheck className="h-3 w-3 text-[#FF6678]" />
              ScopeGuard protection
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-edge bg-surface/80 px-2.5 py-1">
              <Lock className="h-3 w-3 text-ink/75" />
              Local-first privacy
            </span>
          </div>
        </div>
      </aside>

      {/* RIGHT AUTH STUDIO PANEL */}
      <main className="relative flex min-h-screen flex-col justify-between px-4 py-6 sm:px-8 lg:col-span-6 lg:px-12">
        {/* Subtle studio crimson top accent */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-64"
          style={{
            background: 'radial-gradient(ellipse 65% 70% at 50% -20%, rgba(242,29,54,0.12), transparent 72%)',
          }}
        />

        {/* Top Bar */}
        <div className="relative z-10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="lg:hidden">
              <Logo to="/" />
            </div>
            <Link
              to="/"
              className="hidden items-center gap-1.5 text-xs font-medium text-muted transition hover:text-ink lg:inline-flex"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to website
            </Link>
          </div>
          <Link to="/" className="btn-ghost btn-sm text-xs text-muted hover:text-ink">
            Product Overview
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {/* Centered Glass Auth Form */}
        <div className="relative z-10 mx-auto my-8 w-full max-w-md">
          {user && authState !== 'success' && (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-[#25D98A]/35 bg-[#25D98A]/[0.07] px-4 py-2.5 text-xs">
              <span className="text-ink">
                Signed in as <strong>{user.name}</strong>
              </span>
              <Link to="/app" className="font-semibold text-[#25D98A] hover:underline">
                Go to Workspace →
              </Link>
            </div>
          )}

          <SpotlightCard className="card p-6 sm:p-8">
            {/* Animated Segmented Mode Switcher */}
            <SegmentedControl
              fullWidth
              size="md"
              layoutId="auth-tab-pill"
              value={mode}
              onChange={switchMode}
              className="mb-6 w-full"
              options={[
                { value: 'login', label: 'Sign in' },
                { value: 'register', label: 'Create account' },
              ]}
            />

            <AnimatePresence mode="wait">
              <motion.div
                key={mode}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              >
                <div className="mb-5">
                  <h1 className="text-xl font-semibold tracking-[-0.025em] text-ink sm:text-2xl">
                    {mode === 'login' ? 'Sign in to BREIFLEY' : 'Create your workspace profile'}
                  </h1>
                  <p className="mt-1 text-xs leading-relaxed text-muted">
                    {mode === 'login'
                      ? 'Access your saved scope analyses, ScopeGuard clauses, and project briefs.'
                      : 'Personalize your local BREIFLEY workspace with your name and studio role.'}
                  </p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                  {mode === 'register' && (
                    <div className="grid gap-3.5 sm:grid-cols-2">
                      <div>
                        <label className="label" htmlFor="auth-name">
                          Full name
                        </label>
                        <div className="relative">
                          <User className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
                          <input
                            id="auth-name"
                            type="text"
                            required
                            autoComplete="name"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="Alex Rivera"
                            disabled={authState === 'loading' || authState === 'success'}
                            className="input !pl-9"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="label" htmlFor="auth-role">
                          Role / studio
                        </label>
                        <div className="relative">
                          <Briefcase className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
                          <input
                            id="auth-role"
                            type="text"
                            value={role}
                            onChange={(e) => setRole(e.target.value)}
                            placeholder="Product Designer"
                            disabled={authState === 'loading' || authState === 'success'}
                            className="input !pl-9"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="label" htmlFor="auth-email">
                      Work email
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
                      <input
                        id="auth-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          if (error) setError('');
                        }}
                        placeholder="you@studio.com"
                        disabled={authState === 'loading' || authState === 'success'}
                        className="input !pl-9"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label className="label !mb-0" htmlFor="auth-password">
                        Password
                      </label>
                    </div>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          if (error) setError('');
                        }}
                        placeholder={mode === 'login' ? 'Enter your password' : 'Minimum 8 characters'}
                        disabled={authState === 'loading' || authState === 'success'}
                        className="input !pl-9 !pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted transition hover:text-ink"
                      >
                        {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                    </div>

                    {/* Real-time Password Strength Meter on Register */}
                    {mode === 'register' && password.length > 0 && (
                      <div className="mt-2.5 space-y-2">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <div className="flex flex-1 gap-1">
                            {[1, 2, 3].map((level) => (
                              <span
                                key={level}
                                className="h-1 flex-1 rounded-full transition-colors duration-300"
                                style={{
                                  backgroundColor:
                                    pwCheck.score >= level ? pwCheck.color : 'rgba(255,255,255,0.1)',
                                }}
                              />
                            ))}
                          </div>
                          <span className="font-medium" style={{ color: pwCheck.color }}>
                            {pwCheck.label}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2 text-[10.5px]">
                          {[
                            [pwCheck.hasLen, '8+ chars'],
                            [pwCheck.hasMix, 'Letters & numbers'],
                            [pwCheck.hasSymbol, 'Symbol'],
                          ].map(([ok, text]) => (
                            <span
                              key={text}
                              className={cx(
                                'inline-flex items-center gap-1',
                                ok ? 'text-[#25D98A]' : 'text-muted'
                              )}
                            >
                              <Check className="h-3 w-3" />
                              {text}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {mode === 'register' && (
                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <label className="label !mb-0" htmlFor="auth-confirm">
                          Confirm password
                        </label>
                        {confirmPassword && (
                          <span
                            className={cx(
                              'text-[11px] font-medium',
                              passwordsMatch ? 'text-[#25D98A]' : 'text-[#FF6678]'
                            )}
                          >
                            {passwordsMatch ? 'Matches' : 'Does not match'}
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
                        <input
                          id="auth-confirm"
                          type={showPassword ? 'text' : 'password'}
                          required
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={(e) => {
                            setConfirmPassword(e.target.value);
                            if (error) setError('');
                          }}
                          placeholder="Repeat your password"
                          disabled={authState === 'loading' || authState === 'success'}
                          className="input !pl-9"
                        />
                      </div>
                    </div>
                  )}

                  {error && (
                    <p
                      role="alert"
                      className="flex items-start gap-2 rounded-xl border border-[#F21D36]/40 bg-[#F21D36]/10 px-3.5 py-2.5 text-xs font-medium text-[#FF6678]"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{error}</span>
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={authState === 'loading' || authState === 'success'}
                    className={cx(
                      'btn-primary mt-1 w-full !py-2.5 text-sm font-semibold',
                      authState === 'success' && '!bg-[#25D98A] !text-[#080809] !shadow-none'
                    )}
                  >
                    {authState === 'loading' ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        {mode === 'login' ? 'Signing in…' : 'Creating profile…'}
                      </>
                    ) : authState === 'success' ? (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        Workspace unlocked
                      </>
                    ) : (
                      <>
                        {mode === 'login' ? 'Sign in to Workspace' : 'Create Workspace Account'}
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                </form>

                <div className="my-5 flex items-center gap-3 text-[11px] text-muted">
                  <span className="h-px flex-1 bg-edge" />
                  <span>or explore instantly</span>
                  <span className="h-px flex-1 bg-edge" />
                </div>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={handleTryDemo}
                    disabled={demoLoading || authState === 'loading' || authState === 'success'}
                    className="btn-secondary w-full border-[#F21D36]/40 !py-2.5 text-xs font-semibold text-ink hover:border-[#F21D36]"
                  >
                    {demoLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF6678]" />
                    ) : (
                      <Play className="h-3.5 w-3.5 text-[#FF6678]" />
                    )}
                    {demoLoading ? 'Starting Read-Only Demo…' : 'Try Demo (No Sign-Up · Read Only)'}
                  </button>

                  <Link to="/" className="btn-ghost w-full !py-2 text-xs font-medium text-muted hover:text-ink">
                    Back to BREIFLEY overview
                  </Link>
                </div>
              </motion.div>
            </AnimatePresence>
          </SpotlightCard>

          <p className="mt-4 text-center text-[11px] text-muted">
            Authenticated workspace — your projects, evidence, and change history are stored securely in PostgreSQL.
          </p>
        </div>

        {/* Bottom Footer */}
        <footer className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
          <span>BREIFLEY · Privacy-first scope intelligence</span>
          <span>© 2026 Team Git Together</span>
        </footer>
      </main>
    </div>
  );
}
