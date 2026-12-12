import { useEffect, useRef, useState } from 'react';
import { Crosshair, MapPin, Clock, Bookmark, Building2, ChevronLeft } from 'lucide-react';
import { api, errMsg } from '../services/api.js';
import { useLocationCtx } from '../context/LocationContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { Modal, Notice } from './ui.jsx';

const RADII = [3, 5, 7, 10, 15];
const QUALITY_NOTE = { estimated: 'PIN-level estimate', 'city-centre': 'city centre' };

export default function LocationPicker() {
  const { pickerOpen, setPickerOpen, setLocation, location, recent, useGps } = useLocationCtx();
  const { user } = useAuth();
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [saved, setSaved] = useState([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [radius, setRadius] = useState(location?.radiusKm || 7);
  const [states, setStates] = useState([]);
  const [stateId, setStateId] = useState('');
  const [cities, setCities] = useState([]);
  const [covered, setCovered] = useState([]);
  const seq = useRef(0);

  useEffect(() => {
    if (!pickerOpen) return;
    setRadius(location?.radiusKm || 7);
    if (user) api.get('/users/locations').then((r) => setSaved(r.data.locations)).catch(() => {});
    if (!states.length) api.get('/location/states').then((r) => setStates(r.data.states)).catch(() => {});
    if (!covered.length) api.get('/location/cities', { params: { coveredOnly: 'true', limit: 16 } }).then((r) => setCovered(r.data.cities)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickerOpen, user]);

  useEffect(() => {
    if (!stateId) return setCities([]);
    api.get('/location/cities', { params: { stateId, limit: 120 } }).then((r) => setCities(r.data.cities)).catch(() => setCities([]));
  }, [stateId]);

  // live suggestions while typing (locality, city or PIN); stale responses are ignored
  useEffect(() => {
    const term = q.trim();
    setErr('');
    if (term.length < 2 || (/^\d+$/.test(term) && term.length < 6)) return setResults([]);
    const id = ++seq.current;
    const t = setTimeout(async () => {
      try {
        const { data } = await api.get('/location/search', { params: { q: term } });
        if (id !== seq.current) return;
        setResults(data.results);
        if (!data.results.length) setErr('No matching locality, city or PIN code found. Check the spelling or try the city name.');
      } catch (e) {
        if (id === seq.current) setErr(errMsg(e));
      }
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const pick = (l) => {
    setLocation({ ...l, radiusKm: radius });
    setPickerOpen(false);
    setErr('');
  };
  const gps = async () => {
    setErr('');
    setBusy(true);
    try {
      const l = await useGps();
      setLocation({ ...l, radiusKm: radius });
      setPickerOpen(false);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  const asLoc = (r) => ({ locality: r.locality, label: r.kind === 'city' ? r.city : `${r.locality}, ${r.city}`, lat: r.lat, lng: r.lng, state: r.state, pin: r.pinCode || undefined, source: 'manual' });
  const cityLoc = (c) => ({ locality: c.name, label: `${c.name}, ${c.state}`, lat: c.lat, lng: c.lng, state: c.state, source: 'city' });

  return (
    <Modal open={pickerOpen} onClose={() => setPickerOpen(false)} title="Set delivery location">
      <div className="space-y-4">
        <button className="btn-outline w-full" onClick={gps} disabled={busy}>
          <Crosshair className="h-4 w-4" /> Use my current location (GPS)
        </button>
        <p className="muted text-xs">GPS is used only when you click this button and is never tracked in the background.</p>
        <form onSubmit={(e) => e.preventDefault()} role="search">
          <label htmlFor="loc-q" className="sr-only">Locality, city or PIN code</label>
          <input id="loc-q" className="input" placeholder="Locality, city or 6-digit PIN (e.g. Koramangala or 400706)" value={q} onChange={(e) => setQ(e.target.value)} maxLength={100} autoComplete="off" />
        </form>
        {err && <Notice tone="warn">{err}</Notice>}
        {results.length > 0 && (
          <ul className="max-h-64 divide-y overflow-y-auto rounded-xl border dark:divide-gray-800 dark:border-gray-800" aria-label="Matching places">
            {results.map((r) => (
              <li key={`${r.kind}-${r.locality}-${r.city}-${r.pinCode}`}>
                <button className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-brand-50 dark:hover:bg-gray-800" onClick={() => pick(asLoc(r))}>
                  {r.kind === 'city' ? <Building2 className="h-4 w-4 shrink-0 text-brand" /> : <MapPin className="h-4 w-4 shrink-0 text-brand" />}
                  <span className="min-w-0">
                    <span className="block truncate">{r.kind === 'city' ? r.city : `${r.locality}, ${r.city}`}</span>
                    <span className="muted block truncate text-xs">{[r.district !== r.city ? r.district : null, r.state, QUALITY_NOTE[r.coordinateQuality]].filter(Boolean).join(' · ')}</span>
                  </span>
                  {r.pinCode && <span className="muted ml-auto text-xs">{r.pinCode}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div>
          <p className="label">Delivery radius</p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Delivery radius">
            {RADII.map((r) => (
              <button key={r} role="radio" aria-checked={radius === r} className={`chip ${radius === r ? 'border-brand bg-brand-50 text-brand-700' : 'border-gray-300'}`} onClick={() => { setRadius(r); if (location) setLocation({ ...location, radiusKm: r }); }}>
                {r} km
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="label">Browse by state and city</p>
          {!stateId ? (
            <select className="input" value="" onChange={(e) => setStateId(e.target.value)} aria-label="State or union territory">
              <option value="">Choose a state / union territory…</option>
              {states.map((s) => (
                <option key={s.stateId} value={s.stateId}>
                  {s.name}{s.kind === 'ut' ? ' (UT)' : ''}{s.restaurants ? ` · ${s.restaurants} demo outlets` : ' · no demo outlets yet'}
                </option>
              ))}
            </select>
          ) : (
            <div className="space-y-2">
              <button className="btn-ghost px-2 py-1 text-sm" onClick={() => setStateId('')}><ChevronLeft className="h-4 w-4" /> {states.find((s) => s.stateId === stateId)?.name}</button>
              <ul className="max-h-56 divide-y overflow-y-auto rounded-xl border dark:divide-gray-800 dark:border-gray-800">
                {cities.map((c) => (
                  <li key={c.cityId}>
                    <button className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-brand-50 dark:hover:bg-gray-800" onClick={() => pick(cityLoc(c))}>
                      <Building2 className="h-4 w-4 shrink-0 text-brand" /> <span className="truncate">{c.name}</span>
                      <span className={`ml-auto shrink-0 text-xs ${c.restaurants ? 'text-save' : 'muted'}`}>{c.restaurants ? `${c.restaurants} outlets` : 'no coverage yet'}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        {saved.length > 0 && (
          <div>
            <p className="label">Saved</p>
            <div className="flex flex-wrap gap-2">
              {saved.map((s) => (
                <button key={s._id} className="chip border-gray-300 hover:border-brand" onClick={() => pick({ lat: s.location.coordinates[1], lng: s.location.coordinates[0], label: s.label + (s.locality ? ` · ${s.locality}` : ''), source: 'saved' })}>
                  <Bookmark className="h-3 w-3" /> {s.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {recent.length > 0 && (
          <div>
            <p className="label">Recent</p>
            <div className="flex flex-wrap gap-2">
              {recent.map((r) => (
                <button key={r.label} className="chip border-gray-300 hover:border-brand" onClick={() => pick(r)}>
                  <Clock className="h-3 w-3" /> {r.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {covered.length > 0 && (
          <div>
            <p className="label">Cities with demo coverage</p>
            <div className="flex flex-wrap gap-2">
              {covered.map((c) => (
                <button key={c.cityId} className="chip border-gray-300 hover:border-brand hover:text-brand-700" onClick={() => pick(cityLoc(c))}>
                  {c.name}
                </button>
              ))}
            </div>
            <p className="muted mt-2 text-xs">Places & PIN codes: GeoNames (CC BY 4.0). Outlets, prices and offers are simulated demo data.</p>
          </div>
        )}
      </div>
    </Modal>
  );
}
