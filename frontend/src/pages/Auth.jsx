import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { api, ensureCsrf, errMsg } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Notice, Field } from '../components/ui.jsx';
import { FoodPhoto, Ingredient } from '../components/home/FoodArt.jsx';
import { safeNext } from '../utils/redirect.js';

function strength(pw) {
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s++;
  return s;
}

function PasswordInput({ id, value, onChange, autoComplete }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input id={id} className="input min-h-[50px] pr-12" type={show ? 'text' : 'password'} value={value} onChange={onChange} autoComplete={autoComplete} required maxLength={200} />
      <button type="button" className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-ms-slate hover:text-ms-ink" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
        {show ? <EyeOff className="h-5 w-5" aria-hidden /> : <Eye className="h-5 w-5" aria-hidden />}
      </button>
    </div>
  );
}

const GSI_SRC = 'https://accounts.google.com/gsi/client';
let gsiPromise = null; // load Google Identity Services once per page, however often the button mounts
let gsiClientId = null; // initialize() once per client ID (GSI warns and misbehaves when called repeatedly)
let gsiCallback = null; // the mounted button's handler; GSI keeps the callback given at initialize()
function loadGsi() {
  if (window.google?.accounts?.id) return Promise.resolve();
  gsiPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = GSI_SRC;
    s.async = true;
    s.onload = resolve;
    s.onerror = () => {
      gsiPromise = null;
      reject(new Error('Could not load Google Sign-In'));
    };
    document.head.appendChild(s);
  });
  return gsiPromise;
}

function GoogleButton({ onCredential }) {
  const ref = useRef();
  const cb = useRef(onCredential);
  cb.current = onCredential;
  const [cfg, setCfg] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    // The server decides whether Google sign-in is on (it must verify the tokens); VITE_GOOGLE_CLIENT_ID is a fallback.
    api.get('/auth/google/config').then((r) => setCfg({ ...r.data, clientId: r.data.clientId || import.meta.env.VITE_GOOGLE_CLIENT_ID })).catch(() => {});
  }, []);
  useEffect(() => {
    if (!cfg?.enabled || !cfg.clientId) return undefined;
    let live = true;
    loadGsi()
      .then(() => {
        if (!live || !ref.current) return;
        gsiCallback = (r) => cb.current(r.credential);
        if (gsiClientId !== cfg.clientId) {
          window.google.accounts.id.initialize({ client_id: cfg.clientId, callback: (r) => gsiCallback?.(r), ux_mode: 'popup' });
          gsiClientId = cfg.clientId;
        }
        window.google.accounts.id.renderButton(ref.current, { theme: 'outline', size: 'large', width: Math.max(200, Math.min(400, ref.current.offsetWidth)), text: 'continue_with', shape: 'pill', logo_alignment: 'center' });
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [cfg]);
  if (!cfg?.enabled || !cfg.clientId) return null;
  return (
    <>
      <div className="flex items-center gap-3 text-sm text-ms-slate"><span className="h-px flex-1 bg-ms-border" />or<span className="h-px flex-1 bg-ms-border" /></div>
      <div ref={ref} className="flex min-h-[44px] justify-center" />
      {failed && <p className="text-center text-sm text-ms-slate">Google sign-in could not load (blocked or offline). Use email and password instead.</p>}
    </>
  );
}

export default function Auth({ mode }) {
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const { login, login2fa, loginGoogle, user } = useAuth();
  const [f, setF] = useState({ name: '', email: '', password: '', confirm: '', remember: true, terms: false, code: '' });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [challenge, setChallenge] = useState(null);
  const next = safeNext(sp.get('next'));
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  useEffect(() => {
    if (mode === 'verify' && sp.get('token')) {
      api.post('/auth/verify-email', { token: sp.get('token') }).then(() => setMsg({ tone: 'ok', text: 'Email verified! You can now receive email alerts.' })).catch((e) => setMsg({ tone: 'error', text: errMsg(e) }));
    }
  }, [mode, sp]);
  useEffect(() => {
    if (user && (mode === 'login' || mode === 'register')) nav(next, { replace: true });
  }, [user, mode, nav, next]);

  const wrap = (fn) => async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await ensureCsrf();
      await fn();
    } catch (err) {
      setMsg({ tone: 'error', text: errMsg(err) });
    } finally {
      setBusy(false);
    }
  };
  const onLogin = wrap(async () => {
    if (challenge) {
      await login2fa(challenge, f.code);
      return nav(next);
    }
    const d = await login(f.email, f.password, f.remember);
    if (d.twoFactorRequired) setChallenge(d.challengeToken);
    else nav(next);
  });
  const onRegister = wrap(async () => {
    if (f.password !== f.confirm) throw new Error('Passwords do not match');
    const { data } = await api.post('/auth/register', { name: f.name, email: f.email, password: f.password, acceptTerms: f.terms });
    // The server answers the same way whether or not the email was new (no account enumeration), so try to sign
    // straight in with what was just typed; if that fails (e.g. the email already had an account), show its reply.
    try {
      const d = await login(f.email, f.password, f.remember);
      if (!d.twoFactorRequired) return nav(next, { replace: true }); // a 2FA account finishes on the sign-in page
    } catch {
      /* fall through to the server's message */
    }
    setMsg({ tone: 'ok', text: data.message });
  });
  const onForgot = wrap(async () => {
    const { data } = await api.post('/auth/forgot-password', { email: f.email });
    setMsg({ tone: 'ok', text: data.message });
  });
  const onReset = wrap(async () => {
    if (f.password !== f.confirm) throw new Error('Passwords do not match');
    const { data } = await api.post('/auth/reset-password', { token: sp.get('token') || '', password: f.password });
    setMsg({ tone: 'ok', text: data.message });
    setTimeout(() => nav('/login'), 1500);
  });
  const onGoogle = async (credential) => {
    try {
      const d = await loginGoogle(credential);
      if (d.twoFactorRequired) setChallenge(d.challengeToken);
      else nav(next, { replace: true });
    } catch (e) {
      setMsg({ tone: 'error', text: errMsg(e) });
    }
  };
  const s = strength(f.password);
  const meter = ['bg-red-500', 'bg-red-500', 'bg-amber-500', 'bg-lime-500', 'bg-save'][s];

  const title = { login: challenge ? 'Enter your code' : 'Welcome back', register: challenge ? 'Enter your code' : 'Create your account', forgot: 'Reset your password', reset: 'Choose a new password', verify: 'Email verification' }[mode];
  return (
    <div className="container-wide grid grid-cols-[minmax(0,1fr)] gap-10 pb-12 pt-3 sm:pt-5 lg:min-h-[calc(100dvh-120px)] lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:pb-6">
      <aside className="relative hidden overflow-hidden rounded-[44px] bg-forest p-12 text-ivory lg:block xl:p-16" aria-label="About MealScout">
        <p className="relative z-10 font-display text-6xl leading-[1] xl:text-7xl">Good food.<br />Better prices.</p>
        <p className="relative z-10 mt-5 max-w-sm text-lg leading-relaxed text-sage">An account keeps your favourites, price alerts and chats with Scout on every device.</p>
        <FoodPhoto photo="thali" eager sizes="620px" className="ms-a-plate absolute -bottom-[16%] -right-[14%] h-auto w-[84%] max-w-[640px] drop-shadow-2xl" />
        <Ingredient name="chilli" className="bottom-[40%] left-[8%] w-24" r={-20} t={10} delay={1} sx="120px" sy="120px" />
        <Ingredient name="basil" className="bottom-[9%] left-[5%] w-24" r={14} t={12} delay={2} sx="120px" sy="60px" />
      </aside>
      <div className="relative mx-auto flex w-full max-w-md flex-col justify-center gap-6 lg:py-8">
        <FoodPhoto photo="thali" eager sizes="180px" className="ms-a-plate pointer-events-none absolute -right-20 -top-8 h-36 w-36 sm:h-44 sm:w-44 lg:hidden" />
        <h1 className={`relative max-w-[14rem] pt-7 text-[2.75rem] leading-[1.02] text-ms-ink sm:max-w-none sm:text-5xl lg:pt-0 ${mode === 'login' && !challenge ? 'sm:text-6xl' : ''}`}>{title}</h1>
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

        {mode === 'login' && !challenge && (
          <form onSubmit={onLogin} className="space-y-4">
            <Field label="Email" id="email"><input id="email" className="input min-h-[50px]" type="email" autoComplete="email" value={f.email} onChange={set('email')} required /></Field>
            <Field label="Password" id="pw"><PasswordInput id="pw" value={f.password} onChange={set('password')} autoComplete="current-password" /></Field>
            <div className="flex flex-wrap items-center justify-between gap-x-4 text-[15px] text-ms-ink">
              <label className="flex min-h-[44px] items-center gap-2.5"><input type="checkbox" className="h-5 w-5 accent-[#163D2B]" checked={f.remember} onChange={set('remember')} /> Remember me</label>
              <Link to="/forgot-password" className="flex min-h-[44px] items-center underline underline-offset-4">Forgot password?</Link>
            </div>
            <button className="btn-primary min-h-[52px] w-full text-base" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
            <GoogleButton onCredential={onGoogle} />
            <p className="text-center text-[15px] leading-loose text-ms-slate">New here? <Link to="/register" className="font-semibold text-ms-ink underline underline-offset-4">Create an account</Link><br /><Link to="/" className="underline underline-offset-4">Continue as guest</Link></p>
          </form>
        )}
        {(mode === 'login' || mode === 'register') && challenge && (
          <form onSubmit={onLogin} className="space-y-4">
            <Field label="6-digit code from your authenticator app" id="code"><input id="code" className="input min-h-[60px] text-center text-2xl tracking-widest" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={f.code} onChange={set('code')} required autoFocus /></Field>
            <button className="btn-primary min-h-[52px] w-full text-base" disabled={busy}>{busy ? 'Checking…' : 'Verify'}</button>
          </form>
        )}
        {mode === 'register' && !challenge && (
          <form onSubmit={onRegister} className="space-y-4">
            <Field label="Name" id="name"><input id="name" className="input min-h-[50px]" autoComplete="name" value={f.name} onChange={set('name')} required minLength={2} maxLength={80} /></Field>
            <Field label="Email" id="email"><input id="email" className="input min-h-[50px]" type="email" autoComplete="email" value={f.email} onChange={set('email')} required /></Field>
            <Field label="Password" id="pw" hint="8+ characters with letters and numbers. Longer is stronger.">
              <PasswordInput id="pw" value={f.password} onChange={set('password')} autoComplete="new-password" />
              <div className="mt-2 flex gap-1" aria-hidden>{[0, 1, 2, 3].map((i) => <span key={i} className={`h-1.5 flex-1 rounded ${i < s ? meter : 'bg-gray-200 dark:bg-gray-700'}`} />)}</div>
            </Field>
            <Field label="Confirm password" id="pw2"><PasswordInput id="pw2" value={f.confirm} onChange={set('confirm')} autoComplete="new-password" /></Field>
            <label className="flex min-h-[44px] items-start gap-2.5 py-1 text-[15px] leading-snug text-ms-ink"><input type="checkbox" className="h-5 w-5 shrink-0 accent-[#163D2B]" checked={f.terms} onChange={set('terms')} required /> <span>I agree to the <Link to="/terms" className="underline">Terms</Link> and <Link to="/privacy" className="underline">Privacy Policy</Link>.</span></label>
            <button className="btn-primary min-h-[52px] w-full text-base" disabled={busy}>{busy ? 'Creating your account…' : 'Create account'}</button>
            <GoogleButton onCredential={onGoogle} />
            <p className="text-center text-[15px] text-ms-slate">Already have an account? <Link to="/login" className="font-semibold text-ms-ink underline underline-offset-4">Sign in</Link></p>
          </form>
        )}
        {mode === 'forgot' && (
          <form onSubmit={onForgot} className="space-y-4">
            <Field label="Email" id="email"><input id="email" className="input min-h-[50px]" type="email" value={f.email} onChange={set('email')} required /></Field>
            <button className="btn-primary min-h-[52px] w-full text-base" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
            <p className="text-sm text-ms-slate">The link expires in 30 minutes and works once.</p>
          </form>
        )}
        {mode === 'reset' && (
          <form onSubmit={onReset} className="space-y-4">
            <Field label="New password" id="pw"><PasswordInput id="pw" value={f.password} onChange={set('password')} autoComplete="new-password" /></Field>
            <Field label="Confirm new password" id="pw2"><PasswordInput id="pw2" value={f.confirm} onChange={set('confirm')} autoComplete="new-password" /></Field>
            <button className="btn-primary min-h-[52px] w-full text-base" disabled={busy || !sp.get('token')}>Update password</button>
            {!sp.get('token') && <Notice tone="warn">This page needs the link from your email.</Notice>}
          </form>
        )}
        {mode === 'verify' && !sp.get('token') && <Notice tone="warn">Open the verification link from your email.</Notice>}
      </div>
    </div>
  );
}
