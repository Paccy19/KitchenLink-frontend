/**
 * The kitchen dashboard's notifications come from two lists on the server:
 * the team's messages and alerts (GET /vendor/team/notifications, read per
 * person) and the kitchen account's notifications (GET /vendor/notifications:
 * orders, payouts, support…, read for the whole kitchen). The bell shows both,
 * and the sidebar Inbox badges count the same two lists, so the numbers match.
 *
 * Pure helpers (no React, no requests) so they can be tested on their own.
 */

/** A kitchen account notification (raw API shape) in the bell's shape. */
export function accountItem(raw = {}, link = '') {
  return {
    id: String(raw.id ?? ''),
    source: 'account',
    kind: 'alert',
    alertType: raw.type || 'general',
    title: raw.title || '',
    body: raw.body || '',
    link,
    read: Boolean(raw.read),
    createdAt: raw.created_at ?? null,
  };
}

const time = (item) => {
  const t = Date.parse(item.createdAt || '');
  return Number.isNaN(t) ? 0 : t;
};

/**
 * Both lists as one, newest first. `filter`: all | messages | alerts
 * (account notifications are alerts). Equal times keep a stable order.
 */
export function mergeFeed(teamItems = [], accountItems = [], { filter = 'all', limit = 8 } = {}) {
  const team = teamItems.map((n) => ({ ...n, source: 'team' }));
  const account = filter === 'messages' ? [] : accountItems;
  const shown = filter === 'messages' ? team.filter((n) => n.kind === 'message') : filter === 'alerts' ? team.filter((n) => n.kind !== 'message') : team;
  return [...shown, ...account]
    .map((item, index) => ({ item, index }))
    .sort((a, b) => time(b.item) - time(a.item) || a.index - b.index)
    .slice(0, limit)
    .map(({ item }) => item);
}

/** The bell's number: unread team messages and alerts plus unread kitchen notifications. */
export const bellUnread = (teamUnread, accountUnread) => Math.max(0, Number(teamUnread) || 0) + Math.max(0, Number(accountUnread) || 0);

/**
 * A cached team list (`{ items, unread_count }`, raw API shape) after reading
 * one item (`id`) or everything (`id` null). Unchanged when nothing changes.
 */
export function readInList(data, id = null) {
  if (!data || !Array.isArray(data.items)) return data;
  let newlyRead = 0;
  const items = data.items.map((n) => {
    if (n.read || (id !== null && String(n.id) !== String(id))) return n;
    newlyRead += 1;
    return { ...n, read: true };
  });
  if (!newlyRead && id !== null) return data;
  const unread = id === null ? 0 : Math.max(0, (Number(data.unread_count) || 0) - newlyRead);
  return { ...data, items, unread_count: unread };
}
