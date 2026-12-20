import {
  Apple,
  Beef,
  Cake,
  CarFront,
  ChefHat,
  Coffee,
  CupSoda,
  Home,
  Milk,
  PartyPopper,
  Salad,
  Shirt,
  ShoppingBag,
  ShoppingBasket,
  Smartphone,
  Sofa,
  Sparkles,
  ShoppingCart,
  Store,
  Truck,
  UtensilsCrossed,
} from 'lucide-react';

/**
 * KitchenLink's customer services (same as the backend's SERVICES). A seller
 * is either a FOOD kitchen or a GROCERY shop, decided by its business type;
 * TAXI drivers are customers in driver mode.
 */
export const SERVICES = [
  { code: 'food', label: 'Food', sellerLabel: 'Kitchen', description: 'Meals from kitchens, restaurants and home cooks.', icon: UtensilsCrossed },
  { code: 'grocery', label: 'Groceries', sellerLabel: 'Grocery shop', description: 'Fresh food and everyday groceries from shops near you.', icon: ShoppingBasket },
  { code: 'taxi', label: 'Taxi', sellerLabel: 'Driver', description: 'A taxi, a shared ride, or a vehicle to move your things.', icon: CarFront },
];

/**
 * The service tiles customers see: the three above, then MARKETPLACE, the
 * products of shops and of kitchens' stores (a shop runs as a grocery shop,
 * so Marketplace is not in SERVICES; sign-up offers it as 'shop').
 */
export const HOME_SERVICES = [
  ...SERVICES,
  { code: 'marketplace', label: 'Marketplace', sellerLabel: 'Shop', description: 'Products from shops and kitchen stores.', icon: Store },
];
export const serviceLabel = (code) => SERVICES.find((service) => service.code === code)?.label || 'Food';

/**
 * Vendor (kitchen) business types. `code` is what the API stores and filters
 * by; keep in sync with backend/src/config/vendorTypes.js. Menu categories are
 * not tied to a type — a Home Cook can sell any kind of food — but sign-up
 * suggests the ones that suit it (see `suggestedCategories`).
 *
 * `badge` is the badge colour on light surfaces; the dark theme re-tints it
 * (see `.vendor-type-badge` in index.css).
 */
export const VENDOR_TYPES = [
  { code: 'home_cook', label: 'Home Cook', description: 'Home-made meals cooked in a family kitchen.', icon: Home, badge: 'bg-amber-100 text-amber-900 border-amber-200' },
  { code: 'restaurant', label: 'Restaurant', description: 'A sit-down or takeaway restaurant with a full menu.', icon: UtensilsCrossed, badge: 'bg-[#f5ebe1] text-[#3d1b0c] border-[#ebd7c5]' },
  { code: 'cafe', label: 'Café', description: 'Coffee, tea, light meals and snacks.', icon: Coffee, badge: 'bg-orange-100 text-orange-800 border-orange-200' },
  { code: 'bakery', label: 'Bakery', description: 'Bread, cakes, pastries and baked goods.', icon: Cake, badge: 'bg-rose-100 text-rose-800 border-rose-200' },
  { code: 'caterer', label: 'Caterer', description: 'Food for events, offices and large groups.', icon: PartyPopper, badge: 'bg-violet-100 text-violet-800 border-violet-200' },
  { code: 'food_truck', label: 'Food Truck', description: 'Street food from a mobile kitchen.', icon: Truck, badge: 'bg-sky-100 text-sky-800 border-sky-200' },
  { code: 'chef', label: 'Chef', description: 'A professional chef cooking signature dishes.', icon: ChefHat, badge: 'bg-stone-800 text-white border-stone-800' },
  { code: 'meal_prep', label: 'Meal Prep', description: 'Ready-made meals prepared in advance for the week.', icon: Salad, badge: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  { code: 'juice_drinks', label: 'Juice & Drinks', description: 'Fresh juices, smoothies and other drinks.', icon: CupSoda, badge: 'bg-lime-100 text-lime-800 border-lime-200' },
  {
    code: 'other',
    label: 'Other',
    // Longer name on the sign-up and type-change cards; badges and filters use `label`.
    title: 'Other food business',
    description: 'Any food business that does not fit the types above (specialty, niche, or unique concept).',
    // Catch-all for legitimate kitchens that don't fit the other types — same features, no extra rules.
    examples: [
      'Snack or street-food kiosks',
      'Single-cuisine or cultural kitchens',
      'Diet-specific kitchens (vegan, keto, diabetic-friendly)',
      'Dessert-only or ice-cream shops',
      'Hybrid concepts that mix categories',
      'Niche sellers (only grilled fish, party snacks, breakfast packages)',
      'Pop-up or cloud kitchens',
    ],
    icon: Store,
    badge: 'bg-stone-100 text-stone-700 border-stone-200',
  },
];

/** Grocery shop types (service 'grocery'), same codes as the backend. */
export const GROCERY_TYPES = [
  { code: 'supermarket', label: 'Supermarket', description: 'A large shop with groceries and household goods.', icon: ShoppingCart, badge: 'bg-teal-100 text-teal-800 border-teal-200' },
  { code: 'grocery_shop', label: 'Grocery Shop', description: 'A neighbourhood shop (alimentation) with everyday groceries.', icon: Store, badge: 'bg-cyan-100 text-cyan-800 border-cyan-200' },
  { code: 'fresh_produce', label: 'Fruits & Vegetables', description: 'Fresh fruits and vegetables from a market stall or shop.', icon: Apple, badge: 'bg-green-100 text-green-800 border-green-200' },
  { code: 'butchery', label: 'Butchery', description: 'Meat, poultry and fish.', icon: Beef, badge: 'bg-red-100 text-red-800 border-red-200' },
  { code: 'dairy_shop', label: 'Dairy Shop', description: 'Milk, yoghurt, cheese and eggs.', icon: Milk, badge: 'bg-blue-100 text-blue-800 border-blue-200' },
  { code: 'other_grocery', label: 'Other', title: 'Other grocery business', description: 'Any grocery business that does not fit the types above.', icon: ShoppingBasket, badge: 'bg-stone-100 text-stone-700 border-stone-200' },
];
/**
 * Marketplace shop types: the kitchen store on its own, no kitchen needed. A
 * shop runs like a grocery shop (service 'grocery': products, stock, picking,
 * the shop dashboard); its products are listed in the Marketplace.
 */
export const SHOP_TYPES = [
  { code: 'general_shop', label: 'General Shop', description: 'A shop with all kinds of everyday products.', icon: ShoppingBag, badge: 'bg-amber-100 text-amber-900 border-amber-200' },
  { code: 'electronics', label: 'Phones & Electronics', description: 'Phones, accessories, computers and electronics.', icon: Smartphone, badge: 'bg-sky-100 text-sky-800 border-sky-200' },
  { code: 'fashion', label: 'Clothes & Shoes', description: 'Clothes, shoes, bags and accessories.', icon: Shirt, badge: 'bg-rose-100 text-rose-800 border-rose-200' },
  { code: 'beauty', label: 'Beauty & Care', description: 'Cosmetics, hair and personal care products.', icon: Sparkles, badge: 'bg-fuchsia-100 text-fuchsia-800 border-fuchsia-200' },
  { code: 'home_living', label: 'Home & Living', description: 'Furniture, decoration, kitchenware and home products.', icon: Sofa, badge: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  { code: 'other_shop', label: 'Other', title: 'Other shop', description: 'Any shop that does not fit the types above.', icon: Store, badge: 'bg-stone-100 text-stone-700 border-stone-200' },
];
VENDOR_TYPES.forEach((type) => { type.service = 'food'; });
GROCERY_TYPES.forEach((type) => { type.service = 'grocery'; });
SHOP_TYPES.forEach((type) => { type.service = 'grocery'; type.listing = 'marketplace'; });
/** Every seller type, food, grocery and shop (admin lists). */
export const ALL_SELLER_TYPES = [...VENDOR_TYPES, ...GROCERY_TYPES, ...SHOP_TYPES];
/** The types of one service: VENDOR_TYPES are the food kitchens; 'shop' is the Marketplace shops. */
export const typesForService = (service) => (service === 'shop' ? SHOP_TYPES : service === 'grocery' ? GROCERY_TYPES : VENDOR_TYPES);
/** The service of a type code: 'food' or 'grocery' (shops run as grocery shops). */
export const serviceOfType = (value) => ([...GROCERY_TYPES, ...SHOP_TYPES].some((type) => type.code === value) ? 'grocery' : 'food');
/** True for a Marketplace shop type. */
export const isShopType = (value) => SHOP_TYPES.some((type) => type.code === value);

/** The name shown on sign-up / type-change cards ("Other food business" for Other). */
export const vendorTypeTitle = (type) => type.title || type.label;

/**
 * What each type does well, what it is less suited for, and a short note —
 * SOFT guidance only (nothing is blocked). `features` are the tools that suit
 * the type best, shown as tips on the kitchen dashboard. Same as the backend's
 * PROFILES in config/vendorTypes.js.
 */
const PROFILES = {
  home_cook: {
    strengths: ['Sell any food', 'Scheduled orders & pre-orders', "Tomorrow's Special", 'Small daily capacity', 'Personal touch'],
    lessSuited: ['High-volume immediate orders', 'Large catering', 'Formal dine-in feel'],
    note: 'Best for homemade food with limited daily slots.',
    features: ['preorder', 'scheduled', 'pickup'],
  },
  restaurant: {
    strengths: ['Full menu', 'High volume', 'Immediate & scheduled orders', 'Delivery & pick-up'],
    lessSuited: ['Very small home-style batches'],
    note: 'Classic full-service kitchen.',
    features: ['immediate', 'scheduled', 'delivery', 'pickup'],
  },
  cafe: {
    strengths: ['Coffee', 'Light meals', 'Breakfast', 'Snacks', 'Quick orders'],
    lessSuited: ['Heavy main meals', 'Large catering', 'Late-night heavy food'],
    note: 'Casual and daytime-focused.',
    features: ['immediate', 'pickup'],
  },
  bakery: {
    strengths: ['Bread', 'Cakes', 'Pastries', 'Desserts', 'Pre-orders'],
    lessSuited: ['Full savoury meals', 'Hot cooked dishes as the main business'],
    note: 'Can still sell savoury items.',
    features: ['preorder', 'scheduled', 'offer_days'],
  },
  caterer: {
    strengths: ['Bulk orders', 'Events', 'Advance & scheduled orders', 'Large quantities'],
    lessSuited: ['Small single-portion immediate orders'],
    note: 'Strong with Offer Days and pre-orders.',
    features: ['offer_days', 'preorder', 'scheduled'],
  },
  food_truck: {
    strengths: ['Mobile location', 'Street-style food', 'Quick service'],
    lessSuited: ['Fixed-address fine dining', 'Large advance catering'],
    note: 'Location can change.',
    features: ['immediate', 'pickup'],
  },
  chef: {
    strengths: ['Custom menus', 'Private dining', 'Premium & specialty dishes', 'Scheduled orders'],
    lessSuited: ['High-volume standard delivery', 'Cheap daily meals'],
    note: 'More personalised and higher-end.',
    features: ['scheduled', 'preorder', 'offer_days'],
  },
  meal_prep: {
    strengths: ['Weekly plans', 'Portioned meals', 'Subscriptions', 'Scheduled orders'],
    lessSuited: ['On-demand single hot meals', 'Café-style snacks'],
    note: 'Best with recurring orders.',
    features: ['scheduled', 'offer_days', 'preorder'],
  },
  juice_drinks: {
    strengths: ['Juices', 'Smoothies', 'Beverages', 'Light add-ons'],
    lessSuited: ['Full solid meals as the main offering'],
    note: 'Can still sell light food.',
    features: ['immediate', 'pickup'],
  },
  other: {
    strengths: ["Any specialty or niche concept that doesn't fit the types above"],
    lessSuited: [],
    note: 'Catch-all for unique businesses — fully open.',
    features: ['immediate', 'scheduled', 'preorder', 'offer_days'],
  },
};
VENDOR_TYPES.forEach((type) => Object.assign(type, PROFILES[type.code]));
// Grocery shops (same as the backend's PROFILES).
const GROCERY_PROFILES = {
  supermarket: { strengths: ['Wide range of products', 'Household essentials', 'Delivery & pick-up'], lessSuited: [], note: 'One shop for the whole shopping list.', features: ['immediate', 'scheduled', 'delivery', 'pickup'] },
  grocery_shop: { strengths: ['Everyday groceries', 'Quick orders', 'Close to customers'], lessSuited: ['Very large orders'], note: 'The neighbourhood shop, online.', features: ['immediate', 'scheduled', 'pickup'] },
  fresh_produce: { strengths: ['Fresh fruits', 'Vegetables', 'Sold by kilogram or piece'], lessSuited: ['Packaged and household products'], note: 'Fresh produce every day.', features: ['immediate', 'scheduled', 'pickup'] },
  butchery: { strengths: ['Fresh meat', 'Poultry', 'Fish', 'Cut to order'], lessSuited: ['Dry groceries'], note: 'Meat and fish, cut to order.', features: ['immediate', 'scheduled', 'pickup'] },
  dairy_shop: { strengths: ['Milk', 'Yoghurt', 'Cheese', 'Eggs'], lessSuited: ['Dry groceries'], note: 'Fresh dairy every day.', features: ['immediate', 'scheduled', 'pickup'] },
  other_grocery: { strengths: ['Any grocery products'], lessSuited: [], note: 'Catch-all for grocery businesses — fully open.', features: ['immediate', 'scheduled', 'pickup'] },
};
GROCERY_TYPES.forEach((type) => Object.assign(type, GROCERY_PROFILES[type.code]));
// Marketplace shops (same as the backend's PROFILES).
const SHOP_PROFILES = {
  general_shop: { strengths: ['Many kinds of products', 'Delivery & pick-up'], lessSuited: [], note: 'Your shop, online in the Marketplace.', features: ['immediate', 'scheduled', 'delivery', 'pickup'] },
  electronics: { strengths: ['Phones', 'Accessories', 'Computers', 'Electronics'], lessSuited: [], note: 'Sell devices and accessories in the Marketplace.', features: ['immediate', 'scheduled', 'delivery', 'pickup'] },
  fashion: { strengths: ['Clothes', 'Shoes', 'Bags', 'Sizes and colours as options'], lessSuited: [], note: 'Sell clothes and shoes in the Marketplace.', features: ['immediate', 'scheduled', 'delivery', 'pickup'] },
  beauty: { strengths: ['Cosmetics', 'Hair care', 'Personal care'], lessSuited: [], note: 'Sell beauty products in the Marketplace.', features: ['immediate', 'scheduled', 'delivery', 'pickup'] },
  home_living: { strengths: ['Furniture', 'Decoration', 'Kitchenware'], lessSuited: [], note: 'Sell home products in the Marketplace.', features: ['immediate', 'scheduled', 'delivery', 'pickup'] },
  other_shop: { strengths: ['Any products'], lessSuited: [], note: 'Catch-all for shops — fully open.', features: ['immediate', 'scheduled', 'delivery', 'pickup'] },
};
SHOP_TYPES.forEach((type) => Object.assign(type, SHOP_PROFILES[type.code]));

/** Dashboard tips: what each recommended feature is and where to set it up. */
export const TYPE_FEATURES = {
  preorder: { label: "Tomorrow's Special", hint: 'Announce a dish for tomorrow; customers pre-order it before your cut-off.', to: '/vendor-dashboard#special' },
  offer_days: { label: 'Offer Days', hint: 'Announce a deal for a coming day; customers get a reminder the day before.', to: '/vendor-dashboard#offer-days' },
  scheduled: { label: 'Scheduled orders', hint: 'Customers can order for a later time — set your opening hours so they know when.', to: '/vendor-dashboard/profile' },
  immediate: { label: 'Orders for now', hint: 'Keep your store open and your menu up to date so you show up for quick orders.', to: '/vendor-dashboard/menu' },
  pickup: { label: 'Customer pick-up', hint: 'Customers can collect at your kitchen — keep your kitchen location correct.', to: '/vendor-dashboard/profile/location' },
  delivery: { label: 'Delivery', hint: 'Nearby delivery workers bring your food to customers.', to: '/vendor-dashboard/orders' },
};

/**
 * Food categories that suit each type, as keywords: categories are managed by
 * the admin, so a category matches when its name contains one ("Healthy Food"
 * matches `healthy`). Other has none: every category suits it.
 */
const TYPE_CATEGORY_KEYWORDS = {
  home_cook: ['local', 'african', 'rwandan', 'breakfast', 'lunch', 'dinner', 'healthy'],
  restaurant: ['local', 'african', 'rwandan', 'fastfood', 'lunch', 'dinner', 'seafood', 'grill', 'pizza', 'burger', 'dessert', 'drink'],
  cafe: ['breakfast', 'bakery', 'dessert', 'drink', 'juice', 'healthy'],
  bakery: ['bakery', 'bread', 'pastr', 'cake', 'cookie', 'dessert', 'breakfast'],
  caterer: ['local', 'african', 'rwandan', 'lunch', 'dinner', 'grill', 'dessert', 'drink'],
  food_truck: ['fastfood', 'burger', 'pizza', 'grill', 'drink'],
  chef: ['african', 'local', 'seafood', 'lunch', 'dinner', 'dessert', 'healthy'],
  meal_prep: ['healthy', 'breakfast', 'lunch', 'dinner'],
  juice_drinks: ['drink', 'juice', 'healthy'],
  other: [],
};

/**
 * The category names (from `names`) that suit a type; [] when every one does.
 * `categories` (optional, the API objects) lets the admin's explicit
 * `vendor_types` tags count too: a category tagged for this type is always
 * suggested (e.g. Breads, Pastries, Cakes and Cookies for Bakery).
 */
export function suggestedCategories(typeValue, names, categories = []) {
  const code = toVendorTypeCode(typeValue);
  const keywords = TYPE_CATEGORY_KEYWORDS[code] || [];
  if (!keywords.length) return [];
  const tagged = new Set(
    categories.filter((category) => (category.vendor_types || []).includes(code)).map((category) => category.name),
  );
  return names.filter((name) => {
    if (tagged.has(name)) return true;
    const flat = String(name).toLowerCase().replace(/[^a-z]/g, '');
    return keywords.some((keyword) => flat.includes(keyword));
  });
}

const BY_CODE = new Map(ALL_SELLER_TYPES.map((type) => [type.code, type]));

// Labels the API returned before types became codes.
const LEGACY = {
  'home cook': 'home_cook',
  'café': 'cafe',
  cafe: 'cafe',
  'food truck': 'food_truck',
  'meal-prep business': 'meal_prep',
  'meal prep': 'meal_prep',
  'juice/drinks vendor': 'juice_drinks',
  'juice & drinks': 'juice_drinks',
  'other food business': 'other',
  'bar & grill': 'restaurant',
};

/** A code or label → its code ('other' when unknown). */
export function toVendorTypeCode(value) {
  const raw = String(value ?? '').trim();
  if (BY_CODE.has(raw)) return raw;
  const lower = raw.toLowerCase();
  if (BY_CODE.has(lower)) return lower;
  if (LEGACY[lower]) return LEGACY[lower];
  return VENDOR_TYPES.find((type) => type.label.toLowerCase() === lower)?.code || 'other';
}

export function getVendorType(value) {
  return BY_CODE.get(toVendorTypeCode(value));
}

export function vendorTypeLabel(value) {
  return getVendorType(value).label;
}

/**
 * How each type takes orders — the same rules the server enforces at
 * checkout (keep in sync with backend config/vendorTypes.js RULES).
 */
const RULES = {
  home_cook: { orderNow: true, minLeadMinutes: 45, maxDaysAhead: 3, dailyOrderLimit: 20, limitRange: [1, 60], minOrderRwf: 0, minOrderRange: [0, 20000], maxItemsPerOrder: 10 },
  restaurant: { orderNow: true, minLeadMinutes: 45, maxDaysAhead: 7, dailyOrderLimit: null, limitRange: null, minOrderRwf: 0, minOrderRange: [0, 20000], maxItemsPerOrder: null },
  cafe: { orderNow: true, minLeadMinutes: 30, maxDaysAhead: 2, dailyOrderLimit: null, limitRange: null, minOrderRwf: 0, minOrderRange: [0, 10000], maxItemsPerOrder: 15 },
  bakery: { orderNow: true, minLeadMinutes: 45, maxDaysAhead: 14, dailyOrderLimit: null, limitRange: null, minOrderRwf: 0, minOrderRange: [0, 20000], maxItemsPerOrder: null },
  caterer: { orderNow: false, minLeadMinutes: 1440, maxDaysAhead: 30, dailyOrderLimit: null, limitRange: null, minOrderRwf: 20000, minOrderRange: [5000, 500000], maxItemsPerOrder: null },
  food_truck: { orderNow: true, minLeadMinutes: 30, maxDaysAhead: 1, dailyOrderLimit: null, limitRange: null, minOrderRwf: 0, minOrderRange: [0, 10000], maxItemsPerOrder: 15 },
  chef: { orderNow: false, minLeadMinutes: 240, maxDaysAhead: 14, dailyOrderLimit: 8, limitRange: [1, 30], minOrderRwf: 10000, minOrderRange: [0, 200000], maxItemsPerOrder: null },
  meal_prep: { orderNow: false, minLeadMinutes: 720, maxDaysAhead: 14, dailyOrderLimit: null, limitRange: null, minOrderRwf: 0, minOrderRange: [0, 50000], maxItemsPerOrder: null },
  juice_drinks: { orderNow: true, minLeadMinutes: 30, maxDaysAhead: 2, dailyOrderLimit: null, limitRange: null, minOrderRwf: 0, minOrderRange: [0, 10000], maxItemsPerOrder: null },
  other: { orderNow: true, minLeadMinutes: 45, maxDaysAhead: 7, dailyOrderLimit: null, limitRange: null, minOrderRwf: 0, minOrderRange: [0, 50000], maxItemsPerOrder: null },
};
// Grocery shops and Marketplace shops: order now or for later (up to a week).
[...GROCERY_TYPES, ...SHOP_TYPES].forEach((type) => {
  RULES[type.code] = { orderNow: true, minLeadMinutes: 30, maxDaysAhead: 7, dailyOrderLimit: null, limitRange: null, minOrderRwf: 0, minOrderRange: [0, 50000], maxItemsPerOrder: null };
});

/**
 * A kitchen's ordering rules: the API's `ordering` object when present
 * (it includes the kitchen's own limits and today's bookings), otherwise
 * its type's defaults.
 */
export function orderingRulesFor(rawOrdering, typeValue) {
  const code = toVendorTypeCode(rawOrdering?.vendor_type ?? rawOrdering?.vendorType ?? typeValue);
  const base = RULES[code];
  if (!rawOrdering) return { vendorType: code, ...base, ordersToday: null, fullyBookedToday: false };
  if (rawOrdering.orderNow !== undefined) return rawOrdering; // already normalised
  const pick = (value, fallback) => (value === undefined ? fallback : value);
  return {
    vendorType: code,
    orderNow: pick(rawOrdering.order_now, base.orderNow),
    minLeadMinutes: pick(rawOrdering.min_lead_minutes, base.minLeadMinutes),
    maxDaysAhead: pick(rawOrdering.max_days_ahead, base.maxDaysAhead),
    dailyOrderLimit: pick(rawOrdering.daily_order_limit, base.dailyOrderLimit),
    limitRange: pick(rawOrdering.limit_range, base.limitRange),
    minOrderRwf: pick(rawOrdering.min_order_rwf, base.minOrderRwf),
    minOrderRange: pick(rawOrdering.min_order_range, base.minOrderRange),
    maxItemsPerOrder: pick(rawOrdering.max_items_per_order, base.maxItemsPerOrder),
    ordersToday: rawOrdering.orders_today ?? null,
    fullyBookedToday: Boolean(rawOrdering.fully_booked_today),
  };
}

/** "45 minutes", "4 hours", "1 day". */
export function formatLead(minutes) {
  if (minutes >= 1440 && minutes % 1440 === 0) return `${minutes / 1440} day${minutes === 1440 ? '' : 's'}`;
  if (minutes >= 60 && minutes % 60 === 0) return `${minutes / 60} hour${minutes === 60 ? '' : 's'}`;
  return `${minutes} minutes`;
}

/** Short customer-facing lines describing how a kitchen takes orders. */
export function orderingRuleLines(rules) {
  if (!rules) return [];
  const lines = [];
  lines.push(rules.orderNow ? 'Orders for now or later' : `Advance orders only · at least ${formatLead(rules.minLeadMinutes)} ahead`);
  lines.push(rules.maxDaysAhead === 1 ? 'Book for today or tomorrow' : `Book up to ${rules.maxDaysAhead} days ahead`);
  if (rules.minOrderRwf) lines.push(`Minimum order ${rules.minOrderRwf.toLocaleString()} RWF`);
  if (rules.maxItemsPerOrder) lines.push(`Up to ${rules.maxItemsPerOrder} dishes per order`);
  if (rules.dailyOrderLimit) lines.push(`Only ${rules.dailyOrderLimit} orders a day`);
  return lines;
}

/** Why a basket can't be checked out under the kitchen's rules ('' when fine). */
export function basketRuleProblem(rules, { subtotal, itemCount }) {
  if (!rules) return '';
  if (rules.minOrderRwf && subtotal < rules.minOrderRwf) {
    return `This kitchen takes orders from ${rules.minOrderRwf.toLocaleString()} RWF — add ${(rules.minOrderRwf - subtotal).toLocaleString()} RWF more.`;
  }
  if (rules.maxItemsPerOrder && itemCount > rules.maxItemsPerOrder) {
    return `This kitchen takes up to ${rules.maxItemsPerOrder} dishes per order — remove ${itemCount - rules.maxItemsPerOrder}.`;
  }
  return '';
}
