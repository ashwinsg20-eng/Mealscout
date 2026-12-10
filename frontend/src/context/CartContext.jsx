import { createContext, useContext, useEffect, useState } from 'react';

// Smart cart lives in the browser; comparison happens server-side. Nothing is ever ordered automatically.
const CartCtx = createContext(null);
const KEY = 'ms_cart';

export function CartProvider({ children }) {
  const [items, setItems] = useState(() => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY));
      // Drop anything that is not a well-formed cart line (old formats, hand-edited storage).
      return Array.isArray(v) ? v.filter((i) => i && typeof i === 'object' && Number.isFinite(i.quantity) && i.quantity > 0) : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(items));
    } catch {
      /* ignore */
    }
  }, [items]);

  const key = (i) => `${i.restaurantId}|${i.dishId}`;
  const add = (item) =>
    setItems((cur) => {
      const k = key(item);
      const ex = cur.find((c) => key(c) === k);
      if (ex) return cur.map((c) => (key(c) === k ? { ...c, quantity: Math.min(20, c.quantity + 1) } : c));
      return [...cur, { ...item, quantity: 1 }];
    });
  const setQty = (item, q) => setItems((cur) => (q <= 0 ? cur.filter((c) => key(c) !== key(item)) : cur.map((c) => (key(c) === key(item) ? { ...c, quantity: Math.min(20, q) } : c))));
  const remove = (item) => setItems((cur) => cur.filter((c) => key(c) !== key(item)));
  const clear = () => setItems([]);
  const count = items.reduce((s, i) => s + i.quantity, 0);
  return <CartCtx.Provider value={{ items, add, setQty, remove, clear, count }}>{children}</CartCtx.Provider>;
}
export const useCart = () => useContext(CartCtx);
