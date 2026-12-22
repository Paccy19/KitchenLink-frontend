import React, { useState } from 'react';
import { ShoppingCart } from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';

/**
 * "Add to cart" right on a product card: one step of the product goes in the
 * basket and the basket opens, no product page in between. A product with
 * options (size, colour…) needs a choice first: `onChoose` opens its sheet.
 * Groceries are replaced with something similar if the shop runs out (the
 * basket can change that per line).
 */
export default function QuickAdd({ product, vendor, onChoose, className = '' }) {
  const { addProductToCart, setIsCartOpen } = useCart();
  const { isAuthenticated, openAuthModal } = useAuth();
  const [busy, setBusy] = useState(false);
  const soldOut = product.in_stock === false;
  const add = async (event) => {
    event.preventDefault();
    event.stopPropagation();
    // Options to pick, or something to type in (engraving …): the product's sheet first.
    const needsChoice = product.has_variants || (product.customizations || []).length > 0;
    if (needsChoice) return onChoose?.();
    if (!isAuthenticated) return openAuthModal();
    setBusy(true);
    const added = await addProductToCart(product, vendor, { quantity: 1, substitution: vendor.service === 'grocery' ? 'similar' : undefined });
    setBusy(false);
    if (added) setIsCartOpen(true);
    return undefined;
  };
  return (
    <button
      type="button"
      onClick={add}
      disabled={soldOut || busy}
      className={`w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#2b1206] text-white font-bold text-xs disabled:opacity-50 ${className}`}
    >
      <ShoppingCart className="w-3.5 h-3.5" aria-hidden="true" />
      {soldOut ? 'Sold out' : busy ? 'Adding…' : product.has_variants || (product.customizations || []).length ? 'Choose' : 'Add to cart'}
    </button>
  );
}
