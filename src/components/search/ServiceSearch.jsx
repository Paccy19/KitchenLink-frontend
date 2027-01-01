import React, { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import SearchResults from './SearchResults';

/**
 * A search limited to one service (GET /search?service=…): it finds only that
 * service's things and pages, in a panel under the box.
 */
export default function ServiceSearch({ service, label, placeholder, className = '', panelHeight = 'max-h-[60vh]' }) {
  const [value, setValue] = useState('');
  const [term, setTerm] = useState('');
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);
  useEffect(() => {
    const timer = setTimeout(() => setTerm(value.trim()), 250);
    return () => clearTimeout(timer);
  }, [value]);
  useEffect(() => {
    if (!open) return undefined;
    const away = (event) => { if (!boxRef.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);
  const id = `service-search-${service}`;
  return (
    <div ref={boxRef} className={`relative ${className}`} data-testid={id}>
      <form role="search" onSubmit={(e) => { e.preventDefault(); setTerm(value.trim()); setOpen(true); }}>
        <label htmlFor={id + '-input'} className="sr-only">{label}</label>
        <div className="relative">
          <Search className="w-4 h-4 text-stone-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
          <input
            id={id + '-input'}
            type="search"
            value={value}
            onChange={(e) => { setValue(e.target.value); setOpen(true); }}
            onFocus={() => setOpen(true)}
            onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}
            placeholder={placeholder}
            autoComplete="off"
            className="w-full pl-11 pr-10 py-3 rounded-2xl bg-white border border-[#ebd7c5] text-sm text-gray-900 placeholder:text-stone-400 focus:border-[#f28c18] focus:ring-4 focus:ring-[#f28c18]/15 outline-none transition"
          />
          {value && (
            <button type="button" aria-label="Clear" onClick={() => { setValue(''); setTerm(''); }} className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-lg text-stone-400 hover:text-stone-700"><X className="w-4 h-4" /></button>
          )}
        </div>
      </form>
      {open && term.length >= 2 && (
        <div className={`absolute z-30 left-0 right-0 mt-2 rounded-3xl bg-white border border-stone-200 shadow-xl p-2 ${panelHeight} overflow-y-auto`}>
          <SearchResults q={term} service={service} onPick={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}
