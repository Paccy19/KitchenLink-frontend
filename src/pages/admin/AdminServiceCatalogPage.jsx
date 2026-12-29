import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { adminApi } from '../../api/adminApi';
import { useAdmin } from '../../context/AdminContext';
import { Badge, Button, EmptyState, ErrorNote, Field, Input, LoadingBlock, Modal, PageHeader, Select, Textarea, formatDate } from '../../components/admin-dashboard/ui';
import { MODEL_LABEL, ServiceConfigEditor, configBody, durationText } from '../../components/neighbour/ServiceMenuParts';

/**
 * My Neighbour → Nearby services catalogue (backend NEARBY_SERVICES_MENU.md):
 * the categories providers list under, the default services (templates) they
 * start from, the platform switches, and the services providers made
 * themselves, to review. Changes are for the owner (super admin); others see.
 */
export default function AdminServiceCatalogPage({ tab = 'categories' }) {
  if (tab === 'custom') return <CustomServices />;
  if (tab === 'vehicles') return <RentalVehicles />;
  return <Catalog tab={tab} />;
}

function useCatalog() {
  return useQuery({ queryKey: ['admin', 'service-catalog'], queryFn: adminApi.serviceCatalog });
}

function Catalog({ tab }) {
  const { isOwner } = useAdmin();
  const { data, isPending, error } = useCatalog();
  if (isPending) return <LoadingBlock />;
  if (error) return <ErrorNote error={error} />;
  if (tab === 'templates') return <Templates data={data} canEdit={isOwner} />;
  if (tab === 'switches') return <Switches settings={data.settings} canEdit={isOwner} />;
  return <Categories data={data} canEdit={isOwner} />;
}

function useSave(fn, onDone) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'service-catalog'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'custom-services'] });
      onDone?.();
    },
  });
}

/* ------------------------------- categories ------------------------------- */

function Categories({ data, canEdit }) {
  const [editing, setEditing] = useState(null); // null | 'new' | category
  return (
    <div className="space-y-4">
      <PageHeader
        title="Service categories"
        description="What providers list their services under. Switching a category off hides it and its services."
        action={canEdit && <Button onClick={() => setEditing('new')}><Plus className="w-4 h-4" /> Add a category</Button>}
      />
      <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {data.categories.map((c) => (
          <li key={c.key} className="rounded-2xl border border-stone-200 bg-white p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold text-gray-900">{c.name}</p>
                <p className="text-xs text-stone-500">{c.key} · {data.templates.filter((t) => t.category === c.key).length} default services</p>
              </div>
              <Badge tone={c.active ? 'green' : 'slate'}>{c.active ? 'On' : 'Off'}</Badge>
            </div>
            <p className="mt-2 text-xs text-stone-600">{c.pricing_models.length === data.pricing_models.length ? 'Every way of pricing' : c.pricing_models.map((m) => MODEL_LABEL[m]).join(' · ')}</p>
            <p className="text-xs text-stone-600">{c.allow_custom ? 'Providers may add their own services' : 'Default services only'}</p>
            {canEdit && <Button variant="secondary" size="sm" className="mt-3" onClick={() => setEditing(c)}>Edit</Button>}
          </li>
        ))}
      </ul>
      {editing && <CategoryForm category={editing === 'new' ? null : editing} models={data.pricing_models} onClose={() => setEditing(null)} />}
    </div>
  );
}

function CategoryForm({ category, models, onClose }) {
  const [key, setKey] = useState(category?.key || '');
  const [name, setName] = useState(category?.name || '');
  const [description, setDescription] = useState(category?.description || '');
  const [sort, setSort] = useState(String(category?.sort ?? 100));
  const [active, setActive] = useState(category ? category.active : true);
  const [allowCustom, setAllowCustom] = useState(category ? category.allow_custom : true);
  const [allowed, setAllowed] = useState(new Set(category?.pricing_models || models));
  const save = useSave(() => {
    const body = { name, description, sort: Number(sort) || 0, active, allow_custom: allowCustom, pricing_models: [...allowed] };
    return category ? adminApi.updateServiceCategory(category.key, body) : adminApi.createServiceCategory({ ...body, key });
  }, onClose);
  const toggle = (m) => setAllowed((prev) => { const next = new Set(prev); if (next.has(m)) next.delete(m); else next.add(m); return next; });
  return (
    <Modal
      open
      title={category ? `Edit ${category.name}` : 'Add a category'}
      onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => save.mutate()} disabled={save.isPending}>Save</Button></>}
    >
      <div className="space-y-3">
        {!category && <Field label="Key" hint="Small letters, numbers and _ (for example tailoring). It never changes."><Input value={key} onChange={(e) => setKey(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 40))} /></Field>}
        <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} /></Field>
        <Field label="Description (optional)"><Textarea value={description} onChange={(e) => setDescription(e.target.value.slice(0, 200))} rows={2} /></Field>
        <Field label="Order (smaller first)"><Input value={sort} onChange={(e) => setSort(e.target.value.replace(/\D/g, '').slice(0, 5))} inputMode="numeric" /></Field>
        <div>
          <p className="text-xs font-bold text-stone-500 mb-1.5">Ways of pricing allowed</p>
          <div className="grid sm:grid-cols-2 gap-1.5">
            {models.map((m) => (
              <label key={m} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={allowed.has(m)} onChange={() => toggle(m)} /> {MODEL_LABEL[m]}</label>
            ))}
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={allowCustom} onChange={(e) => setAllowCustom(e.target.checked)} /> Providers may add their own services</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> On (shown to providers and customers)</label>
        <ErrorNote error={save.error} />
      </div>
    </Modal>
  );
}

/* ------------------------------- templates ------------------------------- */

function Templates({ data, canEdit }) {
  const [category, setCategory] = useState(data.categories[0]?.key || '');
  const [editing, setEditing] = useState(null); // null | 'new' | template
  const list = data.templates.filter((t) => t.category === category);
  return (
    <div className="space-y-4">
      <PageHeader
        title="Default services"
        description="What providers start from when they add a service. Changing one never changes the services providers already added."
        action={canEdit && <Button onClick={() => setEditing('new')}><Plus className="w-4 h-4" /> Add a default service</Button>}
      />
      <Select value={category} onChange={(e) => setCategory(e.target.value)} className="max-w-xs">
        {data.categories.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
      </Select>
      {list.length === 0 ? <EmptyState title="No default services here yet" /> : (
        <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {list.map((t) => (
            <li key={t.id} className="rounded-2xl border border-stone-200 bg-white p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="font-bold text-gray-900">{t.name}</p>
                <Badge tone={t.active ? 'green' : 'slate'}>{t.active ? 'On' : 'Off'}</Badge>
              </div>
              <p className="text-xs text-stone-500">{MODEL_LABEL[t.pricing.model]} · {durationText(t.duration_minutes)} · version {t.version}</p>
              <p className="mt-1 text-sm font-bold text-[#542813]">{t.price_label}</p>
              <p className="text-xs text-stone-500">{t.option_groups.length} choices · {t.add_ons.length} extras · {t.quantities.length} counted items · {t.requirements.length} questions</p>
              {canEdit && <Button variant="secondary" size="sm" className="mt-3" onClick={() => setEditing(t)}>Edit</Button>}
            </li>
          ))}
        </ul>
      )}
      {editing && <TemplateForm template={editing === 'new' ? null : editing} categories={data.categories} category={category} onClose={() => setEditing(null)} onSaved={setCategory} />}
    </div>
  );
}

function TemplateForm({ template, categories, category: startCategory, onClose, onSaved }) {
  const [category, setCategory] = useState(template?.category || startCategory);
  const [name, setName] = useState(template?.name || '');
  const [description, setDescription] = useState(template?.description || '');
  const [active, setActive] = useState(template ? template.active : true);
  const [config, setConfig] = useState({
    pricing: template?.pricing || { model: 'FIXED', price_rwf: 1000 },
    duration_minutes: template?.duration_minutes || 30,
    option_groups: template?.option_groups || [],
    add_ons: template?.add_ons || [],
    quantities: template?.quantities || [],
    requirements: template?.requirements || [],
  });
  const models = categories.find((c) => c.key === category)?.pricing_models;
  const save = useSave(() => {
    const body = { category, name, description, active, ...configBody(config) };
    return template ? adminApi.updateServiceTemplate(template.id, body) : adminApi.createServiceTemplate(body);
  }, () => { onSaved?.(category); onClose(); });
  return (
    <Modal
      open
      width="max-w-2xl"
      title={template ? `Edit ${template.name}` : 'Add a default service'}
      onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => save.mutate()} disabled={save.isPending}>Save</Button></>}
    >
      <div className="space-y-3">
        <Field label="Category">
          <Select value={category} onChange={(e) => setCategory(e.target.value)}>
            {categories.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
          </Select>
        </Field>
        <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value.slice(0, 60))} /></Field>
        <Field label="Description (optional)"><Textarea value={description} onChange={(e) => setDescription(e.target.value.slice(0, 300))} rows={2} /></Field>
        <ServiceConfigEditor value={config} onChange={setConfig} models={models} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> On (providers can add it)</label>
        <ErrorNote error={save.error} />
      </div>
    </Modal>
  );
}

/* -------------------------------- switches -------------------------------- */

const SWITCHES = [
  ['custom_services', 'Providers may add their own services', 'Off: providers add services from the default list only.'],
  ['quotations', 'Quotations', 'Off: providers cannot price a service by quotation.'],
  ['multi_service', 'Several services in one booking', 'Off: customers book one service at a time.'],
  ['teams', 'Teams', 'Off: providers cannot add team members, and customers cannot choose who serves them.'],
  ['discounts', 'Discounts', 'Off: discounts stop applying and providers cannot add new ones. Bookings already made keep their price.'],
  ['car_rental', 'Car rental', 'Off: nobody can browse, list or rent cars. Rentals already made carry on.'],
  ['car_rental_review', 'Check new rental cars first', 'On: a new car waits in Rental cars until KitchenLink activates it.'],
];

function Switches({ settings, canEdit }) {
  const save = useSave((patch) => adminApi.updateServiceSettings(patch));
  return (
    <div className="space-y-4">
      <PageHeader title="What providers can use" description="Switches for every provider of nearby services." />
      <ul className="space-y-2 max-w-2xl">
        {SWITCHES.map(([key, label, hint]) => (
          <li key={key} className="flex items-start justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-4">
            <div>
              <p className="font-bold text-gray-900">{label}</p>
              <p className="text-xs text-stone-500">{hint}</p>
            </div>
            <label className="flex items-center gap-2 text-sm font-bold">
              <input type="checkbox" checked={settings[key]} disabled={!canEdit || save.isPending} onChange={(e) => save.mutate({ [key]: e.target.checked })} />
              {settings[key] ? 'On' : 'Off'}
            </label>
          </li>
        ))}
      </ul>
      {!canEdit && <p className="text-xs text-stone-500">Only the owner can change these.</p>}
      <ErrorNote error={save.error} />
      <Currencies saved={settings.currencies || []} canEdit={canEdit} />
    </div>
  );
}

// The currencies the server accepts (serviceCurrencies.js KNOWN).
const CURRENCY_NAMES = {
  USD: 'US dollar', EUR: 'Euro', GBP: 'British pound', KES: 'Kenyan shilling', UGX: 'Ugandan shilling', TZS: 'Tanzanian shilling',
  BIF: 'Burundian franc', CDF: 'Congolese franc', ZAR: 'South African rand', AED: 'UAE dirham', CNY: 'Chinese yuan', INR: 'Indian rupee',
};

/** Prices also shown in other currencies, at the rate set here (display only: money stays RWF). */
function Currencies({ saved, canEdit }) {
  const [rows, setRows] = useState(null);
  const list = rows || saved.map((c) => ({ ...c, rwf_per_unit: String(c.rwf_per_unit) }));
  const save = useSave((body) => adminApi.updateServiceSettings(body), () => setRows(null));
  const change = (i, patch) => setRows(list.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const unused = Object.keys(CURRENCY_NAMES).filter((code) => !list.some((r) => r.code === code));
  const fieldError = (i, key) => save.error?.details?.[`currencies.${i}.${key}`];
  return (
    <section className="max-w-2xl rounded-2xl border border-stone-200 bg-white p-4 space-y-3">
      <div>
        <p className="font-bold text-gray-900">Prices in other currencies</p>
        <p className="text-xs text-stone-500">Customers can choose to see prices also in these currencies, for example “≈ $5.52”. Everything is still booked and paid in RWF.</p>
      </div>
      {list.length === 0 && <p className="text-xs text-stone-500">None yet: prices show in RWF only.</p>}
      {list.map((r, i) => (
        <div key={r.code} className="flex flex-wrap items-end gap-2">
          <Field label="Currency" hint={fieldError(i, 'code')}>
            <Select value={r.code} disabled={!canEdit} onChange={(e) => change(i, { code: e.target.value })}>
              {[r.code, ...unused].map((code) => <option key={code} value={code}>{code} · {CURRENCY_NAMES[code] || code}</option>)}
            </Select>
          </Field>
          <Field label={`RWF for 1 ${r.code}`} hint={fieldError(i, 'rwf_per_unit')}>
            <Input value={r.rwf_per_unit} inputMode="decimal" disabled={!canEdit} onChange={(e) => change(i, { rwf_per_unit: e.target.value.replace(/[^\d.]/g, '').slice(0, 12) })} className="w-32" />
          </Field>
          <label className="flex items-center gap-2 pb-2.5 text-sm font-bold">
            <input type="checkbox" checked={r.active !== false} disabled={!canEdit} onChange={(e) => change(i, { active: e.target.checked })} />
            {r.active !== false ? 'Shown' : 'Hidden'}
          </label>
          {canEdit && <Button variant="ghost" onClick={() => setRows(list.filter((_, j) => j !== i))}>Remove</Button>}
          {r.updated_at && !rows && <p className="w-full text-[11px] text-stone-500">Rate set {formatDate(r.updated_at)}</p>}
        </div>
      ))}
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          {unused.length > 0 && list.length < 10 && <Button variant="secondary" onClick={() => setRows([...list, { code: unused[0], rwf_per_unit: '', active: true }])}><Plus className="w-4 h-4" /> Add a currency</Button>}
          {rows && (
            <>
              <Button disabled={save.isPending} onClick={() => save.mutate({ currencies: list.map((r) => ({ code: r.code, rwf_per_unit: Number(r.rwf_per_unit), active: r.active !== false })) })}>Save currencies</Button>
              <Button variant="ghost" onClick={() => { setRows(null); save.reset(); }}>Cancel</Button>
            </>
          )}
        </div>
      )}
      <ErrorNote error={save.error} />
    </section>
  );
}

/* ----------------------------- custom services ----------------------------- */

const REVIEW = { pending: 'To review', kept: 'Kept', paused: 'Paused' };

function CustomServices() {
  const { isOwner } = useAdmin();
  const [review, setReview] = useState('pending');
  const [pausing, setPausing] = useState(null);
  const [note, setNote] = useState('');
  const { data, isPending, error } = useQuery({
    queryKey: ['admin', 'custom-services', review],
    queryFn: () => adminApi.customServices({ review: review || undefined }),
  });
  const decide = useSave(({ id, decision, note: why }) => adminApi.reviewCustomService(id, { decision, note: why }), () => { setPausing(null); setNote(''); });
  return (
    <div className="space-y-4">
      <PageHeader title="Services providers made" description="Services not made from a default service. They are live while they wait; pause one with a reason the provider sees." />
      <Select value={review} onChange={(e) => setReview(e.target.value)} className="max-w-xs">
        {Object.entries(REVIEW).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        <option value="">All</option>
      </Select>
      {isPending ? <LoadingBlock /> : error ? <ErrorNote error={error} /> : data.services.length === 0 ? <EmptyState title="Nothing here" /> : (
        <ul className="space-y-2">
          {data.services.map((s) => (
            <li key={s.id} className="rounded-2xl border border-stone-200 bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-gray-900">{s.name}</p>
                  <p className="text-xs text-stone-500">{s.category_label} · {s.provider?.display_name} (@{s.provider?.handle}) · {formatDate(s.created_at)}</p>
                  <p className="text-sm font-bold text-[#542813]">{s.price_label} · {durationText(s.duration_minutes)}</p>
                  {s.description && <p className="text-xs text-stone-600 mt-1">{s.description}</p>}
                  {s.review.note && <p className="text-xs text-red-700 mt-1">Note: {s.review.note}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={s.review.status === 'paused' ? 'red' : s.review.status === 'kept' ? 'green' : 'amber'}>{REVIEW[s.review.status]}</Badge>
                  {isOwner && s.review.status !== 'kept' && <Button size="sm" variant="secondary" disabled={decide.isPending} onClick={() => decide.mutate({ id: s.id, decision: 'keep' })}>Keep</Button>}
                  {isOwner && s.review.status !== 'paused' && <Button size="sm" variant="danger" onClick={() => setPausing(s)}>Pause</Button>}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <ErrorNote error={decide.error} />
      {pausing && (
        <Modal
          open
          title={`Pause ${pausing.name}`}
          onClose={() => setPausing(null)}
          footer={<><Button variant="secondary" onClick={() => setPausing(null)}>Cancel</Button><Button variant="danger" disabled={decide.isPending || note.trim().length < 3} onClick={() => decide.mutate({ id: pausing.id, decision: 'pause', note })}>Pause it</Button></>}
        >
          <Field label="Why? The provider sees this."><Textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 300))} rows={3} /></Field>
        </Modal>
      )}
    </div>
  );
}

/* ------------------------------ rental cars ------------------------------ */

const CAR_REVIEW = { pending: 'Waiting for a check', active: 'Active', paused: 'Paused' };
const CAR_STATUS = { available: 'Available', reserved: 'Reserved', rented: 'Rented', maintenance: 'In maintenance', inactive: 'Not offered' };

/** Car rental (CAR_RENTAL.md): every listed car; activate a car waiting for a check, or pause one with a reason the owner sees. */
function RentalVehicles() {
  const { isOwner } = useAdmin();
  const [review, setReview] = useState('');
  const [q, setQ] = useState('');
  const [pausing, setPausing] = useState(null);
  const [note, setNote] = useState('');
  const queryClient = useQueryClient();
  const { data, isPending, error } = useQuery({
    queryKey: ['admin', 'rental-vehicles', review, q],
    queryFn: () => adminApi.rentalVehicles({ review: review || undefined, q: q || undefined }),
  });
  const decide = useMutation({
    mutationFn: ({ id, decision, note: why }) => adminApi.reviewRentalVehicle(id, { decision, note: why }),
    onSuccess: () => { setPausing(null); setNote(''); queryClient.invalidateQueries({ queryKey: ['admin', 'rental-vehicles'] }); },
  });
  return (
    <div className="space-y-4" data-testid="admin-rental-vehicles">
      <PageHeader title="Rental cars" description="Cars listed for rent in Nearby services. Rentals are under Money → Service bookings." />
      {data?.settings && !data.settings.car_rental && <p className="text-sm font-semibold text-amber-800">Car rental is switched off (What providers can use).</p>}
      <div className="flex flex-wrap gap-2">
        <Select value={review} onChange={(e) => setReview(e.target.value)} className="max-w-xs">
          <option value="">All</option>
          {Object.entries(CAR_REVIEW).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </Select>
        <Input value={q} onChange={(e) => setQ(e.target.value.slice(0, 40))} placeholder="Car, place or plate" className="max-w-xs" />
      </div>
      {isPending ? <LoadingBlock /> : error ? <ErrorNote error={error} /> : data.items.length === 0 ? <EmptyState title="No cars" /> : (
        <ul className="space-y-2">
          {data.items.map((v) => (
            <li key={v.id} className="rounded-2xl border border-stone-200 bg-white p-4 flex flex-wrap items-start justify-between gap-3">
              <div className="flex gap-3 min-w-0">
                {v.image_url ? <img src={v.image_url} alt="" className="w-20 h-14 rounded-xl object-cover" /> : null}
                <div className="min-w-0">
                  <p className="font-bold text-gray-900" data-no-translate>{v.title} · {v.registration}</p>
                  <p className="text-xs text-stone-500"><span data-no-translate>{v.provider?.display_name} (@{v.provider?.handle})</span> · {v.category_label} · {formatDate(v.created_at)}</p>
                  <p className="text-sm font-bold text-[#542813]">{v.from_label}{v.deposit_rwf ? ` · deposit RWF ${v.deposit_rwf.toLocaleString()}` : ''}</p>
                  <p className="text-xs text-stone-500">{`${CAR_STATUS[v.status] || v.status} · ${v.rentals_count} rentals${v.published ? '' : ' · hidden by the owner'}`}</p>
                  {v.review.note && <p className="text-xs text-red-700 mt-1">Note: {v.review.note}</p>}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={v.review.status === 'paused' ? 'red' : v.review.status === 'active' ? 'green' : 'amber'}>{CAR_REVIEW[v.review.status]}</Badge>
                {isOwner && v.review.status !== 'active' && <Button size="sm" variant="secondary" disabled={decide.isPending} onClick={() => decide.mutate({ id: v.id, decision: 'activate' })}>Activate</Button>}
                {isOwner && v.review.status !== 'paused' && <Button size="sm" variant="danger" onClick={() => setPausing(v)}>Pause</Button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <ErrorNote error={decide.error} />
      {pausing && (
        <Modal
          open
          title={`Pause ${pausing.title}`}
          onClose={() => setPausing(null)}
          footer={<><Button variant="secondary" onClick={() => setPausing(null)}>Cancel</Button><Button variant="danger" disabled={decide.isPending || note.trim().length < 3} onClick={() => decide.mutate({ id: pausing.id, decision: 'pause', note })}>Pause it</Button></>}
        >
          <Field label="Why? The owner sees this."><Textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 300))} rows={3} /></Field>
        </Modal>
      )}
    </div>
  );
}
