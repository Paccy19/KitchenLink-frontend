import {
  ListTree,
  CarFront,
  LayoutDashboard,
  ClipboardList,
  Bike,
  Users,
  CreditCard,
  MessageSquareWarning,
  BarChart3,
  ScrollText,
  Settings,
  Landmark,
  UsersRound,
  Puzzle,
  Handshake,
  Crown,
  Scissors,
  Megaphone,
} from 'lucide-react';

/**
 * The pages inside each tabbed menu item (`/admin-dashboard/<base>/<key>`).
 * App.jsx shows them as tabs over the page; the sidebar lists them in a dropdown.
 */
export const ADMIN_TABS = {
  'nearby-services': [
    { key: 'categories', label: 'Categories', permission: 'neighbour:read' },
    { key: 'templates', label: 'Default services', permission: 'neighbour:read' },
    { key: 'custom', label: 'Services to review', permission: 'neighbour:read' },
    { key: 'vehicles', label: 'Rental cars', permission: 'neighbour:read' },
    { key: 'switches', label: 'What providers can use', permission: 'neighbour:read' },
  ],
  deliveries: [
    { key: 'live', label: 'Live deliveries', permission: 'deliveries:read' },
    { key: 'big-events', label: 'Big events', permission: 'deliveries:read' },
  ],
  people: [
    { key: 'kitchens', label: 'Kitchens & shops', permission: 'vendors:read' },
    { key: 'grocery-products', label: 'Grocery products', permission: 'vendors:read' },
    { key: 'delivery-workers', label: 'Delivery workers', permission: 'drivers:read' },
    { key: 'taxi-drivers', label: 'Taxi drivers', permission: 'drivers:read' },
    { key: 'customers', label: 'Customers', permission: 'users:read' },
  ],
  taxi: [
    { key: 'overview', label: 'Overview', permission: 'drivers:read' },
    { key: 'journeys', label: 'Journeys', permission: 'drivers:read' },
    { key: 'bookings', label: 'Bookings & disputes', permission: 'drivers:read' },
    { key: 'reports', label: 'Safety reports', permission: 'complaints:read' },
    { key: 'payouts', label: 'Driver payouts', permission: 'payouts:read' },
    { key: 'drivers', label: 'Drivers', permission: 'drivers:read' },
  ],
  'kitchen-setup': [
    { key: 'categories', label: 'Food categories', permission: 'categories:read' },
    { key: 'modules', label: 'Kitchen modules', permission: 'vendors:read' },
  ],
  marketplace: [
    { key: 'categories', label: 'Categories', permission: 'categories:read' },
    { key: 'attributes', label: 'Attributes', permission: 'categories:read' },
    { key: 'requests', label: 'Shop requests', permission: 'categories:read' },
  ],
  support: [
    { key: 'requests', label: 'Help requests', permission: 'complaints:read' },
    { key: 'chats', label: 'Customer–kitchen chats', permission: 'chats:read' },
    { key: 'neighbour', label: 'My Neighbour reports', permission: 'neighbour:read' },
  ],
  money: [
    { key: 'payments', label: 'Payments', permission: 'payments:read' },
    { key: 'refunds', label: 'Refunds', permission: 'refunds:read' },
    { key: 'payouts', label: 'Payouts', permission: 'payouts:read' },
    { key: 'service-bookings', label: 'Service bookings', permission: 'neighbour:read' },
    { key: 'service-payouts', label: 'Service payouts', permission: 'payouts:read' },
    { key: 'books', label: 'Platform books', permission: 'wallet:read' },
  ],
};

/** A tabbed page's tabs with their screens: `elements` maps each tab key to its page. */
export const adminTabs = (base, elements) => ADMIN_TABS[base].map((t) => ({ ...t, element: elements[t.key] }));

// A tabbed menu item opens in the sidebar as a dropdown of its pages.
const tabbed = (base) => ({
  tabbed: true,
  children: ADMIN_TABS[base].map(({ key, label, permission }) => ({ to: `/admin-dashboard/${base}/${key}`, label, permission })),
});

/**
 * The admin panel, grouped by the same categories as team roles
 * (backend config/adminAccess.js). Each page needs one permission; a team
 * member only sees, and can only open, the pages their role allows.
 * `owner: true` pages are for the owner (super admin) only.
 */
export const ADMIN_SECTIONS = [
  {
    id: 'overview',
    label: 'Overview',
    items: [{ to: '/admin-dashboard', label: 'Overview', icon: LayoutDashboard, end: true, permission: 'dashboard:read' }],
  },
  {
    id: 'operations',
    icon: ClipboardList,
    label: 'Operations',
    items: [
      { to: '/admin-dashboard/orders', label: 'Orders', icon: ClipboardList, permission: 'orders:read' },
      // Live deliveries and big-event deliveries (tabs).
      { to: '/admin-dashboard/deliveries', label: 'Deliveries', icon: Bike, permission: 'deliveries:read', ...tabbed('deliveries') },
      // Kitchens, delivery workers and customers (tabs).
      { to: '/admin-dashboard/people', label: 'People', icon: Users, anyOf: ['vendors:read', 'drivers:read', 'users:read'], ...tabbed('people') },
      // TAXI: journeys, bookings and disputes, safety reports, driver payouts, drivers (tabs).
      { to: '/admin-dashboard/taxi', label: 'Taxi', icon: CarFront, anyOf: ['drivers:read', 'complaints:read', 'payouts:read'], ...tabbed('taxi') },
      // Food categories and kitchen modules (tabs).
      { to: '/admin-dashboard/kitchen-setup', label: 'Kitchen setup', icon: Puzzle, anyOf: ['categories:read', 'vendors:read'], ...tabbed('kitchen-setup') },
      // MARKETPLACE: the global product categories, attributes and shops' requests (tabs).
      { to: '/admin-dashboard/marketplace', label: 'Marketplace catalogue', icon: ListTree, permission: 'categories:read', ...tabbed('marketplace') },
      // MY NEIGHBOUR: nearby service categories, default services, custom services to review, switches (tabs).
      { to: '/admin-dashboard/nearby-services', label: 'Nearby services', icon: Scissors, permission: 'neighbour:read', ...tabbed('nearby-services') },
    ],
  },
  {
    id: 'support',
    icon: MessageSquareWarning,
    label: 'Support',
    // Help requests and customer–kitchen chats (tabs).
    items: [{ to: '/admin-dashboard/support', label: 'Support', icon: MessageSquareWarning, anyOf: ['complaints:read', 'chats:read', 'neighbour:read'], ...tabbed('support') }],
  },
  {
    id: 'finance',
    icon: CreditCard,
    label: 'Money',
    items: [
      // Payments, refunds, payouts and the platform books (tabs).
      { to: '/admin-dashboard/money', label: 'Money', icon: CreditCard, anyOf: ['payments:read', 'refunds:read', 'payouts:read', 'wallet:read'], ...tabbed('money') },
      { to: '/admin-dashboard/analytics', label: 'Analytics', icon: BarChart3, permission: 'analytics:read' },
    ],
  },
  {
    id: 'partnerships',
    icon: Handshake,
    label: 'Partnerships',
    items: [{ to: '/admin-dashboard/partnerships', label: 'Hosts & events', icon: Handshake, permission: 'hosts:read' }],
  },
  {
    id: 'owner',
    icon: Crown,
    label: 'Owner',
    items: [
      { to: '/admin-dashboard/team', label: 'Team', icon: UsersRound, permission: 'team:manage', owner: true },
      { to: '/admin-dashboard/platform', label: "Owner's Money", icon: Landmark, owner: true },
      // The pictures and descriptions turning in each service's hero.
      { to: '/admin-dashboard/hero-adverts', label: 'Hero adverts', icon: Megaphone, owner: true },
      { to: '/admin-dashboard/audit', label: 'Audit Log', icon: ScrollText, permission: 'actions:read', owner: true },
    ],
  },
  {
    id: 'account',
    icon: Settings,
    label: 'Account',
    items: [
      {
        to: '/admin-dashboard/settings',
        label: 'Settings',
        icon: Settings,
        // Shown as a dropdown in the sidebar; each option is its own page.
        children: [
          { to: '/admin-dashboard/settings/profile', label: 'Profile' },
          { to: '/admin-dashboard/settings/delivery', label: 'Delivery and fees', anyOf: ['dashboard:read', 'deliveries:read'] },
          { to: '/admin-dashboard/settings/approvals', label: 'Admin approval' },
          { to: '/admin-dashboard/settings/bank-accounts', label: 'Bank account numbers', permission: 'payouts:read' },
        ],
      },
    ],
  },
];

export const allowed = (item, { can, isOwner }) =>
  (!item.owner || isOwner) && (!item.permission || can(item.permission)) && (!item.anyOf || item.anyOf.some((p) => can(p)));

const visibleItem = (item, access) => {
  if (!item.children) return item;
  const children = item.children.filter((child) => allowed(child, access));
  // A tabbed item with only one page this admin may open is a plain link to it.
  if (item.tabbed && children.length === 1) return { ...item, to: children[0].to, label: item.label, children: undefined };
  return { ...item, children };
};

/** Sections with only the pages this admin may open. */
export const visibleSections = (access) =>
  ADMIN_SECTIONS.map((section) => ({
    ...section,
    items: section.items
      .filter((item) => allowed(item, access))
      .map((item) => visibleItem(item, access))
      .filter((item) => !item.children || item.children.length > 0),
  })).filter((section) => section.items.length > 0);

/** The menu item a path belongs to (longest match, dropdown options included), or null. */
export const itemForPath = (pathname) => {
  const clean = pathname.replace(/\/+$/, '') || '/';
  let best = null;
  const check = (item) => {
    const match = item.end ? clean === item.to : clean === item.to || clean.startsWith(`${item.to}/`);
    if (match && (!best || item.to.length > best.to.length)) best = item;
  };
  ADMIN_SECTIONS.forEach((section) =>
    section.items.forEach((item) => {
      check(item);
      // A tab's own permission is checked by its page (TabbedAdminPage), which opens the first allowed tab.
      if (!item.tabbed) (item.children || []).forEach(check);
    }),
  );
  return best;
};
