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

let refreshing = null;
api.interceptors.response.use(
  (r) => r,
  async (error) => {
    const cfg = error.config || {};
    const status = error.response?.status;
    const url = cfg.url || '';
    if (status === 401 && !cfg._retried && !url.includes('/auth/')) {
      cfg._retried = true;
      refreshing ??= api.post('/auth/refresh').finally(() => (refreshing = null));
      try {
        await refreshing;
        return api(cfg);
      } catch {
        window.dispatchEvent(new Event('ms:logged-out'));
      }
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

/** Location object -> query params accepted by the API */
export const locParams = (loc) => (loc ? { ...(loc.lat != null ? { lat: loc.lat, lng: loc.lng } : loc.pin ? { pin: loc.pin } : { locality: loc.locality }), ...(loc.radiusKm ? { radiusKm: loc.radiusKm } : {}) } : {});
