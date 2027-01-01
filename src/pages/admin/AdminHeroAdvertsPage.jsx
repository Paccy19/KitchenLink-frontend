import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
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
const rwf = (n) => `RWF ${Number(n || 0).toLocaleString('en-US')}`;
// A customer's advert belongs in a service's list once it is paid; before that it is a request.
const isRequest = (a) => a.source === 'customer' && ['pending_review', 'awaiting_payment', 'payment_pending'].includes(a.status);
const REQUEST_LABEL = { pending_review: 'To review', awaiting_payment: 'Approved, not paid yet', payment_pending: 'Paying on the phone' };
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
  const review = useMutation({
    mutationFn: ({ id, approve, reason }) => (approve ? adminApi.approveHeroAdvert(id) : adminApi.rejectHeroAdvert(id, reason)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'hero-adverts'] }),
  });
  const saved = () => {
    setEditing(null);
    qc.invalidateQueries({ queryKey: ['admin', 'hero-adverts'] });
    qc.invalidateQueries({ queryKey: ['hero-adverts'] });
  };

  const all = list.data?.adverts ?? [];
  const requests = all.filter(isRequest);
  const adverts = all.filter((a) => a.source !== 'customer' || (a.status !== 'rejected' && !isRequest(a)));
  const week = list.data?.advertise?.price_per_week_rwf;
  const defaults = list.data?.defaults ?? {};
  return (
    <div className="space-y-5">
      <PageHeader
        title="Hero adverts"
        description="The pictures at the top of each service, each with a short description under it. They change every 5 seconds. A service with no advert running shows KitchenLink's own pictures."
        action={<Button onClick={() => setEditing({ service: 'food' })}><Plus className="w-4 h-4" /> Add an advert</Button>}
      />
      {list.isPending && <LoadingBlock />}
      <ErrorNote error={list.error || remove.error || review.error} />
      {list.data && (
        <Card
          title="Adverts people asked for"
          description={`Anyone with an account can advertise for ${week ? rwf(week) : 'a weekly price'} a week. Approve it and they pay by mobile money; it shows as soon as it is paid, for the weeks paid. The money goes to KitchenLink's account.`}
        >
          {!requests.length && <p className="text-sm text-stone-500" data-testid="advert-requests-empty">No requests right now.</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {requests.map((a) => (
              <div key={a.id} className="rounded-2xl border border-stone-200 overflow-hidden bg-white" data-testid="advert-request">
                <img src={a.image_url} alt="" className="w-full h-28 object-cover bg-stone-100" />
                <div className="p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-bold text-sm text-gray-900 min-w-0">{a.title}</p>
                    <Badge tone={a.status === 'pending_review' ? 'amber' : 'green'}>{REQUEST_LABEL[a.status]}</Badge>
                  </div>
                  {a.text && <p className="mt-1 text-xs text-stone-500">{a.text}</p>}
                  <p className="mt-1 text-[11px] text-stone-500">
                    {`${SERVICES.find((s) => s.key === a.service)?.label} · ${a.weeks} week${a.weeks === 1 ? '' : 's'} · ${rwf(a.price_rwf)}`}
                  </p>
                  {a.customer && <p className="text-[11px] text-stone-500">{`Sent by ${a.customer.name}`}{a.customer.phone ? ` · ${a.customer.phone}` : ''}</p>}
                  {a.link && <p className="text-[11px] text-stone-400 break-all">{a.link}</p>}
                  {a.status === 'pending_review' && (
                    <div className="mt-2 flex gap-1.5">
                      <Button size="sm" disabled={review.isPending} onClick={() => review.mutate({ id: a.id, approve: true })}><Check className="w-3.5 h-3.5" /> Approve</Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={review.isPending}
                        onClick={() => {
                          const reason = window.prompt('Why is it not approved? They will see this.');
                          if (reason && reason.trim()) review.mutate({ id: a.id, approve: false, reason: reason.trim() });
                        }}
                      >
                        <X className="w-3.5 h-3.5" /> Reject
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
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
                    {a.source === 'customer' && <p className="mt-1 text-[11px] font-bold text-emerald-700">{`Paid ${rwf(a.paid_rwf)}${a.customer ? ` by ${a.customer.name}` : ''}`}</p>}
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
