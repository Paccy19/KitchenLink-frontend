import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Eye, ListTree, Plus, SlidersHorizontal } from 'lucide-react';
import { adminApi } from '../../api/adminApi';
import Can from '../../components/admin-dashboard/Can';
import { Badge, Button, Card, EmptyState, ErrorNote, Field, Input, LoadingBlock, Modal, PageHeader, Select, Textarea } from '../../components/admin-dashboard/ui';
import { SpecInput, flatten } from '../../components/vendor-dashboard/store/MarketFields';

/**
 * MARKETPLACE catalogue (admin): the global categories every shop product
 * sits in (any depth), the reusable attributes, each category's fields
 * (its template, inherited by its subcategories) and shops' requests for
 * new categories. Food categories are separate (Kitchen setup).
 */
export default function AdminMarketplaceCatalogPage({ tab = 'categories' }) {
  return (
    <div className="space-y-5">
      <PageHeader title="Marketplace catalogue" description="Categories, their fields and filters, and shops' requests. Shops pick these for their products; customers browse and filter with them." />
      {tab === 'categories' && <CategoriesTab />}
      {tab === 'attributes' && <AttributesTab />}
      {tab === 'requests' && <RequestsTab />}
    </div>
  );
}

const readFile = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(new Error('That picture could not be read.'));
  reader.readAsDataURL(file);
});

/* ------------------------------- categories ------------------------------- */

function CategoriesTab() {
  const qc = useQueryClient();
  const tree = useQuery({ queryKey: ['admin', 'market-categories'], queryFn: () => adminApi.marketCategories() });
  const [editing, setEditing] = useState(null); // { category } or { parent_id }
  const [fields, setFields] = useState(null); // category whose template is open
  const [open, setOpen] = useState(() => new Set());
  const [error, setError] = useState('');
  const roots = tree.data?.categories || [];
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin', 'market-categories'] });
  const move = useMutation({
    mutationFn: ({ siblings, index, by, parentId }) => {
      const ids = siblings.map((c) => c.id);
      const [moved] = ids.splice(index, 1);
      ids.splice(index + by, 0, moved);
      return adminApi.reorderMarketCategories({ parent_id: parentId || '', ids });
    },
    onSuccess: refresh,
    onError: (e) => setError(e.message),
  });
  const status = useMutation({
    mutationFn: (c) => adminApi.updateMarketCategory(c.id, { status: c.status === 'active' ? 'inactive' : 'active' }),
    onSuccess: refresh,
    onError: (e) => setError(e.message),
  });
  const toggle = (id) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const rows = (nodes, parentId = null) => nodes.map((c, i) => (
    <React.Fragment key={c.id}>
      <div className="flex flex-wrap items-center gap-2 py-2 border-b border-stone-100" style={{ paddingLeft: `${c.depth * 20}px` }}>
        <button type="button" onClick={() => toggle(c.id)} disabled={!c.children.length} className="w-5 text-stone-400 disabled:opacity-0" aria-label={open.has(c.id) ? `Close ${c.name}` : `Open ${c.name}`}>{open.has(c.id) ? '▾' : '▸'}</button>
        {c.image_url && <img src={c.image_url} alt="" className="w-7 h-7 rounded-lg object-cover" />}
        <span className="font-bold text-sm text-gray-900 min-w-0 break-words">{c.name}</span>
        <span className="text-[11px] text-stone-400">{c.children.length ? `${c.children.length} sub · ` : ''}{c.product_count} products</span>
        {c.status !== 'active' && <Badge tone="slate">Off</Badge>}
        <div className="ml-auto flex flex-wrap gap-1">
          <Can permission="categories:write">
            <Button variant="ghost" size="sm" aria-label={`Move ${c.name} up`} disabled={i === 0 || move.isPending} onClick={() => move.mutate({ siblings: nodes, index: i, by: -1, parentId })}><ArrowUp className="w-3.5 h-3.5" /></Button>
            <Button variant="ghost" size="sm" aria-label={`Move ${c.name} down`} disabled={i === nodes.length - 1 || move.isPending} onClick={() => move.mutate({ siblings: nodes, index: i, by: 1, parentId })}><ArrowDown className="w-3.5 h-3.5" /></Button>
          </Can>
          <Button variant="secondary" size="sm" onClick={() => setFields(c)}><SlidersHorizontal className="w-3.5 h-3.5" /> Fields</Button>
          <Can permission="categories:write">
            <Button variant="secondary" size="sm" onClick={() => setEditing({ parent_id: c.id })}><Plus className="w-3.5 h-3.5" /> Sub</Button>
            <Button variant="secondary" size="sm" onClick={() => setEditing({ category: c })}>Edit</Button>
            <Button variant="ghost" size="sm" onClick={() => status.mutate(c)}>{c.status === 'active' ? 'Switch off' : 'Switch on'}</Button>
          </Can>
        </div>
      </div>
      {open.has(c.id) && rows(c.children, c.id)}
    </React.Fragment>
  ));

  return (
    <Card
      title="Categories"
      description="Switched-off categories (and everything under them) are hidden from customers and from new products. Products already in them keep working."
      action={<Can permission="categories:write"><Button size="sm" onClick={() => setEditing({ parent_id: null })}><Plus className="w-4 h-4" /> New category</Button></Can>}
    >
      <ErrorNote error={error || tree.error} className="mb-3" />
      {tree.isPending ? <LoadingBlock /> : !roots.length ? <EmptyState icon={ListTree} title="No categories yet" /> : <div>{rows(roots)}</div>}
      {editing && <CategoryEditor key={editing.category?.id || `new-${editing.parent_id}`} start={editing} all={flatten(roots)} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />}
      {fields && <TemplateEditor category={fields} onClose={() => setFields(null)} onSaved={refresh} />}
    </Card>
  );
}

function CategoryEditor({ start, all, onClose, onSaved }) {
  const c = start.category;
  const [form, setForm] = useState({
    name: c?.name || '',
    parent_id: c ? c.parent_id || '' : start.parent_id || '',
    description: c?.description || '',
    slug: c?.slug || '',
    icon: c?.icon || '',
    seo_title: c?.seo?.title || '',
    seo_description: c?.seo?.description || '',
    image_url: undefined,
  });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: form.name,
        parent_id: form.parent_id || null,
        description: form.description,
        icon: form.icon,
        seo: { title: form.seo_title, description: form.seo_description },
        ...(c && form.slug !== c.slug ? { slug: form.slug } : {}),
        ...(form.image_url !== undefined ? { image_url: form.image_url } : {}),
      };
      return c ? adminApi.updateMarketCategory(c.id, body) : adminApi.createMarketCategory(body);
    },
    onSuccess: onSaved,
  });
  // A category cannot go inside itself or its own subcategories.
  const parents = all.filter((x) => !c || (x.id !== c.id && !x.label.startsWith(`${all.find((y) => y.id === c.id)?.label} ›`)));
  return (
    <Modal open title={c ? `Edit ${c.name}` : 'New category'} onClose={onClose} width="max-w-xl" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => save.mutate()} disabled={save.isPending || form.name.trim().length < 2}>{save.isPending ? 'Saving…' : 'Save'}</Button></>}>
      <div className="space-y-3">
        <Field label="Name"><Input value={form.name} onChange={set('name')} placeholder="e.g. Solar & Energy" /></Field>
        <Field label="Inside">
          <Select value={form.parent_id} onChange={set('parent_id')}>
            <option value="">At the top</option>
            {parents.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </Select>
        </Field>
        <Field label="Picture (optional)">
          <input type="file" accept="image/*" className="text-sm" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setForm({ ...form, image_url: await readFile(f) }); }} />
        </Field>
        <details className="rounded-xl border border-stone-200 p-3">
          <summary className="cursor-pointer text-sm font-bold">More details (optional)</summary>
          <div className="mt-3 space-y-3">
            <Field label="Description"><Textarea rows={2} value={form.description} onChange={set('description')} /></Field>
            {c && <Field label="Web address name" hint="Used in links: /marketplace?category=…"><Input value={form.slug} onChange={set('slug')} /></Field>}
            <Field label="Icon name"><Input value={form.icon} onChange={set('icon')} placeholder="e.g. smartphone" /></Field>
            <Field label="Search engine title"><Input value={form.seo_title} onChange={set('seo_title')} /></Field>
            <Field label="Search engine description"><Textarea rows={2} value={form.seo_description} onChange={set('seo_description')} /></Field>
            {c?.image_url && <Button variant="ghost" size="sm" onClick={() => setForm({ ...form, image_url: '' })}>Remove the picture</Button>}
          </div>
        </details>
        <ErrorNote error={save.error} />
      </div>
    </Modal>
  );
}

const ROLE_LABEL = { spec: 'Specification', variation: 'Buying option', customization: 'Customer types in' };

/**
 * A category's fields: what it adds, and what it changes or switches off
 * from its parents. Saving bumps the template version; products keep their
 * values, and a new required field is asked the next time they are edited.
 */
function TemplateEditor({ category, onClose, onSaved }) {
  const qc = useQueryClient();
  const template = useQuery({ queryKey: ['admin', 'market-template', category.id], queryFn: () => adminApi.marketTemplate(category.id) });
  const attributes = useQuery({ queryKey: ['admin', 'market-attributes', 'active'], queryFn: () => adminApi.marketAttributes({ status: 'active' }) });
  const [rows, setRows] = useState(null);
  const [adding, setAdding] = useState('');
  const [preview, setPreview] = useState(false);
  const current = rows || template.data?.attributes || [];
  const change = (i, patch) => setRows(current.map((r, j) => (j === i ? { ...r, ...patch, own: true } : r)));
  const remove = (i) => setRows(current.filter((_, j) => j !== i));
  const add = () => {
    const a = (attributes.data?.attributes || []).find((x) => x.id === adding);
    if (!a) return;
    const role = a.customization ? 'customization' : 'spec';
    setRows([...current, { attribute: a, role, required: false, filterable: a.filterable, visible: a.visible, disabled: false, inherited: false, own: true, options: null }]);
    setAdding('');
  };
  const save = useMutation({
    mutationFn: () => adminApi.saveMarketTemplate(category.id, current.filter((r) => r.own).map((r, i) => ({
      attribute_id: r.attribute.id,
      role: r.role,
      required: Boolean(r.required),
      sort_order: i,
      filterable: r.filterable,
      visible: r.visible,
      disabled: Boolean(r.disabled),
      ...(r.options ? { options: r.options } : {}),
      ...(r.default_value != null ? { default_value: r.default_value } : {}),
    }))),
    onSuccess: (data) => {
      setRows(null);
      qc.setQueryData(['admin', 'market-template', category.id], data);
      onSaved();
    },
  });
  const unused = (attributes.data?.attributes || []).filter((a) => !current.some((r) => r.attribute.id === a.id));
  const visibleRows = current.filter((r) => !r.disabled);
  return (
    <Modal open title={`Fields of ${category.name}`} onClose={onClose} width="max-w-3xl" footer={<><Button variant="secondary" onClick={() => setPreview(!preview)}><Eye className="w-4 h-4" /> {preview ? 'Edit' : 'Preview the shop form'}</Button><Can permission="categories:write"><Button onClick={() => save.mutate()} disabled={!rows || save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</Button></Can></>}>
      {template.isPending ? <LoadingBlock /> : preview ? (
        <div className="space-y-3">
          <p className="text-xs text-stone-500">What a shop sees for a product in {category.name}.</p>
          <div className="grid sm:grid-cols-2 gap-3">
            {visibleRows.filter((r) => r.role === 'spec').map((r) => <SpecInput key={r.attribute.id} entry={r} value={undefined} onChange={() => {}} />)}
          </div>
          {visibleRows.some((r) => r.role === 'variation') && <p className="text-sm"><b>Buying options:</b> {visibleRows.filter((r) => r.role === 'variation').map((r) => r.attribute.name).join(', ')}</p>}
          {visibleRows.some((r) => r.role === 'customization') && <p className="text-sm"><b>Customers type in:</b> {visibleRows.filter((r) => r.role === 'customization').map((r) => r.attribute.name).join(', ')}</p>}
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-stone-500">Version {template.data?.category?.template_version}. Fields marked "from a parent" come from the categories above; changing one here changes it for {category.name} and what is under it only.</p>
          {current.map((r, i) => (
            <div key={r.attribute.id} className={`rounded-xl border p-2.5 ${r.disabled ? 'border-dashed border-stone-300 opacity-60' : 'border-stone-200'}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-sm">{r.attribute.name}</span>
                <span className="text-[11px] text-stone-400">{r.attribute.type}</span>
                {r.inherited && <Badge tone="blue">from a parent</Badge>}
                {r.own && r.inherited && <Badge tone="amber">changed here</Badge>}
                <div className="ml-auto flex flex-wrap items-center gap-2 text-xs">
                  <Select aria-label={`How ${r.attribute.name} is used`} value={r.role} onChange={(e) => change(i, { role: e.target.value })} className="!py-1 !text-xs w-auto">
                    {(r.attribute.customization ? ['customization'] : r.attribute.variation_eligible ? ['spec', 'variation'] : ['spec']).map((role) => <option key={role} value={role}>{ROLE_LABEL[role]}</option>)}
                  </Select>
                  <label className="flex items-center gap-1"><input type="checkbox" checked={Boolean(r.required)} onChange={(e) => change(i, { required: e.target.checked })} /> Required</label>
                  {r.role !== 'customization' && <label className="flex items-center gap-1"><input type="checkbox" checked={Boolean(r.filterable)} onChange={(e) => change(i, { filterable: e.target.checked })} /> Filter</label>}
                  {r.role === 'spec' && <label className="flex items-center gap-1"><input type="checkbox" checked={r.visible !== false} onChange={(e) => change(i, { visible: e.target.checked })} /> Shown</label>}
                  {r.inherited
                    ? <label className="flex items-center gap-1"><input type="checkbox" checked={Boolean(r.disabled)} onChange={(e) => change(i, { disabled: e.target.checked })} /> Off here</label>
                    : <Button variant="ghost" size="sm" onClick={() => remove(i)}>Remove</Button>}
                </div>
              </div>
            </div>
          ))}
          {!current.length && <p className="text-sm text-stone-500">No fields yet.</p>}
          <Can permission="categories:write">
            <div className="flex gap-2 pt-2">
              <Select aria-label="Attribute to add" value={adding} onChange={(e) => setAdding(e.target.value)}>
                <option value="">Add a field…</option>
                {unused.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.type})</option>)}
              </Select>
              <Button variant="secondary" onClick={add} disabled={!adding}><Plus className="w-4 h-4" /> Add</Button>
            </div>
          </Can>
          <ErrorNote error={save.error || template.error} />
        </div>
      )}
    </Modal>
  );
}

/* ------------------------------- attributes ------------------------------- */

const TYPES = [
  ['text', 'Short text'], ['long_text', 'Long text'], ['number', 'Whole number'], ['decimal', 'Number with decimals'],
  ['select', 'One from a list'], ['multi_select', 'Several from a list'], ['boolean', 'Yes or no'], ['date', 'Date'],
  ['color', 'Colour'], ['measurement', 'Measurement (number + unit)'], ['dimensions', 'Dimensions (W × H × D)'], ['range', 'Range (from – to)'],
];
const TYPE_LABEL = Object.fromEntries(TYPES);
const FLAGS = [['filterable', 'Customers can filter by it'], ['searchable', 'Search looks in it'], ['visible', 'Shown on the product page'], ['comparable', 'Used to compare products'], ['variation_eligible', 'Can be a buying option (size, colour…)'], ['customization', 'Customers type it in (engraving…)']];

function AttributesTab() {
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const list = useQuery({ queryKey: ['admin', 'market-attributes', q], queryFn: () => adminApi.marketAttributes({ q: q || undefined }), placeholderData: (p) => p });
  const [editing, setEditing] = useState(null);
  const attrs = list.data?.attributes || [];
  return (
    <Card title="Attributes" description="Reusable fields (brand, size, storage …). Give them to categories under Categories › Fields." action={<Can permission="categories:write"><Button size="sm" onClick={() => setEditing({})}><Plus className="w-4 h-4" /> New attribute</Button></Can>}>
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search attributes" aria-label="Search attributes" className="mb-3 max-w-sm" />
      <ErrorNote error={list.error} />
      {list.isPending ? <LoadingBlock /> : (
        <div className="divide-y divide-stone-100">
          {attrs.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="font-bold text-sm">{a.name}</span>
              <span className="text-[11px] text-stone-400">{TYPE_LABEL[a.type]}{a.options.length ? ` · ${a.options.length} choices` : ''}{a.units.length ? ` · ${a.units.join(', ')}` : ''}</span>
              {a.filterable && <Badge tone="blue">Filter</Badge>}
              {a.variation_eligible && <Badge tone="green">Option</Badge>}
              {a.customization && <Badge tone="amber">Typed in</Badge>}
              {a.status !== 'active' && <Badge tone="slate">Off</Badge>}
              <Can permission="categories:write"><Button variant="secondary" size="sm" className="ml-auto" onClick={() => setEditing(a)}>Edit</Button></Can>
            </div>
          ))}
        </div>
      )}
      {editing && <AttributeEditor key={editing.id || 'new'} attribute={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); qc.invalidateQueries({ queryKey: ['admin', 'market-attributes'] }); }} />}
    </Card>
  );
}

function AttributeEditor({ attribute: a, onClose, onSaved }) {
  const isNew = !a.id;
  const [form, setForm] = useState({
    name: a.name || '',
    type: a.type || 'text',
    description: a.description || '',
    options: (a.options || []).map((o) => (o.hex ? `${o.value} ${o.hex}` : o.value)).join('\n'),
    units: (a.units || []).join(', '),
    min: a.min ?? '',
    max: a.max ?? '',
    max_length: a.max_length ?? '',
    status: a.status || 'active',
    ...Object.fromEntries(FLAGS.map(([k]) => [k, k === 'visible' ? a.visible !== false : Boolean(a[k])])),
  });
  const [confirmRemove, setConfirmRemove] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const lists = ['select', 'multi_select', 'color'].includes(form.type);
  const measured = ['measurement', 'dimensions'].includes(form.type);
  const numeric = ['number', 'decimal', 'measurement', 'range'].includes(form.type);
  const save = useMutation({
    mutationFn: (allowRemoving = false) => {
      const options = form.options.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
        const m = line.match(/^(.*?)\s+(#[0-9a-f]{6})$/i);
        return m ? { value: m[1], hex: m[2] } : { value: line };
      });
      const body = {
        name: form.name,
        description: form.description,
        ...(isNew ? { type: form.type } : {}),
        ...(lists ? { options } : {}),
        ...(measured ? { units: form.units } : {}),
        ...(numeric ? { min: form.min === '' ? null : Number(form.min), max: form.max === '' ? null : Number(form.max) } : {}),
        ...(['text', 'long_text'].includes(form.type) ? { max_length: form.max_length === '' ? null : Number(form.max_length) } : {}),
        ...Object.fromEntries(FLAGS.map(([k]) => [k, form[k]])),
        ...(isNew ? {} : { status: form.status }),
        ...(allowRemoving ? { allow_removing_options: true } : {}),
      };
      return isNew ? adminApi.createMarketAttribute(body) : adminApi.updateMarketAttribute(a.id, body);
    },
    onSuccess: onSaved,
    onError: (e) => { if (e.code === 'OPTION_IN_USE') setConfirmRemove(e.message); },
  });
  return (
    <Modal open title={isNew ? 'New attribute' : `Edit ${a.name}`} onClose={onClose} width="max-w-xl" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => save.mutate(false)} disabled={save.isPending || form.name.trim().length < 2}>{save.isPending ? 'Saving…' : 'Save'}</Button></>}>
      <div className="space-y-3">
        <Field label="Name"><Input value={form.name} onChange={set('name')} placeholder="e.g. Wattage" /></Field>
        <Field label="Type" hint={isNew ? undefined : 'The type cannot change once made: make a new attribute instead.'}>
          <Select value={form.type} onChange={set('type')} disabled={!isNew}>{TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
        </Field>
        {lists && <Field label="Choices" hint={form.type === 'color' ? 'One per line, with its colour code if you like: "Red #d32f2f".' : 'One per line.'}><Textarea rows={5} value={form.options} onChange={set('options')} /></Field>}
        {measured && <Field label="Units" hint="Separated by commas: cm, m"><Input value={form.units} onChange={set('units')} /></Field>}
        <div className="space-y-1.5">
          {FLAGS.map(([k, label]) => <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form[k]} onChange={set(k)} /> {label}</label>)}
        </div>
        <details className="rounded-xl border border-stone-200 p-3">
          <summary className="cursor-pointer text-sm font-bold">More details (optional)</summary>
          <div className="mt-3 space-y-3">
            <Field label="Description"><Input value={form.description} onChange={set('description')} /></Field>
            {numeric && <div className="grid grid-cols-2 gap-2"><Field label="Lowest"><Input type="number" value={form.min} onChange={set('min')} /></Field><Field label="Highest"><Input type="number" value={form.max} onChange={set('max')} /></Field></div>}
            {['text', 'long_text'].includes(form.type) && <Field label="Most characters"><Input type="number" value={form.max_length} onChange={set('max_length')} /></Field>}
            {!isNew && <Field label="Status"><Select value={form.status} onChange={set('status')}><option value="active">In use</option><option value="inactive">Switched off (hidden everywhere)</option></Select></Field>}
          </div>
        </details>
        {confirmRemove && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm space-y-2">
            <p>{confirmRemove}</p>
            <Button size="sm" onClick={() => { setConfirmRemove(null); save.mutate(true); }}>Remove them anyway</Button>
          </div>
        )}
        {save.error?.code !== 'OPTION_IN_USE' && <ErrorNote error={save.error} />}
      </div>
    </Modal>
  );
}

/* -------------------------------- requests -------------------------------- */

const STATUS = [['pending', 'Waiting'], ['clarify', 'Asked for more'], ['approved', 'Added'], ['mapped', 'Sent to another'], ['rejected', 'Declined']];
const STATUS_LABEL = Object.fromEntries(STATUS);

function RequestsTab() {
  const qc = useQueryClient();
  const [status, setStatus] = useState('pending');
  const list = useQuery({ queryKey: ['admin', 'category-requests', status], queryFn: () => adminApi.categoryRequests({ status: status || undefined }) });
  const tree = useQuery({ queryKey: ['admin', 'market-categories'], queryFn: () => adminApi.marketCategories() });
  const all = useMemo(() => flatten(tree.data?.categories || []), [tree.data]);
  const [answering, setAnswering] = useState(null); // { request, action }
  const requests = list.data?.requests || [];
  return (
    <Card title="Shops' category requests" description="A shop asks for a category it can't find. Add it, send the shop to an existing one, ask for more detail, or decline. The shop is told.">
      <div className="flex flex-wrap gap-1.5 mb-3">
        {[['', 'All'], ...STATUS].map(([k, l]) => <Button key={k || 'all'} size="sm" variant={status === k ? 'primary' : 'secondary'} onClick={() => setStatus(k)}>{l}</Button>)}
      </div>
      <ErrorNote error={list.error} />
      {list.isPending ? <LoadingBlock /> : !requests.length ? <EmptyState icon={ListTree} title="No requests here" /> : (
        <div className="divide-y divide-stone-100">
          {requests.map((r) => (
            <div key={r.id} className="py-2.5 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-sm">{r.name}</span>
                {r.parent && <span className="text-xs text-stone-500">inside {r.parent.name}</span>}
                <Badge tone={r.status === 'pending' ? 'amber' : r.status === 'rejected' ? 'red' : 'blue'}>{STATUS_LABEL[r.status]}</Badge>
                <span className="text-xs text-stone-500">{r.shop?.name}</span>
              </div>
              {r.reason && <p className="text-xs text-stone-600">{r.reason}</p>}
              {r.admin_note && <p className="text-xs text-stone-500">Answer: {r.admin_note}</p>}
              {r.category && <p className="text-xs text-stone-500">Category: {r.category.name}</p>}
              {['pending', 'clarify'].includes(r.status) && (
                <Can permission="categories:write">
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <Button size="sm" onClick={() => setAnswering({ request: r, action: 'approve' })}>Add it</Button>
                    <Button size="sm" variant="secondary" onClick={() => setAnswering({ request: r, action: 'map' })}>Use an existing one</Button>
                    <Button size="sm" variant="secondary" onClick={() => setAnswering({ request: r, action: 'clarify' })}>Ask for more</Button>
                    <Button size="sm" variant="ghost" onClick={() => setAnswering({ request: r, action: 'reject' })}>Decline</Button>
                  </div>
                </Can>
              )}
            </div>
          ))}
        </div>
      )}
      {answering && <AnswerRequest {...answering} all={all} onClose={() => setAnswering(null)} onDone={() => { setAnswering(null); qc.invalidateQueries({ queryKey: ['admin', 'category-requests'] }); qc.invalidateQueries({ queryKey: ['admin', 'market-categories'] }); }} />}
    </Card>
  );
}

const ANSWER_TITLE = { approve: 'Add this category', map: 'Use an existing category', clarify: 'Ask the shop for more', reject: 'Decline' };

function AnswerRequest({ request: r, action, all, onClose, onDone }) {
  const [form, setForm] = useState({ name: r.name, parent_id: r.parent?.id || '', category_id: '', note: '' });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const send = useMutation({
    mutationFn: () => adminApi.reviewCategoryRequest(r.id, {
      action,
      note: form.note,
      ...(action === 'approve' ? { name: form.name, parent_id: form.parent_id || null } : {}),
      ...(action === 'map' ? { category_id: form.category_id } : {}),
    }),
    onSuccess: onDone,
  });
  const needsNote = action === 'clarify' || action === 'reject';
  return (
    <Modal open title={ANSWER_TITLE[action]} onClose={onClose} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => send.mutate()} disabled={send.isPending || (needsNote && !form.note.trim()) || (action === 'map' && !form.category_id)}>{send.isPending ? 'Sending…' : 'Send'}</Button></>}>
      <div className="space-y-3">
        <p className="text-sm">"{r.name}" from {r.shop?.name}</p>
        {action === 'approve' && <>
          <Field label="Name"><Input value={form.name} onChange={set('name')} /></Field>
          <Field label="Inside"><Select value={form.parent_id} onChange={set('parent_id')}><option value="">At the top</option>{all.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</Select></Field>
        </>}
        {action === 'map' && <Field label="Category"><Select value={form.category_id} onChange={set('category_id')}><option value="">Choose</option>{all.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</Select></Field>}
        <Field label={needsNote ? 'Message to the shop' : 'Message to the shop (optional)'}><Textarea rows={2} value={form.note} onChange={set('note')} /></Field>
        <ErrorNote error={send.error} />
      </div>
    </Modal>
  );
}
