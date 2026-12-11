import { useQuery, useQueryClient } from '@tanstack/react-query';
import { kitchenApi } from '../api/kitchenApi';
import { normalizeTeamQueue } from '../api/normalize';
import { useVendorLiveEvent } from './useVendorRealtime';

export const TEAM_QUEUE_KEY = ['vendor', 'team', 'queue'];

/**
 * This person's Team inbox queue (GET /vendor/team/queue). One shared query:
 * the page, the sidebar badge and the new-ticket sound all read the same
 * cache. Refreshed at once by live ticket events, and every 15 s as a fallback.
 */
export default function useTeamQueue({ enabled = true } = {}) {
  const queryClient = useQueryClient();
  useVendorLiveEvent('ticket', () => queryClient.invalidateQueries({ queryKey: TEAM_QUEUE_KEY }));
  return useQuery({
    queryKey: TEAM_QUEUE_KEY,
    queryFn: kitchenApi.teamQueue,
    select: normalizeTeamQueue,
    enabled,
    staleTime: 5_000,
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
  });
}
