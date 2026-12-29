import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Minus, Plus, Trash2 } from 'lucide-react';

/**
 * NEARBY SERVICES menus: the pieces shared by the customer's booking sheet,
 * the provider's menu and the admin catalogue. Everything is drawn from the
 * service's own configuration (pricing model, choice groups, extras, counted
 * things, questions); the price shown always comes from the server's
 * `POST /neighbour/services/:id/price`, never from here.
 */

export const rwf = (n) => `RWF ${Number(n || 0).toLocaleString()}`;
export const durationText = (minutes) => {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
};
const inputClass = 'w-full px-3 py-2 rounded-xl border border-stone-200 text-sm outline-none focus:border-[#542813] bg-white';
const chip = (on) => `px-3 py-2 rounded-xl text-xs font-bold border text-left ${on ? 'bg-[#542813] text-white border-[#542813]' : 'bg-white border-stone-200 text-gray-900'}`;
const plus = (n) => (n > 0 ? ` +${rwf(n)}` : '');

export const MODEL_LABEL = {
  FIXED: 'One fixed price',
  VARIANT: 'Price depends on choices',
  PER_UNIT: 'Price per kg, item, room…',
  DURATION: 'Price depends on how long',
  PACKAGE: 'A package',
  STARTING_FROM: 'Starting price, extras added',
  QUOTATION: 'I send a quotation',
};

/** The groups shown for what is chosen so far (a choice may depend on another). */
function visibleGroups(service, options) {
  return (service.option_groups || []).filter((g) => {
    if (!g.show_if?.group_id) return true;
    const picked = [].concat(options[g.show_if.group_id] || []);
    return picked.some((id) => g.show_if.option_ids.includes(id));
  });
}

function Stepper({ value, min = 0, max = 99, onChange, label }) {
  return (
    <div className="inline-flex items-center rounded-xl border border-stone-200 bg-white" aria-label={label}>
      <button type="button" aria-label={`Fewer: ${label}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))} className="p-2 disabled:opacity-30"><Minus className="w-4 h-4" /></button>
      <span className="w-8 text-center text-sm font-bold">{value}</span>
      <button type="button" aria-label={`More: ${label}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))} className="p-2 disabled:opacity-30"><Plus className="w-4 h-4" /></button>
    </div>
  );
}

/**
 * What the customer chooses for one service. `value` is a selection
 * ({ options, add_ons, quantity, quantities, duration_id, answers }).
 */
export function ServiceChoices({ service, value, onChange }) {
  const sel = value || {};
  const set = (patch) => onChange({ ...sel, ...patch });
  const pricing = service.pricing || { model: 'FIXED' };
  const options = sel.options || {};
  const setOption = (group, id) => {
    const next = { ...options };
    if (group.kind === 'multiple') {
      const now = new Set([].concat(next[group.id] || []));
      if (now.has(id)) now.delete(id);
      else if (now.size < (group.max || group.options.length)) now.add(id);
      next[group.id] = [...now];
    } else {
      next[group.id] = next[group.id] === id && !group.required ? undefined : id;
    }
    set({ options: next });
  };
  const addOns = sel.add_ons || {};
  return (
    <div className="space-y-4">
      {pricing.model === 'PACKAGE' && (pricing.includes || []).length > 0 && (
        <div>
          <p className="text-xs font-bold text-stone-700 mb-1">The package includes</p>
          <ul className="text-sm text-stone-700 list-disc pl-5" data-no-translate>{pricing.includes.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      )}
      {pricing.model === 'DURATION' && (
        <fieldset>
          <legend className="text-xs font-bold text-stone-700 mb-1.5">How long</legend>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5" role="radiogroup">
            {(pricing.durations || []).map((d) => (
              <button key={d.id} type="button" role="radio" aria-checked={sel.duration_id === d.id} onClick={() => set({ duration_id: d.id })} className={chip(sel.duration_id === d.id)}>
                <span className="block">{durationText(d.minutes)}</span>
                <span className="block font-semibold opacity-80">{rwf(d.price_rwf)}</span>
              </button>
            ))}
          </div>
        </fieldset>
      )}
      {pricing.model === 'PER_UNIT' && (
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-stone-700">How many {pricing.unit_label || pricing.unit}</p>
            <p className="text-[11px] text-stone-500">{rwf(pricing.price_rwf)} per {pricing.unit_label || pricing.unit}</p>
          </div>
          <Stepper label={pricing.unit_label || 'quantity'} value={sel.quantity ?? pricing.min_quantity ?? 1} min={pricing.min_quantity || 1} max={pricing.max_quantity || 100} onChange={(quantity) => set({ quantity })} />
        </div>
      )}
      {visibleGroups(service, options).map((g) => (
        <fieldset key={g.id}>
          <legend className="text-xs font-bold text-stone-700 mb-1.5">
            {g.name}
            <span className="font-normal text-stone-500">{g.required ? ' (choose ' + (g.kind === 'multiple' && g.min > 1 ? `at least ${g.min}` : 'one') + ')' : ' (optional)'}</span>
          </legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5" role={g.kind === 'single' ? 'radiogroup' : 'group'}>
            {g.options.map((o) => {
              const on = [].concat(options[g.id] || []).includes(o.id);
              return (
                <button key={o.id} type="button" role={g.kind === 'single' ? 'radio' : 'checkbox'} aria-checked={on} onClick={() => setOption(g, o.id)} className={`${chip(on)} flex items-center justify-between gap-2`}>
                  <span data-no-translate>{o.name}</span>
                  <span className="font-semibold opacity-80 whitespace-nowrap">{o.price_rwf ? (pricing.model === 'VARIANT' && !pricing.price_rwf ? rwf(o.price_rwf) : plus(o.price_rwf)) : ''}</span>
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
      {(service.quantities || []).length > 0 && (
        <div className="space-y-2">
          {service.quantities.map((q) => (
            <div key={q.id} className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-gray-900" data-no-translate>{q.name}</p>
                <p className="text-[11px] text-stone-500">{rwf(q.price_rwf)} each{q.included ? `, ${q.included} included` : ''}</p>
              </div>
              <Stepper label={q.name} value={(sel.quantities || {})[q.id] ?? q.min ?? 0} min={q.min || 0} max={q.max || 50} onChange={(n) => set({ quantities: { ...(sel.quantities || {}), [q.id]: n } })} />
            </div>
          ))}
        </div>
      )}
      {(service.add_ons || []).length > 0 && (
        <fieldset>
          <legend className="text-xs font-bold text-stone-700 mb-1.5">Extras (optional)</legend>
          <div className="space-y-1.5">
            {service.add_ons.map((a) => {
              const qty = addOns[a.id] || 0;
              return (
                <div key={a.id} className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-white px-3 py-2">
                  <label className="flex items-center gap-2 min-w-0 text-sm">
                    <input type="checkbox" checked={qty > 0} onChange={(e) => set({ add_ons: { ...addOns, [a.id]: e.target.checked ? 1 : 0 } })} className="accent-[#542813]" />
                    <span data-no-translate>{a.name}</span>
                    <span className="text-xs text-stone-500 whitespace-nowrap">{plus(a.price_rwf)}{a.duration_minutes ? ` · ${durationText(a.duration_minutes)}` : ''}</span>
                  </label>
                  {qty > 0 && (a.max_quantity || 1) > 1 && <Stepper label={a.name} value={qty} min={1} max={a.max_quantity} onChange={(n) => set({ add_ons: { ...addOns, [a.id]: n } })} />}
                </div>
              );
            })}
          </div>
        </fieldset>
      )}
      {(service.requirements || []).length > 0 && (
        <div className="space-y-2">
          {service.requirements.map((r) => {
            const answers = sel.answers || {};
            const setAnswer = (v) => set({ answers: { ...answers, [r.id]: v } });
            const label = <span className="text-xs font-bold text-stone-700"><span data-no-translate>{r.label}</span>{r.required ? null : <span className="font-normal text-stone-500"> (optional)</span>}</span>;
            if (r.kind === 'choice') {
              return (
                <label key={r.id} className="block">{label}
                  <select value={answers[r.id] || ''} onChange={(e) => setAnswer(e.target.value)} className={`${inputClass} mt-1`}>
                    <option value="">Choose…</option>
                    {r.choices.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
              );
            }
            if (r.kind === 'yes_no') {
              return (
                <div key={r.id}>{label}
                  <div className="mt-1 flex gap-1.5">
                    {['yes', 'no'].map((v) => <button key={v} type="button" onClick={() => setAnswer(v)} className={chip(answers[r.id] === v)}>{v === 'yes' ? 'Yes' : 'No'}</button>)}
                  </div>
                </div>
              );
            }
            return (
              <label key={r.id} className="block">{label}
                <input value={answers[r.id] ?? ''} onChange={(e) => setAnswer(r.kind === 'number' ? e.target.value.replace(/[^\d.]/g, '').slice(0, 9) : e.target.value.slice(0, 500))} inputMode={r.kind === 'number' ? 'decimal' : undefined} className={`${inputClass} mt-1`} />
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * The lines of one priced item to show. With one service the base price is
 * the item itself; with several, every item shows its base line too, and its
 * own heading only when the first line does not already carry its name.
 */
export function itemLines(it, many) {
  const lines = (it.lines || []).filter((l) => l.amount_rwf > 0 || l.kind === 'option' || l.kind === 'quantity' || l.kind === 'discount' || (many && l.kind === 'base'));
  const first = lines[0];
  const heading = many && !(first && first.kind === 'base' && first.quantity === 1 && first.name === it.name);
  return { lines, heading };
}

/** The server's price for the selection: each line, the total and how firm it is. */
export function PriceSummary({ price, loading }) {
  if (!price) return loading ? <p className="text-xs text-stone-400">Working out the price…</p> : null;
  return (
    <div className="rounded-2xl bg-stone-50 border border-stone-100 p-3 text-sm space-y-1.5" aria-live="polite">
      {price.items.map((it, i) => {
        const { lines, heading } = itemLines(it, price.items.length > 1);
        return (
        <div key={`${it.listing_id}-${i}`}>
          {heading && <p className="text-xs font-bold text-stone-700" data-no-translate>{it.name}</p>}
          {lines.map((l) => (l.kind === 'discount' ? (
            <div key={`${l.kind}-${l.id}`} className="flex justify-between gap-3 font-semibold text-emerald-700">
              <span data-no-translate={/^Discount( \d+%)?$/.test(l.name) ? undefined : ''}>{l.name}</span>
              <span className="whitespace-nowrap">{`− ${rwf(-l.amount_rwf)}`}</span>
            </div>
          ) : (
            <div key={`${l.kind}-${l.id}`} className="flex justify-between gap-3 text-stone-700">
              <span data-no-translate>{l.kind === 'base' && price.items.length === 1 && l.quantity === 1 ? it.name : l.name}{l.quantity > 1 ? ` × ${l.quantity}${l.unit ? ` ${l.unit}` : ''}` : ''}{l.included ? ` (${l.included} included)` : ''}</span>
              <span className="whitespace-nowrap">{rwf(l.amount_rwf)}</span>
            </div>
          )))}
        </div>
        );
      })}
      <div className="flex justify-between gap-3 pt-1.5 border-t border-stone-200 font-black text-[#542813]">
        <span>{price.price_status === 'estimated' ? 'Estimated total' : 'Total'}</span>
        <span>{price.price_status === 'quote' ? 'By quotation' : rwf(price.total_rwf)}</span>
      </div>
      <p className="text-[11px] text-stone-500">{`Takes about ${durationText(price.duration_minutes)}.${loading ? ' Updating…' : ''}`}</p>
      {price.price_status === 'estimated' && <p className="text-[11px] text-amber-800">This is a starting price. If the job turns out bigger, the provider asks you before changing it.</p>}
      {price.missing?.length > 0 && <p className="text-[11px] font-semibold text-amber-800">{price.missing[0].message}</p>}
    </div>
  );
}

/* ------------------------------ the editor ------------------------------ */

const num = (v) => (v === '' || v === undefined || v === null ? '' : String(v));
const toInt = (v) => (v === '' ? 0 : Number(String(v).replace(/\D/g, '')) || 0);
const MINUTES = [0, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180];

function Section({ title, hint, children, open: startOpen = false, count = 0 }) {
  const [open, setOpen] = useState(startOpen || count > 0);
  return (
    <div className="rounded-2xl border border-stone-200">
      <button type="button" onClick={() => setOpen(!open)} className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left" aria-expanded={open}>
        <span>
          <span className="block text-sm font-bold text-gray-900">{title}{count ? ` (${count})` : ''}</span>
          {hint && <span className="block text-[11px] text-stone-500">{hint}</span>}
        </span>
        {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
      </button>
      {open && <div className="px-3 pb-3 space-y-2">{children}</div>}
    </div>
  );
}

function MoneyInput({ label, value, onChange }) {
  return (
    <label className="block">
      <span className="text-[11px] font-bold text-stone-600">{label}</span>
      <input value={num(value)} onChange={(e) => onChange(toInt(e.target.value.slice(0, 7)))} inputMode="numeric" className={`${inputClass} mt-0.5`} />
    </label>
  );
}

function MinutesInput({ label, value, onChange }) {
  return (
    <label className="block">
      <span className="text-[11px] font-bold text-stone-600">{label}</span>
      <select value={value || 0} onChange={(e) => onChange(Number(e.target.value))} className={`${inputClass} mt-0.5`}>
        {[...new Set([...MINUTES, value || 0])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m ? `+${durationText(m)}` : 'No extra time'}</option>)}
      </select>
    </label>
  );
}

const RemoveButton = ({ onClick, label }) => (
  <button type="button" onClick={onClick} aria-label={label} className="p-1.5 rounded-lg text-red-600 hover:bg-red-50"><Trash2 className="w-4 h-4" /></button>
);

/**
 * The pricing of one service, for a provider (or a super admin's template).
 * `value` = { pricing, duration_minutes, option_groups, add_ons, quantities,
 * requirements }; ids already there are kept so bookings stay linked.
 */
export function ServiceConfigEditor({ value, onChange, models }) {
  const v = value;
  const pricing = v.pricing || { model: 'FIXED', price_rwf: 0 };
  const set = (patch) => onChange({ ...v, ...patch });
  const setPricing = (patch) => set({ pricing: { ...pricing, ...patch } });
  const list = (key) => v[key] || [];
  const setItem = (key, i, patch) => set({ [key]: list(key).map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const removeItem = (key, i) => set({ [key]: list(key).filter((_, j) => j !== i) });
  const allowed = models?.length ? models : Object.keys(MODEL_LABEL);
  const changeModel = (model) => {
    const next = { ...pricing, model };
    if (model === 'DURATION' && !(next.durations || []).length) next.durations = [{ minutes: 60, price_rwf: pricing.price_rwf || 10000 }];
    if (model === 'PACKAGE' && !(next.includes || []).length) next.includes = [''];
    if (model === 'PER_UNIT') Object.assign(next, { unit: next.unit || 'item', unit_label: next.unit_label || 'item', min_quantity: next.min_quantity || 1, max_quantity: next.max_quantity || 50 });
    const patch = { pricing: next };
    if (model === 'QUOTATION' && !list('requirements').length) patch.requirements = [{ label: 'Tell us about the job', kind: 'text', required: true, choices: [] }];
    set(patch);
  };
  return (
    <div className="space-y-3">
      <label className="block">
        <span className="text-xs font-bold text-stone-700">How is it priced?</span>
        <select value={pricing.model} onChange={(e) => changeModel(e.target.value)} className={`${inputClass} mt-1`}>
          {allowed.map((m) => <option key={m} value={m}>{MODEL_LABEL[m]}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        {['FIXED', 'PACKAGE', 'STARTING_FROM'].includes(pricing.model) && <MoneyInput label={pricing.model === 'STARTING_FROM' ? 'Starting price (RWF)' : 'Price (RWF)'} value={pricing.price_rwf} onChange={(price_rwf) => setPricing({ price_rwf })} />}
        {pricing.model === 'VARIANT' && <MoneyInput label="Base price (RWF, often 0)" value={pricing.price_rwf} onChange={(price_rwf) => setPricing({ price_rwf })} />}
        {pricing.model === 'PER_UNIT' && <MoneyInput label={`Price per ${pricing.unit_label || 'unit'} (RWF)`} value={pricing.price_rwf} onChange={(price_rwf) => setPricing({ price_rwf })} />}
        {pricing.model === 'QUOTATION' && <MoneyInput label="Usually from (RWF, optional)" value={pricing.price_from_rwf} onChange={(price_from_rwf) => setPricing({ price_from_rwf })} />}
        {pricing.model !== 'DURATION' && (
          <label className="block">
            <span className="text-[11px] font-bold text-stone-600">How long it takes</span>
            <select value={v.duration_minutes || 30} onChange={(e) => set({ duration_minutes: Number(e.target.value) })} className={`${inputClass} mt-0.5`}>
              {[...new Set([10, 15, 20, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300, 360, 480, v.duration_minutes || 30])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{durationText(m)}</option>)}
            </select>
          </label>
        )}
      </div>
      {pricing.model === 'PER_UNIT' && (
        <div className="grid grid-cols-3 gap-2">
          <label className="block">
            <span className="text-[11px] font-bold text-stone-600">Sold per</span>
            <input value={pricing.unit_label || ''} onChange={(e) => setPricing({ unit_label: e.target.value.slice(0, 30) })} placeholder="kg, shirt, room" className={`${inputClass} mt-0.5`} />
          </label>
          <MoneyInput label="Fewest" value={pricing.min_quantity} onChange={(min_quantity) => setPricing({ min_quantity: Math.max(1, min_quantity) })} />
          <MoneyInput label="Most" value={pricing.max_quantity} onChange={(max_quantity) => setPricing({ max_quantity })} />
        </div>
      )}
      {pricing.model === 'DURATION' && (
        <div className="space-y-1.5">
          <p className="text-xs font-bold text-stone-700">Lengths and their prices</p>
          {(pricing.durations || []).map((d, i) => (
            <div key={d.id || i} className="flex items-end gap-2">
              <label className="block flex-1">
                <span className="text-[11px] font-bold text-stone-600">Minutes</span>
                <select value={d.minutes} onChange={(e) => setPricing({ durations: pricing.durations.map((x, j) => (j === i ? { ...x, minutes: Number(e.target.value) } : x)) })} className={`${inputClass} mt-0.5`}>
                  {[15, 30, 45, 60, 75, 90, 120, 150, 180, 240].map((m) => <option key={m} value={m}>{durationText(m)}</option>)}
                </select>
              </label>
              <div className="flex-1"><MoneyInput label="Price (RWF)" value={d.price_rwf} onChange={(price_rwf) => setPricing({ durations: pricing.durations.map((x, j) => (j === i ? { ...x, price_rwf } : x)) })} /></div>
              <RemoveButton label="Remove this length" onClick={() => setPricing({ durations: pricing.durations.filter((_, j) => j !== i) })} />
            </div>
          ))}
          <button type="button" onClick={() => setPricing({ durations: [...(pricing.durations || []), { minutes: 90, price_rwf: 0 }] })} className="text-xs font-bold text-[#542813]">+ Add a length</button>
        </div>
      )}
      {pricing.model === 'PACKAGE' && (
        <div className="space-y-1.5">
          <p className="text-xs font-bold text-stone-700">What the package includes</p>
          {(pricing.includes || []).map((x, i) => (
            <div key={i} className="flex gap-2">
              <input value={x} onChange={(e) => setPricing({ includes: pricing.includes.map((y, j) => (j === i ? e.target.value.slice(0, 60) : y)) })} placeholder="e.g. Haircut" className={inputClass} />
              <RemoveButton label="Remove" onClick={() => setPricing({ includes: pricing.includes.filter((_, j) => j !== i) })} />
            </div>
          ))}
          <button type="button" onClick={() => setPricing({ includes: [...(pricing.includes || []), ''] })} className="text-xs font-bold text-[#542813]">+ Add an item</button>
        </div>
      )}
      <MoneyInput label="Minimum charge (RWF, optional)" value={pricing.minimum_charge_rwf || ''} onChange={(minimum_charge_rwf) => setPricing({ minimum_charge_rwf })} />

      {pricing.model !== 'QUOTATION' && (
        <Section title="Choices" hint="Vehicle type, style, length… the customer picks" count={list('option_groups').length}>
          {list('option_groups').map((g, gi) => (
            <div key={g.id || gi} className="rounded-xl bg-stone-50 p-2.5 space-y-2">
              <div className="flex gap-2 items-end">
                <label className="block flex-1">
                  <span className="text-[11px] font-bold text-stone-600">Choice name</span>
                  <input value={g.name} onChange={(e) => setItem('option_groups', gi, { name: e.target.value.slice(0, 60) })} placeholder="e.g. Vehicle type" className={`${inputClass} mt-0.5`} />
                </label>
                <RemoveButton label="Remove this choice" onClick={() => removeItem('option_groups', gi)} />
              </div>
              <div className="flex flex-wrap gap-3 text-xs">
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={Boolean(g.required)} onChange={(e) => setItem('option_groups', gi, { required: e.target.checked })} className="accent-[#542813]" /> Must choose</label>
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={g.kind === 'multiple'} onChange={(e) => setItem('option_groups', gi, { kind: e.target.checked ? 'multiple' : 'single' })} className="accent-[#542813]" /> Can pick several</label>
              </div>
              {(g.options || []).map((o, oi) => (
                <div key={o.id || oi} className="grid grid-cols-[1fr_6rem_auto] gap-1.5 items-end">
                  <input value={o.name} aria-label="Option" onChange={(e) => setItem('option_groups', gi, { options: g.options.map((x, j) => (j === oi ? { ...x, name: e.target.value.slice(0, 60) } : x)) })} placeholder="e.g. SUV" className={inputClass} />
                  <input value={num(o.price_rwf)} aria-label="Price" onChange={(e) => setItem('option_groups', gi, { options: g.options.map((x, j) => (j === oi ? { ...x, price_rwf: toInt(e.target.value.slice(0, 7)) } : x)) })} inputMode="numeric" placeholder="RWF" className={inputClass} />
                  <RemoveButton label="Remove this option" onClick={() => setItem('option_groups', gi, { options: g.options.filter((_, j) => j !== oi) })} />
                </div>
              ))}
              <button type="button" onClick={() => setItem('option_groups', gi, { options: [...(g.options || []), { name: '', price_rwf: 0, duration_minutes: 0 }] })} className="text-xs font-bold text-[#542813]">+ Add an option</button>
            </div>
          ))}
          <button type="button" onClick={() => set({ option_groups: [...list('option_groups'), { name: '', kind: 'single', required: true, options: [{ name: '', price_rwf: 0, duration_minutes: 0 }] }] })} className="text-xs font-bold text-[#542813]">+ Add a choice</button>
        </Section>
      )}

      {pricing.model !== 'QUOTATION' && (
        <Section title="Extras" hint="Optional things customers can add" count={list('add_ons').length}>
          {list('add_ons').map((a, i) => (
            <div key={a.id || i} className="rounded-xl bg-stone-50 p-2.5 grid grid-cols-2 gap-1.5">
              <input value={a.name} aria-label="Extra" onChange={(e) => setItem('add_ons', i, { name: e.target.value.slice(0, 60) })} placeholder="e.g. Hot towel" className={`${inputClass} col-span-2`} />
              <MoneyInput label="Price (RWF)" value={a.price_rwf} onChange={(price_rwf) => setItem('add_ons', i, { price_rwf })} />
              <MinutesInput label="Extra time" value={a.duration_minutes} onChange={(duration_minutes) => setItem('add_ons', i, { duration_minutes })} />
              <div className="col-span-2 flex justify-end"><RemoveButton label="Remove this extra" onClick={() => removeItem('add_ons', i)} /></div>
            </div>
          ))}
          <button type="button" onClick={() => set({ add_ons: [...list('add_ons'), { name: '', price_rwf: 0, duration_minutes: 0, max_quantity: 1 }] })} className="text-xs font-bold text-[#542813]">+ Add an extra</button>
        </Section>
      )}

      {pricing.model !== 'QUOTATION' && (
        <Section title="Counted items" hint="Bedrooms, shirts, suits… priced each" count={list('quantities').length}>
          {list('quantities').map((q, i) => (
            <div key={q.id || i} className="rounded-xl bg-stone-50 p-2.5 grid grid-cols-2 gap-1.5">
              <input value={q.name} aria-label="Item" onChange={(e) => setItem('quantities', i, { name: e.target.value.slice(0, 60) })} placeholder="e.g. Bedrooms" className={`${inputClass} col-span-2`} />
              <MoneyInput label="Price each (RWF)" value={q.price_rwf} onChange={(price_rwf) => setItem('quantities', i, { price_rwf })} />
              <MoneyInput label="Included free" value={q.included} onChange={(included) => setItem('quantities', i, { included })} />
              <MoneyInput label="Fewest" value={q.min} onChange={(min) => setItem('quantities', i, { min })} />
              <MoneyInput label="Most" value={q.max} onChange={(max) => setItem('quantities', i, { max })} />
              <div className="col-span-2 flex justify-end"><RemoveButton label="Remove this item" onClick={() => removeItem('quantities', i)} /></div>
            </div>
          ))}
          <button type="button" onClick={() => set({ quantities: [...list('quantities'), { name: '', unit: 'item', price_rwf: 0, included: 0, min: 0, max: 20, minutes_per_unit: 0 }] })} className="text-xs font-bold text-[#542813]">+ Add a counted item</button>
        </Section>
      )}

      <Section title="Questions before booking" hint={pricing.model === 'QUOTATION' ? 'What you need to know to price the job' : 'Address, sizes, anything you need to know'} count={list('requirements').length} open={pricing.model === 'QUOTATION'}>
        {list('requirements').map((r, i) => (
          <div key={r.id || i} className="rounded-xl bg-stone-50 p-2.5 space-y-1.5">
            <input value={r.label} aria-label="Question" onChange={(e) => setItem('requirements', i, { label: e.target.value.slice(0, 120) })} placeholder="e.g. How many square metres?" className={inputClass} />
            <div className="flex flex-wrap items-center gap-2">
              <select value={r.kind} aria-label="Answer type" onChange={(e) => setItem('requirements', i, { kind: e.target.value, choices: e.target.value === 'choice' ? (r.choices?.length ? r.choices : ['', '']) : [] })} className="px-2 py-1.5 rounded-lg border border-stone-200 text-xs bg-white">
                <option value="text">Text</option>
                <option value="number">Number</option>
                <option value="choice">Choose one</option>
                <option value="yes_no">Yes or no</option>
              </select>
              <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={Boolean(r.required)} onChange={(e) => setItem('requirements', i, { required: e.target.checked })} className="accent-[#542813]" /> Required</label>
              <span className="flex-1" />
              <RemoveButton label="Remove this question" onClick={() => removeItem('requirements', i)} />
            </div>
            {r.kind === 'choice' && (
              <div className="space-y-1">
                {(r.choices || []).map((c, ci) => (
                  <input key={ci} value={c} aria-label="Answer" onChange={(e) => setItem('requirements', i, { choices: r.choices.map((x, j) => (j === ci ? e.target.value.slice(0, 40) : x)) })} placeholder={`Answer ${ci + 1}`} className={inputClass} />
                ))}
                <button type="button" onClick={() => setItem('requirements', i, { choices: [...(r.choices || []), ''] })} className="text-xs font-bold text-[#542813]">+ Add an answer</button>
              </div>
            )}
          </div>
        ))}
        <button type="button" onClick={() => set({ requirements: [...list('requirements'), { label: '', kind: 'text', required: false, choices: [] }] })} className="text-xs font-bold text-[#542813]">+ Add a question</button>
      </Section>
    </div>
  );
}

/* ------------------------------ the simple form ----------------------------- */

/** The words when the server sent none (the backend's FORM_WORDS_DEFAULT). */
export const FORM_WORDS_DEFAULT = {
  service_name: 'e.g. Standard service',
  types: 'types',
  type_group: 'Type',
  type_name: 'e.g. Small, Large',
  extra_name: 'e.g. Something customers can add',
  description: 'What customers get',
};
const LENGTHS = [10, 15, 20, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300, 360, 420, 480];
const capital = (text) => (text ? text[0].toUpperCase() + text.slice(1) : text);

/**
 * Whether the simple form can show a configuration as it is: one price and
 * one time, or one list of types (each with its own time and price), plus
 * extras. Anything else (per kg, packages, quotations, questions…) opens in
 * ServiceConfigEditor.
 */
export function isSimpleConfig(v) {
  const p = v?.pricing || { model: 'FIXED' };
  if ((v?.quantities || []).length || (v?.requirements || []).length || p.minimum_charge_rwf) return false;
  const groups = v?.option_groups || [];
  if (p.model === 'FIXED') return groups.length === 0;
  if (p.model === 'VARIANT') {
    const g = groups[0];
    return groups.length === 1 && !p.price_rwf && !g.show_if?.group_id && g.kind !== 'multiple' && g.required !== false;
  }
  return false;
}

/**
 * Types as the server keeps them: the shortest type's time is the service's
 * time and each type adds the difference, so every type takes exactly the
 * time it was given (the server adds base + option minutes).
 */
function withTypes(v, types, words, group) {
  types = types.map((t) => ({ ...t, minutes: Math.min(480, Math.max(10, Number(t.minutes) || 30)) }));
  const base = Math.min(...types.map((t) => t.minutes));
  const g = group || (v.option_groups || [])[0] || {};
  return {
    ...v,
    pricing: { model: 'VARIANT', price_rwf: 0 },
    duration_minutes: base,
    option_groups: [{ ...g, name: g.name || words.type_group, kind: 'single', required: true, options: types.map(({ minutes, ...o }) => ({ ...o, duration_minutes: minutes - base })) }],
  };
}

const withoutTypes = (v, price_rwf, minutes) => ({ ...v, pricing: { model: 'FIXED', price_rwf }, duration_minutes: minutes, option_groups: [] });

/** A configuration the simple form can show, keeping what it can (the full editor's "Use the simple form"). */
export function toSimpleConfig(v, words = FORM_WORDS_DEFAULT) {
  if (isSimpleConfig(v)) return v;
  const p = v.pricing || {};
  const base = { ...v, quantities: [], requirements: [] };
  let types = [];
  let group = null;
  if (p.model === 'DURATION') {
    types = (p.durations || []).map((d) => ({ name: durationText(d.minutes), minutes: d.minutes, price_rwf: d.price_rwf }));
  } else {
    group = (v.option_groups || []).find((g) => !g.show_if?.group_id && (g.options || []).length) || null;
    if (group) types = group.options.map((o) => ({ id: o.id, name: o.name, minutes: Math.min(480, Math.max(10, (v.duration_minutes || 30) + (o.duration_minutes || 0))), price_rwf: (p.price_rwf || 0) + (o.price_rwf || 0) }));
  }
  // Lengths become new types (named by the category); a choice keeps its own name and id.
  if (types.length) return withTypes(base, types, words, group ? { id: group.id, name: group.name } : {});
  return withoutTypes(base, p.price_rwf || p.price_from_rwf || 0, v.duration_minutes || 30);
}

/**
 * Several default services of one category as one service whose types are
 * those services, each with its own time and lowest price; their extras merged
 * by name. The server builds the same (POST /neighbour/services/from-template
 * with `template_ids`); this is what the form shows before it is saved.
 */
export function combineTemplates(templates, categoryName = '') {
  const types = templates.map((t) => ({ name: t.name, minutes: Math.min(480, Math.max(10, t.duration_minutes || 30)), price_rwf: t.from_price_rwf || 0 }));
  const seen = new Set();
  const add_ons = [];
  for (const t of templates) {
    for (const a of t.add_ons || []) {
      const key = String(a.name || '').trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      add_ons.push({ name: a.name, price_rwf: a.price_rwf || 0, duration_minutes: a.duration_minutes || 0, max_quantity: a.max_quantity || 1 });
    }
  }
  const config = withTypes({ quantities: [], requirements: [], add_ons: add_ons.slice(0, 20), option_groups: [] }, types, FORM_WORDS_DEFAULT, { name: 'Service' });
  return { name: categoryName, category: templates[0]?.category, description: '', ...config };
}

function LengthSelect({ value, onChange, label = 'How long it takes', small }) {
  return (
    <label className="block">
      <span className={small ? 'text-[11px] font-bold text-stone-600' : 'text-xs font-bold text-stone-700'}>{label}</span>
      <select value={value || 30} onChange={(e) => { const m = Number(e.target.value); if (m >= 10) onChange(m); }} className={`${inputClass} mt-0.5`}>
        {[...new Set([...LENGTHS, value || 30])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{durationText(m)}</option>)}
      </select>
    </label>
  );
}

/**
 * The provider's form, kept short: one price and one time, or types each with
 * their own time and price; then extras. The examples come from the
 * category (`form_words`). It edits the same configuration as
 * ServiceConfigEditor, so the server prices it the same way.
 */
export function SimpleServiceEditor({ value, onChange, words: given }) {
  const words = { ...FORM_WORDS_DEFAULT, ...(given || {}) };
  const v = value;
  const pricing = v.pricing || { model: 'FIXED', price_rwf: 0 };
  const hasTypes = pricing.model === 'VARIANT';
  const base = v.duration_minutes >= 10 ? v.duration_minutes : 30;
  const types = hasTypes ? ((v.option_groups || [])[0]?.options || []).map((o) => ({ ...o, minutes: base + (o.duration_minutes || 0) })) : [];
  const extras = v.add_ons || [];
  const setTypes = (next) => {
    if (next.length) onChange(withTypes(v, next, words));
    else onChange(withoutTypes(v, types[0]?.price_rwf || 0, types[0]?.minutes || base));
  };
  const setType = (i, patch) => setTypes(types.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  const setExtras = (add_ons) => onChange({ ...v, add_ons });
  const setExtra = (i, patch) => setExtras(extras.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <div className="space-y-3">
      {!hasTypes && (
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="text-xs font-bold text-stone-700">Price (RWF)</span>
            <input value={num(pricing.price_rwf || '')} onChange={(e) => onChange({ ...v, pricing: { ...pricing, price_rwf: toInt(e.target.value.slice(0, 7)) } })} inputMode="numeric" placeholder="e.g. 3000" className={`${inputClass} mt-0.5`} />
          </label>
          <LengthSelect value={v.duration_minutes} onChange={(duration_minutes) => onChange({ ...v, duration_minutes })} />
        </div>
      )}

      <div className="rounded-2xl border border-stone-200 p-3 space-y-2" data-testid="simple-types">
        <div>
          <p className="text-sm font-bold text-gray-900">{capital(words.types)}{types.length ? ` (${types.length})` : ''}</p>
          <p className="text-[11px] text-stone-500">{hasTypes ? 'Each one has its own time and price.' : `Only if it comes in different ${words.types}, each with its own time and price.`}</p>
        </div>
        {types.map((t, i) => (
          <div key={t.id || `new-${i}`} className="rounded-xl bg-stone-50 p-2.5 space-y-1.5">
            <div className="flex gap-2 items-center">
              <input value={t.name} aria-label="Name" onChange={(e) => setType(i, { name: e.target.value.slice(0, 60) })} placeholder={words.type_name} className={inputClass} />
              <RemoveButton label="Remove" onClick={() => setTypes(types.filter((_, j) => j !== i))} />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <LengthSelect small label="Time" value={t.minutes} onChange={(minutes) => setType(i, { minutes })} />
              <label className="block">
                <span className="text-[11px] font-bold text-stone-600">Price (RWF)</span>
                <input value={num(t.price_rwf || '')} onChange={(e) => setType(i, { price_rwf: toInt(e.target.value.slice(0, 7)) })} inputMode="numeric" placeholder="e.g. 3000" className={`${inputClass} mt-0.5`} />
              </label>
            </div>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setTypes(types.length ? [...types, { name: '', minutes: types[types.length - 1].minutes, price_rwf: 0 }] : [{ name: '', minutes: base, price_rwf: pricing.price_rwf || 0 }])}
          className="text-xs font-bold text-[#542813]"
        >
          {types.length ? '+ Add another' : `+ Add ${words.types}`}
        </button>
      </div>

      <div className="rounded-2xl border border-stone-200 p-3 space-y-2" data-testid="simple-extras">
        <div>
          <p className="text-sm font-bold text-gray-900">Extras{extras.length ? ` (${extras.length})` : ''}</p>
          <p className="text-[11px] text-stone-500">Only if customers can add something, for a price.</p>
        </div>
        {extras.map((x, i) => (
          <div key={x.id || `new-${i}`} className="rounded-xl bg-stone-50 p-2.5 space-y-1.5">
            <div className="flex gap-2 items-center">
              <input value={x.name} aria-label="Extra" onChange={(e) => setExtra(i, { name: e.target.value.slice(0, 60) })} placeholder={words.extra_name} className={inputClass} />
              <RemoveButton label="Remove this extra" onClick={() => setExtras(extras.filter((_, j) => j !== i))} />
            </div>
            <label className="block w-1/2 pr-[3px]">
              <span className="text-[11px] font-bold text-stone-600">Price (RWF)</span>
              <input value={num(x.price_rwf || '')} onChange={(e) => setExtra(i, { price_rwf: toInt(e.target.value.slice(0, 7)) })} inputMode="numeric" placeholder="e.g. 500" className={`${inputClass} mt-0.5`} />
            </label>
          </div>
        ))}
        <button type="button" onClick={() => setExtras([...extras, { name: '', price_rwf: 0, duration_minutes: 0, max_quantity: 1 }])} className="text-xs font-bold text-[#542813]">+ Add an extra</button>
      </div>
    </div>
  );
}

/** The configuration as the server expects it (empty names dropped). */
export function configBody(v) {
  const named = (x) => String(x?.name || '').trim();
  const pricing = { ...(v.pricing || { model: 'FIXED' }) };
  if (pricing.includes) pricing.includes = pricing.includes.map((x) => String(x).trim()).filter(Boolean);
  return {
    pricing,
    duration_minutes: v.duration_minutes,
    option_groups: (v.option_groups || []).filter(named).map((g) => ({ ...g, options: (g.options || []).filter(named) })),
    add_ons: (v.add_ons || []).filter(named),
    quantities: (v.quantities || []).filter(named),
    requirements: (v.requirements || []).filter((r) => String(r.label || '').trim()).map((r) => ({ ...r, choices: (r.choices || []).map((c) => String(c).trim()).filter(Boolean) })),
  };
}
