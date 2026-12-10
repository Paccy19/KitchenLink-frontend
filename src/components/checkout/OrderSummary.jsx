import React from 'react';
import { CheckCircle2, Minus, Plus } from 'lucide-react';
import { deliveryFeeLabel, deliveryFeeValue, useCart } from '../../context/CartContext';
import { formatDistance } from '../../utils/distance';

const rwf = (n) => `RWF ${Number(n || 0).toLocaleString()}`;

/**
 * Checkout: what you are buying (change the number right here), what it
 * costs, and the one button that orders and pays.
 */
export default function OrderSummary({
  activeVendor,
  cartItems,
  subtotal,
  deliveryFee,
  deliveryQuote,
  grandTotal,
  isPickup,
  error,
  onPlaceOrder,
  isSubmitting,
  disabled,
}) {
  const { updateQuantity, cartService } = useCart();
  const distance = !isPickup && !deliveryQuote.kitchenDelivers ? formatDistance(deliveryQuote.distanceM, deliveryQuote.distanceKm) : '';
  return (
    <div className="bg-white rounded-3xl p-5 sm:p-6 border border-stone-200/80 shadow-xl sticky top-[calc(var(--app-header-h,112px)+1rem)] space-y-5">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-[#8a5332]">Your order</p>
        <h3 className="font-black text-lg text-gray-900">{activeVendor?.name}</h3>
      </div>

      <ul className="space-y-3">
        {cartItems.map((item) => (
          <li key={item.itemKey} className="flex items-center gap-3 text-sm">
            <div className="flex-1 min-w-0">
              <p className="font-bold text-gray-900 truncate">{item.name}{item.variantName ? ` (${item.variantName})` : ''}</p>
              {item.selectedOptions && Object.keys(item.selectedOptions).length > 0 && (
                <p className="text-[11px] text-stone-400 truncate">{Object.values(item.selectedOptions).join(', ')}</p>
              )}
              <p className="text-xs font-bold text-stone-600">{rwf(item.price * item.quantity)}</p>
            </div>
            <div className="flex items-center rounded-full border border-stone-200">
              <button type="button" aria-label={`One less ${item.name}`} onClick={() => updateQuantity(item.itemKey, item.quantity - 1)} className="w-9 h-9 flex items-center justify-center text-stone-600"><Minus className="w-4 h-4" /></button>
              <span className="min-w-6 px-1 text-center font-black">{['kg', 'g', 'litre', 'ml'].includes(item.unit) ? `${Math.round(item.quantity * item.unitAmount * 1000) / 1000} ${item.unit}` : item.quantity}</span>
              <button type="button" aria-label={`One more ${item.name}`} onClick={() => updateQuantity(item.itemKey, item.quantity + 1)} className="w-9 h-9 flex items-center justify-center text-stone-600"><Plus className="w-4 h-4" /></button>
            </div>
          </li>
        ))}
      </ul>

      <div className="space-y-2 pt-4 border-t border-stone-100 text-sm">
        <div className="flex justify-between text-stone-600">
          <span>{cartService === 'grocery' ? 'Groceries' : 'Food and items'}</span>
          <span className="font-bold">{rwf(subtotal)}</span>
        </div>
        <div className="flex justify-between text-stone-600">
          <span>{isPickup ? 'Delivery' : deliveryFeeLabel(deliveryQuote)}{distance ? ` (${distance})` : ''}</span>
          <span className="font-bold">{isPickup ? 'Free: you pick it up' : deliveryQuote.needsPin ? '—' : deliveryFeeValue(deliveryFee, deliveryQuote)}</span>
        </div>
        {!isPickup && deliveryQuote.needsPin && (
          <p role="alert" className="rounded-xl bg-amber-50 border border-amber-200 p-2 text-xs text-amber-800 font-semibold">Choose where we deliver to see the delivery price.</p>
        )}
        {!isPickup && deliveryQuote.unavailableReason && <p className="text-xs text-amber-800 font-semibold">{deliveryQuote.unavailableReason}</p>}
        {!isPickup && deliveryQuote.kitchenDelivers && <p className="text-xs text-stone-500">You are far away, so the kitchen brings it itself. Give them the code we send you when it arrives.</p>}
        {deliveryQuote.errorMessage && (
          <div role="alert" className="flex items-start justify-between gap-2 rounded-xl bg-amber-50 border border-amber-200 p-2 text-xs text-amber-800 font-semibold">
            <span>{deliveryQuote.errorMessage}</span>
            <button type="button" onClick={deliveryQuote.retry} className="flex-shrink-0 underline font-bold">Try again</button>
          </div>
        )}
        <div className="flex justify-between text-lg font-black text-gray-900 pt-3 border-t border-gray-200">
          <span>Total</span>
          <span className="text-[#4e2410]">{rwf(grandTotal)}</span>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-100 bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</div>
      )}
      <button
        onClick={onPlaceOrder}
        disabled={disabled}
        className={`w-full py-4 rounded-2xl bg-gradient-to-r from-[#2b1206] via-[#481f0d] to-[#200d05] text-white font-black text-base shadow-xl shadow-[#2b1206]/25 flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-60 ${isSubmitting ? 'opacity-75 cursor-wait' : ''}`}
      >
        {isSubmitting ? <span>Sending your order…</span> : <><CheckCircle2 className="w-5 h-5" /><span>Order and pay · {rwf(grandTotal)}</span></>}
      </button>
    </div>
  );
}
