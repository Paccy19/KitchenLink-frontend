import React, { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import ModalPortal from '../common/ModalPortal';
import SearchResults from './SearchResults';

/**
 * The header's search: everything on KitchenLink (food, groceries, the
 * Marketplace, taxi rides, Nearby services and the site's pages) in one box.
 */
export default function SiteSearchDialog({ onClose }) {
  const [value, setValue] = useState('');
  const [term, setTerm] = useState('');
  const inputRef = useRef(null);
  useEffect(() => {
    const timer = setTimeout(() => setTerm(value.trim()), 250);
    return () => clearTimeout(timer);
  }, [value]);
  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[70] bg-black/40 backdrop-blur-[2px] flex items-start justify-center p-3 sm:p-6 sm:pt-20" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        <div role="dialog" aria-modal="true" aria-label="Search KitchenLink" data-testid="site-search" className="w-full max-w-2xl rounded-3xl bg-white shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-10rem)]">
          <form role="search" onSubmit={(e) => { e.preventDefault(); setTerm(value.trim()); }} className="flex items-center gap-2 px-4 py-3 border-b border-stone-100">
            <Search className="w-5 h-5 text-[#b5652b] flex-shrink-0" aria-hidden="true" />
            <label htmlFor="site-search-input" className="sr-only">Search KitchenLink</label>
            <input
              id="site-search-input"
              ref={inputRef}
              type="search"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="Search food, groceries, shops, rides, services…"
              autoComplete="off"
              className="flex-1 min-w-0 bg-transparent py-1.5 text-base text-gray-900 placeholder:text-stone-400 outline-none"
            />
            <button type="button" onClick={onClose} aria-label="Close" className="p-2 rounded-xl text-stone-500 hover:bg-stone-100"><X className="w-5 h-5" /></button>
          </form>
          <div className="overflow-y-auto p-2 sm:p-3">
            {term.length >= 2
              ? <SearchResults q={term} onPick={onClose} />
              : <p className="px-3 py-6 text-sm text-stone-500 text-center">Search everything on KitchenLink: dishes, kitchens, groceries, Marketplace products, rides, services and pages.</p>}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
