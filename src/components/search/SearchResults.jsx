import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CarFront, Compass, Loader2, Package, Route, Sparkles, Store, UtensilsCrossed } from 'lucide-react';
import { searchSite } from '../../api/endpoints';
import { useLocation } from '../../context/LocationContext';
import { useAuth } from '../../context/AuthContext';
import { matchPages } from './sitePages';

const ICONS = { kitchen: Store, shop: Store, dish: UtensilsCrossed, product: Package, ride: Route, service: Sparkles, car: CarFront, page: Compass };
// "See all" opens the service's own page with the words already searched.
const SEE_ALL = {
  food: (q) => `/?service=food&q=${encodeURIComponent(q)}`,
  grocery: (q) => `/groceries?q=${encodeURIComponent(q)}`,
  marketplace: (q) => `/marketplace?q=${encodeURIComponent(q)}`,
  taxi: (q) => `/taxi?service=ride&q=${encodeURIComponent(q)}`,
};
const rwf = (n) => `RWF ${Number(n).toLocaleString('en-US')}`;

function Row({ item, onPick }) {
  const Icon = ICONS[item.kind] || Compass;
  const price = item.price_label || (item.price_rwf != null ? rwf(item.price_rwf) : '');
  return (
    <Link
      to={item.link}
      onClick={onPick}
      data-testid="search-result"
      className="flex items-center gap-3 px-3 py-2.5 rounded-2xl hover:bg-[#faf3ec] focus:bg-[#faf3ec] outline-none transition"
    >
      {item.image_url ? (
        <img src={item.image_url} alt="" loading="lazy" className="w-11 h-11 rounded-xl object-cover bg-stone-100 flex-shrink-0" />
      ) : (
        <span className="w-11 h-11 rounded-xl bg-[#fbeee0] flex items-center justify-center flex-shrink-0">
          <Icon className="w-5 h-5 text-[#b5652b]" aria-hidden="true" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block font-bold text-sm text-gray-900 truncate" data-no-translate={item.kind === 'page' ? undefined : true}>{item.title}</span>
        {item.subtitle && <span className="block text-xs text-stone-500 truncate">{item.subtitle}</span>}
      </span>
      {price && <span className="text-xs font-extrabold text-[#542813] whitespace-nowrap">{price}</span>}
    </Link>
  );
}

/**
 * Search results for `q`, grouped by service (GET /search), then the site's
 * pages that match. service: 'all' (the header) or one service.
 */
export default function SearchResults({ q, service = 'all', onPick }) {
  const { coords } = useLocation();
  const { isAuthenticated } = useAuth();
  const term = String(q || '').trim();
  const enabled = term.length >= 2;
  const found = useQuery({
    queryKey: ['site-search', service, term, isAuthenticated],
    queryFn: () => searchSite({ q: term, ...(service === 'all' ? {} : { service }), ...(coords ? { lat: coords.lat, lng: coords.lng } : {}) }),
    enabled,
    staleTime: 30 * 1000,
  });
  if (!enabled) {
    return <p className="px-3 py-6 text-sm text-stone-500 text-center">Type at least 2 letters.</p>;
  }
  const groups = found.data?.groups ?? [];
  const pages = matchPages(term, service).map((p) => ({ kind: 'page', id: p.link, title: p.title, subtitle: p.subtitle, link: p.link }));
  const nothing = !found.isPending && !groups.length && !pages.length;
  return (
    <div className="space-y-3" data-testid="search-results">
      {found.isPending && (
        <p className="flex items-center justify-center gap-2 px-3 py-4 text-sm text-stone-500"><Loader2 className="w-4 h-4 animate-spin" /> Searching…</p>
      )}
      {found.isError && <p className="px-3 py-2 text-sm text-red-600">{found.error?.message || 'The search is not available right now.'}</p>}
      {groups.map((group) => (
        <section key={group.key} aria-label={group.label}>
          <div className="flex items-center justify-between px-3 pb-1">
            <h3 className="text-[11px] font-black uppercase tracking-wider text-[#b5652b]">{group.label}</h3>
            {SEE_ALL[group.key] && (
              <Link to={SEE_ALL[group.key](term)} onClick={onPick} className="inline-flex items-center gap-1 text-xs font-bold text-[#542813] hover:underline">
                {service === 'all' ? `See all in ${group.label}` : 'See all'} <ArrowRight className="w-3 h-3" />
              </Link>
            )}
          </div>
          {group.items.map((item) => <Row key={`${item.kind}-${item.id}`} item={item} onPick={onPick} />)}
        </section>
      ))}
      {pages.length > 0 && (
        <section aria-label="Pages">
          <h3 className="px-3 pb-1 text-[11px] font-black uppercase tracking-wider text-[#b5652b]">Pages</h3>
          {pages.map((item) => <Row key={item.id} item={item} onPick={onPick} />)}
        </section>
      )}
      {nothing && <p className="px-3 py-6 text-sm text-stone-500 text-center">Nothing found for “{term}”.</p>}
      {!isAuthenticated && (service === 'all' || service === 'services') && (
        <p className="px-3 pt-1 text-xs text-stone-400 text-center">
          <Link to="/login" onClick={onPick} className="font-bold text-[#542813] hover:underline">Sign in</Link> to search Nearby services and cars for rent too.
        </p>
      )}
    </div>
  );
}
