import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { api, ensureCsrf } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';

// Saved recipes: account favourites (type "recipe") when signed in, localStorage for guests.
// Guest saves are moved into the account on the first signed-in load.
const LS = 'ms_saved_recipes_v1';
const readLocal = () => {
  try {
    const v = JSON.parse(localStorage.getItem(LS) || '[]');
    return Array.isArray(v) ? v.filter((x) => x && typeof x.key === 'string') : [];
  } catch {
    return [];
  }
};
const writeLocal = (list) => {
  try {
    localStorage.setItem(LS, JSON.stringify(list.slice(0, 200)));
  } catch {
    /* storage full or blocked: keep in memory only */
  }
};

// One shared store so every card, the detail page and the Saved screen agree.
let state = { items: readLocal(), mode: 'guest', ready: true, error: null };
const subs = new Set();
const set = (patch) => {
  state = { ...state, ...patch };
  subs.forEach((f) => f());
};
const subscribe = (f) => (subs.add(f), () => subs.delete(f));
const snap = () => state;

let loadedFor = null;
async function loadAccount(userId) {
  if (loadedFor === userId) return;
  loadedFor = userId;
  set({ ready: false, mode: 'account' });
  try {
    const guest = readLocal();
    if (guest.length) {
      await ensureCsrf();
      await Promise.allSettled(guest.map((g) => api.post('/users/favorites', toBody(g))));
      writeLocal([]);
    }
    const r = await api.get('/users/favorites');
    const items = r.data.favorites.filter((f) => f.type === 'recipe').map(fromFav);
    set({ items, ready: true, error: null });
  } catch {
    loadedFor = null;
    set({ ready: true, error: 'Could not load saved recipes from your account.' });
  }
}
const toBody = (r) => ({ type: 'recipe', refId: r.key, label: r.name.slice(0, 120), meta: { art: r.art || '', videoUrl: (r.videoUrl || '').slice(0, 200), diet: r.diet || '' } });
const fromFav = (f) => ({ key: f.refId, name: f.label || f.refId, art: f.meta?.art || '', videoUrl: f.meta?.videoUrl || '', diet: f.meta?.diet || '', savedAt: f.createdAt, _id: f._id });

export function useSavedRecipes() {
  const { user } = useAuth() || {};
  const s = useSyncExternalStore(subscribe, snap, snap);
  useEffect(() => {
    if (user?._id || user?.id) loadAccount(user._id || user.id);
    else if (loadedFor) {
      loadedFor = null;
      set({ items: readLocal(), mode: 'guest', ready: true, error: null });
    }
  }, [user]);

  const isSaved = useCallback((key) => s.items.some((x) => x.key === key), [s.items]);
  const toggle = useCallback(
    async (recipe) => {
      const was = state.items.find((x) => x.key === recipe.key);
      const entry = { key: recipe.key, name: recipe.name, art: recipe.art, diet: recipe.diet, videoUrl: recipe.video?.url || recipe.videoUrl || '', savedAt: new Date().toISOString() };
      // Optimistic update, rolled back on failure.
      const prev = state.items;
      set({ items: was ? prev.filter((x) => x.key !== recipe.key) : [entry, ...prev], error: null });
      if (state.mode === 'guest') return writeLocal(state.items);
      try {
        await ensureCsrf();
        if (was) {
          if (was._id) await api.delete(`/users/favorites/${was._id}`);
        } else {
          const r = await api.post('/users/favorites', toBody(entry));
          set({ items: state.items.map((x) => (x.key === entry.key ? fromFav(r.data.favorite) : x)) });
        }
      } catch {
        set({ items: prev, error: 'Could not update your saved recipes. Please try again.' });
      }
    },
    [],
  );
  return { items: s.items, ready: s.ready, mode: s.mode, error: s.error, isSaved, toggle };
}
