import React, { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LifeBuoy, MessageCircle } from 'lucide-react';
import SupportCenter from '../components/support/SupportCenter';
import ChatCenter from '../components/chat/ChatCenter';
import { supportApi, chatApi } from '../api/endpoints';
import { useAuth } from '../context/AuthContext';
import { useOrders } from '../context/OrderContext';
import useSupportUnread from '../hooks/useSupportUnread';

/**
 * Help, in one place: write to KitchenLink, or talk to a kitchen about a dish
 * or an order (what used to be the separate Messages page; `/messages` and
 * `?chat=<id>` open the kitchen tab).
 */
export default function SupportPage() {
  const { isAuthenticated, openAuthModal } = useAuth();
  const { orders } = useOrders();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'kitchens' || params.get('chat') ? 'kitchens' : 'kitchenlink';
  const chatUnread = useSupportUnread(chatApi, { enabled: isAuthenticated });

  const orderOptions = useMemo(
    () =>
      orders
        .filter((order) => order.backendId || order.orderNumber)
        .slice(0, 30)
        .map((order) => ({ id: order.id, label: `${order.orderNumber || order.id} · ${order.vendorName || 'Order'}` })),
    [orders]
  );

  const tabs = [
    ['kitchenlink', 'Ask KitchenLink', LifeBuoy, 0],
    ['kitchens', 'Talk to a kitchen', MessageCircle, chatUnread],
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 animate-fade-in">
      <h1 className="font-display text-3xl text-[#2b1206]">Help</h1>
      {!isAuthenticated ? (
        <div className="mt-5 bg-white rounded-3xl border border-stone-200/80 shadow-sm p-10 text-center">
          <LifeBuoy className="w-10 h-10 text-[#542813] mx-auto" />
          <p className="mt-3 text-sm text-stone-600">Sign in so we can see your orders and answer you.</p>
          <button type="button" onClick={openAuthModal} className="mt-5 px-5 py-3 bg-gradient-to-r from-[#2b1206] to-[#542813] text-white rounded-xl font-bold text-sm shadow-md">
            Sign in
          </button>
        </div>
      ) : (
        <>
          <div className="mt-4 mb-5 grid grid-cols-2 gap-2 max-w-md" role="tablist">
            {tabs.map(([key, label, Icon, badge]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => setParams(key === 'kitchens' ? { tab: 'kitchens' } : {}, { replace: true })}
                className={`flex items-center justify-center gap-2 px-3 py-3 rounded-2xl text-sm font-bold border transition ${tab === key ? 'bg-[#2b1206] text-white border-[#2b1206]' : 'bg-white text-[#542813] border-stone-200'}`}
              >
                <Icon className="w-4 h-4" /> {label}
                {badge > 0 && <span className="min-w-5 h-5 px-1.5 rounded-full bg-[#f28c18] text-white text-[10px] font-black flex items-center justify-center">{badge}</span>}
              </button>
            ))}
          </div>
          {tab === 'kitchens' ? (
            <ChatCenter api={chatApi} side="customer" emptyMessage="No chats yet. Open a kitchen and tap “Message kitchen” to ask about a dish or an order." />
          ) : (
            <SupportCenter api={supportApi} role="customer" orders={orderOptions} />
          )}
        </>
      )}
    </div>
  );
}
