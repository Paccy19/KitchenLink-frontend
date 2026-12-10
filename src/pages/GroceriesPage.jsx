import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { MapPin, Package, Search, ShoppingBasket, Star } from 'lucide-react';
import { searchGroceryProducts } from '../api/endpoints';
import { formatRwf } from '../api/normalize';
import ServiceSwitcher from '../components/home/ServiceSwitcher';
import EmptyState, { ErrorState } from '../components/common/EmptyState';
import FadeImage from '../components/common/FadeImage';
import useAllVendors from '../hooks/useAllVendors';
import { vendorTypeLabel } from '../data/vendorTypes';

/**
 * GROCERIES: the grocery shops (GET /home/vendors?service=grocery), nearest
 * first when the location is known. A shop opens on its products
 * (/vendor/:id/store), which go in the grocery basket.
 */
export default function GroceriesPage() {
  const [search, setSearch] = useState('');
  const shops = useAllVendors({ service: 'grocery', perPage: 24 });
  // Products of every shop matching the search (GET /grocery/products), once typing pauses.
  const [term, setTerm] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const products = useQuery({
    queryKey: ['grocery-products', term],
    queryFn: () => searchGroceryProducts({ q: term, limit: 12 }),
    enabled: term.length >= 2,
    placeholderData: (previous) => previous,
  });
  const found = term.length >= 2 ? products.data?.products ?? [] : [];
  const all = shops.data?.vendors ?? [];
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return all;
    return all.filter((shop) => [shop.name, shop.type, shop.neighborhood, shop.address].some((v) => String(v || '').toLowerCase().includes(q)));
  }, [all, search]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-16">
      <ServiceSwitcher active="grocery" />

      <section className="mt-6 rounded-[2rem] bg-[#eef6ee] border border-[#d6e8d4] px-5 sm:px-10 py-6 sm:py-10">
        <h1 className="font-display text-3xl sm:text-5xl text-[#1c2b12]">Groceries near you</h1>
        <p className="mt-2 text-sm sm:text-base text-[#3b5327] max-w-xl">Fresh food and everyday groceries from shops around you. Order for delivery or pick it up.</p>
        <div className="relative mt-4 max-w-lg">
          <Search className="w-4 h-4 absolute left-3.5 top-3.5 text-stone-400" />
          <input
            className="w-full pl-10 pr-3 py-3 rounded-2xl border border-stone-200 bg-white text-sm"
            placeholder="Search products or shops: rice, milk, tomatoes…"
            aria-label="Search products or shops"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
      </section>

      {found.length > 0 && (
        <section className="mt-8">
          <p className="mb-3 text-sm font-bold text-stone-500">Products · cheapest per kg, litre or piece first</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {found.map((p) => <ProductCard key={p.id} product={p} />)}
          </div>
        </section>
      )}

      <div className="mt-8">
        {found.length > 0 && <p className="mb-3 text-sm font-bold text-stone-500">Shops</p>}
        {shops.isPending ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4" aria-busy="true">
            {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-56 rounded-3xl bg-stone-100 animate-pulse" />)}
          </div>
        ) : shops.isError && !all.length ? (
          <ErrorState title="Grocery shops could not load" message={shops.error?.message} onRetry={shops.refetch} isRetrying={shops.isFetching} />
        ) : !shown.length ? (
          found.length > 0 ? null : <EmptyState
            title={search ? 'Nothing matches your search' : 'No grocery shops yet'}
            message={search ? 'Try another name or area.' : 'Grocery shops are joining KitchenLink. Check back soon, or order food in the meantime.'}
          />
        ) : (
          <>
            <p className="mb-3 text-sm font-bold text-stone-500">{shown.length} {shown.length === 1 ? 'shop' : 'shops'}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {shown.map((shop) => <ShopCard key={shop.id} shop={shop} />)}
            </div>
            {shops.data?.hasMore && !search && (
              <div className="mt-6 text-center">
                <button type="button" onClick={() => shops.fetchNextPage()} disabled={shops.isFetchingNextPage} className="px-5 py-2.5 rounded-xl bg-[#2b1206] text-white font-bold text-sm disabled:opacity-60">
                  {shops.isFetchingNextPage ? 'Loading…' : 'More shops'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function ProductCard({ product: p }) {
  const perStep = p.unit !== 'piece' || p.unit_amount !== 1 ? ` / ${p.step_label}` : '';
  return (
    <Link to={`/vendor/${p.shop.id}/store?q=${encodeURIComponent(p.name)}`} className={`block rounded-2xl bg-white border border-stone-200/80 shadow-sm hover:shadow-md transition overflow-hidden ${p.in_stock ? '' : 'opacity-60'}`}>
      <div className="aspect-square bg-stone-100 relative">
        {p.image_url ? <img src={p.image_url} alt="" className="w-full h-full object-cover" loading="lazy" /> : <Package className="w-8 h-8 text-stone-300 absolute inset-0 m-auto" aria-hidden="true" />}
        {!p.in_stock && <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-white/90 text-[10px] font-black text-red-600">Sold out</span>}
      </div>
      <div className="p-2.5">
        <p className="font-extrabold text-xs text-gray-900 line-clamp-2">{p.name}</p>
        <p className="text-[11px] text-stone-500 truncate">{p.shop.name}{p.shop.is_open ? '' : ' · closed'}</p>
        <p className="font-black text-sm text-[#3b5327] mt-0.5">{formatRwf(p.price_rwf)}<span className="text-[10px] text-stone-500">{perStep}</span></p>
      </div>
    </Link>
  );
}

function ShopCard({ shop }) {
  return (
    <Link to={`/vendor/${shop.id}/store`} className="group block rounded-3xl bg-white border border-stone-200/80 shadow-sm hover:shadow-md transition overflow-hidden">
      <div className="h-32 bg-[#eef6ee] relative">
        <FadeImage
          src={shop.bannerUrl}
          alt=""
          className="w-full h-full object-cover"
          fallback={<ShoppingBasket className="w-10 h-10 text-[#3b5327]/40 absolute inset-0 m-auto" aria-hidden="true" />}
        />
        <span className={`absolute top-2 left-2 rounded-full px-2.5 py-0.5 text-[11px] font-black ${shop.isOpen === false ? 'bg-white/90 text-stone-600' : 'bg-[#1c2b12] text-white'}`}>
          {shop.isOpen === false ? 'Closed' : 'Open'}
        </span>
      </div>
      <div className="p-4">
        <p className="font-extrabold text-gray-900 group-hover:text-[#b5652b] transition">{shop.name}</p>
        <p className="text-xs text-stone-500">{vendorTypeLabel(shop.typeCode)}</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500">
          {shop.rating > 0 && <span className="inline-flex items-center gap-1"><Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />{Number(shop.rating).toFixed(1)}</span>}
          {(shop.neighborhood || shop.address) && <span className="inline-flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{shop.neighborhood || shop.address}</span>}
          {shop.distanceKm > 0 && <span>{shop.distanceKm.toFixed(1)} km</span>}
        </div>
      </div>
    </Link>
  );
}
