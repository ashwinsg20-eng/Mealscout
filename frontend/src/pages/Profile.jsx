import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Monitor, Download, Trash2 } from 'lucide-react';
import { api, errMsg } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useApi } from '../hooks/useApi.js';
import { Modal, Notice, Spinner } from '../components/ui.jsx';
import { PLATFORMS, platformName, timeAgo, rupeesToPaise } from '../utils/format.js';

const CUISINES = ['Hyderabadi', 'North Indian', 'South Indian', 'Indo-Chinese', 'Italian', 'American', 'Street Food', 'Maharashtrian', 'Continental', 'Tibetan'];
const PIDS = Object.keys(PLATFORMS).filter((p) => p !== 'other');
const APP_IDS = PIDS.filter((p) => !PLATFORMS[p].offApp); // memberships and first-order coupons only exist on apps

export default function Profile() {
  const { user } = useAuth();
  const initial = (user.name || user.email || '?').trim()[0].toUpperCase();
  return (
    <div className="container-wide pb-20 pt-5 sm:pt-10">
      <header className="flex flex-wrap items-center gap-5 sm:gap-7">
        <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-forest font-display text-4xl text-ivory dark:bg-sage dark:text-forest sm:h-28 sm:w-28 sm:text-6xl" aria-hidden>{initial}</span>
        <div className="min-w-0">
          <h1 className="break-words text-[2.5rem] leading-[1.02] text-ms-ink sm:text-6xl">{user.name || 'Your profile'}</h1>
          <p className="mt-2 break-all text-ms-slate">{user.email}</p>
          <p className="text-sm text-ms-slate">{user.provider === 'google' ? 'Signed in with Google' : 'Email account'}, {user.emailVerified ? 'email verified' : 'email not verified yet'}</p>
        </div>
      </header>
      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-4 sm:mt-12 lg:grid-cols-[200px_minmax(0,1fr)]">
        <nav aria-label="Profile sections" className="-mx-4 flex gap-1 overflow-x-auto px-4 [scrollbar-width:none] lg:sticky lg:top-28 lg:mx-0 lg:flex-col lg:self-start lg:px-0">
          {[['#taste', 'Taste'], ['#security', 'Security'], ['#privacy', 'Privacy']].map(([h, l]) => (
            <a key={h} href={h} className="flex min-h-[44px] shrink-0 items-center rounded-full bg-ms-paper px-5 text-[15px] font-medium text-ms-ink hover:bg-sage dark:hover:bg-white/10 lg:bg-transparent">{l}</a>
          ))}
          <Link to="/dashboard" className="flex min-h-[44px] shrink-0 items-center rounded-full bg-ms-paper px-5 text-[15px] font-medium text-ms-ink hover:bg-sage dark:hover:bg-white/10 lg:bg-transparent">Dashboard</Link>
        </nav>
        <div className="min-w-0 space-y-14 pt-4 lg:pt-0">
          <Preferences />
          <Security />
          <Privacy />
        </div>
      </div>
    </div>
  );
}

const Block = ({ id, title, children }) => (
  <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-28">
    <h2 id={`${id}-h`} className="text-3xl text-ms-ink sm:text-4xl">{title}</h2>
    <div className="mt-5">{children}</div>
  </section>
);

function Preferences() {
  const { user, setUser } = useAuth();
  const [p, setP] = useState(user.preferences);
  const [msg, setMsg] = useState(null);
  const toggleIn = (k, v) => setP({ ...p, [k]: p[k].includes(v) ? p[k].filter((x) => x !== v) : [...p[k], v] });
  const save = async () => {
    try {
      const { data } = await api.put('/users/preferences', p);
      setUser({ ...user, preferences: data.preferences });
      setMsg({ tone: 'ok', text: 'Preferences saved.' });
    } catch (e) {
      setMsg({ tone: 'error', text: errMsg(e) });
    }
  };
  const chip = (on) => `ms-tap min-h-[44px] rounded-full px-4 text-[15px] font-medium ${on ? 'bg-forest text-ivory dark:bg-sage dark:text-forest' : 'bg-ms-ivory text-ms-ink hover:bg-sage dark:bg-white/5 dark:hover:bg-white/10'}`;
  return (
    <Block id="taste" title="Taste and budget">
      <div className="space-y-8 rounded-[32px] bg-ms-paper p-5 text-[15px] text-ms-ink sm:p-8">
        <div>
          <p className="label">Favourite cuisines</p>
          <div className="flex flex-wrap gap-2">{CUISINES.map((c) => <button type="button" key={c} className={chip(p.cuisines.includes(c))} onClick={() => toggleIn('cuisines', c)} aria-pressed={p.cuisines.includes(c)}>{c}</button>)}</div>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <label><span className="label">Diet</span><select className="input" value={p.diet} onChange={(e) => setP({ ...p, diet: e.target.value })}>{['any', 'veg', 'non-veg', 'egg', 'vegan', 'jain'].map((d) => <option key={d}>{d}</option>)}</select></label>
          <label><span className="label">Budget per meal (₹)</span><input className="input" type="number" min="0" value={p.budgetPerMealPaise ? p.budgetPerMealPaise / 100 : ''} onChange={(e) => setP({ ...p, budgetPerMealPaise: e.target.value === '' ? null : rupeesToPaise(e.target.value) })} /></label>
          <label><span className="label">Max delivery time (min)</span><input className="input" type="number" min="10" max="180" value={p.maxEtaMinutes ?? ''} onChange={(e) => setP({ ...p, maxEtaMinutes: e.target.value === '' ? null : Number(e.target.value) })} /></label>
        </div>
        <div>
          <p className="label">What matters for “Best overall”</p>
          {['price', 'rating', 'delivery'].map((k) => (
            <label key={k} className="flex min-h-[40px] max-w-xl items-center gap-3 capitalize">
              <span className="w-20">{k}</span>
              <input type="range" className="min-w-0 flex-1 accent-[#163D2B] dark:accent-[#DCE7D5]" min="0" max="1" step="0.05" value={p.rankingWeights[k]} onChange={(e) => setP({ ...p, rankingWeights: { ...p.rankingWeights, [k]: Number(e.target.value) } })} />
              <span className="w-12 text-right tabular-nums">{Math.round(p.rankingWeights[k] * 100)}%</span>
            </label>
          ))}
        </div>
        <div className="grid gap-8 xl:grid-cols-2">
          <div><p className="label">Memberships I have</p><div className="flex flex-wrap gap-2">{APP_IDS.map((id) => <button type="button" key={id} aria-pressed={p.memberships.includes(id)} className={chip(p.memberships.includes(id))} onClick={() => toggleIn('memberships', id)}>{platformName(id)}</button>)}</div></div>
          <div><p className="label">Apps I have never ordered on (first-order coupons)</p><div className="flex flex-wrap gap-2">{APP_IDS.map((id) => <button type="button" key={id} aria-pressed={p.firstOrderPlatforms.includes(id)} className={chip(p.firstOrderPlatforms.includes(id))} onClick={() => toggleIn('firstOrderPlatforms', id)}>{platformName(id)}</button>)}</div></div>
        </div>
        <label className="block max-w-xs"><span className="label">Usual payment method</span><select className="input" value={p.paymentMethod || ''} onChange={(e) => setP({ ...p, paymentMethod: e.target.value || null })}><option value="">Any</option><option value="upi">UPI</option><option value="hdfc_card">HDFC card</option></select></label>
        <div className="flex flex-wrap gap-x-8">
          <label className="flex min-h-[44px] items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-[#163D2B]" checked={p.personalization} onChange={(e) => setP({ ...p, personalization: e.target.checked })} /> Personalised recommendations</label>
          <label className="flex min-h-[44px] items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-[#163D2B]" checked={p.saveHistory} onChange={(e) => setP({ ...p, saveHistory: e.target.checked })} /> Save search history</label>
          <label className="flex min-h-[44px] items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-[#163D2B]" checked={p.notifications.email} onChange={(e) => setP({ ...p, notifications: { ...p.notifications, email: e.target.checked } })} /> Email notifications</label>
        </div>
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        <button type="button" className="btn-primary min-h-[50px]" onClick={save}>Save preferences</button>
      </div>
    </Block>
  );
}

/** "Chrome on Windows" from a user-agent string; falls back to its start. */
function device(ua = '') {
  const browser = [[/Edg\//, 'Edge'], [/OPR\//, 'Opera'], [/Firefox\//, 'Firefox'], [/Chrome\//, 'Chrome'], [/Safari\//, 'Safari']].find(([re]) => re.test(ua))?.[1];
  const os = [[/Android/, 'Android'], [/iPhone|iPad/, 'iOS'], [/Windows/, 'Windows'], [/Mac OS/, 'Mac'], [/Linux/, 'Linux']].find(([re]) => re.test(ua))?.[1];
  return browser ? `${browser}${os ? ` on ${os}` : ''}` : ua.slice(0, 60) || 'Unknown device';
}

function Security() {
  const { user, reload } = useAuth();
  const cleared = useLocation().state?.passwordCleared;
  const sessions = useApi(() => api.get('/auth/sessions').then((r) => r.data.sessions), []);
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState('');
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [msg, setMsg] = useState(null);
  const run = async (fn, ok) => {
    try {
      await fn();
      setMsg({ tone: 'ok', text: ok });
    } catch (e) {
      setMsg({ tone: 'error', text: errMsg(e) });
    }
  };
  return (
    <Block id="security" title="Security">
      <div className="space-y-9 rounded-[32px] bg-ms-paper p-5 text-[15px] text-ms-ink sm:p-8">
        {cleared && !user.hasPassword && <Notice tone="warn">Your Google account is now connected. The password you chose earlier was removed, because that sign-up was never confirmed by email. Set a new one below if you also want to sign in with your email.</Notice>}
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        <div>
          <h3 className="text-lg font-semibold">Two-factor authentication is {user.twoFactorEnabled ? 'on' : 'off'}</h3>
          {!user.twoFactorEnabled && !setup && <p className="mt-1 max-w-lg text-ms-slate">Ask for a code from your phone as well as your password when you sign in.</p>}
          {!user.twoFactorEnabled && !setup && <button className="btn-outline mt-3 min-h-[46px]" onClick={() => api.post('/auth/2fa/setup').then((r) => setSetup(r.data)).catch((e) => setMsg({ tone: 'error', text: errMsg(e) }))}>Set up two-factor</button>}
          {setup && (
            <div className="mt-3 flex flex-wrap items-center gap-4">
              <img src={setup.qrDataUrl} alt="2FA QR code" className="h-40 w-40 rounded-xl bg-white p-2" />
              <div className="min-w-0 space-y-3">
                <p>Scan with Google Authenticator / Authy, or enter <code className="break-all font-semibold">{setup.secret}</code></p>
                <input className="input w-40" inputMode="numeric" maxLength={6} placeholder="6-digit code" value={code} onChange={(e) => setCode(e.target.value)} aria-label="Authentication code" />
                <button className="btn-primary" onClick={() => run(async () => (await api.post('/auth/2fa/enable', { code }), setSetup(null), setCode(''), reload()), '2FA enabled.')}>Enable</button>
              </div>
            </div>
          )}
          {user.twoFactorEnabled && (
            <div className="mt-2 flex flex-wrap gap-2">
              <input className="input w-40" inputMode="numeric" maxLength={6} placeholder="6-digit code" value={code} onChange={(e) => setCode(e.target.value)} aria-label="Authentication code" />
              <input className="input w-48" type="password" placeholder="Password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} aria-label="Password" />
              <button className="btn-outline" onClick={() => run(async () => (await api.post('/auth/2fa/disable', { code, password: pw.currentPassword }), reload()), '2FA disabled.')}>Disable 2FA</button>
            </div>
          )}
        </div>
          <form className={`grid gap-3 ${user.hasPassword ? 'sm:grid-cols-[1fr_1fr_auto]' : 'sm:grid-cols-[1fr_auto]'}`} onSubmit={(e) => (e.preventDefault(), run(async () => (await api.post('/auth/change-password', pw), setPw({ currentPassword: '', newPassword: '' }), reload(), sessions.reload()), user.hasPassword ? 'Password changed. Other devices were signed out.' : 'Password set. You can now sign in with your email too.'))}>
            <h3 className="text-lg font-semibold sm:col-span-full">{user.hasPassword ? 'Change password' : 'Set a password'}</h3>
            {!user.hasPassword && <p className="-mt-2 max-w-lg text-ms-slate sm:col-span-full">You sign in with Google. With a password you can also sign in with your email. 8 or more characters, with letters and numbers.</p>}
            {user.hasPassword && <input className="input" type="password" autoComplete="current-password" placeholder="Current password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} aria-label="Current password" />}
            <input className="input" type="password" autoComplete="new-password" placeholder="New password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} aria-label="New password" />
            <button className="btn-outline">{user.hasPassword ? 'Update password' : 'Set password'}</button>
          </form>
        <div>
          <h3 className="mb-2 text-lg font-semibold">Where you’re signed in</h3>
          {sessions.loading ? <Spinner /> : (
            <ul className="divide-y divide-ms-border">
              {sessions.data?.map((s) => (
                <li key={s.id} className="flex min-h-[56px] items-center gap-3 py-2">
                  <Monitor className="h-5 w-5 shrink-0 text-ms-slate" strokeWidth={1.6} aria-hidden />
                  <span className="min-w-0 flex-1" title={s.userAgent}><span className="block truncate font-medium">{device(s.userAgent)}</span><span className="text-[13px] text-ms-slate">{s.current ? 'This device' : `Last used ${timeAgo(s.lastUsedAt)}`}</span></span>
                  {!s.current && <button className="min-h-[44px] px-2 text-sm font-medium text-red-700 underline dark:text-red-300" onClick={() => api.delete(`/auth/sessions/${s.id}`).then(sessions.reload)}>Sign out</button>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Block>
  );
}

function Privacy() {
  const { user, setUser } = useAuth();
  const nav = useNavigate();
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState(null);
  const [confirm, setConfirm] = useState('');
  const [ask, setAsk] = useState(false);
  const clear = () => {
    setAsk(false);
    api.delete('/users/history').then(() => setMsg({ tone: 'ok', text: 'History cleared.' })).catch((e) => setMsg({ tone: 'error', text: errMsg(e) }));
  };
  useEffect(() => setMsg(null), [confirm]);
  const del = async () => {
    try {
      await api.delete('/users/account', { data: { password: pw } });
      setUser(null);
      nav('/');
    } catch (e) {
      setMsg({ tone: 'error', text: errMsg(e) });
    }
  };
  return (
    <Block id="privacy" title="Privacy and data">
      <div className="space-y-7 rounded-[32px] bg-ms-paper p-5 text-[15px] text-ms-ink sm:p-8">
        <div className="flex flex-wrap gap-2">
          <a className="btn-outline" href={(import.meta.env.VITE_API_URL || '') + '/api/users/export'}><Download className="h-4 w-4" /> Download my data (JSON)</a>
          <button className="btn-outline" onClick={() => setAsk(true)}>Clear history</button>
        </div>
        <div className="border-t border-ms-border pt-6">
          <h3 className="text-lg font-semibold text-red-700 dark:text-red-300">Delete account</h3>
          <p className="mt-1 max-w-xl text-ms-slate">Permanently deletes your account, saved locations, favourites, alerts, history and Meal Lens data.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {user.hasPassword && <input className="input w-48" type="password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} aria-label="Password to confirm deletion" />}
            <input className="input w-48" placeholder='Type "DELETE"' value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-label="Type DELETE to confirm" />
            <button className="btn-danger" disabled={confirm !== 'DELETE'} onClick={del}><Trash2 className="h-4 w-4" /> Delete permanently</button>
          </div>
        </div>
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      </div>
      <Modal open={ask} onClose={() => setAsk(false)} title="Clear your history?">
        <p className="text-ms-slate">This removes all your searches and comparisons. It cannot be undone.</p>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className="btn-outline min-h-[46px]" onClick={() => setAsk(false)}>Keep it</button>
          <button type="button" className="btn-danger min-h-[46px]" onClick={clear}>Clear history</button>
        </div>
      </Modal>
    </Block>
  );
}
