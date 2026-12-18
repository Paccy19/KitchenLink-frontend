import { useQuery, useQueryClient } from '@tanstack/react-query';
import { kitchenModulesApi } from '../api/moduleApi';
import { sessionKey } from '../api/authSession';

export const KITCHEN_MODULES_KEY = ['kitchen-modules'];

/**
 * The kitchen's optional modules (GET /vendor/modules): which are on, their
 * settings and what each adds. The dashboard hides what is off; the server
 * refuses it anyway (403 MODULE_DISABLED).
 */
export function useKitchenModules() {
  // Per signed-in kitchen session (unchanged when its token is renewed).
  const session = sessionKey('vendor');
  const query = useQuery({
    queryKey: [...KITCHEN_MODULES_KEY, session || 'none'],
    queryFn: () => kitchenModulesApi.modules(),
    enabled: Boolean(session),
    staleTime: 60_000,
  });
  const active = query.data?.active || [];
  return { ...query, modules: query.data?.modules || [], core: query.data?.core || [], active, isOn: (key) => active.includes(key) };
}

/** Reload the modules everywhere (after turning one on or off). */
export function useRefreshKitchenModules() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: KITCHEN_MODULES_KEY });
}
