import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, Send, Square, Plus, Trash2, Copy, Check, RotateCcw, MessageSquare, PanelLeft, X, MapPin, Star, Clock, TicketPercent, ExternalLink, ChefHat, AlertTriangle, Sparkles } from 'lucide-react';
import { api, errMsg, ensureCsrf, locParams } from '../services/api.js';
import { useLocationCtx } from '../context/LocationContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { inr, platformName, timeAgo } from '../utils/format.js';
import { DietDot, PlatformBadge } from '../components/ui.jsx';
import Markdown from '../components/assistant/Markdown.jsx';

const MAX_LEN = 2000;
const STARTERS = ['Hi! What can you do?', 'Veg dinner for two under ₹400', 'Where is chicken biryani cheapest?', 'Ghar pe aloo aur pyaaz hai, kya banaun?', 'Any coupons on Swiggy today?', 'Is pizza cheaper to cook or order?'];
const readCookie = (name) => document.cookie.split('; ').find((c) => c.startsWith(name + '='))?.split('=')[1];

/** POST /assistant/chat and parse the Server-Sent Events stream. */
async function streamChat(body, { signal, onEvent }) {
  await ensureCsrf();
  const csrf = readCookie('ms_csrf');
  const res = await fetch(`${import.meta.env.VITE_API_URL || ''}/api/assistant/chat`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', ...(csrf ? { 'X-CSRF-Token': decodeURIComponent(csrf) } : {}) },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    let data = null;
    try {
      data = await res.json();
    } catch {
      /* not JSON */
    }
    const err = new Error(data?.error?.message || (res.status >= 500 ? 'The AI assistant is unavailable right now.' : 'Something went wrong'));
    err.code = data?.error?.code;
    err.retryable = res.status !== 400 && data?.error?.code !== 'AI_UNAVAILABLE' && !['CHAT_FULL', 'AI_DAILY_LIMIT'].includes(data?.error?.code);
    throw err;
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let sep;
    while ((sep = buf.indexOf('\n\n')) >= 0) {
      const raw = buf.slice(0, sep);
      buf = buf.slice(sep + 2);
      let event = 'message';
      let data = '';
      for (const line of raw.split('\n')) {
        if (line.startsWith('event: ')) event = line.slice(7);
        else if (line.startsWith('data: ')) data += line.slice(6);
      }
      if (data) onEvent(event, JSON.parse(data));
    }
  }
}

export default function Assistant() {
  const { location, setPickerOpen } = useLocationCtx();
  const { user } = useAuth();
  const [status, setStatus] = useState(null); // null = checking
  const [convos, setConvos] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [loadingChat, setLoadingChat] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [toolNote, setToolNote] = useState('');
  const [drawer, setDrawer] = useState(false);
  const abortRef = useRef(null);
  const scrollRef = useRef(null);
  const inputRef = useRef(null);
  const authCheckedAt = useRef(0);

  // The chat endpoint treats an expired session as a guest, so refresh the session first when signed in.
  const freshSession = useCallback(async () => {
    if (!user || Date.now() - authCheckedAt.current < 10 * 60 * 1000) return;
    try {
      await api.get('/auth/profile');
      authCheckedAt.current = Date.now();
    } catch {
      /* the interceptor handles logout */
    }
  }, [user]);

  const checkStatus = useCallback(async () => {
    setStatus(null);
    try {
      const { data } = await api.get('/assistant/status');
      setStatus(data);
    } catch (e) {
      setStatus({ available: false, error: errMsg(e, 'Could not reach MealScout') });
    }
  }, []);

  const loadList = useCallback(async () => {
    try {
      await freshSession();
      const { data } = await api.get('/assistant/conversations');
      setConvos(data.conversations);
    } catch {
      /* the list is optional */
    }
  }, [freshSession]);

  useEffect(() => {
    checkStatus();
  }, [checkStatus]);
  useEffect(() => {
    loadList();
    setActiveId(null);
    setMsgs([]);
  }, [loadList, user?._id, user?.id]);

  // Keep the newest message in view while it streams.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs, toolNote]);

  // Auto-size the composer (1–6 lines).
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [text]);

  const openChat = async (id) => {
    setDrawer(false);
    if (busy || id === activeId) return;
    setActiveId(id);
    setLoadingChat(true);
    try {
      const { data } = await api.get(`/assistant/conversations/${id}`);
      setMsgs(data.conversation.messages);
    } catch (e) {
      setMsgs([{ id: 'err', role: 'assistant', error: errMsg(e, 'Could not open this chat'), retryable: false }]);
    } finally {
      setLoadingChat(false);
    }
  };

  const newChat = () => {
    if (busy) abortRef.current?.abort();
    setActiveId(null);
    setMsgs([]);
    setText('');
    setDrawer(false);
    inputRef.current?.focus();
  };

  const deleteChat = async (id) => {
    if (!window.confirm('Delete this chat?')) return;
    try {
      await ensureCsrf();
      await api.delete(`/assistant/conversations/${id}`);
      setConvos((c) => c.filter((x) => x.id !== id));
      if (id === activeId) newChat();
    } catch (e) {
      window.alert(errMsg(e, 'Could not delete the chat'));
    }
  };

  const clearAll = async () => {
    if (!convos.length || !window.confirm('Delete all your chats? This cannot be undone.')) return;
    try {
      await ensureCsrf();
      await api.delete('/assistant/conversations');
      setConvos([]);
      newChat();
    } catch (e) {
      window.alert(errMsg(e, 'Could not clear chats'));
    }
  };

  const send = async (raw, { retry = false } = {}) => {
    const message = (raw ?? text).trim().slice(0, MAX_LEN);
    if (!message || busy || !status?.available) return;
    if (!retry) setText('');
    const pendingId = `p${Date.now()}`;
    setMsgs((m) => [...m.filter((x) => !x.error), ...(retry ? [] : [{ id: `u${pendingId}`, role: 'user', text: message }]), { id: pendingId, role: 'assistant', text: '', cards: [], pending: true, ask: message }]);
    setBusy(true);
    setToolNote('');
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const patch = (fn) => setMsgs((m) => m.map((x) => (x.id === pendingId ? { ...x, ...fn(x) } : x)));
    let finished = false;
    try {
      await freshSession();
      const loc = location ? { ...locParams(location), ...(location.label ? { label: String(location.label).slice(0, 120) } : {}) } : undefined;
      await streamChat(
        { message, ...(activeId ? { conversationId: activeId } : {}), ...(loc ? { location: loc } : {}) },
        {
          signal: ctrl.signal,
          onEvent: (ev, data) => {
            if (ev === 'delta') {
              setToolNote('');
              patch((x) => ({ text: x.text + data.text }));
            } else if (ev === 'reset') patch(() => ({ text: data.text }));
            else if (ev === 'status') setToolNote(data.text);
            else if (ev === 'cards') patch(() => ({ cards: data.cards }));
            else if (ev === 'done') {
              finished = true;
              patch(() => ({ ...data.message, pending: false, ask: undefined }));
              setActiveId(data.conversationId);
              setConvos((c) => [{ id: data.conversationId, title: data.title, updatedAt: new Date().toISOString() }, ...c.filter((x) => x.id !== data.conversationId)]);
            } else if (ev === 'error') {
              finished = true;
              patch(() => ({ pending: false, error: data.message, retryable: data.retryable }));
            }
          },
        },
      );
      if (!finished) patch(() => ({ pending: false, error: 'The connection closed before the answer finished.', retryable: true }));
    } catch (e) {
      if (ctrl.signal.aborted) patch((x) => ({ pending: false, error: x.text ? 'Stopped. This answer was not saved.' : 'Stopped.', retryable: true }));
      else patch(() => ({ pending: false, error: e.message === 'Failed to fetch' ? 'Cannot reach the MealScout server.' : e.message, retryable: e.retryable !== false }));
    } finally {
      setBusy(false);
      setToolNote('');
      abortRef.current = null;
    }
  };

  const retry = (m) => {
    const ask = m.ask || [...msgs].reverse().find((x) => x.role === 'user')?.text;
    if (ask) send(ask, { retry: true });
  };

  const onKey = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  const unavailable = status && !status.available;

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex gap-2 p-3">
        <button type="button" onClick={newChat} className="ms-tap flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#183F32] text-sm font-bold text-white dark:bg-[#D9F99D] dark:text-[#183F32]">
          <Plus className="h-4 w-4" aria-hidden /> New chat
        </button>
        <button type="button" onClick={() => setDrawer(false)} className="ms-tap flex h-10 w-10 items-center justify-center rounded-xl border border-ms-border text-ms-ink lg:hidden" aria-label="Close chat history"><X className="h-4 w-4" aria-hidden /></button>
      </div>
      <p className="px-4 pb-1 text-[10.5px] font-bold uppercase tracking-wide text-ms-slate">Your chats</p>
      <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-2">
        {convos.length === 0 && <li className="px-2 py-3 text-xs text-ms-slate">No chats yet. Your conversations are saved {user ? 'to your account' : 'in this browser'} for 90 days.</li>}
        {convos.map((c) => (
          <li key={c.id} className={`group flex items-center rounded-xl ${c.id === activeId ? 'bg-[#183F32]/10 dark:bg-white/10' : 'hover:bg-black/5 dark:hover:bg-white/5'}`}>
            <button type="button" onClick={() => openChat(c.id)} className="flex min-h-[40px] min-w-0 flex-1 items-center gap-2 px-2 text-left text-sm text-ms-ink" aria-current={c.id === activeId ? 'true' : undefined}>
              <MessageSquare className="h-3.5 w-3.5 shrink-0 text-ms-slate" aria-hidden />
              <span className="truncate">{c.title}</span>
            </button>
            <button type="button" onClick={() => deleteChat(c.id)} className="mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ms-slate opacity-70 hover:text-red-600 group-hover:opacity-100" aria-label={`Delete chat: ${c.title}`}><Trash2 className="h-3.5 w-3.5" aria-hidden /></button>
          </li>
        ))}
      </ul>
      {convos.length > 0 && (
        <button type="button" onClick={clearAll} className="m-3 mt-0 flex h-9 items-center justify-center gap-1.5 rounded-xl border border-ms-border text-xs font-semibold text-ms-slate hover:text-red-600">
          <Trash2 className="h-3.5 w-3.5" aria-hidden /> Clear all chats
        </button>
      )}
    </div>
  );

  return (
    <div className="container-page max-w-6xl py-3 sm:py-5">
      <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="hidden h-[calc(100dvh-170px)] min-h-[520px] overflow-hidden rounded-[22px] border border-ms-border bg-ms-card lg:block" aria-label="Chat history">{sidebar}</aside>
        {drawer && (
          <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Chat history">
            <button type="button" className="absolute inset-0 bg-black/40" onClick={() => setDrawer(false)} aria-label="Close chat history" />
            <div className="absolute inset-y-0 left-0 w-[82%] max-w-[320px] bg-ms-card shadow-xl">{sidebar}</div>
          </div>
        )}

        <section className="flex h-[calc(100dvh-150px)] min-h-[480px] flex-col overflow-hidden rounded-[22px] border border-ms-border bg-ms-card sm:h-[calc(100dvh-170px)]" aria-label="AI assistant chat">
          <header className="flex items-center gap-2 border-b border-ms-border px-3 py-2.5 sm:px-4">
            <button type="button" onClick={() => setDrawer(true)} className="ms-tap flex h-9 w-9 items-center justify-center rounded-xl border border-ms-border text-ms-ink lg:hidden" aria-label="Open chat history"><PanelLeft className="h-4 w-4" aria-hidden /></button>
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#183F32] text-[#D9F99D]" aria-hidden><Bot className="h-5 w-5" /></span>
            <div className="min-w-0 flex-1">
              <h1 className="text-[15px] font-extrabold leading-tight text-ms-ink">Scout · AI food assistant</h1>
              <button type="button" onClick={() => setPickerOpen(true)} className="flex max-w-full items-center gap-1 truncate text-[11px] text-ms-slate hover:underline">
                <MapPin className="h-3 w-3 shrink-0" aria-hidden /> <span className="truncate">{location?.label || 'Set your location for nearby prices'}</span>
              </button>
            </div>
            <button type="button" onClick={newChat} className="ms-tap flex h-9 items-center gap-1 rounded-xl border border-ms-border px-2.5 text-xs font-bold text-ms-ink" aria-label="New chat"><Plus className="h-4 w-4" aria-hidden /><span className="hidden sm:inline">New chat</span></button>
          </header>

          <div ref={scrollRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-4 sm:px-5" aria-live="polite" aria-busy={busy}>
            {status === null && <p className="text-center text-sm text-ms-slate">Connecting to the assistant…</p>}
            {unavailable && <Unavailable status={status} onRetry={checkStatus} />}
            {status?.available && msgs.length === 0 && !loadingChat && <Welcome onPick={(s) => send(s)} hasLocation={Boolean(location)} />}
            {loadingChat && <p className="text-center text-sm text-ms-slate">Opening chat…</p>}
            {msgs.map((m) => (m.role === 'user' ? <UserBubble key={m.id} m={m} /> : <BotBubble key={m.id} m={m} toolNote={m.pending ? toolNote : ''} onRetry={() => retry(m)} canRetry={!busy && status?.available} />))}
          </div>

          <form onSubmit={(e) => (e.preventDefault(), send())} className="border-t border-ms-border p-2.5 sm:p-3">
            <div className="flex items-end gap-2 rounded-2xl border border-ms-border bg-ms-ivory px-3 py-1.5 focus-within:ring-2 focus-within:ring-[#2D6A4F]/40">
              <label htmlFor="chat-input" className="sr-only">Message Scout</label>
              <textarea
                id="chat-input"
                ref={inputRef}
                rows={1}
                value={text}
                onChange={(e) => setText(e.target.value.slice(0, MAX_LEN))}
                onKeyDown={onKey}
                disabled={!status?.available}
                placeholder={status?.available ? 'Ask about food, prices, offers or recipes…' : 'The assistant is unavailable'}
                className="max-h-[168px] min-h-[36px] flex-1 resize-none bg-transparent py-1.5 text-[15px] text-ms-ink outline-none placeholder:text-ms-slate disabled:opacity-60"
              />
              {busy ? (
                <button type="button" onClick={() => abortRef.current?.abort()} className="ms-tap mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ms-ink text-ms-card" aria-label="Stop generating"><Square className="h-3.5 w-3.5 fill-current" aria-hidden /></button>
              ) : (
                <button type="submit" disabled={!text.trim() || !status?.available} className="ms-tap mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#183F32] text-white disabled:opacity-40 dark:bg-[#D9F99D] dark:text-[#183F32]" aria-label="Send message"><Send className="h-4 w-4" aria-hidden /></button>
              )}
            </div>
            <p className="mt-1.5 flex justify-between gap-2 px-1 text-[10.5px] text-ms-slate">
              <span>AI by Google Gemini (18+). Google may review chats, so don&rsquo;t share personal details. <Link to="/privacy" className="underline">Privacy</Link></span>
              {text.length > MAX_LEN - 200 && <span className="shrink-0 tabular-nums">{text.length}/{MAX_LEN}</span>}
            </p>
          </form>
        </section>
      </div>
    </div>
  );
}

function Unavailable({ status, onRetry }) {
  return (
    <div className="mx-auto mt-6 max-w-md rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100" role="alert">
      <p className="flex items-center gap-2 font-bold"><AlertTriangle className="h-4 w-4" aria-hidden /> AI assistant unavailable</p>
      <p className="mt-1">{status.error || 'The AI service is not available on this server right now.'} You can still compare prices on the <Link to="/deals" className="font-semibold underline">Deals</Link> page and find recipes under <Link to="/deals?tab=cook" className="font-semibold underline">Cook Yourself</Link>.</p>
      <button type="button" onClick={onRetry} className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-xl border border-amber-400 px-3 text-xs font-bold"><RotateCcw className="h-3.5 w-3.5" aria-hidden /> Try again</button>
    </div>
  );
}

function Welcome({ onPick, hasLocation }) {
  return (
    <div className="mx-auto max-w-xl pt-4 text-center sm:pt-10">
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#183F32] text-[#D9F99D]" aria-hidden><Sparkles className="h-6 w-6" /></span>
      <h2 className="mt-3 text-xl font-extrabold tracking-tight text-ms-ink">Hi, I&rsquo;m Scout 👋</h2>
      <p className="mt-1 text-sm text-ms-slate">Ask me what to eat, where a dish is cheapest, which coupons work, or what to cook with what you have. English, Hindi or Hinglish — all fine.</p>
      {!hasLocation && <p className="mt-2 text-xs text-ms-slate">Tip: set your location (top of the page) so I can find prices near you.</p>}
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {STARTERS.map((s) => (
          <button key={s} type="button" onClick={() => onPick(s)} className="ms-tap rounded-full border border-ms-border bg-ms-ivory px-3 py-1.5 text-xs font-semibold text-ms-ink hover:border-[#2D6A4F]">{s}</button>
        ))}
      </div>
    </div>
  );
}

function UserBubble({ m }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-[#183F32] px-3.5 py-2 text-[15px] text-white dark:bg-[#D9F99D] dark:text-[#183F32]">{m.text}</div>
    </div>
  );
}

function BotBubble({ m, toolNote, onRetry, canRetry }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(m.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  };
  const typing = m.pending && !m.text;
  return (
    <div className="flex gap-2">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#183F32] text-[#D9F99D]" aria-hidden><Bot className="h-4 w-4" /></span>
      <div className="min-w-0 max-w-[92%] flex-1">
        {(m.text || typing) && (
          <div className="rounded-2xl rounded-tl-md bg-ms-ivory px-3.5 py-2.5 text-[15px] leading-relaxed text-ms-ink">
            {typing ? <TypingDots /> : <Markdown text={m.text} />}
            {m.pending && m.text && <span className="ms-caret ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-ms-ink" aria-hidden />}
          </div>
        )}
        {toolNote && <p className="mt-1.5 flex items-center gap-1.5 text-xs text-ms-slate"><span className="h-1.5 w-1.5 animate-ping rounded-full bg-[#2D6A4F]" aria-hidden /> {toolNote}…</p>}
        {m.cards?.length > 0 && (
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {m.cards.map((c) => (c.kind === 'recipe' ? <RecipeCard key={`r${c.key}`} c={c} /> : <FoodCard key={`f${c.listingId || c.dishId + c.platformId}`} c={c} />))}
          </div>
        )}
        {m.error && (
          <div className="mt-1.5 flex flex-wrap items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200" role="alert">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden /> <span className="flex-1">{m.error}</span>
            {m.retryable && canRetry && <button type="button" onClick={onRetry} className="inline-flex h-7 items-center gap-1 rounded-lg border border-red-300 px-2 font-bold dark:border-red-800"><RotateCcw className="h-3 w-3" aria-hidden /> Retry</button>}
          </div>
        )}
        {!m.pending && m.text && !m.error && (
          <div className="mt-1 flex items-center gap-1">
            <button type="button" onClick={copy} className="flex h-7 items-center gap-1 rounded-lg px-1.5 text-[11px] text-ms-slate hover:bg-black/5 dark:hover:bg-white/10" aria-label="Copy reply">{copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />} {copied ? 'Copied' : 'Copy'}</button>
          </div>
        )}
      </div>
    </div>
  );
}

function TypingDots() {
  return (
    <span className="inline-flex items-center gap-1 py-1" role="status" aria-label="Scout is typing">
      {[0, 150, 300].map((d) => <span key={d} className="h-2 w-2 animate-bounce rounded-full bg-ms-slate" style={{ animationDelay: `${d}ms` }} />)}
    </span>
  );
}

function FoodCard({ c }) {
  return (
    <div className="rounded-2xl border border-ms-border bg-ms-card p-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 font-bold text-ms-ink"><DietDot type={c.foodType} /> <span className="truncate">{c.dishName}</span></p>
          <p className="truncate text-xs text-ms-slate">{c.restaurantName}</p>
        </div>
        <p className="shrink-0 text-right">
          <span className="block text-base font-extrabold tabular-nums text-ms-ink">{c.estimated ? '~' : ''}{inr(c.finalPaise)}</span>
          <span className="text-[10px] text-ms-slate">to pay</span>
        </p>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ms-slate">
        <PlatformBadge id={c.platformId} />
        {c.rating != null && <span className="inline-flex items-center gap-0.5"><Star className="h-3 w-3 fill-amber-400 text-amber-400" aria-hidden /> {Number(c.rating).toFixed(1)}</span>}
        {c.etaMinutes != null && <span className="inline-flex items-center gap-0.5"><Clock className="h-3 w-3" aria-hidden /> {c.etaMinutes} min</span>}
      </div>
      {c.coupon && <p className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-[#2D6A4F] dark:text-[#D9F99D]"><TicketPercent className="h-3.5 w-3.5" aria-hidden /> {c.coupon}{c.couponSavesPaise > 0 ? ` saves ${inr(c.couponSavesPaise)}` : ''}</p>}
      {(c.dataType === 'simulated' || c.collectedAt) && (
        <p className="mt-1 text-[10.5px] text-ms-slate">{c.dataType === 'simulated' ? 'Sample data, not a real price · ' : ''}{c.collectedAt ? `Price updated ${timeAgo(c.collectedAt)}` : ''}</p>
      )}
      <div className="mt-2 flex gap-2">
        {c.dishId && <Link to={`/compare/${c.dishId}${c.restaurantId ? `?restaurantId=${c.restaurantId}` : ''}`} className="ms-tap flex h-8 flex-1 items-center justify-center rounded-lg border border-ms-border text-xs font-bold text-ms-ink">Compare apps</Link>}
        {c.orderUrl && (
          <a href={c.orderUrl} target="_blank" rel="noopener noreferrer nofollow" className="ms-tap flex h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-[#183F32] text-xs font-bold text-white dark:bg-[#D9F99D] dark:text-[#183F32]">
            Open {platformName(c.platformId)} <ExternalLink className="h-3 w-3" aria-hidden />
          </a>
        )}
      </div>
    </div>
  );
}

function RecipeCard({ c }) {
  return (
    <Link to={`/recipes/${c.key}`} className="flex items-center gap-3 rounded-2xl border border-ms-border bg-ms-card p-3 text-sm hover:border-[#2D6A4F]">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFF4EC] text-[#FF8A3D] dark:bg-white/10" aria-hidden><ChefHat className="h-5 w-5" /></span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 font-bold text-ms-ink"><DietDot type={c.diet === 'nonveg' ? 'non-veg' : c.diet} /> <span className="truncate">{c.name}</span></span>
        <span className="block text-xs text-ms-slate">{[c.cuisine, c.time ? `${c.time} min` : null].filter(Boolean).join(' · ')} · View recipe</span>
      </span>
    </Link>
  );
}
