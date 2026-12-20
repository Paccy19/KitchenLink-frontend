import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Package, ShoppingCart, Store } from 'lucide-react';
import { fetchMarketplaceProducts } from '../api/endpoints';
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
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const list = useInfiniteQuery({
    queryKey: ['marketplace-products', term],
    queryFn: ({ pageParam }) => fetchMarketplaceProducts({ q: term.length >= 2 ? term : undefined, page: pageParam, limit: PER_PAGE }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.meta && last.meta.page * last.meta.limit < last.meta.total ? last.meta.page + 1 : undefined),
    placeholderData: (previous) => previous,
  });
  const products = (list.data?.pages ?? []).flatMap((page) => page.products ?? []);
  const toProducts = () => document.getElementById('marketplace-products')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-16">
      <ServiceSwitcher active="marketplace" />

      <div className="mt-4 sm:mt-6">
        <ServiceHero
          label="Marketplace"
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
            className="mt-4 w-full max-w-lg"
          />
          <HeroActions>
            <button type="button" onClick={toProducts} className={heroButton.main}><Store className="w-4 h-4" /> See the products</button>
            <button type="button" onClick={() => setIsCartOpen(true)} className={heroButton.light}><ShoppingCart className="w-4 h-4" /> My cart{allItemCount ? ` (${allItemCount})` : ''}</button>
          </HeroActions>
        </ServiceHero>
      </div>

      <div id="marketplace-products" className="mt-8 scroll-mt-24">
        <p className="mb-3 font-extrabold text-lg text-[#2b1206]">{term.length >= 2 ? `Products matching "${term}"` : 'From shops and kitchen stores'}</p>
        {list.isPending ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3" aria-busy="true">
            {Array.from({ length: 10 }, (_, i) => <div key={i} className="h-64 rounded-2xl bg-stone-100 animate-pulse" />)}
          </div>
        ) : list.isError && !products.length ? (
          <ErrorState title="The marketplace could not load" message={list.error?.message} onRetry={list.refetch} isRetrying={list.isFetching} />
        ) : !products.length ? (
          <EmptyState
            title={term.length >= 2 ? 'Nothing matches your search' : 'No products yet'}
            message={term.length >= 2 ? 'Try another word.' : 'Shops and kitchens with a store show their products here. Check back soon.'}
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
