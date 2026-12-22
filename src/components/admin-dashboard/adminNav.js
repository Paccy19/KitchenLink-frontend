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
} from 'lucide-react';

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
    label: 'Operations',
    items: [
      { to: '/admin-dashboard/orders', label: 'Orders', icon: ClipboardList, permission: 'orders:read' },
      // Live deliveries and big-event deliveries (tabs).
      { to: '/admin-dashboard/deliveries', label: 'Deliveries', icon: Bike, permission: 'deliveries:read' },
      // Kitchens, delivery workers and customers (tabs).
      { to: '/admin-dashboard/people', label: 'People', icon: Users, anyOf: ['vendors:read', 'drivers:read', 'users:read'] },
      // TAXI: journeys, bookings and disputes, safety reports, driver payouts, drivers (tabs).
      { to: '/admin-dashboard/taxi', label: 'Taxi', icon: CarFront, anyOf: ['drivers:read', 'complaints:read', 'payouts:read'] },
      // Food categories and kitchen modules (tabs).
      { to: '/admin-dashboard/kitchen-setup', label: 'Kitchen setup', icon: Puzzle, anyOf: ['categories:read', 'vendors:read'] },
      // MARKETPLACE: the global product categories, attributes and shops' requests (tabs).
      { to: '/admin-dashboard/marketplace', label: 'Marketplace catalogue', icon: ListTree, permission: 'categories:read' },
    ],
  },
  {
    id: 'support',
    label: 'Support',
    // Help requests and customer–kitchen chats (tabs).
    items: [{ to: '/admin-dashboard/support', label: 'Support', icon: MessageSquareWarning, anyOf: ['complaints:read', 'chats:read', 'neighbour:read'] }],
  },
  {
    id: 'finance',
    label: 'Money',
    items: [
      // Payments, refunds, payouts and the platform books (tabs).
      { to: '/admin-dashboard/money', label: 'Money', icon: CreditCard, anyOf: ['payments:read', 'refunds:read', 'payouts:read', 'wallet:read'] },
      { to: '/admin-dashboard/analytics', label: 'Analytics', icon: BarChart3, permission: 'analytics:read' },
    ],
  },
  {
    id: 'partnerships',
    label: 'Partnerships',
    items: [{ to: '/admin-dashboard/partnerships', label: 'Hosts & events', icon: Handshake, permission: 'hosts:read' }],
  },
  {
    id: 'owner',
    label: 'Owner',
    items: [
      { to: '/admin-dashboard/team', label: 'Team', icon: UsersRound, permission: 'team:manage', owner: true },
      { to: '/admin-dashboard/platform', label: "Owner's Money", icon: Landmark, owner: true },
      { to: '/admin-dashboard/audit', label: 'Audit Log', icon: ScrollText, permission: 'actions:read', owner: true },
    ],
  },
  {
    id: 'account',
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

const visibleItem = (item, access) =>
  item.children ? { ...item, children: item.children.filter((child) => allowed(child, access)) } : item;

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
      (item.children || []).forEach(check);
    }),
  );
  return best;
};
