import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { Home, Store, ShoppingBag, ListOrdered, User } from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';

/**
 * Phones: the five places a customer needs, always one tap away at the
 * bottom of the screen (big targets, an icon and one word each).
 */
export default function BottomNav() {
  const { totalItemCount, setIsCartOpen } = useCart();
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const item = ({ isActive }) => `flex-1 flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-bold ${isActive ? 'text-[#2b1206]' : 'text-stone-500'}`;
  return (
    <>
      <div className="h-16 lg:hidden" aria-hidden="true" />
      <nav aria-label="Main" className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-stone-200 flex pb-[env(safe-area-inset-bottom)]">
        <NavLink to="/" end className={item}><Home className="w-5 h-5" /><span>Home</span></NavLink>
        <NavLink to="/vendors" className={item}><Store className="w-5 h-5" /><span>Kitchens</span></NavLink>
        <button type="button" onClick={() => (totalItemCount > 0 ? navigate('/checkout') : setIsCartOpen(true))} className="flex-1 flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-bold text-stone-500 relative">
          <span className="relative">
            <ShoppingBag className="w-5 h-5" />
            {totalItemCount > 0 && <span className="absolute -top-2 -right-3 min-w-5 h-5 px-1 rounded-full bg-[#f28c18] text-white text-[10px] font-black flex items-center justify-center">{totalItemCount}</span>}
          </span>
          <span>Basket</span>
        </button>
        <NavLink to="/orders" className={item}><ListOrdered className="w-5 h-5" /><span>My orders</span></NavLink>
        <NavLink to={isAuthenticated ? '/profile' : '/login'} className={item}><User className="w-5 h-5" /><span>Me</span></NavLink>
      </nav>
    </>
  );
}
