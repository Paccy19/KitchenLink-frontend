import { useQuery } from '@tanstack/react-query';
import { fetchVendorCategories } from '../api/endpoints';
import { normalizeVendorCategory, pickList } from '../api/normalize';

/**
 * GET /vendors/categories — the browse categories (Kitchen, Coffee, Bakery,
 * Juice bar, Bar, Desserts) that have kitchens, with their counts.
 */
export default function useVendorCategories({ enabled = true } = {}) {
  return useQuery({
    queryKey: ['vendors', 'browse-categories'],
    queryFn: fetchVendorCategories,
    enabled,
    staleTime: 5 * 60_000,
    select: (data) => pickList(data, 'categories').map(normalizeVendorCategory).filter((c) => c.code && c.vendorCount > 0),
  });
}
