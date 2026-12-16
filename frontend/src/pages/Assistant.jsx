import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowUp, ArrowDown, Square, SquarePen, Trash2, Copy, Check, RotateCcw, PanelLeft, X, MapPin, Clock, TicketPercent, ExternalLink, AlertTriangle } from 'lucide-react';
import { api, errMsg, ensureCsrf, locParams } from '../services/api.js';
import { useLocationCtx } from '../context/LocationContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { inr, platformName, timeAgo } from '../utils/format.js';
import { DietDot, Modal, PlatformBadge, Stars } from '../components/ui.jsx';
import Markdown from '../components/assistant/Markdown.jsx';
import FoodArt, { Ingredient } from '../components/home/FoodArt.jsx';
import { useDialog } from '../hooks/useMotion.js';

const MAX_LEN = 2000;
const STARTERS = [
  'Find me a meal under ₹200.',
  'Where can I get the cheapest biryani?',
  'What can I cook with ingredients at home?',
  'Compare food prices across apps.',
  'Suggest a healthy dinner.',
  'Help me save money on my next food order.',
];
// The chat open in this tab, so that leaving Scout and coming back continues it.
const openChatId = {
  get() {
    try {
      return sessionStorage.getItem('ms_scout_chat');
    } catch {
      return null;
    }
  },
  set(id) {
    try {
      if (id) sessionStorage.setItem('ms_scout_chat', id);
      else sessionStorage.removeItem('ms_scout_chat');
    } catch {
      /* ignore */
    }
  },
};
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
  const { user, loading: authLoading } = useAuth();
  const [status, setStatus] = useState(null); // null = checking
  const [convos, setConvos] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [loadingChat, setLoadingChat] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [toolNote, setToolNote] = useState('');
  const [drawer, setDrawer] = useState(false);
  const [confirm, setConfirm] = useState(null); // { title, text, run }
  const [listError, setListError] = useState('');
  const [away, setAway] = useState(false); // the reader scrolled up: do not pull them back down
  const [sp, setSp] = useSearchParams();
  const drawerRef = useDialog(drawer, () => setDrawer(false));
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
      return data.conversations;
    } catch {
      return null; // the list is optional
    }
  }, [freshSession]);

  useEffect(() => {
    checkStatus();
  }, [checkStatus]);
  // Coming back to Scout reopens the chat that was open in this tab, if it belongs to the person signed in now.
  const asked = useRef(Boolean(sp.get('q')));
  useEffect(() => {
    if (authLoading) return undefined;
    let live = true;
    const last = asked.current ? null : openChatId.get();
    setActiveId(null);
    setMsgs([]);
    setLoadingChat(Boolean(last));
    loadList().then((list) => {
      if (!live) return;
      setLoadingChat(false);
      if (!last || !list) return;
      if (list.some((c) => c.id === last)) openChat(last);
      else openChatId.set(null);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, user?.id]);

  // A question passed in the link (Home's examples) is typed into the box, ready to send.
  useEffect(() => {
    const q = sp.get('q');
    if (!q) return;
    setText(q.slice(0, MAX_LEN));
    setSp({}, { replace: true });
    inputRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Phones: size the chat to the space left above the on-screen keyboard (MainLayout reads --vvh).
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    const fit = () => {
      if (vv.scale > 1.01) return; // pinch-zoomed, not a keyboard
      document.documentElement.style.setProperty('--vvh', `${Math.round(vv.height)}px`);
      window.scrollTo(0, 0);
    };
    fit();
    vv.addEventListener('resize', fit);
    return () => {
      vv.removeEventListener('resize', fit);
      document.documentElement.style.removeProperty('--vvh');
    };
  }, []);

  // Keep the newest message in view while it streams, unless the reader has scrolled up.
  useEffect(() => {
    const el = scrollRef.current;
    if (el && !away) el.scrollTop = el.scrollHeight;
  }, [msgs, toolNote, away]);
  const onScroll = (e) => {
    const el = e.currentTarget;
    setAway(el.scrollHeight - el.scrollTop - el.clientHeight > 120);
  };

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
    openChatId.set(id);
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
    openChatId.set(null);
    setMsgs([]);
    setText('');
    setDrawer(false);
    inputRef.current?.focus();
  };

  const deleteChat = async (id) => {
    setListError('');
    try {
      await ensureCsrf();
      await api.delete(`/assistant/conversations/${id}`);
      setConvos((c) => c.filter((x) => x.id !== id));
      if (id === activeId) newChat();
    } catch (e) {
      setListError(errMsg(e, 'Could not delete the chat'));
    }
  };

  const clearAll = async () => {
    setListError('');
    try {
      await ensureCsrf();
      await api.delete('/assistant/conversations');
      setConvos([]);
      newChat();
    } catch (e) {
      setListError(errMsg(e, 'Could not clear chats'));
    }
  };

  const send = async (raw, { retry = false } = {}) => {
    const message = (raw ?? text).trim().slice(0, MAX_LEN);
    if (!message || busy || loadingChat || !status?.available) return;
    if (!retry) setText('');
    setAway(false);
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
              openChatId.set(data.conversationId);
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
      <div className="flex items-center gap-2 p-3">
        <button type="button" onClick={newChat} className="btn-forest min-h-[46px] flex-1"><SquarePen className="h-4 w-4" aria-hidden /> New chat</button>
        <button type="button" onClick={() => setDrawer(false)} className="ms-tap flex h-11 w-11 items-center justify-center rounded-full text-ms-ink lg:hidden" aria-label="Close chat history"><X className="h-5 w-5" aria-hidden /></button>
      </div>
      {listError && <p role="alert" className="px-5 pb-2 text-sm text-red-700 dark:text-red-300">{listError}</p>}
      <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-3 pb-2" aria-label="Your chats">
        {convos.length === 0 && <li className="px-2 py-3 text-sm leading-relaxed text-ms-slate">No chats yet. Your conversations are saved {user ? 'to your account' : 'in this browser'} for 90 days.</li>}
        {convos.map((c) => (
          <li key={c.id} className={`group flex items-center rounded-2xl ${c.id === activeId ? 'bg-sage dark:bg-white/10' : 'hover:bg-black/5 dark:hover:bg-white/5'}`}>
            <button type="button" onClick={() => openChat(c.id)} className="min-h-[44px] min-w-0 flex-1 truncate px-3 text-left text-[15px] text-ms-ink" aria-current={c.id === activeId ? 'true' : undefined}>{c.title}</button>
            <button type="button" onClick={() => setConfirm({ title: 'Delete this chat?', text: `“${c.title}” will be removed for good.`, run: () => deleteChat(c.id) })} className="flex h-11 w-10 shrink-0 items-center justify-center rounded-full text-ms-slate hover:text-red-700 dark:hover:text-red-300 lg:opacity-0 lg:focus-visible:opacity-100 [@media(hover:none)]:opacity-100 lg:group-hover:opacity-100" aria-label={`Delete chat: ${c.title}`}><Trash2 className="h-4 w-4" aria-hidden /></button>
          </li>
        ))}
      </ul>
      {convos.length > 0 && (
        <button type="button" onClick={() => setConfirm({ title: 'Delete all your chats?', text: 'This cannot be undone.', run: clearAll })} className="m-3 mt-0 min-h-[44px] rounded-full text-sm font-medium text-ms-slate hover:bg-black/5 hover:text-ms-ink dark:hover:bg-white/5">Clear all chats</button>
      )}
    </div>
  );
  const welcome = status?.available && msgs.length === 0 && !loadingChat;
  const lastBot = [...msgs].reverse().find((m) => m.role !== 'user');

  return (
    <div className="flex h-full min-h-0">
      <aside className="hidden w-[288px] shrink-0 bg-ms-paper lg:block" aria-label="Chat history">{sidebar}</aside>
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="ms-a-fade absolute inset-0 bg-[#0E1813]/50" onClick={() => setDrawer(false)} aria-hidden />
          <div ref={drawerRef} role="dialog" aria-modal="true" aria-label="Chat history" className="ms-a-drawer-left absolute inset-y-0 left-0 w-[86%] max-w-[340px] bg-ms-ivory pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">{sidebar}</div>
        </div>
      )}

      <section className="relative flex min-w-0 flex-1 flex-col" aria-label="AI assistant chat">
        <div className="flex shrink-0 items-center gap-1 px-2 lg:px-5 lg:pt-2">
          <button type="button" onClick={() => setDrawer(true)} className="ms-tap flex h-11 w-11 items-center justify-center rounded-full text-ms-ink lg:hidden" aria-label="Open chat history"><PanelLeft className="h-5 w-5" aria-hidden /></button>
          <h1 className={`min-w-0 flex-1 truncate text-center font-display text-xl text-ms-ink lg:text-left ${welcome ? 'lg:pointer-events-none lg:opacity-0' : ''}`}>Scout<span className="sr-only">, AI food assistant</span></h1>
          <button type="button" onClick={newChat} className="ms-tap flex h-11 w-11 items-center justify-center rounded-full text-ms-ink lg:hidden" aria-label="New chat"><SquarePen className="h-5 w-5" aria-hidden /></button>
        </div>

        <div ref={scrollRef} onScroll={onScroll} tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 focus:outline-none sm:px-6">
          <div className={`mx-auto flex min-h-full max-w-3xl flex-col ${welcome ? 'justify-center' : 'gap-7 py-5'}`} aria-live="polite" aria-busy={busy}>
            {status === null && <p className="m-auto text-ms-slate">Connecting to the assistant…</p>}
            {unavailable && <Unavailable status={status} onRetry={checkStatus} />}
            {welcome && <Welcome onPick={(x) => send(x)} location={location} onLocation={() => setPickerOpen(true)} />}
            {loadingChat && (
              <div className="space-y-5" role="status" aria-label="Opening chat"><div className="ms-skel ml-auto h-12 w-1/2 rounded-3xl" /><div className="ms-skel h-28 w-4/5 rounded-3xl" /></div>
            )}
            {msgs.map((m) => (m.role === 'user' ? <UserBubble key={m.id} m={m} /> : <BotBubble key={m.id} m={m} toolNote={m.pending ? toolNote : ''} onRetry={() => retry(m)} onAgain={m === lastBot ? () => send([...msgs].reverse().find((x) => x.role === 'user')?.text) : null} canRetry={!busy && status?.available} />))}
          </div>
        </div>

        <form onSubmit={(e) => (e.preventDefault(), send())} className="relative mx-auto w-full max-w-3xl shrink-0 px-3 pb-[calc(.6rem+env(safe-area-inset-bottom))] pt-2 sm:px-6 lg:pb-4">
          {away && msgs.length > 0 && (
            <button type="button" onClick={() => setAway(false)} className="ms-tap absolute -top-12 left-1/2 flex h-11 w-11 -translate-x-1/2 items-center justify-center rounded-full bg-ms-card text-ms-ink shadow-lift" aria-label="Go to the latest message"><ArrowDown className="h-5 w-5" aria-hidden /></button>
          )}
          <div className="flex items-end gap-2 rounded-[30px] bg-ms-card p-2 pl-5 shadow-card ring-1 ring-ms-border transition-shadow focus-within:ring-2 focus-within:ring-forest dark:focus-within:ring-sage">
            <label htmlFor="chat-input" className="sr-only">Message Scout</label>
            <textarea
              id="chat-input"
              ref={inputRef}
              rows={1}
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, MAX_LEN))}
              onKeyDown={onKey}
              disabled={!status?.available}
              placeholder={status?.available ? 'Ask about food, prices or recipes' : 'The assistant is unavailable'}
              className="max-h-[168px] min-h-[44px] flex-1 resize-none bg-transparent py-2.5 text-base leading-6 text-ms-ink outline-none placeholder:text-[#7A7466] disabled:opacity-60 dark:placeholder:text-gray-400"
            />
            {busy ? (
              <button type="button" onClick={() => abortRef.current?.abort()} className="ms-tap flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ms-ink text-ms-ivory" aria-label="Stop generating"><Square className="h-4 w-4 fill-current" aria-hidden /></button>
            ) : (
              <button type="submit" disabled={!text.trim() || !status?.available} className="ms-tap flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand text-[#191919] disabled:bg-ms-paper disabled:text-ms-slate" aria-label="Send message"><ArrowUp className="h-5 w-5" strokeWidth={2.4} aria-hidden /></button>
            )}
          </div>
          <p className="mt-2 flex justify-center gap-3 px-2 text-center text-xs leading-snug text-ms-slate">
            <span>AI by Google Gemini, for adults. Google may review chats, so leave out personal details. <Link to="/privacy" className="underline">Privacy</Link></span>
            {text.length > MAX_LEN - 200 && <span className="shrink-0 tabular-nums">{text.length}/{MAX_LEN}</span>}
          </p>
        </form>
      </section>

      <Modal open={Boolean(confirm)} onClose={() => setConfirm(null)} title={confirm?.title || ''}>
        <p className="text-ms-slate">{confirm?.text}</p>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className="btn-outline min-h-[46px]" data-autofocus onClick={() => setConfirm(null)}>Keep</button>
          <button type="button" className="btn-danger min-h-[46px]" onClick={() => (confirm.run(), setConfirm(null))}>Delete</button>
        </div>
      </Modal>
    </div>
  );
}

function Unavailable({ status, onRetry }) {
  return (
    <div className="m-auto max-w-md text-center" role="alert">
      <AlertTriangle className="mx-auto h-8 w-8 text-ms-accent" strokeWidth={1.5} aria-hidden />
      <p className="mt-3 font-display text-3xl text-ms-ink">Scout is unavailable</p>
      <p className="mt-2 leading-relaxed text-ms-slate">{status.error || 'The AI service is not available on this server right now.'} You can still compare prices in <Link to="/deals?tab=discover" className="font-medium text-ms-ink underline">Discover</Link> and find recipes in <Link to="/deals?tab=cook" className="font-medium text-ms-ink underline">Cook Yourself</Link>.</p>
      <button type="button" onClick={onRetry} className="btn-forest mt-5 min-h-[46px]"><RotateCcw className="h-4 w-4" aria-hidden /> Try again</button>
    </div>
  );
}

function Welcome({ onPick, location, onLocation }) {
  return (
    <div className="relative py-4 sm:py-8">
      <Ingredient name="lime-half" className="-left-24 top-[6%] hidden w-20 xl:block" r={-14} t={10} delay={1} sx="120px" sy="80px" />
      <Ingredient name="basil" className="-right-24 top-[2%] hidden w-24 xl:block" r={18} t={12} delay={2} sx="-120px" sy="80px" />
      <Ingredient name="chilli" className="-right-28 bottom-[10%] hidden w-24 xl:block" r={30} t={9} delay={3} sx="-120px" sy="-80px" />
      <h2 className="text-center text-[8.7vw] leading-[1.04] text-ms-ink sm:text-6xl">
        <span className="block overflow-hidden pb-[.1em]"><span className="ms-a-line">Hey, I’m Scout.</span></span>
        <span className="-mt-[.06em] block overflow-hidden pb-[.14em]"><span className="ms-a-line text-ms-accent" style={{ '--d': '.1s' }}>What’s cooking today?</span></span>
      </h2>
      <p className="ms-a-fade-up mx-auto mt-2 max-w-lg text-center text-[15px] leading-relaxed text-ms-slate sm:text-base" style={{ animationDelay: '.3s' }}>Ask in English, Hindi or Hinglish. I look through MealScout’s dishes, offers and recipes before I answer.</p>
      <ul className="ms-a-fade-up mt-6 grid gap-2 sm:mt-9 sm:grid-cols-2 sm:gap-3" style={{ animationDelay: '.4s' }}>
        {STARTERS.map((q) => (
          <li key={q}><button type="button" onClick={() => onPick(q)} className="ms-tap min-h-[48px] w-full rounded-3xl bg-ms-paper px-5 py-3 text-left text-[15px] font-medium leading-snug text-ms-ink hover:bg-sage dark:hover:bg-white/10 sm:min-h-[64px]">{q}</button></li>
        ))}
      </ul>
      <p className="mt-3 text-center sm:mt-5">
        <button type="button" onClick={onLocation} className="inline-flex min-h-[44px] items-center gap-1.5 text-sm text-ms-slate hover:text-ms-ink"><MapPin className="h-4 w-4 text-ms-accent" aria-hidden /> {location ? <>Looking near {location.label}</> : 'Set your location for nearby prices'}</button>
      </p>
    </div>
  );
}

const UserBubble = ({ m }) => (
  <div className="flex justify-end"><div className="max-w-[85%] whitespace-pre-wrap break-words rounded-[26px] rounded-br-lg bg-sage px-5 py-3 text-base leading-relaxed text-forest dark:bg-[#24382C] dark:text-ivory">{m.text}</div></div>
);

function BotBubble({ m, toolNote, onRetry, onAgain, canRetry }) {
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
  const act = 'flex min-h-[40px] items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-ms-slate hover:bg-black/5 hover:text-ms-ink dark:hover:bg-white/10';
  return (
    <div className="min-w-0">
      {typing && <p className="flex min-h-[28px] items-center gap-3 text-ms-slate"><TypingDots /> {toolNote && <span className="text-[15px]">{toolNote}…</span>}</p>}
      {m.text && (
        <div className="text-base leading-relaxed text-ms-ink sm:text-[17px]">
          <Markdown text={m.text} />
          {m.pending && <span className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-ms-ink" aria-hidden />}
        </div>
      )}
      {toolNote && !typing && <p className="mt-2 flex items-center gap-3 text-[15px] text-ms-slate"><TypingDots /> {toolNote}…</p>}
      {m.cards?.length > 0 && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {m.cards.map((c) => (c.kind === 'recipe' ? <RecipeCard key={`r${c.key}`} c={c} /> : <FoodCard key={`f${c.listingId || c.dishId + c.platformId}`} c={c} />))}
        </div>
      )}
      {m.error && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-3xl bg-red-50 px-5 py-3 text-[15px] text-red-800 dark:bg-red-950 dark:text-red-200" role="alert">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden /> <span className="min-w-0 flex-1">{m.error}</span>
          {m.retryable && canRetry && <button type="button" onClick={onRetry} className="btn min-h-[40px] border border-red-300 px-4 py-1 dark:border-red-800"><RotateCcw className="h-3.5 w-3.5" aria-hidden /> Retry</button>}
        </div>
      )}
      {!m.pending && m.text && !m.error && (
        <div className="-ml-3 mt-1 flex items-center">
          <button type="button" onClick={copy} className={act} aria-label="Copy reply">{copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />} <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span></button>
          {onAgain && canRetry && <button type="button" onClick={onAgain} className={act} aria-label="Retry: ask the same question again"><RotateCcw className="h-4 w-4" aria-hidden /> Retry</button>}
        </div>
      )}
    </div>
  );
}

function TypingDots() {
  return (
    <span className="inline-flex items-center gap-1" role="status" aria-label="Scout is typing">
      {[0, 150, 300].map((d) => <span key={d} className="h-2 w-2 animate-bounce rounded-full bg-brand" style={{ animationDelay: `${d}ms` }} />)}
    </span>
  );
}

function FoodCard({ c }) {
  return (
    <div className="flex flex-col rounded-[26px] bg-ms-paper p-4">
      <div className="flex gap-3">
        <FoodArt name={c.category} dish={c.dishName} diet={c.foodType} sizes="84px" className="ms-cut-sm h-20 w-20 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-snug text-ms-ink">{c.dishName}</p>
          <p className="truncate text-[13px] text-ms-slate">{c.restaurantName}</p>
          <p className="mt-1 flex items-baseline gap-1.5"><span className="text-xl font-bold tabular-nums text-ms-ink">{c.estimated ? '~' : ''}{inr(c.finalPaise)}</span><span className="text-[13px] text-ms-slate">to pay</span></p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ms-slate">
        <DietDot type={c.foodType} />
        <PlatformBadge id={c.platformId} />
        {c.rating != null && <Stars value={Number(c.rating)} />}
        {c.etaMinutes != null && <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" aria-hidden /> {c.etaMinutes} min</span>}
      </div>
      {c.coupon && <p className="mt-2 flex items-center gap-1.5 text-[13px] font-medium text-[#287A4D] dark:text-sage"><TicketPercent className="h-4 w-4" aria-hidden /> {c.coupon}{c.couponSavesPaise > 0 ? ` saves ${inr(c.couponSavesPaise)}` : ''}</p>}
      {(c.dataType === 'simulated' || c.collectedAt) && <p className="mt-1 text-xs text-ms-slate">{c.dataType === 'simulated' ? 'Sample data, not a real price' : `Price collected ${timeAgo(c.collectedAt)}`}</p>}
      <div className="mt-auto flex flex-wrap gap-2 pt-3">
        {c.dishId && <Link to={`/compare/${c.dishId}${c.restaurantId ? `?restaurantId=${c.restaurantId}` : ''}`} className="btn-forest min-h-[42px] flex-1 whitespace-nowrap px-4">Compare apps</Link>}
        {c.orderUrl && <a href={c.orderUrl} target="_blank" rel="noopener noreferrer nofollow" className="btn-outline min-h-[42px] flex-1 whitespace-nowrap px-4">Open {platformName(c.platformId)} <ExternalLink className="h-3.5 w-3.5" aria-hidden /></a>}
      </div>
    </div>
  );
}

function RecipeCard({ c }) {
  const diet = c.diet === 'nonveg' ? 'non-veg' : c.diet;
  return (
    <Link to={`/recipes/${c.key}`} className="group flex items-center gap-3 rounded-[26px] bg-ms-paper p-4 hover:bg-sage dark:hover:bg-white/10">
      <FoodArt name={c.category || c.art} dish={c.name} diet={diet} sizes="84px" className="ms-cut-sm h-20 w-20 shrink-0 transition-transform duration-500 group-hover:rotate-6" />
      <span className="min-w-0 flex-1">
        <span className="block font-display text-xl leading-tight text-ms-ink">{c.name}</span>
        <span className="mt-1 flex items-center gap-2 text-[13px] text-ms-slate"><DietDot type={diet} /> {[c.cuisine, c.time ? `${c.time} min` : null].filter(Boolean).join(', ')}</span>
        <span className="mt-1 block text-sm font-semibold text-leaf dark:text-sage">Open recipe</span>
      </span>
    </Link>
  );
}
