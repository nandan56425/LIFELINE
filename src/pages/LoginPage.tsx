import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  LifeBuoy,
  Loader2,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  UserRound,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { cn, errorMessage } from '../lib/format';
import { LogoMark, Wordmark } from '../components/ui/Brand';
import { ProgressRing } from '../components/ui/ProgressRing';

type Mode = 'login' | 'register';

export function LoginPage() {
  const { user, login, register, enterDemo } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'form' | 'demo' | null>(null);

  if (user) return <Navigate to="/" replace />;

  const switchMode = (next: Mode) => {
    setMode(next);
    setError('');
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (mode === 'register') {
      if (name.trim().length < 2) return setError('Enter your name (at least 2 characters).');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('Enter a valid email address.');
      if (password.length < 8) return setError('Password must be at least 8 characters.');
      if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return setError('Use at least one letter and one number in your password.');
    } else {
      if (!email.trim() || !password) return setError('Enter your email and password.');
    }
    setBusy('form');
    try {
      if (mode === 'login') await login(email.trim(), password);
      else await register(name.trim(), email.trim(), password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const handleDemo = async () => {
    setError('');
    setBusy('demo');
    try {
      await enterDemo();
      navigate('/', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.04fr_0.96fr]">
      {/* Brand panel */}
      <section className="relative hidden overflow-hidden border-r border-line bg-elevated lg:flex lg:flex-col lg:justify-between lg:px-14 lg:py-12 xl:px-20">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.35]"
          style={{
            backgroundImage:
              'linear-gradient(var(--line) 1px, transparent 1px), linear-gradient(90deg, var(--line) 1px, transparent 1px)',
            backgroundSize: '52px 52px',
            maskImage: 'radial-gradient(ellipse at 30% 30%, black, transparent 78%)',
            WebkitMaskImage: 'radial-gradient(ellipse at 30% 30%, black, transparent 78%)',
          }}
        />
        <div
          className="pointer-events-none absolute -left-24 top-1/4 h-[440px] w-[440px] rounded-full opacity-50 blur-[110px]"
          style={{ background: 'color-mix(in srgb, var(--accent-fill) 22%, transparent)' }}
        />

        <div className="relative">
          <Wordmark size={36} />
        </div>

        <div className="relative max-w-[560px] py-10">
          <div className="page-eyebrow mb-5">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
            Personal command centre
          </div>
          <h1 className="text-[clamp(44px,4.6vw,66px)] font-bold leading-[1.02] tracking-[-0.045em] text-text">
            Your life, <span className="serif-accent font-normal text-accent">organized.</span>
            <br />
            Your problems, <span className="serif-accent font-normal text-accent">solved.</span>
          </h1>
          <p className="mt-6 max-w-[470px] text-[15px] leading-[1.7] text-muted">
            LIFELINE brings your tasks, notes, money, habits and big decisions into one calm place — then helps you decide what to do next.
          </p>

          <ul className="mt-8 space-y-3.5">
            {[
              'A daily plan built around your energy, not just your calendar.',
              'Original tools like Lifeboat and Decision Studio for the hard days.',
              'An AI assistant that proposes tasks — and waits for your approval.',
            ].map((line) => (
              <li key={line} className="flex items-start gap-3 text-[13.5px] leading-relaxed text-text2">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
                  <Check size={12} strokeWidth={2.8} />
                </span>
                {line}
              </li>
            ))}
          </ul>
        </div>

        {/* Product preview */}
        <div className="relative max-w-[560px]">
          <div className="card overflow-hidden p-4">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-faint">Demo workspace preview</div>
                <div className="mt-1 text-[13.5px] font-bold text-text">Today at a glance</div>
              </div>
              <span className="badge badge-neutral">Sample data</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-[1.25fr_0.75fr]">
              <div className="rounded-xl border border-line bg-surface2 p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[12.5px] font-semibold text-text">Prepare slides for Client Pitch</p>
                    <p className="mt-1 text-[11px] text-muted">Deep work · 90 min · 9:00 AM</p>
                  </div>
                  <ProgressRing value={40} size={46} stroke={5}>
                    <span className="text-[10px] font-extrabold text-text">40%</span>
                  </ProgressRing>
                </div>
                <div className="mt-3 h-px bg-line" />
                <div className="mt-3 space-y-2">
                  <div className="flex items-center gap-2 text-[11.5px] text-muted">
                    <span className="flex h-4 w-4 items-center justify-center rounded-[5px] bg-accent-fill text-accent-ink"><Check size={10} strokeWidth={3} /></span>
                    <span className="line-through opacity-70">Check inbox and calendar</span>
                  </div>
                  <div className="flex items-center gap-2 text-[11.5px] text-text2">
                    <span className="h-4 w-4 rounded-[5px] border border-line-strong" />
                    Send project status update
                  </div>
                </div>
              </div>
              <div className="flex flex-col justify-between rounded-xl border border-coral/20 bg-coral-soft p-3.5">
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-coral">
                    <LifeBuoy size={13} /> Lifeboat
                  </div>
                  <p className="mt-2 text-[12px] font-semibold leading-snug text-text">Three priorities. Everything else can wait.</p>
                </div>
                <div className="mt-3 flex items-center gap-1.5 text-[10.5px] font-semibold text-muted">
                  <Sparkles size={11} /> 115 min protected
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Auth panel */}
      <section className="relative flex min-h-screen flex-col px-5 py-6 sm:px-10 lg:px-14 xl:px-20">
        <div className="flex items-center justify-between">
          <div className="lg:hidden">
            <Wordmark size={32} />
          </div>
          <div className="hidden lg:block" />
          <button
            type="button"
            onClick={toggleTheme}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-surface text-muted transition hover:border-line-strong hover:text-text"
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </div>

        <div className="mx-auto flex w-full max-w-[410px] flex-1 flex-col justify-center py-10">
          <div className="mb-7 lg:hidden">
            <h1 className="text-[30px] font-bold leading-[1.08] tracking-[-0.04em] text-text">
              Your life, <span className="serif-accent font-normal text-accent">organized.</span>
            </h1>
            <p className="mt-2 text-[13.5px] leading-relaxed text-muted">One calm command centre for tasks, notes, money, habits and decisions.</p>
          </div>

          <div className="mb-7">
            <div className="mb-2 inline-flex items-center gap-2 text-[11.5px] font-bold uppercase tracking-[0.13em] text-accent">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" />
              {mode === 'login' ? 'Welcome back' : 'Start fresh'}
            </div>
            <h2 className="text-[28px] font-bold tracking-[-0.035em] text-text">
              {mode === 'login' ? 'Sign in to your command centre' : 'Create your LIFELINE account'}
            </h2>
            <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
              {mode === 'login'
                ? 'Pick up where you left off. Your workspace is waiting.'
                : 'A clean workspace, ready for your first task. No credit card, no setup wizard.'}
            </p>
          </div>

          <div className="mb-5 grid grid-cols-2 rounded-xl border border-line bg-surface2 p-1">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={cn(
                'h-9 rounded-[9px] text-[13px] font-semibold transition',
                mode === 'login' ? 'bg-accent-soft text-accent shadow-[inset_0_0_0_1px_var(--accent-border)]' : 'text-muted hover:text-text',
              )}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={cn(
                'h-9 rounded-[9px] text-[13px] font-semibold transition',
                mode === 'register' ? 'bg-accent-soft text-accent shadow-[inset_0_0_0_1px_var(--accent-border)]' : 'text-muted hover:text-text',
              )}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {mode === 'register' && (
              <div>
                <label htmlFor="auth-name" className="label">Name</label>
                <div className="relative">
                  <UserRound size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
                  <input
                    id="auth-name"
                    type="text"
                    autoComplete="name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="Alex Morgan"
                    className="input !pl-10"
                    disabled={busy !== null}
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="label">Email address</label>
              <div className="relative">
                <Mail size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  className="input !pl-10"
                  disabled={busy !== null}
                />
              </div>
            </div>

            <div>
              <label htmlFor="auth-password" className="label">Password</label>
              <div className="relative">
                <Lock size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={mode === 'register' ? 'At least 8 characters, with a number' : 'Your password'}
                  className="input !pl-10 !pr-11"
                  disabled={busy !== null}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-faint transition hover:bg-surface2 hover:text-text"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              {mode === 'register' && <p className="field-hint">Use 8 or more characters, including at least one letter and one number.</p>}
            </div>

            {error && (
              <div className="rounded-xl border border-danger/25 bg-danger-soft px-3.5 py-3 text-[12.5px] leading-relaxed text-danger" role="alert">
                {error}
              </div>
            )}

            <button type="submit" className="btn btn-primary btn-lg w-full" disabled={busy !== null}>
              {busy === 'form' ? <Loader2 size={17} className="spin" /> : null}
              {mode === 'login' ? 'Sign in' : 'Create my account'}
              {busy !== 'form' && <ArrowRight size={16} />}
            </button>
          </form>

          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-line" />
            <span className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-faint">or explore first</span>
            <div className="h-px flex-1 bg-line" />
          </div>

          <button type="button" onClick={handleDemo} className="btn btn-secondary btn-lg w-full !justify-between !px-4" disabled={busy !== null}>
            <span className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-coral-soft text-coral">
                <LifeBuoy size={15} />
              </span>
              <span className="text-left">
                <span className="block text-[13.5px] font-bold text-text">Explore the demo workspace</span>
                <span className="mt-0.5 block text-[11px] font-medium text-muted">Sample data, clearly labelled. No sign-up.</span>
              </span>
            </span>
            {busy === 'demo' ? <Loader2 size={16} className="spin shrink-0" /> : <ArrowRight size={16} className="shrink-0 text-muted" />}
          </button>

          <div className="mt-7 flex items-start gap-2.5 rounded-xl border border-line bg-surface/60 px-3.5 py-3">
            <ShieldCheck size={15} className="mt-0.5 shrink-0 text-muted" />
            <p className="text-[11.5px] leading-relaxed text-muted">
              Local-first by design. Passwords are hashed, sessions are stored in secure cookies, and your data stays on this server. There is no password-reset email in this build.
            </p>
          </div>
        </div>

        <div className="mx-auto flex w-full max-w-[410px] items-center justify-center gap-2 pb-2 text-[11px] text-faint">
          <LogoMark size={18} />
          LIFELINE · Your life, organized.
        </div>
      </section>
    </div>
  );
}
