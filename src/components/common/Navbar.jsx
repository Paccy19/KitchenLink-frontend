import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useLocation as useRouterLocation } from 'react-router-dom';
import { 
  ShoppingBag, 
  User,
  UtensilsCrossed, 
  LogOut, 
  ListOrdered,
  Heart,
  Store,
  Bike,
  Wallet,
  ExternalLink,
  LayoutDashboard,
  Navigation,
  History,
  Settings,
  ShieldCheck,
  LifeBuoy, Megaphone, Repeat2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useVendor } from '../../context/VendorContext';
import { useDriver } from '../../context/DriverContext';
import { useAdmin } from '../../context/AdminContext';
import { useNotifications } from '../../context/NotificationContext';
import { notificationLink } from '../../utils/notificationLink';
import FadeImage from './FadeImage';
import SwitchAccountButton, { SwitchAccountDialog } from './SwitchAccountButton';
import NotificationPopups from './NotificationPopups';
import ThemeToggle from './ThemeToggle';
import SiteSearchDialog from '../search/SiteSearchDialog';
import { LanguageSwitch } from '../../i18n/LanguageContext';
import useSupportUnread from '../../hooks/useSupportUnread';
import { chatApi } from '../../api/endpoints';
import {
  Bell,
  CheckCheck,
  Truck,
  Search,
  Users,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { neighbourApi } from '../../api/neighbourApi';

export default function Navbar() {
  const { pathname } = useRouterLocation();
  const navigate = useNavigate();
  // The header's search covers the whole site (SiteSearchDialog): on every page,
  // a box on wide screens and a button on phones; Ctrl/⌘+K or "/" opens it too.
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => {
    const onKey = (event) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName) || event.target?.isContentEditable;
      if ((event.key === 'k' && (event.metaKey || event.ctrlKey)) || (event.key === '/' && !typing)) {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  const { user, isAuthenticated, logout } = useAuth();
  const { allItemCount: totalItemCount, goToBasket } = useCart();
  const {
    isAuthenticated: isVendorSignedIn,
    hasToken,
    exitMarketplace,
    enterMarketplace,
    logout: vendorLogout,
    vendor,
  } = useVendor();
  const vendorSignedIn = isVendorSignedIn || hasToken;
  const {
    isAuthenticated: isDriverSignedIn,
    hasToken: hasDriverToken,
    marketplaceMode: driverMarketplaceMode,
    exitMarketplace: exitDriverMarketplace,
    logout: driverLogout,
    driver,
  } = useDriver();
  const driverSignedIn = isDriverSignedIn || hasDriverToken;
  const {
    isAuthenticated: isAdminSignedIn,
    hasToken: hasAdminToken,
    logout: adminLogout,
    admin,
  } = useAdmin();
  const adminSignedIn = isAdminSignedIn || hasAdminToken;
  const { notifications, unreadCount, loaded: notificationsLoaded, markRead, markAllRead } = useNotifications();
  // Unread messages from kitchens (customer–kitchen chat).
  const chatUnread = useSupportUnread(chatApi, { enabled: isAuthenticated });
  // My Neighbour (people-to-people messages): any signed-in customer, kitchen or delivery worker.
  const neighbourEnabled = Boolean(isAuthenticated || isVendorSignedIn || isDriverSignedIn);
  const neighbourUnread = useQuery({
    queryKey: ['neighbour', 'unread'],
    queryFn: () => neighbourApi.unreadCount(),
    enabled: neighbourEnabled,
    refetchInterval: 30000,
    retry: false,
  }).data?.unread_count || 0;

  // A vendor/driver only gets a way back to their dashboard after explicitly
  // choosing to visit the marketplace, and only while browsing marketplace/shop pages.
  const isMarketplacePath =
    pathname === '/vendors' ||
    /^\/vendor\/[^/]+$/.test(pathname);
  // This header only shows outside the Vendor Dashboard, so a signed-in vendor
  // seeing it is visiting the marketplace: always offer the way back (also after a refresh).
  const showBackToVendor = vendorSignedIn;
  const showBackToDriver = driverSignedIn && driverMarketplaceMode && isMarketplacePath;
  const showBackToAdmin = adminSignedIn && isMarketplacePath;

  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);

  // Clicking anywhere outside the notifications or account dropdown (or pressing Esc) closes it.
  const notificationsRef = useRef(null);
  const userMenuRef = useRef(null);
  // "Switch account" from the account menu: its popup outlives the menu.
  const [switchOpen, setSwitchOpen] = useState(false);
  const closeSwitch = useCallback(() => setSwitchOpen(false), []);
  useEffect(() => {
    if (!isNotificationsOpen && !isUserMenuOpen) return undefined;
    const onPointerDown = (event) => {
      if (notificationsRef.current && !notificationsRef.current.contains(event.target)) {
        setIsNotificationsOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(event.target)) {
        setIsUserMenuOpen(false);
      }
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsNotificationsOpen(false);
        setIsUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isNotificationsOpen, isUserMenuOpen]);

  // Expose the live header height so sticky sub-headers (vendor tabs, checkout
  // summary) can offset themselves regardless of breakpoint/banner wrapping.
  const headerRef = useRef(null);
  useEffect(() => {
    const node = headerRef.current;
    if (!node) return undefined;
    const apply = () =>
      document.documentElement.style.setProperty('--app-header-h', `${node.offsetHeight}px`);
    apply();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(apply);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // The account button is shared by every signed-in role. Vendors/drivers take
  // precedence over a lingering customer session so they always reach their own pages.
  const accountRole = vendorSignedIn
    ? 'vendor'
    : driverSignedIn
      ? 'driver'
      : adminSignedIn
        ? 'admin'
        : isAuthenticated
          ? 'customer'
          : null;
  const accountName =
    accountRole === 'vendor' ? vendor?.name || 'Your Kitchen'
      : accountRole === 'driver' ? driver?.name || 'Delivery worker'
        : accountRole === 'admin' ? admin?.name || 'Administrator'
          : accountRole === 'customer' ? user?.name || 'Account'
            : '';
  const accountAvatar =
    accountRole === 'vendor' ? vendor?.avatar
      : accountRole === 'driver' ? driver?.avatar
        : accountRole === 'customer' ? user?.avatar
          : '';
  const accountSubtitle =
    accountRole === 'vendor' ? vendor?.ownerName || vendor?.type || 'Vendor account'
      : accountRole === 'driver' ? driver?.phone || 'Delivery worker account'
        : accountRole === 'admin' ? admin?.email || 'Admin account'
          : accountRole === 'customer' ? user?.phone
            : '';
  const accountInitials = String(accountName || 'U')
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const accountLinkClass =
    'flex items-center gap-2.5 px-4 py-2.5 text-sm text-stone-700 hover:bg-[#faf6f2] hover:text-[#542813] transition';

  const handleAccountLogout = () => {
    setIsUserMenuOpen(false);
    if (accountRole === 'vendor') vendorLogout?.();
    else if (accountRole === 'driver') driverLogout?.();
    else if (accountRole === 'admin') adminLogout?.();
    else logout();
  };

  return (
    <>
      {isAuthenticated && (
        <NotificationPopups
          notifications={notifications}
          loaded={notificationsLoaded}
          linkFor={(notification) => notificationLink(notification, 'customer')}
          onRead={(notification) => !notification.read && markRead(notification.id)}
        />
      )}
      <header ref={headerRef} className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-stone-200/80 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 sm:h-20 gap-2 sm:gap-4">
          
          {/* Logo */}
          <Link to="/" className="flex items-center gap-2 sm:gap-3 flex-shrink-0 group">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-gradient-to-br from-[#2b1206] via-[#481f0d] to-[#1c0a03] flex items-center justify-center text-white shadow-md shadow-[#2b1206]/25 group-hover:scale-105 group-hover:shadow-lg transition-all duration-300">
              <UtensilsCrossed className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.2] text-[#f7a23b]" />
            </div>
            <div className="min-w-0 hidden min-[420px]:block">
              <div className="font-extrabold text-lg sm:text-xl tracking-tight text-gray-900 group-hover:text-[#542813] transition-colors flex items-center gap-1.5">
                <span>Kitchen<span className="text-[#f28c18]">Link</span></span>
              </div>
              <p className="hidden sm:block text-[11px] text-stone-500 font-medium">Any Cook · Any Food · Anywhere</p>
            </div>
          </Link>

          {/* Search everything on KitchenLink (food, groceries, Marketplace, taxi, services, pages). */}
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            data-testid="header-search"
            className="hidden lg:flex flex-1 min-w-0 max-w-lg mx-2 items-center gap-3 pl-4 pr-3 py-2.5 rounded-full bg-[#faf6f2] border border-[#ebd7c5] text-sm text-stone-400 hover:border-[#f28c18] hover:bg-white transition text-left"
          >
            <Search className="w-4 h-4 text-stone-400 flex-shrink-0" aria-hidden="true" />
            <span className="flex-1 truncate">Search KitchenLink</span>
            <kbd className="hidden xl:inline text-[10px] font-bold text-stone-400 border border-stone-200 rounded-md px-1.5 py-0.5">/</kbd>
          </button>

          {/* Right Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 xl:gap-3 flex-shrink-0">

            {/* Driver portal. A driver sees a return button only on
                marketplace/shop pages after choosing to visit the marketplace.
                The vendor's return link now lives in the account menu. Guests
                may become vendors; signed-in customers see nothing. */}
            {showBackToDriver && (
              <Link
                to="/driver-dashboard"
                onClick={exitDriverMarketplace}
                className="hidden lg:flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-[#12301c] bg-[#f2f8ee] hover:bg-[#e6f2de] border border-[#d9e5d0] transition hover:-translate-y-0.5 hover:shadow-sm"
              >
                <Bike className="w-3.5 h-3.5 text-[#3b5327]" />
                <span>Back to Delivery Worker Dashboard</span>
              </Link>
            )}

            {/* My Neighbour: chats, people nearby and Nearby services, one tap away (every screen size). */}
            <Link
              to="/neighbour"
              aria-label="My Neighbour"
              data-testid="header-neighbour"
              className="theme-primary-pill relative flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-[#f28c18] to-[#e07b0c] hover:from-[#e07b0c] hover:to-[#c9690a] shadow-sm transition"
            >
              <Users className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">My Neighbour</span>
              {neighbourUnread > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 rounded-full bg-[#542813] text-white text-[9px] font-black flex items-center justify-center ring-2 ring-white">
                  {neighbourUnread > 99 ? '99+' : neighbourUnread}
                </span>
              )}
            </Link>

            <LanguageSwitch compact />

            {/* Light / dark screen, for everyone (signed in or not). */}
            <ThemeToggle className="w-9 h-9 sm:w-10 sm:h-10" />

            {/* Cart Trigger Button */}
            <button
              onClick={() => goToBasket(navigate)}
              className="theme-primary-pill relative flex items-center p-2.5 rounded-xl bg-[#faf6f2] hover:bg-[#f5ebe1] text-[#3d1b0c] border border-[#ebd7c5] transition group active:scale-95"
              aria-label="Basket"
              title="Basket"
            >
              <ShoppingBag className="w-4 h-4 group-hover:scale-110 text-[#6d391d] transition-transform" />
              {totalItemCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-gradient-to-r from-[#2b1206] to-[#542813] text-white text-[10px] flex items-center justify-center font-bold animate-soft-pulse">
                  {totalItemCount}
                </span>
              )}
            </button>


            {/* Notifications bell */}
            {isAuthenticated && (
              <div className="relative" ref={notificationsRef}>
                <button
                  onClick={() => {
                    setIsNotificationsOpen(!isNotificationsOpen);
                    setIsUserMenuOpen(false);
                  }}
                  aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
                  title="Notifications"
                  className="relative p-2.5 rounded-xl border border-gray-200 bg-white text-stone-600 hover:bg-[#faf6f2] hover:text-[#542813] transition"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 rounded-full bg-gradient-to-r from-[#2b1206] to-[#542813] text-white text-[9px] flex items-center justify-center font-bold">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {isNotificationsOpen && (
                  <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl shadow-xl border border-stone-100 z-50 animate-in fade-in zoom-in-95 duration-150">
                    <div className="flex items-center justify-between px-4 py-2.5 border-b border-stone-100">
                      <span className="text-xs font-black uppercase tracking-wider text-stone-500">
                        Notifications
                      </span>
                      {unreadCount > 0 && (
                        <button
                          onClick={markAllRead}
                          className="inline-flex items-center gap-1 text-[10px] font-bold text-[#542813] hover:text-[#2b1206]"
                        >
                          <CheckCheck className="w-3 h-3" />
                          Mark all read
                        </button>
                      )}
                    </div>

                    <div className="max-h-80 overflow-y-auto">
                      {notifications.length === 0 ? (
                        <p className="px-4 py-6 text-xs text-stone-500 text-center">
                          You have no notifications yet.
                        </p>
                      ) : (
                        notifications.map((notification) => (
                          <Link
                            key={notification.id}
                            to={notificationLink(notification, 'customer')}
                            onClick={() => {
                              if (!notification.read) markRead(notification.id);
                              setIsNotificationsOpen(false);
                            }}
                            className={`block px-4 py-3 border-b border-stone-50 hover:bg-[#faf6f2] transition ${
                              notification.read ? '' : 'bg-[#fffbf5]'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-xs font-bold text-gray-900">
                                {notification.title}
                              </span>
                              {!notification.read && (
                                <span className="w-2 h-2 rounded-full bg-[#542813] flex-shrink-0 mt-1" />
                              )}
                            </div>
                            <p className="text-[11px] text-stone-600 mt-0.5 leading-snug">
                              {notification.body}
                            </p>
                          </Link>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* User Account / Login (role aware: customer, vendor, driver) */}
            {accountRole ? (
              <div className="relative" ref={userMenuRef}>
                <button
                  onClick={() => {
                    setIsUserMenuOpen(!isUserMenuOpen);
                    setIsNotificationsOpen(false);
                  }}
                  aria-label={`Account menu for ${accountName}`}
                  title={accountName}
                  className="flex items-center rounded-full hover:ring-2 hover:ring-[#8a5332]/40 transition active:scale-95"
                >
                  <FadeImage
                    src={accountAvatar}
                    alt={accountName}
                    priority
                    className="w-9 h-9 rounded-full object-cover ring-2 ring-[#8a5332]/30"
                    fallback={
                      <span className="w-9 h-9 rounded-full bg-[#542813] text-white ring-2 ring-[#8a5332]/30 flex items-center justify-center text-xs font-black">
                        {accountInitials}
                      </span>
                    }
                  />
                </button>

                {isUserMenuOpen && (
                  <div className="absolute right-0 mt-2 w-60 bg-white rounded-2xl shadow-xl border border-stone-100 py-2 z-50 animate-in fade-in zoom-in-95 duration-150">
                    <div className="px-4 py-2 border-b border-stone-100">
                      <p className="text-sm font-bold text-gray-900 truncate">{accountName}</p>
                      <p className="text-xs text-stone-500 truncate">{accountSubtitle}</p>
                    </div>

                    {accountRole === 'customer' && (
                      <div className="px-3 pt-2.5 pb-1.5">
                        <SwitchAccountButton className="w-full" onClick={() => { setIsUserMenuOpen(false); setSwitchOpen(true); }} />
                      </div>
                    )}

                    {accountRole === 'customer' && (
                      <>
                        <Link to="/orders" onClick={() => setIsUserMenuOpen(false)} className={accountLinkClass}>
                          <ListOrdered className="w-4 h-4 text-stone-400" />
                          <span>My orders</span>
                        </Link>
                        <Link to="/profile" onClick={() => setIsUserMenuOpen(false)} className={accountLinkClass}>
                          <User className="w-4 h-4 text-stone-400" />
                          <span>My account</span>
                        </Link>
                        <Link to="/profile?tab=saved" onClick={() => setIsUserMenuOpen(false)} className={accountLinkClass}>
                          <Heart className="w-4 h-4 text-rose-500" />
                          <span>Saved dishes</span>
                        </Link>
                        <Link to="/advertise" onClick={() => setIsUserMenuOpen(false)} className={accountLinkClass}>
                          <Megaphone className="w-4 h-4 text-stone-400" />
                          <span>My adverts</span>
                        </Link>
                        <Link to="/profile#my-accounts" onClick={() => setIsUserMenuOpen(false)} className={accountLinkClass}>
                          <Repeat2 className="w-4 h-4 text-stone-400" />
                          <span>My accounts</span>
                        </Link>
                        <Link to="/support" onClick={() => setIsUserMenuOpen(false)} className={accountLinkClass}>
                          <LifeBuoy className="w-4 h-4 text-stone-400" />
                          <span>Help</span>
                          {chatUnread > 0 && (
                            <span className="ml-auto min-w-5 h-5 px-1.5 rounded-full bg-[#542813] text-white text-[10px] font-black flex items-center justify-center">
                              {chatUnread}
                            </span>
                          )}
                        </Link>
                        <Link to="/special-deliveries" onClick={() => setIsUserMenuOpen(false)} className={accountLinkClass}>
                          <Truck className="w-4 h-4 text-stone-400" />
                          <span>Big event orders</span>
                        </Link>
                      </>
                    )}

                    {accountRole === 'vendor' && (
                      <>
                        {showBackToVendor && (
                          <Link
                            to="/vendor-dashboard"
                            onClick={() => {
                              setIsUserMenuOpen(false);
                              exitMarketplace();
                            }}
                            className={accountLinkClass}
                          >
                            <Store className="w-4 h-4 text-stone-400" />
                            <span>Back to Vendor Dashboard</span>
                          </Link>
                        )}
                        <Link to="/vendor-dashboard/orders" onClick={() => setIsUserMenuOpen(false)} className={accountLinkClass}>
                          <ListOrdered className="w-4 h-4 text-stone-400" />
                          <span>Order History</span>
                        </Link>
                        <Link to="/vendor-dashboard/profile" onClick={() => setIsUserMenuOpen(false)} className={accountLinkClass}>
                          <User className="w-4 h-4 text-stone-400" />
                          <span>Profile</span>
                        </Link>
                        <Link to="/vendor-dashboard/wallet" onClick={() => setIsUserMenuOpen(false)} className={accountLinkClass}>
                          <Wallet className="w-4 h-4 text-stone-400" />
                          <span>Earnings</span>
                        </Link>
                        {vendor?.id && (
                          <Link
                            to={`/vendor/${vendor.id}`}
                            onClick={() => {
                              setIsUserMenuOpen(false);
                              enterMarketplace();
                            }}
                            className={accountLinkClass}
                          >
                            <ExternalLink className="w-4 h-4 text-stone-400" />
                            <span>View public storefront</span>
                          </Link>
                        )}
                      </>
                    )}

                    {accountRole === 'driver' && (
                      <>
                        {showBackToDriver && (
                          <Link
                            to="/driver-dashboard"
                            onClick={() => {
                              setIsUserMenuOpen(false);
                              exitDriverMarketplace();
                            }}
                            className={accountLinkClass}
                          >
                            <Bike className="w-4 h-4 text-stone-400" />
                            <span>Back to Delivery Worker Dashboard</span>
                          </Link>
                        )}
                        <Link to="/driver-dashboard" onClick={() => setIsUserMenuOpen(false)} className={accountLinkClass}>
                          <LayoutDashboard className="w-4 h-4 text-stone-400" />
                          <span>Dashboard</span>
                        </Link>
                        <Link to="/driver-dashboard/active" onClick={() => setIsUserMenuOpen(false)} className={accountLinkClass}>
                          <Navigation className="w-4 h-4 text-stone-400" />
                          <span>Active Delivery</span>
                        </Link>
                        <Link to="/driver-dashboard/history" onClick={() => setIsUserMenuOpen(false)} className={accountLinkClass}>
                          <History className="w-4 h-4 text-stone-400" />
                          <span>Delivery History</span>
                        </Link>
                        <Link to="/driver-dashboard/earnings" onClick={() => setIsUserMenuOpen(false)} className={accountLinkClass}>
                          <Wallet className="w-4 h-4 text-stone-400" />
                          <span>Earnings</span>
                        </Link>
                        <Link to="/driver-dashboard/profile" onClick={() => setIsUserMenuOpen(false)} className={accountLinkClass}>
                          <Settings className="w-4 h-4 text-stone-400" />
                          <span>Profile &amp; Settings</span>
                        </Link>
                      </>
                    )}

                    {['customer', 'vendor', 'driver'].includes(accountRole) && neighbourEnabled && (
                      <Link to="/neighbour" onClick={() => setIsUserMenuOpen(false)} className={accountLinkClass}>
                        <Users className="w-4 h-4 text-stone-400" />
                        <span>My Neighbour</span>
                        {neighbourUnread > 0 && (
                          <span className="ml-auto min-w-5 h-5 px-1.5 rounded-full bg-[#542813] text-white text-[10px] font-black flex items-center justify-center">
                            {neighbourUnread}
                          </span>
                        )}
                      </Link>
                    )}

                    {accountRole === 'admin' && (
                      <>
                        {showBackToAdmin && (
                          <Link to="/admin-dashboard" onClick={() => setIsUserMenuOpen(false)} className={accountLinkClass}>
                            <LayoutDashboard className="w-4 h-4 text-stone-400" />
                            <span>Back to Admin Panel</span>
                          </Link>
                        )}
                        <Link to="/admin-dashboard" onClick={() => setIsUserMenuOpen(false)} className={accountLinkClass}>
                          <ShieldCheck className="w-4 h-4 text-stone-400" />
                          <span>Admin Dashboard</span>
                        </Link>
                        <Link to="/admin-dashboard/settings" onClick={() => setIsUserMenuOpen(false)} className={accountLinkClass}>
                          <Settings className="w-4 h-4 text-stone-400" />
                          <span>Panel Settings</span>
                        </Link>
                      </>
                    )}

                    <div className="border-t border-stone-100 my-1"></div>
                    <div className="px-4 py-2 flex items-center justify-between text-sm text-stone-700"><span>Dark screen</span><ThemeToggle /></div>

                    <button
                      onClick={handleAccountLogout}
                      className="w-full text-left flex items-center gap-2.5 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 transition"
                    >
                      <LogOut className="w-4 h-4 text-red-500" />
                      <span>Sign out</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  to="/login"
                  className="flex items-center gap-1.5 px-4 sm:px-5 py-2.5 rounded-full bg-[#3d1b0c] hover:bg-[#2b1206] text-white font-bold text-xs sm:text-sm shadow-md shadow-[#2b1206]/20 transition-all active:scale-95"
                >
                  <User className="w-4 h-4 text-[#f7a23b]" />
                  <span>Sign in</span>
                </Link>
              </div>
            )}

          </div>

        </div>
        {/* The site search on phones and tablets, a row of its own so nothing in the row above moves
            (wide screens have the box inside the row). */}
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          aria-label="Search KitchenLink"
          data-testid="header-search-button"
          className="lg:hidden w-full mb-2.5 flex items-center gap-2.5 pl-4 pr-3 py-2 rounded-full bg-[#faf6f2] border border-[#ebd7c5] text-sm text-stone-400 hover:border-[#f28c18] transition text-left"
        >
          <Search className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
          <span className="truncate">Search KitchenLink</span>
        </button>

        {showBackToDriver && (
          <div className="lg:hidden pb-3">
            <Link to="/driver-dashboard" onClick={exitDriverMarketplace} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-[#12301c] bg-[#f2f8ee] border border-[#d9e5d0]">
              <Bike className="w-3.5 h-3.5 text-[#3b5327]" />
              <span>Driver Dashboard</span>
            </Link>
          </div>
        )}

      </div>
    </header>
      {searchOpen && <SiteSearchDialog onClose={() => setSearchOpen(false)} />}
    {switchOpen && <SwitchAccountDialog onClose={closeSwitch} />}
    </>
  );
}
