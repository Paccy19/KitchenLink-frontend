import React, { useEffect, useRef, useState } from 'react';
import { Crosshair, MapPin, X } from 'lucide-react';
import { fetchPlaceAt, fetchPlaceDetails, fetchPlaceSuggestions } from '../../api/endpoints';
import { useLocation } from '../../context/LocationContext';

/**
 * A place to type (suggestions as you type) or take from your location.
 * value / onChange: { lat, lng, address } or null.
 */
export default function PlaceField({ label, value, onChange, placeholder = 'Search a place', allowMyLocation = false, icon: Icon = MapPin }) {
  const { coords, source } = useLocation();
  const [text, setText] = useState(value?.address || '');
  const [suggestions, setSuggestions] = useState([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const typed = useRef(false);

  useEffect(() => {
    if (!typed.current) setText(value?.address || '');
  }, [value]);

  useEffect(() => {
    const q = text.trim();
    if (!typed.current || q.length < 2) return undefined;
    const timer = setTimeout(() => {
      fetchPlaceSuggestions({ q, lat: coords?.lat, lng: coords?.lng })
        .then((data) => {
          setSuggestions(data?.suggestions || []);
          setOpen(true);
        })
        .catch(() => setSuggestions([]));
    }, 300);
    return () => clearTimeout(timer);
  }, [text, coords?.lat, coords?.lng]);

  const pick = async (s) => {
    setOpen(false);
    typed.current = false;
    const address = [s.name, s.secondary].filter(Boolean).join(', ');
    setText(address);
    if (Number.isFinite(s.lat) && Number.isFinite(s.lng)) return onChange({ lat: s.lat, lng: s.lng, address });
    setBusy(true);
    try {
      const { place } = await fetchPlaceDetails(s.id);
      if (place && Number.isFinite(place.lat)) onChange({ lat: place.lat, lng: place.lng, address });
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  const useMine = async () => {
    if (!coords) return;
    setBusy(true);
    let address = 'My location';
    try {
      const at = await fetchPlaceAt(coords);
      address = [at?.street, at?.area].filter(Boolean).join(', ') || address;
    } catch {
      /* the position is enough */
    }
    typed.current = false;
    setText(address);
    onChange({ lat: coords.lat, lng: coords.lng, address });
    setBusy(false);
  };

  return (
    <div className="relative">
      <label className="block text-xs font-bold text-stone-500 mb-1">{label}</label>
      <div className="flex items-center gap-2 rounded-2xl border border-stone-200 bg-white px-3 focus-within:ring-2 focus-within:ring-[#b5652b]/30">
        <Icon className="w-4 h-4 text-[#b5652b] flex-shrink-0" aria-hidden="true" />
        <input
          className="w-full py-3 text-sm bg-transparent outline-none"
          value={text}
          placeholder={placeholder}
          aria-label={label}
          onChange={(e) => {
            typed.current = true;
            setText(e.target.value);
            if (!e.target.value) onChange(null);
          }}
          onFocus={() => suggestions.length && setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
        />
        {busy && <span className="text-[11px] text-stone-400">…</span>}
        {value && (
          <button type="button" aria-label={`Clear ${label}`} onClick={() => { typed.current = false; setText(''); onChange(null); }} className="text-stone-400 hover:text-stone-700">
            <X className="w-4 h-4" />
          </button>
        )}
        {allowMyLocation && source !== 'default' && (
          <button type="button" title="Use my location" aria-label="Use my location" onClick={useMine} className="text-[#b5652b]">
            <Crosshair className="w-4 h-4" />
          </button>
        )}
      </div>
      {open && suggestions.length > 0 && (
        <ul className="absolute z-30 mt-1 w-full max-h-64 overflow-auto rounded-2xl border border-stone-200 bg-white shadow-lg">
          {suggestions.map((s) => (
            <li key={s.id}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(s)} className="w-full text-left px-3 py-2 hover:bg-stone-50">
                <span className="block text-sm font-bold text-gray-900">{s.name}</span>
                {s.secondary && <span className="block text-xs text-stone-500">{s.secondary}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
