import React, { useEffect, useMemo, useState } from 'react';
import { Wand2 } from 'lucide-react';
import { kitchenModulesApi } from '../../../api/moduleApi';
import { Button, Field, inputClass, useAction } from '../ops/ui';

/** "Electronics & Technology › Phones and Accessories", for every category in the tree. */
export function flatten(nodes, trail = []) {
  return nodes.flatMap((n) => [{ id: n.id, label: [...trail, n.name].join(' › ') }, ...flatten(n.children || [], [...trail, n.name])]);
}

const optionsOf = (entry) => entry.options || entry.attribute.options.map((o) => o.value);

/** One specification field, shaped by its type. The server checks every value again. */
export function SpecInput({ entry, value, onChange }) {
  const a = entry.attribute;
  const id = `spec-${a.slug}`;
  const label = `${a.name}${entry.required ? '' : ' (optional)'}`;
  const num = (v) => (v === '' ? '' : Number(v));
  if (a.type === 'select' || a.type === 'color') {
    return (
      <Field label={label}>
        <select id={id} className={inputClass} value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
          <option value="">Choose</option>
          {optionsOf(entry).map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      </Field>
    );
  }
  if (a.type === 'multi_select') {
    const picked = Array.isArray(value) ? value : [];
    return (
      <Field label={label}>
        <div className="flex flex-wrap gap-1.5">
          {optionsOf(entry).map((o) => (
            <button key={o} type="button" aria-pressed={picked.includes(o)} onClick={() => onChange(picked.includes(o) ? picked.filter((x) => x !== o) : [...picked, o])} className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold ${picked.includes(o) ? 'bg-[#2b1206] text-white border-[#2b1206]' : 'bg-white border-stone-200'}`}>{o}</button>
          ))}
        </div>
      </Field>
    );
  }
  if (a.type === 'boolean') {
    return (
      <label className="flex items-center gap-2 text-sm font-semibold sm:pt-6">
        <input type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} /> {a.name}
      </label>
    );
  }
  if (a.type === 'measurement') {
    const v = value || {};
    return (
      <Field label={label}>
        <div className="flex gap-2">
          <input id={id} className={inputClass} type="number" min="0" step="any" value={v.value ?? ''} onChange={(e) => onChange(e.target.value === '' ? undefined : { value: num(e.target.value), unit: v.unit || a.units[0] })} />
          <select className={`${inputClass} w-28`} aria-label={`${a.name} unit`} value={v.unit || a.units[0]} onChange={(e) => onChange({ value: v.value ?? '', unit: e.target.value })}>
            {a.units.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </div>
      </Field>
    );
  }
  if (a.type === 'dimensions') {
    const v = value || {};
    const setPart = (k) => (e) => onChange({ width: v.width ?? '', height: v.height ?? '', depth: v.depth ?? '', unit: v.unit || a.units[0], [k]: num(e.target.value) });
    return (
      <Field label={label} hint="Width × height × depth">
        <div className="flex gap-1.5">
          {['width', 'height', 'depth'].map((k) => <input key={k} className={`${inputClass} min-w-0`} type="number" min="0" step="any" aria-label={`${a.name} ${k}`} value={v[k] ?? ''} onChange={setPart(k)} />)}
          <select className={`${inputClass} w-20`} aria-label={`${a.name} unit`} value={v.unit || a.units[0]} onChange={setPart('unit')}>
            {a.units.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </div>
      </Field>
    );
  }
  if (a.type === 'range') {
    const v = value || {};
    return (
      <Field label={label}>
        <div className="flex gap-2">
          <input className={inputClass} type="number" step="any" aria-label={`${a.name} from`} placeholder="From" value={v.from ?? ''} onChange={(e) => onChange({ from: num(e.target.value), to: v.to ?? '' })} />
          <input className={inputClass} type="number" step="any" aria-label={`${a.name} to`} placeholder="To" value={v.to ?? ''} onChange={(e) => onChange({ from: v.from ?? '', to: num(e.target.value) })} />
        </div>
      </Field>
    );
  }
  const common = { id, className: inputClass, value: value ?? '', onChange: (e) => onChange(e.target.value === '' ? undefined : a.type === 'number' || a.type === 'decimal' ? num(e.target.value) : e.target.value) };
  if (a.type === 'long_text') return <Field label={label}><textarea rows={2} {...common} /></Field>;
  if (a.type === 'number' || a.type === 'decimal') return <Field label={label}><input type="number" step={a.type === 'decimal' ? 'any' : '1'} {...common} /></Field>;
  if (a.type === 'date') return <Field label={label}><input type="date" {...common} /></Field>;
  return <Field label={label}><input type="text" maxLength={a.max_length || 200} {...common} /></Field>;
}

/**
 * MARKETPLACE fields of a shop product: its global category, the
 * specifications that category asks for, buying options made from the
 * category's choices (only the combinations the shop really has: remove the
 * others), and what customers may type in. `value` is
 * { market_category_id, specs, customizations }.
 */
export default function MarketFields({ value, onChange, variants, setVariants, blankVariant }) {
  const [tree, setTree] = useState(null);
  const [template, setTemplate] = useState(null);
  const [error, setError] = useState('');
  const [choices, setChoices] = useState({}); // option slug → values picked for the generator
  const [asking, setAsking] = useState(false);
  const categoryId = value.market_category_id || '';

  useEffect(() => {
    kitchenModulesApi.marketCategories().then((r) => setTree(r.categories || []), (e) => setError(e.message));
  }, []);
  useEffect(() => {
    if (!categoryId) { setTemplate(null); return; }
    let live = true;
    kitchenModulesApi.marketTemplate(categoryId).then((r) => live && setTemplate(r.attributes || []), (e) => live && setError(e.message));
    return () => { live = false; };
  }, [categoryId]);
  const list = useMemo(() => flatten(tree || []), [tree]);

  const specs = template ? template.filter((e) => e.role === 'spec') : [];
  const options = template ? template.filter((e) => e.role === 'variation') : [];
  const custom = template ? template.filter((e) => e.role === 'customization') : [];
  const setSpec = (slug, v) => {
    const next = { ...(value.specs || {}) };
    if (v === undefined || (Array.isArray(v) && !v.length)) delete next[slug];
    else next[slug] = v;
    onChange({ ...value, specs: next });
  };
  const pickCategory = (id) => {
    onChange({ market_category_id: id, specs: {}, customizations: [] });
    setChoices({});
  };
  const toggleChoice = (slug, v) => setChoices((c) => ({ ...c, [slug]: (c[slug] || []).includes(v) ? c[slug].filter((x) => x !== v) : [...(c[slug] || []), v] }));
  // Every combination of the picked values, added as options (existing ones are kept).
  const generate = () => {
    const used = options.filter((e) => (choices[e.attribute.slug] || []).length);
    if (!used.length) return;
    let combos = [{}];
    for (const e of used) combos = combos.flatMap((c) => choices[e.attribute.slug].map((v) => ({ ...c, [e.attribute.slug]: v })));
    const key = (attrs) => used.map((e) => `${e.attribute.slug}=${String(attrs?.[e.attribute.slug] || '').toLowerCase()}`).join('|');
    const have = new Set(variants.map((v) => key(v.attributes)));
    const fresh = combos.filter((c) => !have.has(key(c))).map((attributes) => ({ ...blankVariant(), name: Object.values(attributes).join(' / '), attributes }));
    setVariants([...variants, ...fresh]);
  };

  return (
    <div className="space-y-3">
      <Field label="Marketplace category" hint="Where customers find it, and which details it asks for.">
        <select className={inputClass} value={categoryId} onChange={(e) => pickCategory(e.target.value)} disabled={!tree}>
          <option value="">{tree ? 'No marketplace category' : 'Loading…'}</option>
          {list.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
      </Field>
      {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
      {!asking ? (
        <button type="button" onClick={() => setAsking(true)} className="text-xs font-bold text-[#6d391d] underline underline-offset-2">Can't find your category? Ask for one</button>
      ) : (
        <AskCategory list={list} onDone={() => setAsking(false)} />
      )}

      {template && specs.length > 0 && (
        <div className="rounded-2xl border border-stone-200 p-3">
          <p className="font-bold text-sm mb-2">Specifications</p>
          <div className="grid sm:grid-cols-2 gap-3">
            {specs.map((e) => <SpecInput key={e.attribute.id} entry={e} value={value.specs?.[e.attribute.slug]} onChange={(v) => setSpec(e.attribute.slug, v)} />)}
          </div>
        </div>
      )}

      {template && options.length > 0 && (
        <div className="rounded-2xl border border-stone-200 p-3 space-y-2">
          <p className="font-bold text-sm">Make the options</p>
          <p className="text-xs text-stone-500">Pick the {options.map((e) => e.attribute.name.toLowerCase()).join(' and ')} you sell, then make the options. Remove any combination you don't have, and give each its price and stock under More details › Options.</p>
          {options.map((e) => (
            <div key={e.attribute.id}>
              <p className="text-xs font-bold text-stone-500 mb-1">{e.attribute.name}{e.required ? '' : ' (optional)'}</p>
              <div className="flex flex-wrap gap-1.5">
                {optionsOf(e).map((o) => {
                  const on = (choices[e.attribute.slug] || []).includes(o);
                  return <button key={o} type="button" aria-pressed={on} onClick={() => toggleChoice(e.attribute.slug, o)} className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold ${on ? 'bg-[#2b1206] text-white border-[#2b1206]' : 'bg-white border-stone-200'}`}>{o}</button>;
                })}
              </div>
            </div>
          ))}
          <Button variant="soft" className="!py-1.5 !text-xs" onClick={generate} disabled={!options.some((e) => (choices[e.attribute.slug] || []).length)}>
            <Wand2 className="w-3.5 h-3.5" /> Make the options
          </Button>
          {variants.some((v) => v.attributes && Object.keys(v.attributes).length) && (
            <p className="text-xs text-stone-500">{variants.filter((v) => v.attributes && Object.keys(v.attributes).length).length} options made.</p>
          )}
        </div>
      )}

      {template && custom.length > 0 && (
        <div className="rounded-2xl border border-stone-200 p-3 space-y-1.5">
          <p className="font-bold text-sm">Customers can type in</p>
          {custom.map((e) => {
            const on = e.required || (value.customizations || []).includes(e.attribute.slug);
            return (
              <label key={e.attribute.id} className="flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" checked={on} disabled={e.required} onChange={(ev) => onChange({ ...value, customizations: ev.target.checked ? [...(value.customizations || []), e.attribute.slug] : (value.customizations || []).filter((s) => s !== e.attribute.slug) })} />
                {e.attribute.name}{e.attribute.max_length ? ` (up to ${e.attribute.max_length} characters)` : ''}{e.required ? ' · always asked' : ''}
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

const REQUEST_STATUS = { pending: 'Waiting', approved: 'Added', mapped: 'Use another category', rejected: 'Declined', clarify: 'More detail needed' };

/** A shop asks for a category that isn't in the list; an administrator answers. */
function AskCategory({ list, onDone }) {
  const [form, setForm] = useState({ name: '', parent_id: '', reason: '' });
  const [mine, setMine] = useState([]);
  const [sent, setSent] = useState(false);
  const action = useAction();
  useEffect(() => {
    kitchenModulesApi.categoryRequests().then((r) => setMine(r.requests || []), () => {});
  }, [sent]);
  const send = () => action.run('ask', async () => {
    await kitchenModulesApi.requestCategory({ name: form.name, parent_id: form.parent_id || undefined, reason: form.reason });
    setForm({ name: '', parent_id: '', reason: '' });
    setSent(true);
  });
  return (
    <div className="rounded-2xl border border-dashed border-stone-300 p-3 space-y-2">
      <p className="font-bold text-sm">Ask for a category</p>
      <div className="grid sm:grid-cols-2 gap-2">
        <Field label="Category name"><input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Drones" /></Field>
        <Field label="Inside (optional)">
          <select className={inputClass} value={form.parent_id} onChange={(e) => setForm({ ...form, parent_id: e.target.value })}>
            <option value="">At the top</option>
            {list.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </Field>
      </div>
      <Field label="What you sell in it (optional)"><input className={inputClass} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></Field>
      {action.error && <p className="text-xs font-semibold text-red-600">{action.error}</p>}
      {sent && <p className="text-xs font-semibold text-emerald-700">Sent. You will get a notification when an administrator answers.</p>}
      <div className="flex gap-2">
        <Button className="!py-1.5 !text-xs" busy={action.busy === 'ask'} disabled={form.name.trim().length < 2} onClick={send}>Send</Button>
        <Button variant="secondary" className="!py-1.5 !text-xs" onClick={onDone}>Close</Button>
      </div>
      {mine.length > 0 && (
        <ul className="text-xs space-y-1 pt-1 border-t border-stone-100">
          {mine.map((r) => (
            <li key={r.id}>
              <span className="font-bold">{r.name}</span>: {REQUEST_STATUS[r.status] || r.status}
              {r.category ? ` (${r.category.name})` : ''}{r.admin_note ? `. ${r.admin_note}` : ''}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
