import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  X, 
  Trash2, 
  Plus, 
  Minus, 
  ShoppingBag, 
  ArrowRight, 
  Clock, 
  Calendar, 
  ChefHat, 
  AlertTriangle,
  Zap,
  ArrowLeft
} from 'lucide-react';
import FadeImage from '../common/FadeImage';
import { useCart, deliveryFeeLabel, deliveryFeeValue } from '../../context/CartContext';
import { basketRuleProblem, formatLead, vendorTypeLabel } from '../../data/vendorTypes';

export default function CartDrawer() {
  const navigate = useNavigate();
  const {
    cartItems,
    apiError,
    clearApiError,
    isSyncing,
    activeVendor,
    isCartOpen,
    setIsCartOpen,
    updateQuantity,
    removeFromCart,
    clearCart,
    subtotal,
    deliveryFee,
    deliveryQuote,
    grandTotal,
    totalItemCount,
    orderType,
    setOrderType,
    scheduledDate,
    setScheduledDate,
    scheduledTime,
    setScheduledTime,
    preorderSpecial,
    setPreorderSpecial,
    orderingRules,
    scheduleDays,
    scheduleSlots,
    vendorConflict,
    resolveConflictReplace,
    resolveConflictCancel,
    cartService,
    setSubstitution,
    basketCounts,
    switchBasket,
  } = useCart();
  const isGrocery = cartService === 'grocery';
  const unit = (n) => (isGrocery ? (n === 1 ? 'item' : 'items') : n === 1 ? 'dish' : 'dishes');
  // Both baskets as tabs once groceries are in use (food alone needs no switch).
  const showBasketTabs = (basketCounts?.grocery || 0) > 0 || isGrocery;

  // Esc closes the basket so customers can always get back to the menu.
  useEffect(() => {
    if (!isCartOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !vendorConflict) setIsCartOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCartOpen, vendorConflict, setIsCartOpen]);

  if (!isCartOpen) return null;

  const closeDrawer = () => setIsCartOpen(false);
  // Minimum order / most dishes per order for this kitchen type.
  const ruleProblem = basketRuleProblem(orderingRules, { subtotal, itemCount: totalItemCount });
  const advanceOnly = orderingRules && !orderingRules.orderNow;

  const handleCheckoutClick = () => {
    setIsCartOpen(false);
    navigate('/checkout');
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden bg-black/60 backdrop-blur-sm flex justify-end"
      onClick={(event) => {
        // Clicking the dimmed page beside the drawer takes the customer back.
        if (event.target === event.currentTarget && !vendorConflict) closeDrawer();
      }}
    >

      {/* Slide-out Drawer */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Your basket"
        className="w-full max-w-md bg-white h-full flex flex-col shadow-2xl animate-in slide-in-from-right duration-300"
      >

        {/* Drawer Header */}
        <div className="p-5 border-b border-stone-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={closeDrawer}
              aria-label="Back to menu"
              title="Back to menu"
              className="w-9 h-9 -ml-1 rounded-xl flex items-center justify-center text-stone-600 hover:bg-stone-100 hover:text-gray-900 transition"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="w-9 h-9 rounded-xl bg-[#faf6f2] text-[#542813] border border-[#ebd7c5] flex items-center justify-center">
              <ShoppingBag className="w-5 h-5 text-[#6d391d]" />
            </div>
            <div>
              <h3 className="font-extrabold text-gray-900 text-base">Your Basket</h3>
              <p className="text-xs text-stone-500 font-medium">
                {isSyncing
                  ? 'Syncing basket with your account…'
                  : `${totalItemCount} ${unit(totalItemCount)} selected`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {cartItems.length > 0 && (
              <button
                onClick={clearCart}
                className="p-2 text-stone-400 hover:text-red-500 transition"
                title="Clear basket"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={closeDrawer}
              aria-label="Close basket"
              title="Close"
              className="w-9 h-9 rounded-xl flex items-center justify-center text-stone-600 bg-stone-100 hover:bg-stone-200 hover:text-gray-900 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* One cart, one basket per service: Food and Groceries check out separately. */}
        {showBasketTabs && (
          <div role="tablist" aria-label="Basket" className="mx-5 mt-4 grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1">
            {[['food', 'Food'], ['grocery', 'Groceries']].map(([code, label]) => (
              <button
                key={code}
                type="button"
                role="tab"
                aria-selected={cartService === code}
                onClick={() => switchBasket(code)}
                className={`rounded-lg py-2 text-xs font-extrabold transition ${cartService === code ? 'bg-white text-gray-900 shadow-sm' : 'text-stone-500 hover:text-gray-900'}`}
              >
                {label}
                {basketCounts?.[code] > 0 && <span className="ml-1.5 rounded-full bg-[#f28c18] px-1.5 py-0.5 text-[10px] text-white">{basketCounts[code]}</span>}
              </button>
            ))}
          </div>
        )}

        {/* Vendor Banner if cart has items */}
        {apiError && (
          <div role="alert" className="mx-5 mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700 flex items-start justify-between gap-2">
            <span>{apiError}</span>
            <button type="button" onClick={clearApiError} aria-label="Dismiss error">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {activeVendor && cartItems.length > 0 && (
          <div className="px-5 py-3 bg-[#faf6f2] border-b border-[#ebd7c5] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ChefHat className="w-4 h-4 text-[#6d391d]" />
              <div>
                <span className="text-xs font-bold text-gray-900">{activeVendor.name}</span>
                <span className="text-[10px] ml-1.5 px-1.5 py-0.5 rounded bg-[#f5ebe1] text-[#3d1b0c] font-semibold border border-[#ebd7c5]">
                  {activeVendor.type}
                </span>
              </div>
            </div>
            <span className="text-xs text-stone-500 font-medium">{activeVendor.location}</span>
          </div>
        )}

        {/* Cart Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {cartItems.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-4">
              <div className="w-20 h-20 rounded-full bg-[#faf6f2] border border-[#ebd7c5] flex items-center justify-center text-[#6d391d]">
                <ShoppingBag className="w-10 h-10" />
              </div>
              <div>
                <h4 className="font-extrabold text-gray-900 text-lg">{isGrocery ? 'Your grocery basket is empty' : 'Your basket is empty'}</h4>
                <p className="text-xs text-stone-500 max-w-xs mt-1">
                  {isGrocery
                    ? 'Find fresh food and everyday groceries from shops near you.'
                    : "Discover delicious dishes prepared by Kigali's home cooks, bakers, and restaurants."}
                </p>
              </div>
              <button
                onClick={() => { setIsCartOpen(false); if (isGrocery) navigate('/groceries'); }}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#2b1206] via-[#481f0d] to-[#200d05] text-white font-bold text-xs shadow-md shadow-[#2b1206]/20 hover:from-[#3d1b0c] hover:to-[#2c1206] transition-all active:scale-95"
              >
                {isGrocery ? 'Explore grocery shops' : 'Explore Kitchens'}
              </button>
            </div>
          ) : (
            <>
              {/* Order Timing Toggle */}
              <div className="p-3.5 bg-stone-50/80 rounded-2xl border border-stone-200/80 space-y-3">
                <div className="text-xs font-bold text-stone-700 uppercase tracking-wider flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#8a5332]" />
                  <span>Delivery Timing</span>
                </div>

                {advanceOnly && (
                  <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                    {vendorTypeLabel(orderingRules.vendorType)} kitchens take advance orders only — order at least {formatLead(orderingRules.minLeadMinutes)} ahead.
                  </p>
                )}

                <div className={`grid gap-2 ${advanceOnly ? 'grid-cols-1' : 'grid-cols-2'}`}>
                  {!advanceOnly && (
                  <button
                    type="button"
                    onClick={() => setOrderType('immediate')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition flex items-center justify-center gap-1.5 ${
                      orderType === 'immediate'
                        ? 'bg-gradient-to-r from-[#2b1206] to-[#4e2410] text-white border-[#2b1206] shadow-sm'
                        : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>Order for Now</span>
                  </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setOrderType('scheduled')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition flex items-center justify-center gap-1.5 ${
                      orderType === 'scheduled'
                        ? 'bg-gradient-to-r from-[#2b1206] to-[#4e2410] text-white border-[#2b1206] shadow-sm'
                        : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Schedule / Pre-Order</span>
                  </button>
                </div>

                {orderType === 'scheduled' && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div>
                      <label className="text-[10px] font-bold text-stone-500 uppercase">Day</label>
                      <select
                        value={scheduledDate}
                        onChange={(e) => setScheduledDate(e.target.value)}
                        className="w-full text-xs font-bold p-2 rounded-xl bg-white border border-stone-200 outline-none focus:border-[#542813]"
                      >
                        {scheduleDays.map((day) => (
                          <option key={day.value} value={day.value}>
                            {day.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-stone-500 uppercase">Time</label>
                      <select
                        value={scheduledTime}
                        onChange={(e) => setScheduledTime(e.target.value)}
                        className="w-full text-xs font-bold p-2 rounded-xl bg-white border border-stone-200 outline-none focus:border-[#542813]"
                      >
                        {scheduleSlots.map((slot) => (
                          <option key={slot} value={slot}>
                            {slot}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {orderType === 'preorder' && preorderSpecial && (
                  <div className="pt-1 space-y-2">
                    <div className="p-3 rounded-xl bg-[#c9cda2]/20 border border-[#c9cda2]/40">
                      <p className="text-xs font-extrabold text-[#3b3a1a]">
                        {preorderSpecial.text}
                      </p>
                      <p className="text-[11px] text-stone-600 font-medium mt-0.5">
                        Order before {preorderSpecial.cutoffLabel} · Arrives by {preorderSpecial.deliveryLabel}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setOrderType('immediate');
                        setPreorderSpecial(null);
                      }}
                      className="text-[11px] font-bold text-[#542813] hover:underline"
                    >
                      Cancel pre-order (switch to immediate)
                    </button>
                  </div>
                )}
              </div>

              {/* Items List */}
              <div className="space-y-3">
                {cartItems.map((item) => (
                  <div
                    key={item.itemKey}
                    className="p-3.5 bg-white rounded-2xl border border-stone-200/80 shadow-sm flex gap-3 items-start"
                  >
                    <FadeImage
                      src={item.image}
                      alt={item.name}
                      className="w-16 h-16 rounded-xl object-cover flex-shrink-0 bg-stone-100"
                      fallback={<span className="w-16 h-16 rounded-xl flex-shrink-0 bg-stone-100 flex items-center justify-center"><ChefHat className="w-6 h-6 text-stone-300" /></span>}
                    />

                    <div className="flex-1 min-w-0">
                      <h4 className="font-bold text-sm text-gray-900 truncate">
                        {item.name}
                      </h4>
                      {/* Store products sit in the same cart as the dishes. */}
                      {item.itemType === 'product' && (
                        <div className="text-[11px] text-stone-500 mt-0.5">{isGrocery ? (item.variantName || '') : `Store product${item.variantName ? ` · ${item.variantName}` : ''}`}</div>
                      )}
                      {/* Groceries: what the shop does if it runs out. */}
                      {isGrocery && item.itemType === 'product' && (
                        <label className="flex items-center gap-1.5 text-[11px] text-stone-500 mt-1">
                          If out:
                          <select
                            className="bg-transparent border border-stone-200 rounded-md px-1 py-0.5 text-[11px]"
                            value={item.substitution || 'similar'}
                            onChange={(e) => setSubstitution(item.itemKey, e.target.value)}
                            aria-label={`If ${item.name} runs out`}
                          >
                            <option value="similar">replace with something similar</option>
                            <option value="ask">ask me first</option>
                            <option value="none">don't replace, refund me</option>
                          </select>
                        </label>
                      )}

                      {/* Display custom choices */}
                      {item.selectedOptions && Object.entries(item.selectedOptions).length > 0 && (
                        <div className="text-[11px] text-stone-500 mt-0.5 line-clamp-1">
                          {Object.entries(item.selectedOptions)
                            .map(([k, v]) => `${k}: ${v}`)
                            .join(' · ')}
                        </div>
                      )}

                      {/* Special instructions */}
                      {item.specialInstructions && (
                        <div className="text-[11px] text-[#6d391d] italic mt-0.5 truncate">
                          "{item.specialInstructions}"
                        </div>
                      )}

                      <div className="flex items-center justify-between mt-2">
                        <span className="font-extrabold text-xs text-[#4e2410]">
                          {(item.price * item.quantity).toLocaleString()} RWF
                          {item.regularPrice ? <span className="ml-1 text-[10px] text-stone-400 line-through font-semibold">{(item.regularPrice * item.quantity).toLocaleString()} RWF</span> : null}
                        </span>

                        {/* Quantity Counter */}
                        <div className="flex items-center gap-1.5 bg-stone-50 border border-stone-200 rounded-xl p-0.5">
                          <button
                            onClick={() => updateQuantity(item.itemKey, item.quantity - 1)}
                            className="w-6 h-6 rounded-lg flex items-center justify-center text-stone-500 hover:bg-stone-200 transition"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="min-w-5 px-0.5 text-center text-xs font-bold text-stone-800">
                            {['kg', 'g', 'litre', 'ml'].includes(item.unit) ? `${Math.round(item.quantity * item.unitAmount * 1000) / 1000} ${item.unit}` : item.quantity}
                          </span>
                          <button
                            onClick={() => updateQuantity(item.itemKey, item.quantity + 1)}
                            className="w-6 h-6 rounded-lg flex items-center justify-center text-stone-500 hover:bg-stone-200 transition"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Drawer Footer with Calculation & Checkout button */}
        {cartItems.length > 0 && (
          <div className="p-5 bg-stone-50 border-t border-stone-200 space-y-3">
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-stone-600">
                <span>Items Subtotal</span>
                <span className="font-bold">{subtotal.toLocaleString()} RWF</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>{deliveryFeeLabel(deliveryQuote)}</span>
                <span className="font-bold">{deliveryFeeValue(deliveryFee, deliveryQuote)}</span>
              </div>
              <div className="flex justify-between text-base font-black text-gray-900 pt-2 border-t border-gray-200">
                <span>Total Amount</span>
                <span className="text-[#4e2410]">{grandTotal.toLocaleString()} RWF</span>
              </div>
            </div>

            {ruleProblem && (
              <p role="alert" className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                {ruleProblem}
              </p>
            )}
            <button
              onClick={handleCheckoutClick}
              disabled={isSyncing || Boolean(ruleProblem)}
              className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#2b1206] via-[#481f0d] to-[#200d05] hover:from-[#3d1b0c] hover:via-[#5c2810] hover:to-[#2c1206] text-white font-extrabold text-sm shadow-xl shadow-[#2b1206]/25 flex items-center justify-center gap-2 transition-all hover:scale-[1.01] active:scale-95"
            >
              <span>Proceed to Checkout</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={closeDrawer}
              className="w-full py-2.5 rounded-2xl border border-stone-300 bg-white text-stone-700 font-bold text-sm hover:bg-stone-100 transition flex items-center justify-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Continue shopping</span>
            </button>
          </div>
        )}

      </div>

      {/* Multi-Vendor Conflict Alert Modal */}
      {vendorConflict && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 text-center space-y-4 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="w-14 h-14 rounded-2xl bg-[#faf6f2] text-[#542813] border border-[#ebd7c5] mx-auto flex items-center justify-center">
              <AlertTriangle className="w-8 h-8" />
            </div>
            
            <h4 className="font-black text-gray-900 text-lg">
              Start a new basket?
            </h4>
            
            <p className="text-xs text-stone-600 leading-relaxed">
              Your basket already contains items from{' '}
              <span className="font-bold text-gray-900">{vendorConflict.currentVendor?.name}</span>.
              Do you want to clear your current basket and start fresh with items from{' '}
              <span className="font-bold text-[#542813]">{vendorConflict.incomingVendor?.name}</span>?
            </p>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                onClick={resolveConflictCancel}
                className="py-2.5 px-4 rounded-xl border border-stone-300 font-bold text-xs text-stone-700 hover:bg-stone-50 transition"
              >
                Keep Current
              </button>

              <button
                onClick={resolveConflictReplace}
                className="py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#2b1206] to-[#4e2410] hover:from-[#3d1b0c] hover:to-[#6d391d] font-bold text-xs text-white shadow-md transition"
              >
                Start New Basket
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
