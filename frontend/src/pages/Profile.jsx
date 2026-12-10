import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck, Monitor, Download, Trash2 } from 'lucide-react';
import { api, errMsg } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useApi } from '../hooks/useApi.js';
import { Notice, Section, Spinner } from '../components/ui.jsx';
import { PLATFORMS, platformName, timeAgo, rupeesToPaise } from '../utils/format.js';

const CUISINES = ['Hyderabadi', 'North Indian', 'South Indian', 'Indo-Chinese', 'Italian', 'American', 'Street Food', 'Maharashtrian', 'Continental', 'Tibetan'];
const PIDS = Object.keys(PLATFORMS).filter((p) => p !== 'other');

export default function Profile() {
  const { user } = useAuth();
  return (
    <div className="container-page max-w-4xl space-y-8 py-6">
      <div>
        <h1 className="h1">Profile & settings</h1>
        <p className="muted text-sm">{user.email} · {user.provider === 'google' ? 'Google account' : 'Email account'} · {user.emailVerified ? 'verified' : 'not verified'}</p>
      </div>
      <Preferences />
      <Security />
      <Privacy />
    </div>
  );
}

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
  const chip = (on) => `chip ${on ? 'border-brand bg-brand-50 text-brand-700' : 'border-gray-300'}`;
  return (
    <Section title="Food preferences">
      <div className="card space-y-4 p-5 text-sm">
        <div>
          <p className="label">Favourite cuisines</p>
          <div className="flex flex-wrap gap-2">{CUISINES.map((c) => <button key={c} className={chip(p.cuisines.includes(c))} onClick={() => toggleIn('cuisines', c)} aria-pressed={p.cuisines.includes(c)}>{c}</button>)}</div>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <label><span className="label">Diet</span><select className="input" value={p.diet} onChange={(e) => setP({ ...p, diet: e.target.value })}>{['any', 'veg', 'non-veg', 'egg', 'vegan', 'jain'].map((d) => <option key={d}>{d}</option>)}</select></label>
          <label><span className="label">Budget per meal (₹)</span><input className="input" type="number" min="0" value={p.budgetPerMealPaise ? p.budgetPerMealPaise / 100 : ''} onChange={(e) => setP({ ...p, budgetPerMealPaise: e.target.value === '' ? null : rupeesToPaise(e.target.value) })} /></label>
          <label><span className="label">Max delivery time (min)</span><input className="input" type="number" min="10" max="180" value={p.maxEtaMinutes ?? ''} onChange={(e) => setP({ ...p, maxEtaMinutes: e.target.value === '' ? null : Number(e.target.value) })} /></label>
        </div>
        <div>
          <p className="label">Ranking weights (used for “best overall”)</p>
          {['price', 'rating', 'delivery'].map((k) => (
            <label key={k} className="flex items-center gap-2 capitalize">
              <span className="w-20">{k}</span>
              <input type="range" min="0" max="1" step="0.05" value={p.rankingWeights[k]} onChange={(e) => setP({ ...p, rankingWeights: { ...p.rankingWeights, [k]: Number(e.target.value) } })} />
              <span>{Math.round(p.rankingWeights[k] * 100)}%</span>
            </label>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><p className="label">Memberships I have</p><div className="flex flex-wrap gap-2">{PIDS.map((id) => <button key={id} className={chip(p.memberships.includes(id))} onClick={() => toggleIn('memberships', id)}>{platformName(id)}</button>)}</div></div>
          <div><p className="label">Apps I have never ordered on (first-order coupons)</p><div className="flex flex-wrap gap-2">{PIDS.map((id) => <button key={id} className={chip(p.firstOrderPlatforms.includes(id))} onClick={() => toggleIn('firstOrderPlatforms', id)}>{platformName(id)}</button>)}</div></div>
        </div>
        <label className="block max-w-xs"><span className="label">Usual payment method</span><select className="input" value={p.paymentMethod || ''} onChange={(e) => setP({ ...p, paymentMethod: e.target.value || null })}><option value="">Any</option><option value="upi">UPI</option><option value="hdfc_card">HDFC card</option></select></label>
        <div className="flex flex-wrap gap-6">
          <label className="flex items-center gap-2"><input type="checkbox" checked={p.personalization} onChange={(e) => setP({ ...p, personalization: e.target.checked })} /> Personalised recommendations</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={p.saveHistory} onChange={(e) => setP({ ...p, saveHistory: e.target.checked })} /> Save search history</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={p.notifications.email} onChange={(e) => setP({ ...p, notifications: { ...p.notifications, email: e.target.checked } })} /> Email notifications</label>
        </div>
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        <button className="btn-primary" onClick={save}>Save preferences</button>
      </div>
    </Section>
  );
}

function Security() {
  const { user, reload } = useAuth();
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
    <Section title="Security">
      <div className="card space-y-5 p-5 text-sm">
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        <div>
          <p className="flex items-center gap-2 font-semibold"><ShieldCheck className="h-4 w-4 text-brand" /> Two-factor authentication: {user.twoFactorEnabled ? 'ON' : 'OFF'}</p>
          {!user.twoFactorEnabled && !setup && <button className="btn-outline mt-2" onClick={() => api.post('/auth/2fa/setup').then((r) => setSetup(r.data))}>Set up 2FA</button>}
          {setup && (
            <div className="mt-3 flex flex-wrap items-center gap-4">
              <img src={setup.qrDataUrl} alt="2FA QR code" className="h-40 w-40 rounded-xl bg-white p-2" />
              <div className="space-y-2">
                <p>Scan with Google Authenticator / Authy, or enter <code className="rounded bg-gray-100 px-1 dark:bg-gray-800">{setup.secret}</code></p>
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
        {user.provider !== 'google' && (
          <form className="grid gap-2 sm:grid-cols-3" onSubmit={(e) => (e.preventDefault(), run(() => api.post('/auth/change-password', pw), 'Password changed; other sessions signed out.'))}>
            <p className="font-semibold sm:col-span-3">Change password</p>
            <input className="input" type="password" autoComplete="current-password" placeholder="Current password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} aria-label="Current password" />
            <input className="input" type="password" autoComplete="new-password" placeholder="New password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} aria-label="New password" />
            <button className="btn-outline">Update password</button>
          </form>
        )}
        <div>
          <p className="mb-2 font-semibold">Active sessions</p>
          {sessions.loading ? <Spinner /> : (
            <ul className="divide-y divide-gray-100 rounded-xl border dark:divide-gray-800 dark:border-gray-800">
              {sessions.data?.map((s) => (
                <li key={s.id} className="flex items-center gap-2 p-2">
                  <Monitor className="h-4 w-4 text-muted" />
                  <span className="flex-1 truncate" title={s.userAgent}>{s.userAgent?.slice(0, 60) || 'Unknown device'} {s.current && <span className="chip ml-1 border-save text-save">this device</span>}</span>
                  <span className="muted text-xs">{timeAgo(s.lastUsedAt)}</span>
                  {!s.current && <button className="text-xs text-red-600 underline" onClick={() => api.delete(`/auth/sessions/${s.id}`).then(sessions.reload)}>Sign out</button>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Section>
  );
}

function Privacy() {
  const { user, setUser } = useAuth();
  const nav = useNavigate();
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState(null);
  const [confirm, setConfirm] = useState('');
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
    <Section title="Privacy & data">
      <div className="card space-y-4 p-5 text-sm">
        <div className="flex flex-wrap gap-2">
          <a className="btn-outline" href={(import.meta.env.VITE_API_URL || '') + '/api/users/export'}><Download className="h-4 w-4" /> Export my data (JSON)</a>
          <button className="btn-outline" onClick={() => window.confirm('Clear all search & comparison history?') && api.delete('/users/history').then(() => setMsg({ tone: 'ok', text: 'History cleared.' }))}>Clear history</button>
        </div>
        <div className="rounded-xl border border-red-200 p-4 dark:border-red-900">
          <p className="font-semibold text-red-700">Delete account</p>
          <p className="muted">Permanently deletes your account, saved locations, favorites, alerts, history and Meal Lens data.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {user.provider !== 'google' && <input className="input w-48" type="password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} aria-label="Password to confirm deletion" />}
            <input className="input w-48" placeholder='Type "DELETE"' value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-label="Type DELETE to confirm" />
            <button className="btn-danger" disabled={confirm !== 'DELETE'} onClick={del}><Trash2 className="h-4 w-4" /> Delete permanently</button>
          </div>
        </div>
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      </div>
    </Section>
  );
}
