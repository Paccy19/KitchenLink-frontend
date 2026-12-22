import React from 'react';

const attrsOf = (v) => v.attributes || {};
const matches = (v, picked) => Object.entries(picked).every(([slug, value]) => attrsOf(v)[slug] === value);

/**
 * MARKETPLACE product options, one row per choice (storage, colour …), from
 * the product's real options only (`product.catalog.options`, built by the
 * server). A value that no available option has with the other choices is
 * greyed out; picking it moves to the nearest option that has it. The server
 * prices and stocks the option picked; nothing is computed here.
 */
export function CatalogOptions({ product, variantId, onPick }) {
  const variants = (product.variants || []).filter((v) => v.is_active !== false);
  const current = variants.find((v) => v.id === variantId) || null;
  const picked = current ? attrsOf(current) : {};
  const choose = (slug, value) => {
    const want = { ...picked, [slug]: value };
    const exact = variants.find((v) => matches(v, want) && v.in_stock) || variants.find((v) => matches(v, want));
    const nearest = exact || variants.find((v) => attrsOf(v)[slug] === value && v.in_stock) || variants.find((v) => attrsOf(v)[slug] === value);
    if (nearest) onPick(nearest.id);
  };
  return (
    <div className="space-y-3">
      {product.catalog.options.map((o) => {
        const others = Object.fromEntries(Object.entries(picked).filter(([slug]) => slug !== o.slug));
        return (
          <div key={o.slug}>
            <p className="text-xs font-bold text-stone-500 mb-1.5">
              {o.name}{picked[o.slug] ? <span className="text-gray-900">: {picked[o.slug]}</span> : null}
            </p>
            <div className="flex flex-wrap gap-2">
              {o.values.map(({ value, hex }) => {
                const withOthers = variants.filter((v) => attrsOf(v)[o.slug] === value && matches(v, others));
                const available = withOthers.some((v) => v.in_stock);
                const exists = withOthers.length > 0;
                const selected = picked[o.slug] === value;
                const state = !exists ? 'not with this choice' : !available ? 'sold out' : '';
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => choose(o.slug, value)}
                    aria-pressed={selected}
                    aria-label={`${o.name} ${value}${state ? ` (${state})` : ''}`}
                    title={state || value}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-bold ${selected ? 'bg-[#2b1206] text-white border-[#2b1206]' : 'bg-white border-stone-200'} ${!available ? 'opacity-40' : ''} ${!exists ? 'line-through' : ''}`}
                  >
                    {o.type === 'color' && hex && <span className="w-4 h-4 rounded-full border border-stone-300" style={{ backgroundColor: hex }} aria-hidden="true" />}
                    {value}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** The product's specifications, as the server words them ("6.5 inches"). */
export function Specifications({ items }) {
  if (!items?.length) return null;
  return (
    <div>
      <p className="text-xs font-bold text-stone-500 mb-1.5">Specifications</p>
      <dl className="rounded-xl border border-stone-200 divide-y divide-stone-100 text-sm">
        {items.map((s) => (
          <div key={s.slug} className="flex gap-3 px-3 py-2">
            <dt className="w-2/5 shrink-0 text-stone-500">{s.name}</dt>
            <dd className="flex-1 min-w-0 font-semibold text-gray-900 break-words">{s.display}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** What the customer may type in (engraving, a gift message). */
export function CustomizationFields({ fields, values, onChange }) {
  if (!fields?.length) return null;
  const set = (slug, value) => onChange({ ...values, [slug]: value });
  return (
    <div className="space-y-2">
      {fields.map((f) => {
        const id = `customization-${f.slug}`;
        const common = { id, value: values[f.slug] || '', onChange: (e) => set(f.slug, e.target.value), className: 'w-full px-3 py-2.5 rounded-xl border border-stone-200 text-sm', ...(f.max_length ? { maxLength: f.max_length } : {}) };
        return (
          <div key={f.slug}>
            <label htmlFor={id} className="block text-xs font-bold text-stone-500 mb-1">{f.name}{f.required ? '' : ' (optional)'}</label>
            {f.type === 'long_text' ? <textarea rows={2} {...common} />
              : f.type === 'select' ? (
                <select {...common}>
                  <option value="">Choose</option>
                  {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              ) : <input type="text" {...common} />}
            {f.max_length ? <p className="text-[11px] text-stone-400 mt-0.5">{(values[f.slug] || '').length}/{f.max_length}</p> : null}
          </div>
        );
      })}
    </div>
  );
}
