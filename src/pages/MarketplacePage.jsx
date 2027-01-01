import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Package, ShoppingCart, Store, SlidersHorizontal, X } from 'lucide-react';
import { fetchMarketCategories, fetchMarketplaceProducts } from '../api/endpoints';
import { formatRwf } from '../api/normalize';
import ServiceSwitcher from '../components/home/ServiceSwitcher';
import ServiceHero, { HeroActions, heroButton } from '../components/home/ServiceHero';
import SearchBar from '../components/home/SearchBar';
import EmptyState, { ErrorState } from '../components/common/EmptyState';
import QuickAdd from '../components/store/QuickAdd';
import { useCart } from '../context/CartContext';

const PER_PAGE = 24;
const priceText = (p) => (p.price_range && p.price_range.from !== p.price_range.to ? `${formatRwf(p.price_range.from)} – ${formatRwf(p.price_range.to)}` : formatRwf(p.price_rwf ?? p.price_range?.from));

/**
 * MARKETPLACE: the products kitchens sell in their stores (GET
 * /marketplace/products), all in one place. "Add to cart" puts one in the
 * cart right away (the same cart and checkout as that kitchen's dishes); the
 * card opens the kitchen's store for details and options.
 */
export default function MarketplacePage() {
  const navigate = useNavigate();
  const { setIsCartOpen, allItemCount } = useCart();
  // ?q= (from a search's "See all") starts with those words searched.
  const [search, setSearch] = useState(() => new URLSearchParams(window.location.search).get('q') || '');
  const [term, setTerm] = useState(() => new URLSearchParams(window.location.search).get('q')?.trim() || '');
  useEffect(() => {
    const timer = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);
  // Browsing by the global categories: ?category=slug, filter_<attribute>=a,b and ?sort= (the server filters).
  const [params, setParams] = useSearchParams();
  const categorySlug = params.get('category') || '';
  const sort = params.get('sort') || '';
  const filterParams = Object.fromEntries([...params.entries()].filter(([k]) => k.startsWith('filter_')));
  const browse = { ...(categorySlug ? { market_category: categorySlug } : {}), ...filterParams, ...(sort ? { sort } : {}) };
  const setParam = (changes) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) (v ? next.set(k, v) : next.delete(k));
    setParams(next, { replace: true });
  };
  const pickCategory = (slug) => {
    const next = new URLSearchParams();
    if (slug) next.set('category', slug);
    if (sort) next.set('sort', sort);
    setParams(next, { replace: true });
  };
  const tree = useQuery({ queryKey: ['market-categories'], queryFn: fetchMarketCategories, staleTime: 5 * 60 * 1000 });
  const roots = tree.data?.categories ?? [];
  const findPath = (nodes, slug, trail = []) => {
    for (const n of nodes) {
      if (n.slug === slug) return [...trail, n];
      const found = findPath(n.children || [], slug, [...trail, n]);
      if (found) return found;
    }
    return null;
  };
  const trail = categorySlug ? findPath(roots, categorySlug) || [] : [];
  const current = trail[trail.length - 1] || null;
  const list = useInfiniteQuery({
    queryKey: ['marketplace-products', term, browse],
    queryFn: ({ pageParam }) => fetchMarketplaceProducts({ q: term.length >= 2 ? term : undefined, page: pageParam, limit: PER_PAGE, ...browse }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta && last.meta.page * last.meta.limit < last.meta.total ? last.meta.page + 1 : undefined),
    placeholderData: (previous) => previous,
  });
  const products = (list.data?.pages ?? []).flatMap((page) => page.products ?? []);
  const filters = list.data?.pages?.[0]?.filters ?? [];
  const filtering = Object.keys(filterParams).length > 0;
  const toProducts = () => document.getElementById('marketplace-products')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-16">
      <ServiceSwitcher active="marketplace" />

      <div className="mt-4 sm:mt-6">
        <ServiceHero
          label="Marketplace"
          service="marketplace"
          tone="cream"
          question="Looking for something?"
          answer="Shop the marketplace"
          intro="Products from shops and kitchen stores: clothes, phones, beauty and home products, sauces, coffee, kitchen tools and more. Add to your cart and order."
        >
          <SearchBar
            variant="hero"
            inputId="marketplace-search"
            value={search}
            onChange={setSearch}
            onSubmit={(value) => { setSearch(value); toProducts(); }}
            placeholder="Coffee, honey, a cake…"
            className="w-full"
          liveService="marketplace"
          />
          <HeroActions>
            <button type="button" onClick={toProducts} className={heroButton.main}><Store className="w-4 h-4" /> See the products</button>
            <button type="button" onClick={() => setIsCartOpen(true)} className={heroButton.light}><ShoppingCart className="w-4 h-4" /> My cart{allItemCount ? ` (${allItemCount})` : ''}</button>
          </HeroActions>
        </ServiceHero>
      </div>

      <div id="marketplace-products" className="mt-8 scroll-mt-24">
        <CategoryBar roots={roots} trail={trail} current={current} onPick={pickCategory} />
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="font-extrabold text-lg text-[#2b1206] min-w-0">{term.length >= 2 ? `Products matching "${term}"` : current ? current.name : 'From shops and kitchen stores'}</p>
          <label className="flex items-center gap-2 text-xs font-bold text-stone-500">
            Sort
            <select value={sort} onChange={(e) => setParam({ sort: e.target.value })} className="px-2.5 py-1.5 rounded-xl border border-stone-200 bg-white text-sm text-gray-900">
              <option value="">Featured</option>
              <option value="popular">Most bought</option>
              <option value="rating">Best rated</option>
              <option value="newest">Newest</option>
            </select>
          </label>
        </div>
        {current && filters.length > 0 && <Filters filters={filters} values={filterParams} onChange={setParam} />}
        {list.isPending ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3" aria-busy="true">
            {Array.from({ length: 10 }, (_, i) => <div key={i} className="h-64 rounded-2xl bg-stone-100 animate-pulse" />)}
          </div>
        ) : list.isError && !products.length ? (
          <ErrorState title="The marketplace could not load" message={list.error?.message} onRetry={list.refetch} isRetrying={list.isFetching} />
        ) : !products.length ? (
          <EmptyState
            title={term.length >= 2 || filtering ? 'Nothing matches your search' : current ? `No products in ${current.name} yet` : 'No products yet'}
            message={term.length >= 2 || filtering ? 'Try another word or fewer filters.' : 'Shops and kitchens with a store show their products here. Check back soon.'}
          />
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {products.map((p) => <ProductCard key={p.id} product={p} onChoose={() => navigate(`/vendor/${p.kitchen.id}/store?q=${encodeURIComponent(p.name)}`)} />)}
            </div>
            {list.hasNextPage && (
              <div className="mt-6 text-center">
                <button type="button" onClick={() => list.fetchNextPage()} disabled={list.isFetchingNextPage} className="px-5 py-2.5 rounded-xl bg-[#2b1206] text-white font-bold text-sm disabled:opacity-60">
                  {list.isFetchingNextPage ? 'Loading…' : 'More products'}
                </button>
              </div>
            )}
          </>
        )}
        <p className="mt-8 text-center text-sm text-stone-600">
          Do you sell products?{' '}
          <Link to="/vendor-register?service=shop" className="font-bold text-[#542813] underline underline-offset-2">Open your shop on the Marketplace</Link>
        </p>
      </div>
    </div>
  );
}

/** The global categories: the top level, then the open category's subcategories. */
function CategoryBar({ roots, trail, current, onPick }) {
  if (!roots.length) return null;
  const chip = (active) => `flex-shrink-0 px-3.5 py-2 rounded-full text-sm font-bold border ${active ? 'bg-[#2b1206] text-white border-[#2b1206]' : 'bg-white text-stone-600 border-stone-200'}`;
  const children = current?.children?.length ? current.children : trail.length > 1 ? trail[trail.length - 2].children : [];
  return (
    <div className="mb-4 space-y-2">
      <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Categories">
        <button type="button" onClick={() => onPick('')} className={chip(!current)}>All</button>
        {roots.map((c) => (
          <button key={c.id} type="button" onClick={() => onPick(c.slug)} className={chip(trail[0]?.id === c.id)}>
            {c.name}{c.product_count ? <span className="ml-1 opacity-60">{c.product_count}</span> : null}
          </button>
        ))}
      </div>
      {trail.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 text-xs text-stone-500">
          {trail.map((c, i) => (
            <React.Fragment key={c.id}>
              {i > 0 && <span aria-hidden="true">›</span>}
              <button type="button" onClick={() => onPick(c.slug)} className={`font-bold ${i === trail.length - 1 ? 'text-[#2b1206]' : 'underline underline-offset-2'}`}>{c.name}</button>
            </React.Fragment>
          ))}
        </div>
      )}
      {children.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Subcategories">
          {children.map((c) => (
            <button key={c.id} type="button" onClick={() => onPick(c.slug)} className={`${chip(current?.id === c.id)} text-xs`}>
              {c.name}{c.product_count ? <span className="ml-1 opacity-60">{c.product_count}</span> : null}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** The open category's filters (from the server, with how many products have each value). */
function Filters({ filters, values, onChange }) {
  const [open, setOpen] = useState(false);
  const active = Object.keys(values).length;
  const toggle = (slug, value) => {
    const key = `filter_${slug}`;
    const picked = (values[key] || '').split(',').filter(Boolean);
    const next = picked.includes(value) ? picked.filter((v) => v !== value) : [...picked, value];
    onChange({ [key]: next.join(',') });
  };
  const lists = filters.filter((f) => ['select', 'multi_select', 'color', 'text'].includes(f.type) && (f.options || []).some((o) => o.count));
  const ranges = filters.filter((f) => ['number', 'decimal', 'measurement'].includes(f.type));
  const yesNo = filters.filter((f) => f.type === 'boolean');
  if (!lists.length && !ranges.length && !yesNo.length) return null;
  return (
    <div className="mb-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-stone-200 bg-white text-sm font-bold">
          <SlidersHorizontal className="w-4 h-4" /> Filters{active ? ` (${active})` : ''}
        </button>
        {active > 0 && (
          <button type="button" onClick={() => onChange(Object.fromEntries(Object.keys(values).map((k) => [k, ''])))} className="inline-flex items-center gap-1 text-xs font-bold text-[#6d391d]">
            <X className="w-3.5 h-3.5" /> Clear filters
          </button>
        )}
      </div>
      {open && (
        <div className="mt-2 rounded-2xl border border-stone-200 bg-white p-3 space-y-3">
          {lists.map((f) => {
            const picked = (values[`filter_${f.slug}`] || '').split(',').filter(Boolean);
            return (
              <div key={f.slug}>
                <p className="text-xs font-bold text-stone-500 mb-1.5">{f.name}</p>
                <div className="flex flex-wrap gap-1.5">
                  {f.options.filter((o) => o.count).map((o) => (
                    <button key={o.value} type="button" aria-pressed={picked.includes(o.value)} onClick={() => toggle(f.slug, o.value)} className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-bold ${picked.includes(o.value) ? 'bg-[#2b1206] text-white border-[#2b1206]' : 'bg-white border-stone-200'}`}>
                      {o.hex && <span className="w-3.5 h-3.5 rounded-full border border-stone-300" style={{ backgroundColor: o.hex }} aria-hidden="true" />}
                      {o.value} <span className="opacity-60">{o.count}</span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
          {ranges.map((f) => (
            <div key={f.slug}>
              <p className="text-xs font-bold text-stone-500 mb-1.5">{f.name}{f.units?.length ? ` (${f.units[0]})` : ''}</p>
              <div className="flex items-center gap-2">
                <input type="number" inputMode="decimal" aria-label={`${f.name} from`} placeholder="From" defaultValue={values[`filter_${f.slug}_min`] || ''} onBlur={(e) => onChange({ [`filter_${f.slug}_min`]: e.target.value })} className="w-24 px-2.5 py-1.5 rounded-lg border border-stone-200 text-sm" />
                <span className="text-stone-400">–</span>
                <input type="number" inputMode="decimal" aria-label={`${f.name} to`} placeholder="To" defaultValue={values[`filter_${f.slug}_max`] || ''} onBlur={(e) => onChange({ [`filter_${f.slug}_max`]: e.target.value })} className="w-24 px-2.5 py-1.5 rounded-lg border border-stone-200 text-sm" />
              </div>
            </div>
          ))}
          {yesNo.map((f) => (
            <label key={f.slug} className="flex items-center gap-2 text-sm font-bold">
              <input type="checkbox" checked={values[`filter_${f.slug}`] === 'true'} onChange={(e) => onChange({ [`filter_${f.slug}`]: e.target.checked ? 'true' : '' })} />
              {f.name}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

function ProductCard({ product: p, onChoose }) {
  const storeLink = `/vendor/${p.kitchen.id}/store?q=${encodeURIComponent(p.name)}`;
  return (
    <div className={`rounded-2xl bg-white border border-stone-200/80 shadow-sm hover:shadow-md transition overflow-hidden ${p.in_stock === false ? 'opacity-60' : ''}`}>
      <Link to={storeLink} className="block">
        <div className="aspect-square bg-stone-100 relative">
          {p.image_url ? <img src={p.image_url} alt="" className="w-full h-full object-cover" loading="lazy" /> : <Package className="w-8 h-8 text-stone-300 absolute inset-0 m-auto" aria-hidden="true" />}
          {p.in_stock === false && <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-white/90 text-[10px] font-black text-red-600">Sold out</span>}
          {p.on_promotion && <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-full bg-red-600 text-[10px] font-black text-white">Promotion</span>}
        </div>
        <div className="p-2.5">
          <p className="font-extrabold text-xs text-gray-900 line-clamp-2">{p.name}</p>
          <p className="text-[11px] text-stone-500 truncate">{p.kitchen.name}{p.kitchen.is_open ? '' : ' · closed'}</p>
          <p className="font-black text-sm text-[#6d391d] mt-0.5">{priceText(p)}</p>
        </div>
      </Link>
      <div className="px-2.5 pb-2.5">
        {/* A shop's products go in its basket like a grocery shop's; a kitchen store's in the food cart. */}
        <QuickAdd product={p} vendor={{ id: p.kitchen.id, name: p.kitchen.name, service: p.kitchen.service === 'grocery' ? 'grocery' : 'food' }} onChoose={onChoose} />
      </div>
    </div>
  );
}
