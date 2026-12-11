import React from 'react';
import clsx from 'clsx';
import { X } from 'lucide-react';
import useVendorCategories from '../../hooks/useVendorCategories';
import { browseCategoryIcon, browseCategoryLabel } from '../../data/browseCategories';

const chip = (active) =>
  clsx(
    'flex-shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-2xl text-xs font-bold border transition whitespace-nowrap active:scale-95',
    active
      ? 'bg-gradient-to-r from-[#2b1206] via-[#481f0d] to-[#200d05] text-white border-transparent shadow-md'
      : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-100',
  );

/**
 * Browse kitchens by category (Kitchen, Coffee, Bakery, Juice bar, Bar,
 * Desserts) as chips, from the server's list with counts (categories with
 * no kitchen are left out). One category at a time: `value` is its code or null.
 * The list itself is filtered by the server (?category=), so a restaurant
 * with a bakery counter shows under Bakery.
 */
export default function BrowseCategoryFilter({ value = null, onChange, className, label = 'Kitchen category' }) {
  const { data: categories = [] } = useVendorCategories();
  // A category picked from a link still shows (and can be cleared) while the list loads.
  const shown = value && !categories.some((c) => c.code === value) ? [...categories, { code: value, label: '', vendorCount: null }] : categories;

  return (
    <div className={clsx('min-w-0', className)}>
      <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1" role="group" aria-label={label}>
        <button type="button" onClick={() => onChange(null)} aria-pressed={!value} className={clsx(chip(!value), 'px-3.5')}>
          All kitchens
        </button>
        {shown.map((category) => {
          const Icon = browseCategoryIcon(category.code);
          const active = value === category.code;
          return (
            <button
              key={category.code}
              type="button"
              onClick={() => onChange(active ? null : category.code)}
              aria-pressed={active}
              className={chip(active)}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              {browseCategoryLabel(category.code, category.label)}
              {category.vendorCount != null && (
                <span className={clsx('text-[10px] font-black', active ? 'text-white/80' : 'text-stone-400')}>{category.vendorCount}</span>
              )}
              {active && <X className="w-3 h-3" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
