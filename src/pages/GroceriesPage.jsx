import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Apple, MapPin, Package, ShoppingBasket, Star, Store } from 'lucide-react';
import { searchGroceryProducts } from '../api/endpoints';
import { formatRwf } from '../api/normalize';
import ServiceSwitcher from '../components/home/ServiceSwitcher';
import ServiceHero, { HeroActions, heroButton } from '../components/home/ServiceHero';
import SearchBar from '../components/home/SearchBar';
import { useCart } from '../context/CartContext';
import EmptyState, { ErrorState } from '../components/common/EmptyState';
import FadeImage from '../components/common/FadeImage';
import useAllVendors from '../hooks/useAllVendors';
import { vendorTypeLabel } from '../data/vendorTypes';
import QuickAdd from '../components/store/QuickAdd';

/**
 * GROCERIES: the grocery shops (GET /home/vendors?service=grocery), nearest
 * first when the location is known. A shop opens on its products
 * (/vendor/:id/store), which go in the grocery basket.
 */
export default function GroceriesPage() {
  // ?q= (from a search's "See all") starts with those words searched.
  const [search, setSearch] = useState(() => new URLSearchParams(window.location.search).get('q') || '');
  const shops = useAllVendors({ service: 'grocery', perPage: 24 });
  const { switchBasket, setIsCartOpen, basketCounts } = useCart();
  const groceryCount = basketCounts?.grocery || 0;
  const openBasket = async () => {
    if (await switchBasket('grocery')) setIsCartOpen(true);
  };
  const toShops = () => document.getElementById('grocery-shops')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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

      <div className="mt-4 sm:mt-6">
        <ServiceHero
          label="Groceries"
          service="grocery"
          tone="green"
          question="Need groceries?"
          answer="Groceries near you"
          intro="Fresh food and everyday groceries from shops around you. Delivered to your door, or pick them up yourself."
          photo="/images/home/hero-groceries.jpg"
          photoSmall="/images/home/hero-groceries-sm.jpg"
          photoAlt="A smiling seller at a fresh market holding a basket of tomatoes, avocados and bananas"
          photoPosition="object-[50%_30%]"
          round="/images/home/food/salad.jpg"
          badge={{ icon: Apple, title: 'Fresh every day', text: 'From shops near you' }}
        >
          <SearchBar
            variant="hero"
            inputId="groceries-search"
            value={search}
            onChange={setSearch}
            onSubmit={setSearch}
            placeholder="Rice, milk, tomatoes… or a shop"
            className="mt-4 w-full max-w-lg"
          />
          <HeroActions>
            <button type="button" onClick={toShops} className={heroButton.main}><MapPin className="w-4 h-4" /> Shops near you</button>
            <button type="button" onClick={openBasket} className={heroButton.light}>
              <ShoppingBasket className="w-4 h-4" /> My grocery basket{groceryCount ? ` (${groceryCount})` : ''}
            </button>
            <Link to="/vendor-register?service=grocery" className={`${heroButton.light} max-sm:hidden`}><Store className="w-4 h-4" /> Sell your groceries</Link>
          </HeroActions>
        </ServiceHero>
      </div>

      {found.length > 0 && (
        <section className="mt-8">
          <p className="mb-3 text-sm font-bold text-stone-500">Products · cheapest per kg, litre or piece first</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {found.map((p) => <ProductCard key={p.id} product={p} />)}
          </div>
        </section>
      )}

      <div id="grocery-shops" className="mt-8 scroll-mt-24">
        <p className="mb-3 font-extrabold text-lg text-[#1c2b12]">Grocery shops near you</p>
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
  const navigate = useNavigate();
  const perStep = p.unit !== 'piece' || p.unit_amount !== 1 ? ` / ${p.step_label}` : '';
  const storeLink = `/vendor/${p.shop.id}/store?q=${encodeURIComponent(p.name)}`;
  return (
    <div className={`rounded-2xl bg-white border border-stone-200/80 shadow-sm hover:shadow-md transition overflow-hidden ${p.in_stock ? '' : 'opacity-60'}`}>
      <Link to={storeLink} className="block">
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
      {/* Straight into the basket (it opens): no extra page. */}
      <div className="px-2.5 pb-2.5">
        <QuickAdd product={p} vendor={{ id: p.shop.id, name: p.shop.name, service: 'grocery' }} onChoose={() => navigate(storeLink)} />
      </div>
    </div>
  );
}

function ShopCard({ shop }) {
  return (
    <Link to={`/vendor/${shop.id}/store`} className="group block rounded-3xl bg-white border border-stone-200/80 shadow-sm hover:shadow-md transition overflow-hidden">
      <div className="h-32 bg-[#eef6ee] relative">
        {/* Like kitchens: the shop's cover, or its profile picture. */}
        <FadeImage
          src={shop.bannerUrl || shop.avatarUrl}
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
