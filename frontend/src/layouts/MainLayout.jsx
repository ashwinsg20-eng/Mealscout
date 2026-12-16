import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { MapPin, ShoppingBasket, Bell, Moon, Sun, House, Compass, ChefHat, Sparkles, Heart, User, UserRound, ChevronDown, LayoutDashboard, PieChart, Shield, LogOut, Menu, X, ScanLine, Users, Puzzle } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useLocationCtx } from '../context/LocationContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { prefersReducedMotion, useDialog, useScrollReveal } from '../hooks/useMotion.js';
import { useScrollMemory } from '../hooks/useScrollMemory.js';
import { COOK, DISCOVER, HOME, SCOUT, clearCookFilters, isSection, sectionMove } from '../utils/sections.js';
import { api, isServerDown } from '../services/api.js';
import LocationPicker from '../components/LocationPicker.jsx';
import { AnimatedLogoMark } from '../components/home/HeroVisuals.jsx';

export function Logo({ className = '', animated = false, light = false, onClick }) {
  return (
    <Link to={HOME} onClick={onClick} className={`flex min-h-[44px] shrink-0 items-center gap-2 ${className}`} aria-label="MealScout home">
      {animated ? <AnimatedLogoMark className="ms-logo-once h-8 w-8" /> : <img src="/icons/icon.svg" alt="" width="32" height="32" className="h-8 w-8" />}
      <span className={`font-display text-[22px] leading-none tracking-tight ${light ? 'text-ivory' : 'text-ms-ink'}`}>MealScout</span>
    </Link>
  );
}

const NAV = [
  [HOME, 'Home', House, (p) => p === '/'],
  [DISCOVER, 'Discover', Compass, (p, tab) => (p === '/deals' && tab !== 'cook') || ['/search', '/restaurant', '/compare', '/history'].some((r) => p.startsWith(r))],
  [COOK, 'Cook Yourself', ChefHat, (p, tab) => (p === '/deals' && tab === 'cook') || p.startsWith('/recipes')],
  [SCOUT, 'Scout AI', Sparkles, (p) => p.startsWith('/assistant')],
];
const MORE = [
  ['/cart', 'Bill scanner', 'Check a bill for a cheaper basket', ScanLine],
  ['/group-planner', 'Group planner', 'One plan that suits everybody', Users],
  ['/meal-lens', 'Meal Lens', 'See where your food money goes', PieChart],
  ['/extension', 'Browser extension', 'Compare from a food page', Puzzle],
];

// Server-state banner. With DATA_MODE=demo every page says that the data is simulated, so nothing fake passes as real.
function StatusBanner({ mode }) {
  if (mode === 'demo')
    return <aside aria-label="Data notice" className="bg-forest px-4 py-1.5 text-center text-xs font-medium text-ivory">Sample data: restaurant prices and offers shown here are simulated, not real</aside>;
  if (mode === 'offline') return <div className="bg-red-100 px-4 py-1.5 text-center text-xs font-medium text-red-900">Cannot reach the MealScout server. Is the backend running on port 5000? Retrying automatically…</div>;
  return null;
}

export default function MainLayout() {
  const { user, logout } = useAuth();
  const { location, setPickerOpen } = useLocationCtx();
  const { count } = useCart();
  const [unread, setUnread] = useState(0);
  const [menu, setMenu] = useState(null); // 'more' | 'account' (desktop menus) | 'sheet' (phone menu)
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const nav = useNavigate();
  const { pathname, search, hash, state } = useLocation();
  const tab = new URLSearchParams(search).get('tab');
  // A section link carries a new "fresh" number: the page is built again, without earlier searches and filters.
  const fresh = useRef('');
  if (state?.fresh) fresh.current = state.fresh;
  const pageKey = `${pathname}#${fresh.current}`;
  useScrollMemory(`${pageKey}#${tab}`);
  /** Click handler for the logo and every main-navigation link (opening in a new tab still works as usual). */
  const toSection = (to) => (e) => {
    if (!isSection(to) || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
    e.preventDefault();
    setMenu(null);
    setPickerOpen(false);
    const move = sectionMove(to, pathname + search);
    if (to === COOK) clearCookFilters();
    if (move.scroll) window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'instant' : 'smooth' });
    if (move.go) nav(to, { replace: Boolean(move.replace), state: move.fresh ? { fresh: Date.now() } : null });
  };
  useScrollReveal();
  const [dataMode, setDataMode] = useState(null);
  const [signOutFailed, setSignOutFailed] = useState(false);
  // Health check with recovery: only a real network failure (no HTTP response) counts as offline;
  // while offline it re-checks every 5 s and on focus / reconnect, so a backend restart or a brief
  // outage clears the banner by itself instead of sticking until a full page reload.
  // Any other request that finds the API unreachable fires "ms:server-down" (services/api.js), which starts
  // the same loop, so an outage that begins after the page loaded is also detected and recovered from.
  useEffect(() => {
    let alive = true;
    let timer;
    let recovering = false; // the API was found unreachable; announce "ms:server-up" once it answers again
    const check = () => {
      clearTimeout(timer);
      api
        .get('/health', { timeout: 8000 })
        .then((r) => {
          if (!alive) return;
          setDataMode(r.data?.dataMode || 'real');
          if (recovering) {
            recovering = false;
            // tell widgets that failed while the API was down (e.g. Smart Budget Finder) to re-check
            window.dispatchEvent(new Event('ms:server-up'));
          }
        })
        .catch((e) => {
          if (!alive) return;
          if (isServerDown(e)) {
            recovering = true;
            setDataMode('offline');
          }
          timer = setTimeout(check, 5000);
        });
    };
    check();
    const onWake = () => {
      if (document.visibilityState !== 'hidden') check();
    };
    const onDown = () => {
      if (recovering) return; // a re-check loop is already running
      recovering = true;
      check();
    };
    window.addEventListener('online', onWake);
    window.addEventListener('focus', onWake);
    window.addEventListener('ms:server-down', onDown);
    return () => {
      alive = false;
      clearTimeout(timer);
      window.removeEventListener('online', onWake);
      window.removeEventListener('focus', onWake);
      window.removeEventListener('ms:server-down', onDown);
    };
  }, []);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  // Any move to another page closes an open menu (where the page opens is decided in useScrollMemory).
  useEffect(() => {
    setMenu(null);
  }, [pathname, tab, hash]);
  const headerRef = useRef(null);
  useEffect(() => {
    if (menu !== 'more' && menu !== 'account') return undefined;
    const away = (e) => !headerRef.current?.contains(e.target) && setMenu(null);
    const esc = (e) => e.key === 'Escape' && setMenu(null);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => (document.removeEventListener('pointerdown', away), document.removeEventListener('keydown', esc));
  }, [menu]);
  const sheetRef = useDialog(menu === 'sheet', () => setMenu(null));
  // PWA install: keep the browser's install event so the footer can offer "Install the app".
  const [installEvt, setInstallEvt] = useState(null);
  useEffect(() => {
    const onPrompt = (e) => {
      e.preventDefault();
      setInstallEvt(e);
    };
    const onInstalled = () => setInstallEvt(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);
  const install = async () => {
    if (!installEvt) return;
    installEvt.prompt();
    await installEvt.userChoice.catch(() => {});
    setInstallEvt(null);
  };
  const isOn = (match) => match(pathname, tab);
  const tabs = [...NAV.map(([to, label, Icon, m]) => [to, label === 'Cook Yourself' ? 'Cook' : label === 'Scout AI' ? 'Scout' : label, Icon, m]), [user ? '/profile' : '/login', user ? 'You' : 'Sign in', UserRound, (p) => ['/profile', '/login', '/register', '/dashboard', '/forgot-password', '/reset-password', '/verify-email'].some((r) => p.startsWith(r))]];
  const activeTab = tabs.findIndex(([, , , m]) => isOn(m));
  const chat = pathname.startsWith('/assistant'); // the chat fills the screen: no footer under it

  useEffect(() => {
    if (!user) return setUnread(0);
    const load = () => api.get('/notifications').then((r) => setUnread(r.data.unread)).catch(() => {});
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, [user]);
  const toggleDark = () => {
    const d = !dark;
    setDark(d);
    document.documentElement.classList.toggle('dark', d);
    try {
      localStorage.setItem('ms_theme', d ? 'dark' : 'light');
    } catch {
      /* ignore */
    }
  };
  const signOut = async () => {
    setMenu(null);
    try {
      await logout();
      nav('/');
    } catch {
      // still signed in: the server did not answer (its banner shows why)
      setSignOutFailed(true);
      setTimeout(() => setSignOutFailed(false), 6000);
    }
  };
  const iconBtn = 'ms-tap relative h-11 w-11 shrink-0 items-center justify-center rounded-full text-ms-ink hover:bg-black/5 dark:hover:bg-white/10';
  const account = [
    ['/dashboard', 'Dashboard', LayoutDashboard],
    ['/dashboard#favorites', 'Saved', Heart],
    ['/dashboard#notifications', `Notifications${unread ? ` (${unread})` : ''}`, Bell],
    ['/profile', 'Profile & security', User],
    ...(user?.role === 'admin' ? [['/admin', 'Admin', Shield]] : []),
  ];

  return (
    <div className={`flex flex-col pt-[env(safe-area-inset-top)] ${chat ? 'h-[var(--vvh,100dvh)] overflow-hidden' : 'min-h-screen'}`}>
      {/* Masks content scrolling under the status bar in installed (standalone) mode; zero-height elsewhere */}
      <div className="fixed inset-x-0 top-0 z-50 h-[env(safe-area-inset-top)] bg-ms-ivory" aria-hidden />
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-full focus:bg-forest focus:px-4 focus:py-2 focus:text-ivory">
        Skip to content
      </a>
      <StatusBanner mode={dataMode} />
      {signOutFailed && <p role="alert" className="bg-red-100 px-4 py-2 text-center text-sm font-medium text-red-900">You are still signed in: the server did not answer. Please try again.</p>}
      <header ref={headerRef} className={`sticky top-[env(safe-area-inset-top)] z-40 bg-ms-ivory transition-shadow duration-300 ${scrolled ? 'shadow-[0_1px_0_var(--ms-border),0_14px_30px_-26px_rgba(40,34,20,.6)]' : ''}`}>
        <div className="container-wide flex h-16 items-center gap-1 sm:gap-2 lg:h-20">
          <Logo animated onClick={toSection(HOME)} />
          <nav className="mx-auto hidden items-center lg:flex xl:gap-2" aria-label="Main">
            {NAV.map(([to, label, , m]) => (
              <Link key={label} to={to} onClick={toSection(to)} aria-current={isOn(m) ? 'page' : undefined} className={`ms-navlink px-3 py-3 text-[15px] font-medium ${isOn(m) ? 'text-ms-ink' : 'text-ms-slate hover:text-ms-ink'}`}>{label}</Link>
            ))}
            <div className="relative">
              <button type="button" onClick={() => setMenu((x) => (x === 'more' ? null : 'more'))} aria-expanded={menu === 'more'} className="flex items-center gap-1 px-3 py-3 text-[15px] font-medium text-ms-slate hover:text-ms-ink">
                More <ChevronDown className={`h-4 w-4 transition-transform duration-300 ${menu === 'more' ? 'rotate-180' : ''}`} aria-hidden />
              </button>
              {menu === 'more' && (
                <ul className="ms-a-fade card absolute left-1/2 top-full w-72 -translate-x-1/2 p-2">
                  {MORE.map(([to, label, text, Icon]) => (
                    <li key={to}>
                      <Link to={to} onClick={() => setMenu(null)} className="flex items-center gap-3 rounded-2xl p-3 hover:bg-ms-paper dark:hover:bg-white/5">
                        <Icon className="h-5 w-5 shrink-0 text-leaf dark:text-sage" aria-hidden />
                        <span><span className="block text-sm font-semibold text-ms-ink">{label}</span><span className="block text-xs text-ms-slate">{text}</span></span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </nav>

          <div className="ml-auto flex min-w-0 items-center gap-0.5 lg:ml-0">
            <button onClick={() => setPickerOpen(true)} className="ms-tap flex h-11 min-w-0 max-w-[190px] items-center gap-1.5 rounded-full px-3 text-sm font-medium text-ms-ink hover:bg-black/5 dark:hover:bg-white/10 xl:max-w-[230px]" aria-label={`Change delivery location${location?.label ? `, currently ${location.label}` : ''}`}>
              <MapPin className="h-4 w-4 shrink-0 text-ms-accent" aria-hidden />
              <span className="truncate">{location?.label || 'Set location'}</span>
            </button>
            <button className={`${iconBtn} hidden lg:flex`} onClick={toggleDark} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}>{dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}</button>
            <Link to="/cart/items" className={`${iconBtn} hidden sm:flex`} aria-label={`Smart cart, ${count} items`}>
              <ShoppingBasket className="h-5 w-5" />
              {count > 0 && <span className="absolute right-0.5 top-0.5 rounded-full bg-brand px-1.5 text-[11px] font-bold text-[#191919]">{count}</span>}
            </Link>
            {user ? (
              <div className="relative hidden shrink-0 lg:block">
                <button className="ms-tap relative flex h-11 items-center gap-2 rounded-full pl-1 pr-2 hover:bg-black/5 dark:hover:bg-white/10" onClick={() => setMenu((m) => (m === 'account' ? null : 'account'))} aria-expanded={menu === 'account'} aria-label={`Account menu for ${user.name}${unread ? `, ${unread} unread notifications` : ''}`}>
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-sage font-display text-forest">{user.name[0]?.toUpperCase()}</span>
                  {unread > 0 && <span className="absolute left-8 top-0.5 h-3 w-3 rounded-full bg-brand ring-2 ring-ms-ivory" aria-hidden />}
                  <ChevronDown className="h-4 w-4 text-ms-slate" aria-hidden />
                </button>
                {menu === 'account' && (
                  <ul className="ms-a-fade card absolute right-0 mt-2 w-60 p-2">
                    {account.map(([to, label, Icon]) => (
                      <li key={to}><Link to={to} onClick={() => setMenu(null)} className="flex min-h-[44px] items-center gap-3 rounded-2xl px-3 text-sm font-medium hover:bg-ms-paper dark:hover:bg-white/5"><Icon className="h-4 w-4 text-ms-slate" aria-hidden /> {label}</Link></li>
                    ))}
                    <li><button className="flex min-h-[44px] w-full items-center gap-3 rounded-2xl px-3 text-left text-sm font-medium text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-white/5" onClick={signOut}><LogOut className="h-4 w-4" aria-hidden /> Sign out</button></li>
                  </ul>
                )}
              </div>
            ) : (
              <div className="hidden items-center gap-1 lg:flex">
                <Link to="/login" className="btn-ghost min-h-[44px]">Sign in</Link>
                <Link to="/register" className="btn-forest min-h-[44px]">Register</Link>
              </div>
            )}
            <button type="button" className={`${iconBtn} flex lg:hidden`} onClick={() => setMenu('sheet')} aria-label="Open menu" aria-haspopup="dialog">
              <Menu className="h-6 w-6" aria-hidden />
              {unread > 0 && <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-brand ring-2 ring-ms-ivory" aria-hidden />}
            </button>
          </div>
        </div>
      </header>

      {menu === 'sheet' && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="ms-a-fade absolute inset-0 bg-[#0E1813]/50" onClick={() => setMenu(null)} aria-hidden />
          <div ref={sheetRef} role="dialog" aria-modal="true" aria-label="Menu" className="ms-a-drawer absolute inset-y-0 right-0 flex w-full max-w-[400px] flex-col overflow-y-auto bg-ms-ivory px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)]">
            <div className="flex h-16 shrink-0 items-center justify-between">
              <Logo onClick={toSection(HOME)} />
              <button type="button" className={`${iconBtn} -mr-2 flex`} onClick={() => setMenu(null)} aria-label="Close menu"><X className="h-6 w-6" aria-hidden /></button>
            </div>
            <nav aria-label="Menu">
              <ul className="mt-1">
                {NAV.map(([to, label, , m]) => (
                  <li key={label}><Link to={to} onClick={toSection(to)} aria-current={isOn(m) ? 'page' : undefined} className={`block py-2 font-display text-[34px] leading-tight ${isOn(m) ? 'text-ms-accent' : 'text-ms-ink'}`}>{label}</Link></li>
                ))}
              </ul>
              <ul className="mt-5 grid grid-cols-2 gap-x-4 border-t border-ms-border pt-4">
                {[...MORE.map(([to, label, , Icon]) => [to, label, Icon]), ['/cart/items', `Smart cart${count ? ` (${count})` : ''}`, ShoppingBasket], ...(user ? account : [])].map(([to, label, Icon]) => (
                  <li key={to}><Link to={to} onClick={() => setMenu(null)} className="flex min-h-[46px] items-center gap-2.5 text-[15px] font-medium text-ms-ink"><Icon className="h-[18px] w-[18px] shrink-0 text-ms-slate" aria-hidden /> {label}</Link></li>
                ))}
              </ul>
            </nav>
            <div className="mt-auto space-y-3 pt-6">
              <button type="button" onClick={toggleDark} className="flex min-h-[46px] w-full items-center gap-2.5 text-[15px] font-medium text-ms-ink">{dark ? <Sun className="h-[18px] w-[18px] text-ms-slate" aria-hidden /> : <Moon className="h-[18px] w-[18px] text-ms-slate" aria-hidden />} {dark ? 'Light mode' : 'Dark mode'}</button>
              {user ? (
                <button type="button" onClick={signOut} className="btn-outline min-h-[48px] w-full"><LogOut className="h-4 w-4" aria-hidden /> Sign out</button>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <Link to="/login" onClick={() => setMenu(null)} className="btn-outline min-h-[48px]">Sign in</Link>
                  <Link to="/register" onClick={() => setMenu(null)} className="btn-forest min-h-[48px]">Register</Link>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <main id="main" className={chat ? 'min-h-0 flex-1' : 'flex-1 pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-0'}>
        {/* Keyed on the page so each route change gets a short fade-in (opacity only) and no state from the last one */}
        <div key={pageKey} className={`ms-page-in ${chat ? 'h-full' : ''}`}>
          <Outlet context={{ dataMode }} />
        </div>
      </main>

      {!chat && (
        <footer className="mt-16 bg-forest-deep pb-[calc(6rem+env(safe-area-inset-bottom))] pt-14 text-sm text-ivory/75 lg:mt-24 lg:pb-10 lg:pt-20">
          <div className="container-wide grid gap-10 md:grid-cols-[1.6fr_1fr_1fr_1fr]">
            <div className="max-w-sm">
              <p className="font-display text-4xl leading-[1.05] text-ivory sm:text-5xl">Good food.<br />Better prices.</p>
              <p className="mt-5 text-[13px] leading-relaxed">MealScout is an independent comparison tool and is not affiliated with Swiggy, Zomato, EatClub, EatSure or Toing.</p>
            </div>
            {[
              ['Eat', [[DISCOVER, 'Discover'], [COOK, 'Cook Yourself'], [SCOUT, 'Scout AI'], ['/group-planner', 'Group planner']]],
              ['Save', [['/cart', 'Bill scanner'], ['/cart/items', 'Smart cart'], ['/meal-lens', 'Meal Lens'], ['/extension', 'Browser extension']]],
              ['About', [['/about', 'How it works'], ['/faq', 'FAQ'], ['/contact', 'Contact & feedback'], ['/credits', 'Photo credits'], ['/privacy', 'Privacy policy'], ['/terms', 'Terms of use'], ['/disclaimer', 'Accuracy disclaimer']]],
            ].map(([h, links]) => (
              <nav key={h} aria-label={h}>
                <p className="font-display text-lg text-ivory">{h}</p>
                <ul className="mt-2">
                  {links.map(([to, label]) => <li key={to}><Link to={to} onClick={toSection(to)} className="inline-flex min-h-[36px] items-center hover:text-ivory hover:underline hover:underline-offset-4">{label}</Link></li>)}
                  {h === 'Save' && installEvt && <li><button type="button" onClick={install} className="min-h-[44px] hover:text-ivory hover:underline">Install the app</button></li>}
                </ul>
              </nav>
            ))}
          </div>
          <p className="container-wide mt-12 text-xs text-ivory/60">© {new Date().getFullYear()} MealScout · Computer Engineering (AI) major project</p>
        </footer>
      )}

      {/* Mobile bottom navigation (the chat uses the whole screen; its way out is the header menu) */}
      {!chat && <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-ms-border bg-ms-ivory pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="Mobile">
        <div className="relative mx-auto grid max-w-xl grid-cols-5">
          <span className={`ms-nav-ind pointer-events-none absolute left-0 top-0 h-[3px] w-1/5 ${activeTab < 0 ? 'opacity-0' : ''}`} style={{ transform: `translateX(${Math.max(activeTab, 0) * 100}%)` }} aria-hidden>
            <span className="mx-auto block h-full w-9 rounded-b-full bg-brand" />
          </span>
          {tabs.map(([to, label, Icon], i) => (
            <Link key={label} to={to} onClick={toSection(to)} aria-current={i === activeTab ? 'page' : undefined} className={`ms-tap flex min-h-[60px] flex-col items-center justify-center gap-1 text-xs font-medium ${i === activeTab ? 'text-ms-ink' : 'text-ms-slate'}`}>
              <Icon className="h-[22px] w-[22px]" strokeWidth={i === activeTab ? 2.4 : 1.8} aria-hidden />
              {label}
            </Link>
          ))}
        </div>
      </nav>}
      <LocationPicker />
    </div>
  );
}
