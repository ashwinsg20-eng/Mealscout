import axios from 'axios';

// Cookies carry auth (HTTP-only). For cookie-authenticated writes we echo the CSRF cookie in a header.
export const api = axios.create({ baseURL: (import.meta.env.VITE_API_URL || '') + '/api', withCredentials: true, timeout: 20000 });

const readCookie = (name) => document.cookie.split('; ').find((c) => c.startsWith(name + '='))?.split('=')[1];

api.interceptors.request.use((config) => {
  if (!['get', 'head', 'options'].includes((config.method || 'get').toLowerCase())) {
    const t = readCookie('ms_csrf');
    if (t) config.headers['X-CSRF-Token'] = decodeURIComponent(t);
  }
  return config;
});

// Sign-in requests answer 401 for a wrong password; only the others can be repaired by renewing the session.
const NO_REFRESH = /\/auth\/(login|register|google|2fa\/login|refresh|logout|csrf|config|verify-email|resend-verification|forgot-password|reset-password)/;
// Remembers "nobody is signed in here", so guests do not ask for a renewal on every page.
const GUEST = 'ms_guest';
export const markGuest = (on) => {
  try {
    on ? localStorage.setItem(GUEST, '1') : localStorage.removeItem(GUEST);
  } catch {
    /* ignore */
  }
};
const isGuest = () => {
  try {
    return localStorage.getItem(GUEST) === '1';
  } catch {
    return false;
  }
};

/** The access cookie lasts 15 minutes; this renews it from the long-lived one. One tab at a time: each renewal replaces
 *  the long-lived cookie. The CSRF cookie ends with the browser, so it may have to be fetched again first. */
const renew = async () => {
  await ensureCsrf();
  return api.post('/auth/refresh');
};
const renewSession = () => (navigator.locks ? navigator.locks.request('ms-refresh', renew) : renew());

let refreshing = null;
api.interceptors.response.use(
  (r) => r,
  async (error) => {
    const cfg = error.config || {};
    const status = error.response?.status;
    const url = cfg.url || '';
    if (status === 401 && !cfg._retried && !NO_REFRESH.test(url) && !isGuest()) {
      cfg._retried = true;
      refreshing ??= renewSession().finally(() => (refreshing = null));
      let renewed = false;
      try {
        await refreshing;
        renewed = true;
      } catch (e) {
        // only a clear "no" ends the session; a lost connection does not
        if (e.response?.status === 401) window.dispatchEvent(new Event('ms:logged-out'));
      }
      if (renewed) return api(cfg);
    }
    // Any request that finds the API unreachable starts the layout's recovery loop (banner + 5 s re-checks,
    // then "ms:server-up" so widgets such as the Smart Budget Finder reload by themselves).
    // The health check itself is excluded (it runs that loop), and so are cancelled requests.
    if (!axios.isCancel(error) && !url.includes('/health') && isServerDown(error)) window.dispatchEvent(new Event('ms:server-down'));
    return Promise.reject(error);
  },
);

export async function ensureCsrf() {
  if (!readCookie('ms_csrf')) await api.get('/auth/csrf');
}

/** True when the API process itself is unreachable: no HTTP response, or the dev proxy's typed 503. */
export const isServerDown = (e) => !e?.response || e.response.data?.error?.code === 'API_UNREACHABLE';

export const errMsg = (e, fallback = 'Something went wrong') => {
  if (e?.response?.data?.error?.code === 'API_UNREACHABLE') return 'Cannot reach the MealScout server';
  const d = e?.response?.data?.error;
  if (d?.details?.length) return `${d.message}: ${d.details.map((x) => x.message).join(', ')}`;
  return d?.message || (e?.code === 'ECONNABORTED' ? 'The server took too long to respond' : e?.message === 'Network Error' ? 'Cannot reach the MealScout server' : fallback);
};

/** Machine-readable error code sent by the API, e.g. EMAIL_NOT_VERIFIED. */
export const errCode = (e) => e?.response?.data?.error?.code;

/** Location object -> query params accepted by the API */
export const locParams = (loc) => (loc ? { ...(loc.lat != null ? { lat: loc.lat, lng: loc.lng } : loc.pin ? { pin: loc.pin } : { locality: loc.locality }), ...(loc.radiusKm ? { radiusKm: loc.radiusKm } : {}) } : {});
