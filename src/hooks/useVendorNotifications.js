import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { kitchenApi } from '../api/kitchenApi';
import { normalizeTeamNotification, pickList } from '../api/normalize';
import { useVendor } from '../context/VendorContext';
import { readInList } from '../utils/notificationFeed';
import { useVendorLiveEvent } from './useVendorRealtime';

/**
 * One source for the kitchen dashboard's notifications: the header bell, the
 * Team messages page and the sidebar Inbox badges all read these queries, so
 * a new item, a read or "mark all read" shows everywhere at once.
 *
 * - Team messages and alerts (read per person): React Query under TEAM_NOTIFICATIONS_KEY.
 * - The kitchen account's notifications (read for the whole kitchen): VendorContext.
 */
export const TEAM_NOTIFICATIONS_KEY = ['vendor', 'team', 'notifications'];
const FALLBACK_POLL_MS = 30_000; // the live channel is the main signal

/**
 * The live listener, mounted once (VendorLayout): a 'notification' event
 * (new, read or read-all in either list, by anyone in this kitchen) re-reads both.
 */
export function useVendorNotificationsLive() {
  const queryClient = useQueryClient();
  const { can, refreshNotifications } = useVendor();
  useVendorLiveEvent('notification', () => {
    queryClient.invalidateQueries({ queryKey: TEAM_NOTIFICATIONS_KEY });
    if (can('notifications.view')) refreshNotifications().catch(() => null);
  });
}

/** Unread team messages and alerts (one shared request for the bell and the sidebar). */
export function useTeamUnread({ enabled = true } = {}) {
  return useQuery({
    queryKey: [...TEAM_NOTIFICATIONS_KEY, 'unread'],
    queryFn: kitchenApi.teamUnreadCount,
    select: (data) => Number(data?.unread_count ?? 0),
    enabled,
    refetchInterval: FALLBACK_POLL_MS,
  });
}

/** Team messages and alerts, newest first. `filter`: all | messages | alerts. */
export function useTeamNotificationList({ filter = 'all', limit = 8, enabled = true, refetchInterval = false } = {}) {
  return useQuery({
    queryKey: [...TEAM_NOTIFICATIONS_KEY, 'list', filter, limit],
    queryFn: () => kitchenApi.teamNotifications({ filter, limit }),
    select: (data) => ({ items: pickList(data, 'items').map(normalizeTeamNotification), unread: Number(data?.unread_count ?? 0) }),
    enabled,
    refetchInterval,
  });
}

/** Reading, from the bell or a page: the cache changes at once, then the server's answer replaces it. */
export function useNotificationActions() {
  const queryClient = useQueryClient();
  const { markNotificationRead, markAllNotificationsRead, unreadNotifications } = useVendor();

  const applyTeamRead = useCallback(
    (id) => {
      queryClient.setQueriesData({ queryKey: [...TEAM_NOTIFICATIONS_KEY, 'list'] }, (data) => readInList(data, id));
      queryClient.setQueryData([...TEAM_NOTIFICATIONS_KEY, 'unread'], (data) =>
        data ? { ...data, unread_count: id === null ? 0 : Math.max(0, Number(data.unread_count ?? 0) - 1) } : data,
      );
    },
    [queryClient],
  );
  const settle = useCallback(() => queryClient.invalidateQueries({ queryKey: TEAM_NOTIFICATIONS_KEY }), [queryClient]);

  /** `item` from the bell or a page: { id, source: 'team' | 'account', read }. */
  const markRead = useCallback(
    async (item) => {
      if (!item || item.read) return;
      if (item.source === 'account') return markNotificationRead(item.id);
      applyTeamRead(item.id);
      try {
        await kitchenApi.readTeamNotification(item.id);
      } finally {
        settle();
      }
    },
    [applyTeamRead, settle, markNotificationRead],
  );

  /** Everything this person sees: team messages and alerts, and (when they may) the kitchen's notifications. */
  const markAllRead = useCallback(
    async ({ includeAccount = true } = {}) => {
      applyTeamRead(null);
      const jobs = [kitchenApi.readAllTeamNotifications()];
      if (includeAccount && unreadNotifications > 0) jobs.push(markAllNotificationsRead());
      try {
        await Promise.all(jobs);
      } finally {
        settle();
      }
    },
    [applyTeamRead, settle, unreadNotifications, markAllNotificationsRead],
  );

  return { markRead, markAllRead };
}
