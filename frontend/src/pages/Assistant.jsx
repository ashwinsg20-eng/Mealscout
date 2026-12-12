import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, Send, User } from 'lucide-react';
import { api, errMsg, locParams } from '../services/api.js';
import { useLocationCtx } from '../context/LocationContext.jsx';
import { inr, platformName } from '../utils/format.js';

const EXAMPLES = ['Dinner for two under ₹500 near Vashi', 'Veg lunch under 200', 'Compare chicken biryani near Nerul', 'Pizza for 4 people under 1200 in Kharghar'];

export default function Assistant() {
  const { location } = useLocationCtx();
  const [msgs, setMsgs] = useState([{ role: 'bot', text: 'Hi! Tell me what you feel like, your budget and where. I only answer from MealScout’s data, and never make up prices.' }]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef();
  // Braces matter: newer browsers return a Promise from scrollIntoView, which React would treat as a cleanup function.
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth' });
  }, [msgs]);

  const send = async (m) => {
    const message = (m ?? text).trim();
    if (!message || busy) return;
    setText('');
    setMsgs((x) => [...x, { role: 'user', text: message }]);
    setBusy(true);
    try {
      const { data } = await api.post('/ai/chat', { message, location: location ? locParams(location) : undefined });
      setMsgs((x) => [...x, { role: 'bot', text: data.reply, results: data.results, parsed: data.parsed, parser: data.parser }]);
    } catch (e) {
      setMsgs((x) => [...x, { role: 'bot', text: errMsg(e) }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container-page max-w-3xl space-y-4 py-6">
      <h1 className="h1">AI food assistant</h1>
      <div className="card h-[60vh] space-y-4 overflow-y-auto p-4" aria-live="polite">
        {msgs.map((m, i) => (
          <div key={i} className={`flex gap-2 ${m.role === 'user' ? 'flex-row-reverse' : ''}`}>
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${m.role === 'user' ? 'bg-charcoal text-white' : 'bg-brand-100 text-brand-700'}`}>{m.role === 'user' ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}</span>
            <div className={`max-w-[85%] rounded-2xl px-4 py-2 text-sm ${m.role === 'user' ? 'bg-charcoal text-white' : 'bg-gray-100 dark:bg-gray-800'}`}>
              <p className="whitespace-pre-line">{m.text}</p>
              {m.results?.length > 0 && (
                <div className="mt-2 grid gap-2">
                  {m.results.map((r) => (
                    <Link key={r.listingId} to={`/compare/${r.dishId}?restaurantId=${r.restaurantId}`} className="rounded-xl bg-white p-2 text-charcoal hover:ring-2 hover:ring-brand dark:bg-gray-900 dark:text-gray-100">
                      <strong>{r.dishName}</strong> · {r.outletName} · {platformName(r.platformId)} · <strong>{inr(r.finalPaise)}</strong>
                    </Link>
                  ))}
                </div>
              )}
              {m.parsed && <p className="mt-1 text-[11px] opacity-60">Understood ({m.parser}): {Object.entries(m.parsed).filter(([, v]) => v != null).map(([k, v]) => `${k}=${v}`).join(', ')}</p>}
            </div>
          </div>
        ))}
        {busy && <p className="muted text-sm">Thinking…</p>}
        <div ref={end} />
      </div>
      <div className="flex flex-wrap gap-2">
        {EXAMPLES.map((e) => <button key={e} className="chip border-gray-300 bg-white dark:bg-gray-900" onClick={() => send(e)}>{e}</button>)}
      </div>
      <form onSubmit={(e) => (e.preventDefault(), send())} className="flex gap-2">
        <label htmlFor="chat" className="sr-only">Message</label>
        <input id="chat" className="input" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="e.g. cheap veg dinner for 3 near Powai under 600" />
        <button className="btn-primary" disabled={busy} aria-label="Send"><Send className="h-4 w-4" /></button>
      </form>
    </div>
  );
}
