/**
 * The kitchen's settings pages (/vendor-dashboard/profile/:section), listed
 * under "Settings" in the vendor sidebar. Account details is the default.
 */
export const VENDOR_SETTINGS_SECTIONS = [
  { id: 'account', label: 'Account details' },
  // groceryLabel: the wording a grocery shop's account sees.
  { id: 'type', label: 'Kitchen type', groceryLabel: 'Shop type' },
  { id: 'orders', label: 'How you take orders' },
  { id: 'location', label: 'Kitchen location', groceryLabel: 'Shop location' },
];

/** A settings section's name for this account: shop wording for grocery shops. */
export const settingsLabel = (section, grocery = false) => (grocery && section?.groceryLabel) || section?.label || '';

export const VENDOR_SETTINGS_BASE = '/vendor-dashboard/profile';
