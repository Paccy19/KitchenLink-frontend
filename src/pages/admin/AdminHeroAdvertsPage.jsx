import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { adminApi } from '../../api/adminApi';
import { Badge, Button, Card, ErrorNote, Field, Input, LoadingBlock, Modal, PageHeader, Select, Textarea } from '../../components/admin-dashboard/ui';

const SERVICES = [
  { key: 'food', label: 'Food (home page)' },
  { key: 'grocery', label: 'Groceries' },
  { key: 'taxi', label: 'Taxi' },
  { key: 'marketplace', label: 'Marketplace' },
];

const readFile = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(new Error('That picture could not be read.'));
  reader.readAsDataURL(file);
});

const day = (iso) => (iso ? new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const running = (a) => a.is_active && (!a.starts_at || Date.parse(a.starts_at) <= Date.now()) && (!a.ends_at || Date.parse(a.ends_at) > Date.now());

/**
 * Hero adverts (owner): the pictures with a short description that turn every
 * 5 seconds in each service's hero (Food, Groceries, Taxi, Marketplace).
 * A service with no running advert shows KitchenLink's default slides.
 */
export default function AdminHeroAdvertsPage() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['admin', 'hero-adverts'], queryFn: () => adminApi.heroAdverts() });
  const [editing, setEditing] = useState(null); // { advert } or { service }
  const remove = useMutation({
    mutationFn: (id) => adminApi.deleteHeroAdvert(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'hero-adverts'] }),
  });
  const saved = () => {
    setEditing(null);
    qc.invalidateQueries({ queryKey: ['admin', 'hero-adverts'] });
    qc.invalidateQueries({ queryKey: ['hero-adverts'] });
  };

  const adverts = list.data?.adverts ?? [];
  const defaults = list.data?.defaults ?? {};
  return (
    <div className="space-y-5">
      <PageHeader
        title="Hero adverts"
        description="The pictures at the top of each service, each with a short description under it. They change every 5 seconds. A service with no advert running shows KitchenLink's own pictures."
        action={<Button onClick={() => setEditing({ service: 'food' })}><Plus className="w-4 h-4" /> Add an advert</Button>}
      />
      {list.isPending && <LoadingBlock />}
      <ErrorNote error={list.error || remove.error} />
      {list.data && SERVICES.map(({ key, label }) => {
        const own = adverts.filter((a) => a.service === key);
        const live = own.filter(running);
        return (
          <Card
            key={key}
            title={label}
            description={live.length ? `${live.length} advert${live.length === 1 ? '' : 's'} showing now` : "Showing KitchenLink's own pictures"}
            action={<Button variant="secondary" size="sm" onClick={() => setEditing({ service: key })}><Plus className="w-3.5 h-3.5" /> Add</Button>}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {(own.length ? own : defaults[key] || []).map((a) => (
                <div key={a.id} className="rounded-2xl border border-stone-200 overflow-hidden bg-white" data-testid="hero-advert-row">
                  <img src={a.image_url} alt="" className="w-full h-28 object-cover bg-stone-100" />
                  <div className="p-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-bold text-sm text-gray-900 min-w-0">{a.title}</p>
                      {a.is_default ? <Badge>Default</Badge> : running(a) ? <Badge tone="green">Showing</Badge> : <Badge tone="amber">{a.is_active ? 'Not running now' : 'Paused'}</Badge>}
                    </div>
                    {a.text && <p className="mt-1 text-xs text-stone-500">{a.text}</p>}
                    {(a.link || a.starts_at || a.ends_at) && (
                      <p className="mt-1 text-[11px] text-stone-400 break-all">
                        {a.link}
                        {(a.starts_at || a.ends_at) && ` · ${a.starts_at ? `from ${day(a.starts_at)}` : ''}${a.ends_at ? ` until ${day(a.ends_at)}` : ''}`}
                      </p>
                    )}
                    {!a.is_default && (
                      <div className="mt-2 flex gap-1.5">
                        <Button variant="secondary" size="sm" onClick={() => setEditing({ advert: a })}><Pencil className="w-3.5 h-3.5" /> Edit</Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={remove.isPending}
                          onClick={() => { if (window.confirm(`Delete “${a.title}”?`)) remove.mutate(a.id); }}
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        );
      })}
      {editing && <AdvertEditor start={editing} onClose={() => setEditing(null)} onSaved={saved} />}
    </div>
  );
}

/** Add or edit one advert: service, picture, title and description; the rest under More details. */
function AdvertEditor({ start, onClose, onSaved }) {
  const a = start.advert;
  const [form, setForm] = useState({
    service: a?.service || start.service || 'food',
    title: a?.title || '',
    text: a?.text || '',
    link: a?.link || '',
    sort_order: a ? String(a.sort_order ?? '') : '',
    is_active: a ? a.is_active !== false : true,
    starts_at: a?.starts_at ? a.starts_at.slice(0, 10) : '',
    ends_at: a?.ends_at ? a.ends_at.slice(0, 10) : '',
    image_url: undefined,
  });
  const [picture, setPicture] = useState(a?.image_url || '');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const save = useMutation({
    mutationFn: () => {
      const body = {
        service: form.service,
        title: form.title,
        text: form.text,
        link: form.link,
        is_active: form.is_active,
        starts_at: form.starts_at || null,
        ends_at: form.ends_at || null,
        ...(form.sort_order !== '' ? { sort_order: Number(form.sort_order) } : {}),
        ...(form.image_url !== undefined ? { image_url: form.image_url } : {}),
      };
      return a ? adminApi.updateHeroAdvert(a.id, body) : adminApi.createHeroAdvert(body);
    },
    onSuccess: onSaved,
  });
  const ready = form.title.trim() && (a || form.image_url);
  return (
    <Modal
      open
      title={a ? `Edit “${a.title}”` : 'New advert'}
      onClose={onClose}
      width="max-w-xl"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => save.mutate()} disabled={save.isPending || !ready}>{save.isPending ? 'Saving…' : 'Save'}</Button></>}
    >
      <div className="space-y-3">
        <Field label="Where it shows">
          <Select value={form.service} onChange={set('service')}>
            {SERVICES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </Select>
        </Field>
        <Field label="Picture" hint="A wide picture works best.">
          {picture && <img src={picture} alt="" className="mb-2 w-full h-32 object-cover rounded-xl bg-stone-100" />}
          <input
            type="file"
            accept="image/*"
            className="text-sm"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const data = await readFile(f);
              setPicture(data);
              setForm((prev) => ({ ...prev, image_url: data }));
            }}
          />
        </Field>
        <Field label="Title"><Input value={form.title} maxLength={60} onChange={set('title')} placeholder="e.g. Fresh avocados this week" /></Field>
        <Field label="Description (under the picture)"><Textarea rows={2} maxLength={160} value={form.text} onChange={set('text')} placeholder="One or two short sentences." /></Field>
        <details className="rounded-xl border border-stone-200 p-3">
          <summary className="cursor-pointer text-sm font-bold">More details (optional)</summary>
          <div className="mt-3 space-y-3">
            <Field label="Opens" hint="A page of the site, like /groceries or /vendor/…, or an https:// address."><Input value={form.link} onChange={set('link')} placeholder="/groceries" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Starts"><Input type="date" value={form.starts_at} onChange={set('starts_at')} /></Field>
              <Field label="Ends"><Input type="date" value={form.ends_at} onChange={set('ends_at')} /></Field>
            </div>
            <Field label="Order" hint="Lower numbers show first."><Input type="number" value={form.sort_order} onChange={set('sort_order')} /></Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
              Showing (untick to pause it)
            </label>
          </div>
        </details>
        <ErrorNote error={save.error} />
      </div>
    </Modal>
  );
}
