import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Search, ShoppingCart, Package, Minus, Plus, Star, X } from 'lucide-react';
import { customerModulesApi } from '../api/moduleApi';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import ModalPortal from '../components/common/ModalPortal';
import EmptyState, { ErrorState } from '../components/common/EmptyState';
import { formatRwf } from '../api/normalize';
import QuickAdd from '../components/store/QuickAdd';
import { CatalogOptions, Specifications, CustomizationFields } from '../components/store/CatalogOptions';
import { setPageService } from '../lib/currentService';

const priceText = (p) => (p.price_range.from === p.price_range.to ? formatRwf(p.price_range.from) : `${formatRwf(p.price_range.from)} – ${formatRwf(p.price_range.to)}`);
/** "/ 0.5 kg" after a price, for anything not sold by the single piece. */
const perStep = (p) => (p.unit && p.unit !== 'piece' || (p.unit_amount || 1) !== 1 ? ` / ${p.step_label}` : '');
/** The amount a number of steps buys: wording only, the server prices it. */
const amountText = (p, quantity) => {
  const amount = Math.round(quantity * (p.unit_amount || 1) * 1000) / 1000;
  if (['kg', 'g', 'litre', 'ml'].includes(p.unit)) return `${amount} ${p.unit}`;
  return `${quantity}×`;
};

/**
 * A kitchen's product store: browse, search, pick options and add to the
 * cart: the same cart as the kitchen's dishes, checked out together.
 */
export default function StorefrontPage() {
  const { vendorId } = useParams();
  // ?q= when arriving from a product search on the groceries page.
  const [search, setSearch] = useState(() => new URLSearchParams(window.location.search).get('q') || '');
  const [category, setCategory] = useState('');
  const [open, setOpen] = useState(null);
  const { cartItems, activeVendor, setIsCartOpen } = useCart();
  const { data, error, isLoading, refetch } = useQuery({
    queryKey: ['storefront', vendorId, search, category],
    queryFn: () => customerModulesApi.storefront(vendorId, { search: search || undefined, category_id: category || undefined }),
    placeholderData: (previous) => previous,
  });
  // The footer follows the service: a grocery shop's store shows the grocery links.
  useEffect(() => {
    setPageService(data?.vendor?.service || null);
    return () => setPageService(null);
  }, [data?.vendor?.service]);
  const inCart = activeVendor?.id === vendorId ? cartItems.reduce((n, l) => n + l.quantity, 0) : 0;
  const featured = useMemo(() => (data?.products || []).filter((p) => p.is_featured), [data]);

  if (error) return <div className="max-w-6xl mx-auto px-4 py-10"><ErrorState message={error.message} onRetry={refetch} /></div>;
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      {/* A grocery shop's page is its store: back goes to all grocery shops. */}
      {data?.vendor?.service === 'grocery'
        ? <Link to="/groceries" className="inline-flex items-center gap-1.5 text-sm font-bold text-[#6d391d] mb-4"><ArrowLeft className="w-4 h-4" /> All grocery shops</Link>
        : <Link to={`/vendor/${vendorId}`} className="inline-flex items-center gap-1.5 text-sm font-bold text-[#6d391d] mb-4"><ArrowLeft className="w-4 h-4" /> Back to the kitchen</Link>}
      {/* A shop's page opens with its picture, like a kitchen's page. */}
      {data?.vendor?.service === 'grocery' && (data.vendor.banner_image_url || data.vendor.avatar_url) && (
        <div className="relative h-40 sm:h-56 rounded-3xl overflow-hidden bg-[#eef6ee] mb-5">
          <img src={data.vendor.banner_image_url || data.vendor.avatar_url} alt="" className="w-full h-full object-cover" />
          <span className={`absolute top-3 left-3 rounded-full px-2.5 py-0.5 text-[11px] font-black ${data.vendor.is_open === false ? 'bg-white/90 text-stone-600' : 'bg-[#1c2b12] text-white'}`}>
            {data.vendor.is_open === false ? 'Closed' : 'Open'}
          </span>
        </div>
      )}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-5">
        <div>
          <p className="text-xs font-bold text-stone-500 uppercase tracking-wide">{data?.vendor?.service === 'grocery' ? 'Grocery shop' : 'Store'}</p>
          <h1 className="font-display text-3xl text-[#2b1206]">{data?.vendor?.name || 'Store'}</h1>
        </div>
        {inCart > 0 && (
          <button type="button" onClick={() => setIsCartOpen(true)} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#2b1206] text-white font-bold text-sm shadow-md">
            <ShoppingCart className="w-4 h-4" /> Cart ({inCart})
          </button>
        )}
      </div>
      <div className="flex flex-col sm:flex-row gap-2 mb-4">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-3.5 text-stone-400" />
          <input className="w-full pl-9 pr-3 py-3 rounded-2xl border border-stone-200 bg-white text-sm" placeholder="Search products" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search products" />
        </div>
      </div>
      {(data?.categories || []).length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-2 mb-4">
          {[{ id: '', name: 'All' }, ...data.categories].map((c) => (
            <button key={c.id || 'all'} type="button" onClick={() => setCategory(c.id)} className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-bold border ${category === c.id ? 'bg-[#2b1206] text-white border-[#2b1206]' : 'bg-white text-stone-600 border-stone-200'}`}>{c.name}</button>
          ))}
        </div>
      )}
      {isLoading ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">{Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-64 rounded-3xl bg-stone-100 animate-pulse" />)}</div>
      ) : !(data?.products || []).length ? (
        <EmptyState title="No products here yet" message={search ? 'Try another search.' : 'This store has nothing for sale right now.'} />
      ) : (
        <>
          {!search && !category && featured.length > 0 && <p className="font-extrabold text-[#2b1206] mb-2">Featured</p>}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {data.products.map((p) => (
              <div key={p.id} className="rounded-3xl bg-white border border-stone-200/80 shadow-sm hover:shadow-md transition overflow-hidden">
              <button type="button" onClick={() => setOpen(p)} className="block w-full text-left">
                <div className="aspect-square bg-stone-100 relative">
                  {p.image_url ? <img src={p.image_url} alt={p.name} className="w-full h-full object-cover" loading="lazy" /> : <Package className="w-10 h-10 text-stone-300 absolute inset-0 m-auto" />}
                  {!p.in_stock && <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-white/90 text-[11px] font-black text-red-600">Sold out</span>}
                  {p.is_featured && <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-[#2b1206] text-[11px] font-black text-white">Featured</span>}
                  {p.on_promotion && <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-full bg-red-600 text-[11px] font-black text-white">Promotion</span>}
                </div>
                <div className="p-3">
                  <p className="font-extrabold text-sm text-gray-900 line-clamp-2">{p.name}</p>
                  <p className="text-[11px] text-stone-500">{[p.brand, p.category_name].filter(Boolean).join(' · ')}</p>
                  <p className="font-black text-[#6d391d] mt-1">
                    {priceText(p)}
                    {p.on_promotion && !p.has_variants && <span className="ml-1 text-[11px] font-bold text-stone-400 line-through">{formatRwf(p.regular_price_rwf)}</span>}
                    <span className="text-[11px] font-bold text-stone-500">{perStep(p)}</span>
                  </p>
                  {p.sold_by_measure && (p.unit_amount || 1) !== 1 && <p className="text-[11px] text-stone-500">{formatRwf(p.unit_price_rwf)} per {p.unit}</p>}
                </div>
              </button>
              {/* A grocery shop: add to the basket right here (it opens); tap the card for details. */}
              {data.vendor?.service === 'grocery' && (
                <div className="px-3 pb-3">
                  <QuickAdd product={p} vendor={{ id: vendorId, name: data.vendor.name || '', service: 'grocery' }} onChoose={() => setOpen(p)} />
                </div>
              )}
              </div>
            ))}
          </div>
        </>
      )}
      {open && <ProductModal vendorId={vendorId} vendor={data?.vendor} product={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function ProductModal({ vendorId, vendor, product, onClose }) {
  const { isAuthenticated, openAuthModal } = useAuth();
  const { addProductToCart } = useCart();
  const { data } = useQuery({ queryKey: ['store-product', vendorId, product.id], queryFn: () => customerModulesApi.storeProduct(vendorId, product.id), initialData: product, initialDataUpdatedAt: 0 }); // the list's copy shows at once; the full product (options, specifications) loads over it
  const p = data || product;
  const [variantId, setVariantId] = useState(p.variants?.find((v) => v.in_stock)?.id || p.variants?.[0]?.id || null);
  const [quantity, setQuantity] = useState(1);
  const [image, setImage] = useState(0);
  const [busy, setBusy] = useState(false);
  const grocery = vendor?.service === 'grocery';
  const [substitution, setSubstitution] = useState('similar');
  // Marketplace products: what the customer types in (engraving …), checked again by the server.
  const [customization, setCustomization] = useState({});
  const variant = p.variants?.find((v) => v.id === variantId) || null;
  const missingField = (p.catalog?.customizations || []).find((f) => f.required && !String(customization[f.slug] || '').trim());
  const price = variant ? variant.price_rwf : p.price_rwf;
  // On promotion: the regular price is shown crossed out.
  const regular = (variant ? variant.on_promotion : p.on_promotion && !p.has_variants) ? (variant ? variant.regular_price_rwf : p.regular_price_rwf) : null;
  const left = variant ? variant.stock : p.stock;
  const soldOut = variant ? !variant.in_stock : !p.in_stock;
  const add = async () => {
    if (!isAuthenticated) return openAuthModal();
    setBusy(true);
    const typed = Object.fromEntries(Object.entries(customization).map(([k, v]) => [k, String(v).trim()]).filter(([, v]) => v));
    const added = await addProductToCart(p, { id: vendorId, name: vendor?.name || '', service: vendor?.service || 'food' }, { variantId, quantity, substitution: grocery ? substitution : undefined, customization: typed });
    setBusy(false);
    if (added) onClose();
  };
  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-label={p.name}>
        <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
        <div className="relative w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl">
          <button type="button" onClick={onClose} aria-label="Close" className="absolute top-3 right-3 z-10 w-9 h-9 rounded-full bg-white/90 flex items-center justify-center"><X className="w-5 h-5" /></button>
          <div className="grid sm:grid-cols-2">
            <div className="bg-stone-100">
              {/* The picked option's own picture first, when it has one. */}
              <div className="aspect-square">{variant?.image_url || p.images?.[image] ? <img src={variant?.image_url || p.images[image]} alt={p.name} className="w-full h-full object-cover" /> : <Package className="w-12 h-12 text-stone-300 m-auto mt-24" />}</div>
              {(p.images || []).length > 1 && (
                <div className="flex gap-2 p-2 overflow-x-auto">{p.images.map((url, i) => <button key={url} type="button" onClick={() => setImage(i)} className={`w-12 h-12 rounded-lg overflow-hidden border-2 ${i === image ? 'border-[#6d391d]' : 'border-transparent'}`}><img src={url} alt="" className="w-full h-full object-cover" /></button>)}</div>
              )}
            </div>
            <div className="p-5 space-y-3">
              <div>
                <p className="text-[11px] font-bold text-stone-500">{[p.brand, p.category_name].filter(Boolean).join(' · ')}</p>
                <h2 className="text-xl font-extrabold text-gray-900">{p.name}</h2>
                {p.rating_count > 0 && <p className="text-xs text-stone-500 flex items-center gap-1"><Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" /> {p.rating_avg.toFixed(1)} ({p.rating_count})</p>}
              </div>
              <p className="text-2xl font-black text-[#6d391d]">
                {formatRwf(price)}
                {regular != null && <span className="ml-2 text-base font-bold text-stone-400 line-through">{formatRwf(regular)}</span>}
                <span className="text-sm font-bold text-stone-500">{perStep(p)}</span>
              </p>
              {regular != null && p.promo_ends_at && <p className="text-xs font-bold text-red-600 -mt-2">Promotion until {new Date(p.promo_ends_at).toLocaleDateString()}</p>}
              {p.sold_by_measure && (p.unit_amount || 1) !== 1 && <p className="text-xs text-stone-500 -mt-2">{formatRwf(p.unit_price_rwf)} per {p.unit}</p>}
              {p.description && <p className="text-sm text-stone-600 whitespace-pre-line">{p.description}</p>}
              {p.catalog?.breadcrumb?.length > 0 && <p className="text-[11px] text-stone-400 -mt-2">{p.catalog.breadcrumb.map((b) => b.name).join(' › ')}</p>}
              {p.has_variants && p.catalog?.options?.length > 0 && <CatalogOptions product={p} variantId={variantId} onPick={(id) => { setVariantId(id); setQuantity(1); }} />}
              {p.has_variants && !p.catalog?.options?.length && (
                <div>
                  <p className="text-xs font-bold text-stone-500 mb-1.5">Choose</p>
                  <div className="flex flex-wrap gap-2">
                    {p.variants.map((v) => (
                      <button key={v.id} type="button" disabled={!v.in_stock} onClick={() => setVariantId(v.id)} className={`px-3 py-2 rounded-xl border text-sm font-bold disabled:opacity-40 ${variantId === v.id ? 'bg-[#2b1206] text-white border-[#2b1206]' : 'bg-white border-stone-200'}`}>
                        {v.name}{!v.in_stock ? ' · sold out' : ''}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <CustomizationFields fields={p.catalog?.customizations} values={customization} onChange={setCustomization} />
              <Specifications items={p.catalog?.specifications} />
              {left !== null && left !== undefined && !soldOut && left <= 5 && <p className="text-xs font-bold text-amber-700">Only {p.sold_by_measure ? amountText(p, left) : left} left</p>}
              {grocery && (
                <div>
                  <p className="text-xs font-bold text-stone-500 mb-1.5">If the shop runs out</p>
                  <div className="grid grid-cols-3 gap-2">
                    {[['similar', 'Replace with something similar'], ['ask', 'Ask me first'], ['none', "Don't replace, refund me"]].map(([id, label]) => (
                      <button key={id} type="button" onClick={() => setSubstitution(id)} className={`px-3 py-2 rounded-xl border text-xs font-bold text-left ${substitution === id ? 'bg-[#2b1206] text-white border-[#2b1206]' : 'bg-white border-stone-200'}`}>{label}</button>
                    ))}
                  </div>
                  {substitution === 'similar' && <p className="text-[11px] text-stone-400 mt-1">You never pay more than this item.</p>}
                  {substitution === 'ask' && <p className="text-[11px] text-stone-400 mt-1">The shop tells you what it can give instead and waits for your yes or no. Never more than this item.</p>}
                </div>
              )}
              <div className="flex items-center gap-3">
                <div className="flex items-center rounded-xl border border-stone-200">
                  <button type="button" aria-label="Fewer" className="p-2.5" onClick={() => setQuantity(Math.max(1, quantity - 1))}><Minus className="w-4 h-4" /></button>
                  <span className="min-w-8 px-1 text-center font-black">{p.sold_by_measure ? amountText(p, quantity) : quantity}</span>
                  <button type="button" aria-label="More" className="p-2.5" onClick={() => setQuantity(Math.min(left ?? 99, quantity + 1))}><Plus className="w-4 h-4" /></button>
                </div>
                <button type="button" disabled={soldOut || busy || Boolean(missingField)} onClick={add} className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-[#2b1206] via-[#481f0d] to-[#200d05] text-white font-bold text-sm disabled:opacity-50">
                  {soldOut ? 'Sold out' : busy ? 'Adding…' : missingField ? `Fill in ${missingField.name}` : `Add · ${formatRwf(price * quantity)}`}
                </button>
              </div>
              {!isAuthenticated && <p className="text-[11px] text-stone-400">Sign in to buy.</p>}
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
