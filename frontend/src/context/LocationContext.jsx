import { createContext, useContext, useEffect, useState } from 'react';
import { api } from '../services/api.js';

// Location is stored only in this browser (localStorage) unless the user saves it to their account.
const LocationCtx = createContext(null);
const KEY = 'ms_location';
const RECENT = 'ms_recent_locations';
const read = (k, d) => {
  try {
    return JSON.parse(localStorage.getItem(k)) ?? d;
  } catch {
    return d;
  }
};

export function LocationProvider({ children }) {
  const [location, setLoc] = useState(() => read(KEY, null));
  const [recent, setRecent] = useState(() => read(RECENT, []));
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(location));
    } catch {
      /* storage unavailable */
    }
  }, [location]);

  const setLocation = (l) => {
    setLoc(l);
    if (l) {
      const next = [l, ...recent.filter((r) => r.label !== l.label)].slice(0, 5);
      setRecent(next);
      try {
        localStorage.setItem(RECENT, JSON.stringify(next));
      } catch {
        /* ignore */
      }
    }
  };

  /** Ask for GPS (with consent). Resolves to a location or throws a friendly error. */
  const useGps = () =>
    new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error('GPS is not available in this browser. Enter your locality instead.'));
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = +pos.coords.latitude.toFixed(5);
          const lng = +pos.coords.longitude.toFixed(5);
          let label = 'Current location';
          try {
            const { data } = await api.post('/location/reverse-geocode', { lat, lng });
            if (data.result) label = data.result.supported ? `Near ${data.result.locality}` : `Current location (nearest covered: ${data.result.locality}, ${data.result.distanceKm} km)`;
          } catch {
            /* label stays generic */
          }
          const l = { lat, lng, label, source: 'gps' };
          setLocation(l);
          resolve(l);
        },
        (err) => reject(new Error(err.code === 1 ? 'Location permission denied. Enter your locality or PIN instead.' : 'Could not get your location. Enter it manually.')),
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
      );
    });

  return <LocationCtx.Provider value={{ location, setLocation, recent, useGps, pickerOpen, setPickerOpen }}>{children}</LocationCtx.Provider>;
}

export const useLocationCtx = () => useContext(LocationCtx);
