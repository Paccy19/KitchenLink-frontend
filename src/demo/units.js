/**
 * Demo copy of the backend's src/utils/productUnits.js (GROCERIES): products
 * are sold in steps (one quantity = unit_amount unit), quantities stay whole.
 */
export const UNITS = ['piece', 'kg', 'g', 'litre', 'ml', 'pack', 'tray', 'bunch', 'dozen'];
export const WEIGHT_OR_VOLUME = ['kg', 'g', 'litre', 'ml'];
const PLURAL = { piece: 'pieces', pack: 'packs', tray: 'trays', bunch: 'bunches', dozen: 'dozen' };
const round = (n) => Math.round(n * 1000) / 1000;

export function quantityLabel(quantity, unit = 'piece', unitAmount = 1) {
  const amount = round((Number(quantity) || 0) * (Number(unitAmount) || 1));
  if (WEIGHT_OR_VOLUME.includes(unit)) return `${amount} ${unit}`;
  return `${amount} ${amount === 1 ? unit : PLURAL[unit] || unit}`;
}

export const unitPrice = (priceRwf, unitAmount = 1) => Math.round((Number(priceRwf) || 0) / (Number(unitAmount) || 1));

/** The grocery details of a cart or order line. */
export const groceryItemFields = (item) => ({
  unit: item.unit || 'piece',
  unit_amount: item.unit_amount || 1,
  quantity_label: quantityLabel(item.quantity, item.unit || 'piece', item.unit_amount || 1),
  substitution: item.substitution || null,
  substituted_for: item.substituted_for || null,
  proposed_substitute: item.proposed_substitute
    ? { ...item.proposed_substitute, quantity_label: quantityLabel(item.quantity, item.proposed_substitute.unit || 'piece', item.proposed_substitute.unit_amount || 1) }
    : null,
  actual_amount: item.actual_amount ?? null,
  actual_label: item.actual_amount != null ? `${item.actual_amount} ${item.unit}` : null,
  weighed: item.actual_amount != null,
});

/** The unit fields of a product, from a create/update body (unit_price_rwf sets the step's price). */
export function unitFields(b, current = {}) {
  const out = {};
  if (b.unit !== undefined) {
    if (!UNITS.includes(b.unit)) throw Object.assign(new Error(`unit must be one of: ${UNITS.join(', ')}.`), { demoValidation: true });
    out.unit = b.unit;
  }
  if (b.unit_amount !== undefined && b.unit_amount !== '') out.unit_amount = round(Math.max(0.001, Number(b.unit_amount) || 1));
  if (b.unit_price_rwf !== undefined && b.unit_price_rwf !== '' && b.unit_price_rwf !== null) {
    out.price_rwf = Math.round(Number(b.unit_price_rwf) * (out.unit_amount ?? current.unit_amount ?? 1));
  }
  return out;
}
