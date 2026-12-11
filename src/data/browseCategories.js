import { Coffee, Croissant, CupSoda, IceCreamCone, UtensilsCrossed, Wine } from 'lucide-react';
import { KINDS } from '../components/vendor-dashboard/ops/departmentKinds';

/**
 * What customers browse kitchens by (GET /vendors/categories, ?category= on
 * the kitchen list). Codes are department kinds; names are the department
 * labels, so a category reads the same everywhere (a café shows under Coffee).
 *
 * The server decides who is in a category (main type OR an active
 * department, backend config/browseCategories.js). The one thing the website
 * needs locally is which category a kitchen's MAIN type is, to tell its extra
 * offerings apart. Keep MAIN_TYPE_CATEGORY in sync with that file.
 */
export const MAIN_TYPE_CATEGORY = { restaurant: 'restaurant', cafe: 'coffee', bakery: 'bakery', juice_drinks: 'juice_bar' };

const ICONS = { restaurant: UtensilsCrossed, coffee: Coffee, bakery: Croissant, juice_bar: CupSoda, bar: Wine, desserts: IceCreamCone };

/** A category's name, from the department labels ("juice_bar" → "Juice bar"). */
export const browseCategoryLabel = (code, fallback = '') => KINDS.find((kind) => kind.id === code)?.label || fallback || code;

export const browseCategoryIcon = (code) => ICONS[code] || UtensilsCrossed;

/** What a kitchen offers besides its main type ("Coffee", "Bakery" …), in the server's order. */
export const extraOfferings = (vendor) => (vendor.offerings || []).filter((code) => code !== MAIN_TYPE_CATEGORY[vendor.typeCode]);
