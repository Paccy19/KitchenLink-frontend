import React, { Suspense, lazy, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import Navbar from './components/common/Navbar';
import Footer from './components/common/Footer';
import BottomNav from './components/common/BottomNav';
import TabbedAdminPage from './components/admin-dashboard/TabbedAdminPage';
import CartDrawer from './components/cart/CartDrawer';
import AuthModal from './components/auth/AuthModal';
import ErrorBoundary from './components/common/ErrorBoundary';
import ScrollManager from './components/common/ScrollManager';
import ThemeToggle from './components/common/ThemeToggle';
import { HomeFeedSkeleton } from './components/common/Skeleton';
import { loadCheckoutPage, loadVendorPage, loadVendorsPage, preloadCustomerPages } from './utils/preload';

import HomePage from './pages/HomePage';

// Route-level code splitting for the heavier screens.
const VendorsPage = lazy(loadVendorsPage);
const VendorsMapPage = lazy(() => import('./pages/VendorsMapPage'));

/** Kitchens: the list, or the same kitchens on a map (?view=map). */
function KitchensPage() {
  const [params] = useSearchParams();
  return params.get('view') === 'map' ? <VendorsMapPage /> : <VendorsPage />;
}

/** An old address: the same query string, plus what the new page needs. */
function KeepQueryRedirect({ to, add = {} }) {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  for (const [k, v] of Object.entries(add)) params.set(k, v);
  const query = params.toString();
  return <Navigate to={query ? `${to}?${query}` : to} replace />;
}
const VendorPage = lazy(loadVendorPage);
const CheckoutPage = lazy(loadCheckoutPage);
const EventOrderPage = lazy(() => import('./pages/EventOrderPage'));
const OrderTrackingPage = lazy(() => import('./pages/OrderTrackingPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const OrdersHistoryPage = lazy(() => import('./pages/OrdersHistoryPage'));
const SupportPage = lazy(() => import('./pages/SupportPage'));
const NeighbourPage = lazy(() => import('./pages/NeighbourPage'));
const VendorMessagesPage = lazy(() => import('./pages/vendor/VendorMessagesPage'));
// Big-event delivery: coverage, special delivery negotiations, admin pricing.
const SpecialDeliveriesPage = lazy(() => import('./pages/SpecialDeliveriesPage'));
const SpecialDeliveryPage = lazy(() => import('./pages/SpecialDeliveryPage'));
const VendorDeliveryCoveragePage = lazy(() => import('./pages/vendor/VendorDeliveryCoveragePage'));
const VendorSpecialDeliveriesPage = lazy(() => import('./pages/vendor/VendorSpecialDeliveriesPage'));
const AdminDeliveryManagementPage = lazy(() => import('./pages/admin/AdminDeliveryManagementPage'));
const AdminChatsPage = lazy(() => import('./pages/admin/AdminChatsPage'));
const AdminNeighbourReportsPage = lazy(() => import('./pages/admin/AdminNeighbourReportsPage'));

// Vendor dashboard (separate shell without the customer chrome).
const VendorLayout = lazy(() => import('./components/vendor-dashboard/VendorLayout'));
const VendorOverviewPage = lazy(() => import('./pages/vendor/VendorOverviewPage'));
const VendorOrdersPage = lazy(() => import('./pages/vendor/VendorOrdersPage'));
const VendorMenuPage = lazy(() => import('./pages/vendor/VendorMenuPage'));
const VendorWalletPage = lazy(() => import('./pages/vendor/VendorWalletPage'));
const VendorNotificationsPage = lazy(() => import('./pages/vendor/VendorNotificationsPage'));
const VendorProfilePage = lazy(() => import('./pages/vendor/VendorProfilePage'));
const VendorSupportPage = lazy(() => import('./pages/vendor/VendorSupportPage'));
const VendorRegisterPage = lazy(() => import('./pages/vendor/VendorRegisterPage'));
const VendorKitchenQueuePage = lazy(() => import('./pages/vendor/VendorKitchenQueuePage'));
const VendorServicePage = lazy(() => import('./pages/vendor/VendorServicePage'));
const VendorTablesPage = lazy(() => import('./pages/vendor/VendorTablesPage'));
const VendorInvoicesPage = lazy(() => import('./pages/vendor/VendorInvoicesPage'));
const VendorDepartmentsPage = lazy(() => import('./pages/vendor/VendorDepartmentsPage'));
const VendorStaffPage = lazy(() => import('./pages/vendor/VendorStaffPage'));
const VendorInventoryPage = lazy(() => import('./pages/vendor/VendorInventoryPage'));
const VendorReportsPage = lazy(() => import('./pages/vendor/VendorReportsPage'));
const VendorActivityPage = lazy(() => import('./pages/vendor/VendorActivityPage'));
const VendorOperationsPage = lazy(() => import('./pages/vendor/VendorOperationsPage'));
const TableMenuPage = lazy(() => import('./pages/TableMenuPage'));
const VendorInboxPage = lazy(() => import('./pages/vendor/VendorInboxPage'));
const VendorTeamQueuePage = lazy(() => import('./pages/vendor/VendorTeamQueuePage'));
const VendorCustomersPage = lazy(() => import('./pages/vendor/VendorCustomersPage'));
const VendorReservationsPage = lazy(() => import('./pages/vendor/VendorReservationsPage'));
const VendorFloorPage = lazy(() => import('./pages/vendor/VendorFloorPage'));
const VendorMyTablesPage = lazy(() => import('./pages/vendor/VendorMyTablesPage'));
const VendorTakeOrderPage = lazy(() => import('./pages/vendor/VendorTakeOrderPage'));
const VendorPackingPage = lazy(() => import('./pages/vendor/VendorPackingPage'));
const VendorDeliveriesPage = lazy(() => import('./pages/vendor/VendorDeliveriesPage'));
const BookingPage = lazy(() => import('./pages/BookingPage'));
const VendorPromotionsPage = lazy(() => import('./pages/vendor/VendorPromotionsPage'));
const VendorFinancePage = lazy(() => import('./pages/vendor/VendorFinancePage'));
const VendorCashierPage = lazy(() => import('./pages/vendor/VendorCashierPage'));
const VendorHostsPage = lazy(() => import('./pages/vendor/VendorHostsPage'));

// Driver app (separate shell without the customer chrome).
const DriverLayout = lazy(() => import('./components/driver-dashboard/DriverLayout'));
const DriverRegisterPage = lazy(() => import('./pages/driver/DriverRegisterPage'));
const DriverDashboardPage = lazy(() => import('./pages/driver/DriverDashboardPage'));
const DriverActiveDeliveryPage = lazy(() => import('./pages/driver/DriverActiveDeliveryPage'));
const DriverHistoryPage = lazy(() => import('./pages/driver/DriverHistoryPage'));
const DriverEarningsPage = lazy(() => import('./pages/driver/DriverEarningsPage'));
const DriverProfilePage = lazy(() => import('./pages/driver/DriverProfilePage'));
const DriverSupportPage = lazy(() => import('./pages/driver/DriverSupportPage'));

// Admin panel (separate shell without the customer chrome).
const AdminLayout = lazy(() => import('./components/admin-dashboard/AdminLayout'));
const AdminOverviewPage = lazy(() => import('./pages/admin/AdminOverviewPage'));
const AdminUsersPage = lazy(() => import('./pages/admin/AdminUsersPage'));
const AdminVendorsPage = lazy(() => import('./pages/admin/AdminVendorsPage'));
const AdminDriversPage = lazy(() => import('./pages/admin/AdminDriversPage'));
const AdminTaxiDriversPage = lazy(() => import('./pages/admin/AdminTaxiDriversPage'));
const AdminOrdersPage = lazy(() => import('./pages/admin/AdminOrdersPage'));
const AdminDeliveriesPage = lazy(() => import('./pages/admin/AdminDeliveriesPage'));
const AdminPaymentsPage = lazy(() => import('./pages/admin/AdminPaymentsPage'));
const AdminPayoutsPage = lazy(() => import('./pages/admin/AdminPayoutsPage'));
const AdminNeighbourServicesPage = lazy(() => import('./pages/admin/AdminNeighbourServicesPage'));
const AdminPlatformWalletPage = lazy(() => import('./pages/admin/AdminPlatformWalletPage'));
const AdminCategoriesPage = lazy(() => import('./pages/admin/AdminCategoriesPage'));
const AdminMarketplaceCatalogPage = lazy(() => import('./pages/admin/AdminMarketplaceCatalogPage'));
const AdminComplaintsPage = lazy(() => import('./pages/admin/AdminComplaintsPage'));
const AdminRefundsPage = lazy(() => import('./pages/admin/AdminRefundsPage'));
const AdminHostsPage = lazy(() => import('./pages/admin/AdminHostsPage'));
const AdminAnalyticsPage = lazy(() => import('./pages/admin/AdminAnalyticsPage'));
const AdminAuditPage = lazy(() => import('./pages/admin/AdminAuditPage'));
const AdminSettingsPage = lazy(() => import('./pages/admin/AdminSettingsPage'));
const AdminTeamPage = lazy(() => import('./pages/admin/AdminTeamPage'));
const AdminPlatformBooksPage = lazy(() => import('./pages/admin/AdminPlatformBooksPage'));
const AdminInvitePage = lazy(() => import('./pages/admin/AdminInvitePage'));
const UnifiedLoginPage = lazy(() => import('./pages/UnifiedLoginPage'));
const NeighbourJoinPage = lazy(() => import('./pages/NeighbourJoinPage'));
const NeighbourServicesPage = lazy(() => import('./pages/NeighbourServicesPage'));
const HostDashboardPage = lazy(() => import('./pages/HostDashboardPage'));
const JoinPage = lazy(() => import('./pages/JoinPage'));
// Optional kitchen modules (store, programmes, report builder, module settings).
const VendorModulesPage = lazy(() => import('./pages/vendor/VendorModulesPage'));
const VendorStorePage = lazy(() => import('./pages/vendor/VendorStorePage'));
const VendorProgrammesPage = lazy(() => import('./pages/vendor/VendorProgrammesPage'));
const VendorBigEventsPage = lazy(() => import('./pages/vendor/VendorBigEventsPage'));
const VendorBookingsPage = lazy(() => import('./pages/vendor/VendorBookingsPage'));
const VendorReportBuilderPage = lazy(() => import('./pages/vendor/VendorReportBuilderPage'));
const AdminModulesPage = lazy(() => import('./pages/admin/AdminModulesPage'));
const StorefrontPage = lazy(() => import('./pages/StorefrontPage'));
const GroceriesPage = lazy(() => import('./pages/GroceriesPage'));
const MarketplacePage = lazy(() => import('./pages/MarketplacePage'));
const TaxiPage = lazy(() => import('./pages/TaxiPage'));
const TaxiBookingsPage = lazy(() => import('./pages/taxi/TaxiBookingsPage'));
const TaxiBookingPage = lazy(() => import('./pages/taxi/TaxiBookingPage'));
const TaxiDrivePage = lazy(() => import('./pages/taxi/TaxiDrivePage'));
const TaxiJourneyFormPage = lazy(() => import('./pages/taxi/TaxiJourneyFormPage'));
const TaxiDriverJourneyPage = lazy(() => import('./pages/taxi/TaxiDriverJourneyPage'));
const TaxiEarningsPage = lazy(() => import('./pages/taxi/TaxiEarningsPage'));
const TaxiSharedPage = lazy(() => import('./pages/taxi/TaxiSharedPage'));
const AdminTaxiPages = lazy(() => import('./pages/admin/AdminTaxiPages'));
const AdminGroceryProductsPage = lazy(() => import('./pages/admin/AdminGroceryProductsPage'));
const ProgrammesPage = lazy(() => import('./pages/ProgrammesPage'));
const MyProgrammesPage = lazy(() => import('./pages/MyProgrammesPage'));

export default function App() {
  const location = useLocation();
  const isDriverArea = location.pathname.startsWith('/driver-');
  const isAdminArea = location.pathname.startsWith('/admin-');
  const isVendorArea =
    location.pathname.startsWith('/vendor-dashboard') ||
    location.pathname.startsWith('/vendor-login') ||
    isDriverArea ||
    isAdminArea;

  // Every area now offers dark mode, each with its own palette scope.
  const themeScope = isDriverArea ? 'app-theme-driver' : isAdminArea ? 'app-theme-admin' : 'app-theme';

  // Customers get the kitchen, kitchens list and checkout pages ready in the
  // background; staff dashboards don't need them.
  useEffect(() => {
    if (!isVendorArea) preloadCustomerPages();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`min-h-screen flex flex-col ${isDriverArea || isAdminArea ? 'bg-gray-50/50' : 'kl-canvas'} ${themeScope}`}>
      <ScrollManager />
      {!isVendorArea && <Navbar />}

      <main className="flex-1">
        <ErrorBoundary>
          <Suspense
            fallback={
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
                <HomeFeedSkeleton />
              </div>
            }
          >
            <Routes>
              <Route path="/" element={<HomePage />} />
              {/* One Kitchens page with a List / Map switch (?view=map). */}
              <Route path="/vendors" element={<KitchensPage />} />
              <Route path="/groceries" element={<GroceriesPage />} />
              <Route path="/marketplace" element={<MarketplacePage />} />
              <Route path="/taxi" element={<TaxiPage />} />
              <Route path="/taxi/bookings" element={<TaxiBookingsPage />} />
              <Route path="/taxi/bookings/:bookingId" element={<TaxiBookingPage />} />
              <Route path="/taxi/drive" element={<TaxiDrivePage />} />
              <Route path="/taxi/drive/new" element={<TaxiJourneyFormPage />} />
              <Route path="/taxi/drive/journeys/:journeyId" element={<TaxiDriverJourneyPage />} />
              <Route path="/taxi/drive/earnings" element={<TaxiEarningsPage />} />
              <Route path="/taxi/shared/:token" element={<TaxiSharedPage />} />
              <Route path="/vendors/map" element={<KeepQueryRedirect to="/vendors" add={{ view: 'map' }} />} />
              <Route path="/vendor/:vendorId" element={<VendorPage />} />
              <Route path="/vendor/:vendorId/store" element={<StorefrontPage />} />
              <Route path="/vendor/:vendorId/programmes" element={<ProgrammesPage />} />
              <Route path="/my-programmes" element={<MyProgrammesPage />} />
              <Route path="/checkout" element={<CheckoutPage />} />
              {/* A table's QR code: the kitchen's whole menu, ordering for that table. */}
              <Route path="/menu/:token" element={<TableMenuPage />} />
              <Route path="/booking/:token" element={<BookingPage />} />
              <Route path="/event-order/:vendorId" element={<EventOrderPage />} />
              <Route path="/track" element={<OrderTrackingPage />} />
              <Route path="/track/:orderId" element={<OrderTrackingPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/host-dashboard" element={<HostDashboardPage />} />
              <Route path="/orders" element={<OrdersHistoryPage />} />
              {/* Saved dishes live in My account; Messages live in Help. */}
              <Route path="/wishlist" element={<Navigate to="/profile?tab=saved" replace />} />
              <Route path="/support" element={<SupportPage />} />
              <Route path="/neighbour" element={<NeighbourPage />} />
              <Route path="/neighbour/join" element={<NeighbourJoinPage />} />
              <Route path="/neighbour/services" element={<NeighbourServicesPage />} />
              <Route path="/messages" element={<KeepQueryRedirect to="/support" add={{ tab: 'kitchens' }} />} />
              <Route path="/special-deliveries" element={<SpecialDeliveriesPage />} />
              <Route path="/special-deliveries/:requestId" element={<SpecialDeliveryPage />} />
              <Route path="/login" element={<UnifiedLoginPage />} />
              {/* Sign in also makes new accounts: no separate sign-up page. */}
              <Route path="/signup" element={<Navigate to="/login" replace />} />
              <Route path="/register" element={<Navigate to="/login" replace />} />
              {/* Join KitchenLink: pick what to sign up for. */}
              <Route path="/join" element={<JoinPage />} />
              <Route path="/vendor-register" element={<VendorRegisterPage />} />
              <Route path="/vendor-login" element={<Navigate to="/login" replace />} />
              <Route path="/driver-register" element={<DriverRegisterPage />} />
              <Route path="/driver-login" element={<Navigate to="/login" replace />} />
              <Route path="/admin-login" element={<Navigate to="/login" replace />} />
              <Route path="/admin-verify" element={<Navigate to="/login" replace />} />
              <Route path="/admin-invite" element={<AdminInvitePage />} />

              <Route path="/admin-dashboard" element={<AdminLayout />}>
                <Route index element={<AdminOverviewPage />} />
                <Route path="orders" element={<AdminOrdersPage />} />
                {/* Related lists as tabs of one page (the tab is in the path). */}
                <Route path="deliveries/:tab?" element={<TabbedAdminPage base="deliveries" tabs={[
                  { key: 'live', label: 'Live deliveries', permission: 'deliveries:read', element: <AdminDeliveriesPage /> },
                  { key: 'big-events', label: 'Big events', permission: 'deliveries:read', element: <AdminDeliveryManagementPage /> },
                ]} />} />
                <Route path="people/:tab?" element={<TabbedAdminPage base="people" tabs={[
                  { key: 'kitchens', label: 'Kitchens & shops', permission: 'vendors:read', element: <AdminVendorsPage /> },
                  { key: 'grocery-products', label: 'Grocery products', permission: 'vendors:read', element: <AdminGroceryProductsPage /> },
                  { key: 'delivery-workers', label: 'Delivery workers', permission: 'drivers:read', element: <AdminDriversPage /> },
                  { key: 'taxi-drivers', label: 'Taxi drivers', permission: 'drivers:read', element: <AdminTaxiDriversPage /> },
                  { key: 'customers', label: 'Customers', permission: 'users:read', element: <AdminUsersPage /> },
                ]} />} />
                <Route path="taxi/:tab?" element={<TabbedAdminPage base="taxi" tabs={[
                  { key: 'overview', label: 'Overview', permission: 'drivers:read', element: <AdminTaxiPages tab="overview" /> },
                  { key: 'journeys', label: 'Journeys', permission: 'drivers:read', element: <AdminTaxiPages tab="journeys" /> },
                  { key: 'bookings', label: 'Bookings & disputes', permission: 'drivers:read', element: <AdminTaxiPages tab="bookings" /> },
                  { key: 'reports', label: 'Safety reports', permission: 'complaints:read', element: <AdminTaxiPages tab="reports" /> },
                  { key: 'payouts', label: 'Driver payouts', permission: 'payouts:read', element: <AdminTaxiPages tab="payouts" /> },
                  { key: 'drivers', label: 'Drivers', permission: 'drivers:read', element: <AdminTaxiPages tab="drivers" /> },
                ]} />} />
                <Route path="kitchen-setup/:tab?" element={<TabbedAdminPage base="kitchen-setup" tabs={[
                  { key: 'categories', label: 'Food categories', permission: 'categories:read', element: <AdminCategoriesPage /> },
                  { key: 'modules', label: 'Kitchen modules', permission: 'vendors:read', element: <AdminModulesPage /> },
                ]} />} />
                <Route path="marketplace/:tab?" element={<TabbedAdminPage base="marketplace" tabs={[
                  { key: 'categories', label: 'Categories', permission: 'categories:read', element: <AdminMarketplaceCatalogPage tab="categories" /> },
                  { key: 'attributes', label: 'Attributes', permission: 'categories:read', element: <AdminMarketplaceCatalogPage tab="attributes" /> },
                  { key: 'requests', label: 'Shop requests', permission: 'categories:read', element: <AdminMarketplaceCatalogPage tab="requests" /> },
                ]} />} />
                <Route path="support/:tab?" element={<TabbedAdminPage base="support" tabs={[
                  { key: 'requests', label: 'Help requests', permission: 'complaints:read', element: <AdminComplaintsPage /> },
                  { key: 'chats', label: 'Customer–kitchen chats', permission: 'chats:read', element: <AdminChatsPage /> },
                  { key: 'neighbour', label: 'My Neighbour reports', permission: 'neighbour:read', element: <AdminNeighbourReportsPage /> },
                ]} />} />
                <Route path="money/:tab?" element={<TabbedAdminPage base="money" tabs={[
                  { key: 'payments', label: 'Payments', permission: 'payments:read', element: <AdminPaymentsPage /> },
                  { key: 'refunds', label: 'Refunds', permission: 'refunds:read', element: <AdminRefundsPage /> },
                  { key: 'payouts', label: 'Payouts', permission: 'payouts:read', element: <AdminPayoutsPage /> },
                  { key: 'service-bookings', label: 'Service bookings', permission: 'neighbour:read', element: <AdminNeighbourServicesPage tab="bookings" /> },
                  { key: 'service-payouts', label: 'Service payouts', permission: 'payouts:read', element: <AdminNeighbourServicesPage tab="payouts" /> },
                  { key: 'books', label: 'Platform books', permission: 'wallet:read', element: <AdminPlatformBooksPage /> },
                ]} />} />
                {/* Old addresses (links, bookmarks, notifications) open the new tab. */}
                <Route path="delivery-management" element={<KeepQueryRedirect to="/admin-dashboard/deliveries/big-events" />} />
                <Route path="vendors" element={<KeepQueryRedirect to="/admin-dashboard/people/kitchens" />} />
                <Route path="drivers" element={<KeepQueryRedirect to="/admin-dashboard/people/delivery-workers" />} />
                <Route path="users" element={<KeepQueryRedirect to="/admin-dashboard/people/customers" />} />
                <Route path="categories" element={<KeepQueryRedirect to="/admin-dashboard/kitchen-setup/categories" />} />
                <Route path="modules" element={<KeepQueryRedirect to="/admin-dashboard/kitchen-setup/modules" />} />
                <Route path="complaints" element={<KeepQueryRedirect to="/admin-dashboard/support/requests" />} />
                <Route path="chats" element={<KeepQueryRedirect to="/admin-dashboard/support/chats" />} />
                <Route path="payments" element={<KeepQueryRedirect to="/admin-dashboard/money/payments" />} />
                <Route path="refunds" element={<KeepQueryRedirect to="/admin-dashboard/money/refunds" />} />
                <Route path="payouts" element={<KeepQueryRedirect to="/admin-dashboard/money/payouts" />} />
                <Route path="books" element={<KeepQueryRedirect to="/admin-dashboard/money/books" />} />
                <Route path="platform" element={<AdminPlatformWalletPage />} />
                <Route path="analytics" element={<AdminAnalyticsPage />} />
                <Route path="partnerships" element={<AdminHostsPage />} />
                <Route path="team" element={<AdminTeamPage />} />
                <Route path="audit" element={<AdminAuditPage />} />
                <Route path="settings" element={<Navigate to="profile" replace />} />
                <Route path="settings/:section" element={<AdminSettingsPage />} />
              </Route>

              <Route path="/driver-dashboard" element={<DriverLayout />}>
                <Route index element={<DriverDashboardPage />} />
                <Route path="active" element={<DriverActiveDeliveryPage />} />
                <Route path="history" element={<DriverHistoryPage />} />
                <Route path="earnings" element={<DriverEarningsPage />} />
                <Route path="profile" element={<DriverProfilePage />} />
                <Route path="support" element={<DriverSupportPage />} />
                <Route path="neighbour" element={<NeighbourPage />} />
              </Route>

              <Route path="/vendor-dashboard" element={<VendorLayout />}>
                <Route index element={<VendorOverviewPage />} />
                <Route path="orders" element={<VendorOrdersPage />} />
                <Route path="menu" element={<VendorMenuPage />} />
                <Route path="wallet" element={<VendorWalletPage />} />
                <Route path="notifications" element={<VendorNotificationsPage />} />
                <Route path="profile" element={<VendorProfilePage />} />
                <Route path="profile/:section" element={<VendorProfilePage />} />
                <Route path="support" element={<VendorSupportPage />} />
                <Route path="messages" element={<VendorMessagesPage />} />
                <Route path="neighbour" element={<NeighbourPage />} />
                <Route path="big-events" element={<VendorBigEventsPage />} />
                <Route path="host-partnerships" element={<VendorHostsPage />} />
                <Route path="bookings" element={<VendorBookingsPage />} />
                <Route path="special-deliveries" element={<VendorSpecialDeliveriesPage />} />
                <Route path="delivery-coverage" element={<VendorDeliveryCoveragePage />} />
                <Route path="kitchen" element={<VendorKitchenQueuePage />} />
                <Route path="service" element={<VendorServicePage />} />
                <Route path="tables" element={<VendorTablesPage />} />
                <Route path="invoices" element={<VendorInvoicesPage />} />
                <Route path="departments" element={<VendorDepartmentsPage />} />
                <Route path="staff" element={<VendorStaffPage />} />
                <Route path="inventory" element={<VendorInventoryPage />} />
                <Route path="reports" element={<VendorReportsPage />} />
                <Route path="activity" element={<VendorActivityPage />} />
                <Route path="operations" element={<VendorOperationsPage />} />
                <Route path="inbox" element={<VendorTeamQueuePage />} />
                <Route path="team-messages" element={<VendorInboxPage />} />
                <Route path="customers" element={<VendorCustomersPage />} />
                <Route path="reservations" element={<VendorReservationsPage />} />
                <Route path="floor" element={<VendorFloorPage />} />
                <Route path="my-tables" element={<VendorMyTablesPage />} />
                <Route path="take-order" element={<VendorTakeOrderPage />} />
                <Route path="packing" element={<VendorPackingPage />} />
                <Route path="deliveries" element={<VendorDeliveriesPage />} />
                <Route path="promotions" element={<VendorPromotionsPage />} />
                <Route path="finance" element={<VendorFinancePage />} />
                <Route path="cashier" element={<VendorCashierPage />} />
                <Route path="modules" element={<VendorModulesPage />} />
                <Route path="store" element={<VendorStorePage />} />
                <Route path="programmes" element={<VendorProgrammesPage />} />
                <Route path="report-builder" element={<VendorReportBuilderPage />} />
              </Route>

              <Route path="*" element={<HomePage />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </main>

      {(location.pathname.startsWith('/vendor-login') ||
        location.pathname.startsWith('/driver-login') ||
        location.pathname.startsWith('/driver-register') ||
        location.pathname.startsWith('/admin-login') ||
        location.pathname.startsWith('/admin-verify') ||
        location.pathname.startsWith('/admin-invite')) && (
        <ThemeToggle className="fixed top-4 right-4 z-50 shadow-md" />
      )}

      {!isVendorArea && <CartDrawer />}
      {!isVendorArea && <AuthModal />}
      {!isVendorArea && <Footer />}
      {!isVendorArea && <BottomNav />}
    </div>
  );
}
