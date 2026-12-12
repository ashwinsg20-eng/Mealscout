import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { MapPin, ShoppingBasket, Bell, Moon, Sun, House, Compass, ArrowLeftRight, Heart, User, UserRound, ChevronDown, LayoutDashboard, PieChart, Shield, LogOut, Bot } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useLocationCtx } from '../context/LocationContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { api, isServerDown } from '../services/api.js';
import LocationPicker from '../components/LocationPicker.jsx';
import { AnimatedLogoMark } from '../components/home/HeroVisuals.jsx';

export function Logo({ className = '', animated = false, hero = false }) {
  return (
    <Link to="/" className={`flex min-h-[44px] shrink-0 items-center ${hero ? 'gap-1.5' : 'gap-2'} font-extrabold tracking-tight ${className}`} aria-label="MealScout home">
      {animated ? <AnimatedLogoMark className={`ms-logo-once ${hero ? 'h-7 w-7' : 'h-8 w-8'}`} /> : <img src="/icons/icon.svg" alt="" className="h-8 w-8" />}
      {hero ? (
        <span className="text-[20px] leading-none tracking-[-0.5px] text-[#19251E] dark:text-[#F5F1EA] min-[375px]:text-[22px]">
          Meal<span className="text-[#C2410C] dark:text-[#FB923C]">Scout</span>
        </span>
      ) : (
        <span className="text-lg text-[#111827] dark:text-[#F9FAFB]">
          Meal<span className="text-brand dark:text-[#FB923C]">Scout</span>
        </span>
      )}
    </Link>
  );
}

// Full banner on every page except Home, which shows a compact "DEMO MODE · SIMULATED DATA" pill
// in the hero instead (linking to the full disclaimer). The offline warning always shows.
function DemoBanner({ mode, isHome }) {
  if (mode === 'demo' && isHome) return null;
  if (mode === 'demo')
    return (
      <div className="bg-amber-100 px-4 py-1.5 text-center text-xs font-medium text-amber-900 dark:bg-amber-900 dark:text-amber-100">
        Demo mode: restaurants, prices, fees, coupons and ratings are <strong>simulated</strong> for demonstration. Not live platform data. <Link to="/disclaimer" className="underline">Learn more</Link>
      </div>
    );
  if (mode === 'offline') return <div className="bg-red-100 px-4 py-1.5 text-center text-xs font-medium text-red-900">Cannot reach the MealScout server. Is the backend running on port 5000? Retrying automatically…</div>;
  return null;
}

export default function MainLayout() {
  const { user, logout } = useAuth();
  const { location, setPickerOpen } = useLocationCtx();
  const { count } = useCart();
  const [unread, setUnread] = useState(0);
  const [menu, setMenu] = useState(false);
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const nav = useNavigate();
  const { pathname } = useLocation();
  const isHome = pathname === '/';
  const [dataMode, setDataMode] = useState(null);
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
          setDataMode(r.data?.dataMode || 'demo');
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
  // Home: the header sits transparently on the sunset hero, gaining a solid background once scrolled.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    if (!isHome) return;
    const onScroll = () => setScrolled((s) => (window.scrollY > 12) !== s ? window.scrollY > 12 : s);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [isHome]);
  const heroHeader = isHome && !scrolled;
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
  // Mobile bottom tabs, each mapped to an existing route.
  const tabs = [
    ['/', 'Home', House, (p) => p === '/'],
    ['/deals', 'Explore', Compass, (p) => p.startsWith('/deals') || p.startsWith('/recipes') || p.startsWith('/search') || p.startsWith('/restaurant')],
    ['/cart', 'Compare', ArrowLeftRight, (p) => p.startsWith('/cart') || p.startsWith('/compare') || p.startsWith('/history')],
    ['/dashboard#favorites', 'Saved', Heart, (p) => p.startsWith('/dashboard')],
    [user ? '/profile' : '/login', 'Profile', UserRound, (p) => ['/profile', '/login', '/register', '/meal-lens', '/forgot-password'].some((r) => p.startsWith(r))],
  ];
  const activeTab = tabs.findIndex(([, , , match]) => match(pathname));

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
  const link = ({ isActive }) => `rounded-lg px-3 py-2 text-sm font-medium ${isActive ? 'text-brand-700 bg-brand-50 dark:bg-gray-800 dark:text-brand' : 'text-gray-700 hover:text-brand-700 dark:text-gray-300'}`;

  return (
    <div className="flex min-h-screen flex-col pt-[env(safe-area-inset-top)]">
      {/* Masks content scrolling under the status bar in installed (standalone) mode; zero-height elsewhere */}
      <div className={`fixed inset-x-0 top-0 z-50 h-[env(safe-area-inset-top)] ${isHome ? 'bg-[#FFF0D8] dark:bg-[#1A2B22]' : 'bg-white dark:bg-[#111827]'}`} aria-hidden />
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">
        Skip to content
      </a>
      <DemoBanner mode={dataMode} isHome={isHome} />
      <header
        className={`sticky top-[env(safe-area-inset-top)] z-40 border-b transition-[background-color,border-color,box-shadow] duration-300 ${
          heroHeader
            ? 'border-transparent bg-transparent'
            : isHome
              ? 'border-ms-border bg-[#FFFAF4]/95 shadow-[0_4px_14px_-10px_rgba(167,76,21,0.4)] backdrop-blur dark:bg-[#0F1A15]/95'
              : 'border-[#E7DDD2]/80 bg-white/95 backdrop-blur dark:border-gray-800 dark:bg-[#111827]/95'
        }`}
      >
        <div className="container-page flex h-14 items-center gap-2 sm:h-16 sm:gap-3">
          <Logo animated hero={isHome} />
          <nav className="ml-4 hidden items-center gap-1 lg:flex" aria-label="Main">
            <NavLink to="/deals" className={link}>Deals</NavLink>
            <NavLink to="/assistant" className={link}>AI Assistant</NavLink>
            <NavLink to="/meal-lens" className={link}>Meal Lens</NavLink>
            <NavLink to="/extension" className={link}>Extension</NavLink>
          </nav>
          <div className="ml-auto flex min-w-0 items-center gap-0.5 sm:gap-1">
            {/* 44px tap area around a compact 36–40px pill */}
            <button
              onClick={() => setPickerOpen(true)}
              className="ms-tap group flex h-11 min-w-0 max-w-[240px] items-center"
              aria-label={`Change delivery location${location?.label ? `, currently ${location.label}` : ''}`}
            >
              <span
                className={`flex h-9 min-w-0 items-center gap-1 rounded-full px-2.5 text-xs font-semibold sm:h-10 sm:px-3 sm:text-sm ${
                  isHome
                    ? 'bg-white/55 text-[#19251E] ring-1 ring-white/70 group-hover:bg-white/75 dark:bg-white/10 dark:text-[#F5F1EA] dark:ring-white/10'
                    : 'bg-[#FFF7ED] text-[#111827] ring-1 ring-[#E7DDD2] group-hover:ring-brand/60 dark:bg-[#1F2937] dark:text-gray-50 dark:ring-gray-700'
                }`}
              >
                <MapPin className={`h-4 w-4 shrink-0 ${isHome ? 'text-[#B83C0A] dark:text-[#FDBA74]' : 'text-brand dark:text-[#FB923C]'}`} aria-hidden />
                <span className="truncate">{location?.label || 'Set location'}</span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#64748B] dark:text-gray-400" aria-hidden />
              </span>
            </button>
            <button className={`btn-ghost ms-tap h-11 w-10 shrink-0 p-0 sm:w-11 ${isHome ? 'text-[#19251E] hover:bg-white/40 dark:text-[#F5F1EA] dark:hover:bg-white/10' : ''}`} onClick={toggleDark} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}>
              {dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>
            <Link to="/cart/items" className="btn-ghost relative hidden h-11 w-11 shrink-0 p-0 sm:inline-flex" aria-label={`Smart cart, ${count} items`}>
              <ShoppingBasket className="h-5 w-5" />
              {count > 0 && <span className="absolute -right-0.5 -top-0.5 rounded-full bg-brand px-1.5 text-[10px] font-bold text-white">{count}</span>}
            </Link>
            {user && (
              <Link to="/dashboard#notifications" className="btn-ghost relative hidden h-11 w-11 shrink-0 p-0 sm:inline-flex" aria-label={`Notifications, ${unread} unread`}>
                <Bell className="h-5 w-5" />
                {unread > 0 && <span className="absolute -right-0.5 -top-0.5 rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">{unread}</span>}
              </Link>
            )}
            {user ? (
              <div className="relative shrink-0">
                <button className="btn-ghost ms-tap relative h-11 gap-1 px-1 sm:px-2" onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-haspopup="menu" aria-label={`Account menu for ${user.name}${unread ? `, ${unread} unread notifications` : ''}`}>
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-100 font-bold text-brand-700 ring-2 ring-white dark:bg-[#FB923C]/20 dark:text-[#FB923C] dark:ring-[#111827]">{user.name[0]?.toUpperCase()}</span>
                  {unread > 0 && <span className="absolute right-0.5 top-1 h-2.5 w-2.5 rounded-full bg-red-600 ring-2 ring-white dark:ring-[#111827] sm:hidden" aria-hidden />}
                  <span className="hidden text-sm md:inline">{user.name.split(' ')[0]}</span>
                </button>
                {menu && (
                  <div role="menu" className="card absolute right-0 mt-2 w-52 py-1" onMouseLeave={() => setMenu(false)}>
                    {[
                      ['/dashboard', 'Dashboard', LayoutDashboard],
                      ['/dashboard#notifications', `Notifications${unread ? ` (${unread})` : ''}`, Bell],
                      ['/assistant', 'AI Assistant', Bot],
                      ['/meal-lens', 'Meal Lens', PieChart],
                      ['/profile', 'Profile & security', User],
                      ...(user.role === 'admin' ? [['/admin', 'Admin', Shield]] : []),
                    ].map(([to, label, Icon]) => (
                      <Link key={to} role="menuitem" to={to} onClick={() => setMenu(false)} className="flex items-center gap-2 px-4 py-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-800">
                        <Icon className="h-4 w-4" /> {label}
                      </Link>
                    ))}
                    <button role="menuitem" className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-red-600 hover:bg-red-50 dark:hover:bg-gray-800" onClick={async () => (await logout(), setMenu(false), nav('/'))}>
                      <LogOut className="h-4 w-4" /> Sign out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <Link to="/login" className="ms-tap flex h-11 w-11 shrink-0 items-center justify-center sm:hidden" aria-label="Sign in or create an account">
                  <span className={`flex h-9 w-9 items-center justify-center rounded-full ${isHome ? 'bg-white/55 text-[#19251E] ring-1 ring-white/70 dark:bg-white/10 dark:text-[#F5F1EA] dark:ring-white/10' : 'bg-[#FFF7ED] text-[#111827] ring-1 ring-[#E7DDD2] dark:bg-[#1F2937] dark:text-gray-50 dark:ring-gray-700'}`}>
                    <UserRound className="h-5 w-5" aria-hidden />
                  </span>
                </Link>
                <div className="hidden items-center gap-1 sm:flex">
                  <Link to="/login" className="btn-ghost min-h-[44px]">Sign in</Link>
                  <Link to="/register" className="btn-primary min-h-[44px]">Register</Link>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="main" className="flex-1 pb-[calc(4.75rem+env(safe-area-inset-bottom))] lg:pb-0">
        {/* Keyed on the path so each route change gets a short fade-in (opacity only) */}
        <div key={pathname} className="ms-page-in">
          <Outlet context={{ dataMode }} />
        </div>
      </main>

      <footer className={`border-t border-gray-200 bg-white py-10 text-sm dark:border-gray-800 dark:bg-[#111827] ${pathname === '/' ? '' : 'mt-12'}`}>
        <div className="container-page grid gap-8 md:grid-cols-4">
          <div className="space-y-2">
            <Logo />
            <p className="muted">Search Smart. Compare Better. Save More.</p>
            <p className="muted text-xs">MealScout is an independent comparison tool and is not affiliated with Swiggy, Zomato, EatClub, EatSure or Toing.</p>
          </div>
          <div>
            <p className="mb-2 font-semibold">Product</p>
            <ul className="muted space-y-1">
              <li><Link to="/deals">Nearby deals</Link></li>
              <li><Link to="/assistant">AI assistant</Link></li>
              <li><Link to="/cart">Bill scanner</Link></li>
              <li><Link to="/cart/items">Smart cart</Link></li>
              <li><Link to="/extension">Browser extension</Link></li>
              {installEvt && (
                <li>
                  <button type="button" onClick={install} className="hover:underline">Install the app</button>
                </li>
              )}
            </ul>
          </div>
          <div>
            <p className="mb-2 font-semibold">Company</p>
            <ul className="muted space-y-1">
              <li><Link to="/about">About & how it works</Link></li>
              <li><Link to="/faq">FAQ</Link></li>
              <li><Link to="/contact">Contact & feedback</Link></li>
            </ul>
          </div>
          <div>
            <p className="mb-2 font-semibold">Legal</p>
            <ul className="muted space-y-1">
              <li><Link to="/privacy">Privacy policy</Link></li>
              <li><Link to="/terms">Terms of use</Link></li>
              <li><Link to="/disclaimer">Accuracy & affiliation disclaimer</Link></li>
            </ul>
          </div>
        </div>
        <p className="muted container-page mt-8 text-xs">© {new Date().getFullYear()} MealScout · Computer Engineering (AI) major project</p>
      </footer>

      {/* Mobile bottom navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E7DDD2]/80 bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_-8px_rgba(17,24,39,0.12)] dark:border-gray-800 dark:bg-[#1F2937] lg:hidden" aria-label="Mobile">
        <div className="relative mx-auto grid max-w-xl grid-cols-5">
          {/* Sliding active indicator (transform only) */}
          <span
            className={`ms-nav-ind pointer-events-none absolute left-0 top-0 h-[3px] w-1/5 ${activeTab < 0 ? 'opacity-0' : ''}`}
            style={{ transform: `translateX(${Math.max(activeTab, 0) * 100}%)` }}
            aria-hidden
          >
            <span className="mx-auto block h-full w-8 rounded-b-full bg-brand dark:bg-[#FB923C]" />
          </span>
          {tabs.map(([to, label, Icon, match]) => {
            const active = match(pathname);
            return (
              <Link
                key={label}
                to={to}
                aria-current={active ? 'page' : undefined}
                className={`ms-tap relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 pb-1 pt-1.5 text-[11px] font-medium ${active ? 'text-brand-600 dark:text-[#FB923C]' : 'text-[#64748B] dark:text-gray-400'}`}
              >
                <span className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-300 ${active ? 'bg-[#FFF7ED] dark:bg-[#FB923C]/15' : ''}`}>
                  <Icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.3 : 1.9} aria-hidden />
                </span>
                {label}
                {label === 'Compare' && count > 0 && <span className="absolute right-[22%] top-1 rounded-full bg-brand px-1.5 text-[10px] font-bold leading-4 text-white">{count}</span>}
              </Link>
            );
          })}
        </div>
      </nav>
      <LocationPicker />
    </div>
  );
}
