import { useState } from 'react';
import { Heart, BellPlus, Check } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api, errMsg } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Modal, Notice } from './ui.jsx';
import { inr } from '../utils/format.js';

export function FavoriteButton({ type, refId, label, meta, small }) {
  const { user } = useAuth();
  const nav = useNavigate();
  const [done, setDone] = useState(false);
  const save = async () => {
    if (!user) return nav('/login');
    try {
      await api.post('/users/favorites', { type, refId, label, meta });
      setDone(true);
    } catch {
      /* ignore */
    }
  };
  return (
    <button className={small ? 'btn-ghost p-2' : 'btn-outline'} onClick={save} aria-label="Save to favorites" disabled={done}>
      {done ? <Check className="h-4 w-4 text-save" /> : <Heart className="h-4 w-4" />} {!small && (done ? 'Saved' : 'Save')}
    </button>
  );
}

export function AlertButton({ listingId, label, currentPaise, small }) {
  const { user } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState(currentPaise ? Math.floor((currentPaise * 0.9) / 100) : '');
  const [channel, setChannel] = useState('in_app');
  const [msg, setMsg] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post('/alerts', { menuListingId: listingId, targetPricePaise: Math.round(Number(target) * 100), channel, label });
      setMsg({ tone: 'ok', text: 'Alert created. You’ll be notified when a new observation is at or below your target.' });
    } catch (err) {
      setMsg({ tone: 'error', text: errMsg(err) });
    }
  };
  return (
    <>
      <button className={small ? 'btn-ghost p-2' : 'btn-outline'} onClick={() => (user ? setOpen(true) : nav('/login'))} aria-label="Create price alert">
        <BellPlus className="h-4 w-4" /> {!small && 'Price alert'}
      </button>
      <Modal open={open} onClose={() => (setOpen(false), setMsg(null))} title="Create price alert">
        <form onSubmit={submit} className="space-y-3">
          <p className="text-sm">{label}</p>
          {currentPaise && <p className="muted text-sm">Current item price: {inr(currentPaise)}</p>}
          <label className="label" htmlFor="alert-target">Notify me when item price ≤ (₹)</label>
          <input id="alert-target" className="input" type="number" min="1" step="1" required value={target} onChange={(e) => setTarget(e.target.value)} />
          <label className="label" htmlFor="alert-ch">Notify via</label>
          <select id="alert-ch" className="input" value={channel} onChange={(e) => setChannel(e.target.value)}>
            <option value="in_app">In-app</option>
            <option value="email">Email (verified email required)</option>
          </select>
          {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
          <button className="btn-primary w-full">Create alert</button>
        </form>
      </Modal>
    </>
  );
}
