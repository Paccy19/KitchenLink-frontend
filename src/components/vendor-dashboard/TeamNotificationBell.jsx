import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, Bell, CalendarDays, CheckCheck, CircleCheck, MessageSquare, Package } from 'lucide-react';
import { useVendor } from '../../context/VendorContext';
import { useNotificationActions, useTeamNotificationList, useTeamUnread } from '../../hooks/useVendorNotifications';
import { accountItem, bellUnread, mergeFeed } from '../../utils/notificationFeed';
import { notificationLink } from '../../utils/notificationLink';
import { notificationMeta, timeAgo } from './notificationMeta';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'messages', label: 'Messages' },
  { id: 'alerts', label: 'Alerts' },
];
const SHOWN = 8;

/** An icon and colour per kind of message or alert. */
function look(n) {
  if (n.source === 'account') {
    const meta = notificationMeta(n.alertType);
    return { Icon: meta.icon, tone: meta.tone };
  }
  if (n.kind === 'message') return { Icon: MessageSquare, tone: 'bg-stone-100 text-stone-600' };
  if (n.alertType === 'ticket_declined' || n.alertType === 'stock') return { Icon: AlertTriangle, tone: 'bg-red-50 text-red-600' };
  if (n.alertType === 'reservations' || n.alertType === 'events') return { Icon: CalendarDays, tone: 'bg-sky-50 text-sky-700' };
  if (n.alertType === 'packing' || n.alertType === 'deliveries' || n.alertType === 'store') return { Icon: Package, tone: 'bg-amber-50 text-amber-700' };
  return { Icon: CircleCheck, tone: 'bg-emerald-50 text-emerald-700' };
}

/**
 * The bell in the dashboard's top bar, for every team member: the same
 * notifications the sidebar Inbox counts. Team messages and alerts (payments,
 * low stock, bookings, "your ticket is ready") and, for people who may see
 * them, the kitchen's own notifications (new orders, payouts, support).
 * Order tickets are not here — they are the Team inbox queue. Live: the
 * layout's listener refreshes the shared queries (useVendorNotifications).
 */
export default function TeamNotificationBell() {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('all');
  const ref = useRef(null);
  const navigate = useNavigate();
  const { can, notifications, unreadNotifications, notificationsLoaded } = useVendor();
  const withAccount = can('notifications.view');
  const { markRead, markAllRead } = useNotificationActions();

  const unread = useTeamUnread();
  const list = useTeamNotificationList({ filter, limit: SHOWN, enabled: open });
  const accountItems = withAccount ? notifications.map((n) => accountItem(n, notificationLink(n, 'vendor'))) : [];
  const items = mergeFeed(list.data?.items || [], accountItems, { filter, limit: SHOWN });
  const count = bellUnread(unread.data, withAccount ? unreadNotifications : 0);
  const loading = list.isPending || (withAccount && !notificationsLoaded);
  const failed = list.isError && !items.length;

  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => {
      if (ref.current && !ref.current.contains(event.target)) setOpen(false);
    };
    const escape = (event) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const openItem = (n) => {
    setOpen(false);
    markRead(n).catch(() => null);
    if (n.link) navigate(n.link);
  };
  const readAll = () => markAllRead({ includeAccount: withAccount }).catch(() => null);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={`Notifications${count ? `, ${count} unread` : ''}`}
        aria-expanded={open}
        className={`relative w-10 h-10 rounded-full bg-white border flex items-center justify-center text-stone-600 hover:bg-stone-50 transition ${open ? 'border-[#e88532] ring-2 ring-[#e88532]/20' : 'border-stone-200'}`}
      >
        <Bell className="w-5 h-5" />
        {count > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#e88532] text-white text-[10px] font-black flex items-center justify-center">
            {count > 9 ? '9+' : count}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-[24rem] max-w-[calc(100vw-2rem)] bg-white rounded-3xl border border-stone-200 shadow-2xl z-50 overflow-hidden">
          <div className="flex items-center justify-between px-5 pt-4 pb-2">
            <p className="text-base font-black text-gray-900">Notifications</p>
            {count > 0 && (
              <button type="button" onClick={readAll} className="inline-flex items-center gap-1 text-xs font-bold text-[#8a5332] hover:underline">
                <CheckCheck className="w-3.5 h-3.5" /> Mark all read
              </button>
            )}
          </div>
          <div className="flex gap-1.5 px-5 pb-3" role="tablist" aria-label="Show">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={`px-3 py-1 rounded-full text-xs font-bold border transition ${filter === f.id ? 'bg-[#2b1206] text-white border-[#2b1206]' : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'}`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="max-h-[26rem] overflow-y-auto border-t border-stone-100">
            {loading && !items.length ? (
              <p className="px-5 py-8 text-center text-xs text-stone-500">Loading…</p>
            ) : failed ? (
              <p className="px-5 py-8 text-center text-xs text-red-600">{list.error?.message || 'Could not load notifications.'}</p>
            ) : items.length === 0 ? (
              <p className="px-5 py-8 text-center text-xs text-stone-500">Nothing here yet.</p>
            ) : (
              items.map((n) => {
                const { Icon, tone } = look(n);
                return (
                  <button
                    key={`${n.source}-${n.id}`}
                    type="button"
                    onClick={() => openItem(n)}
                    className={`w-full text-left flex gap-3 px-5 py-3 border-b border-stone-100 hover:bg-[#faf6f2] transition ${n.read ? '' : 'bg-[#fffaf4]'}`}
                  >
                    <span className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${tone}`}>
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-black text-gray-900 truncate">{n.title}</span>
                      {n.body && <span className="block text-xs text-stone-600 line-clamp-2">{n.body}</span>}
                    </span>
                    <span className="flex flex-col items-end gap-1.5 flex-shrink-0">
                      <span className="text-[11px] text-stone-400 whitespace-nowrap">{timeAgo(n.createdAt)}</span>
                      {!n.read && <span className="w-2 h-2 rounded-full bg-[#e88532]" aria-label="Unread" />}
                    </span>
                  </button>
                );
              })
            )}
          </div>
          <Link
            to="/vendor-dashboard/team-messages"
            onClick={() => setOpen(false)}
            className="block text-center px-5 py-3 text-sm font-bold text-gray-900 hover:bg-[#faf6f2]"
          >
            See all notifications
          </Link>
        </div>
      )}
    </div>
  );
}
