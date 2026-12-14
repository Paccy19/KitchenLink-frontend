import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CarFront, FileText, Search } from 'lucide-react';
import { adminTaxiApi } from '../../api/taxiApi';
import Can from '../../components/admin-dashboard/Can';
import { Badge, Button, Card, EmptyState, ErrorNote, Field, Input, LoadingBlock, Modal, PageHeader, Textarea, formatDate } from '../../components/admin-dashboard/ui';

const STATUSES = [
  ['pending', 'Waiting for review', 'amber'],
  ['approved', 'Verified', 'emerald'],
  ['rejected', 'Asked for changes', 'rose'],
  ['suspended', 'Suspended', 'slate'],
];
const tone = (status) => STATUSES.find((s) => s[0] === status)?.[2] || 'slate';

/**
 * TAXI drivers: customers who applied to drive passengers. The admin checks
 * the licence, ID and vehicle registration, then verifies (or asks for
 * changes, suspends, reinstates). Only verified drivers can publish journeys.
 */
export default function AdminTaxiDriversPage() {
  const [status, setStatus] = useState('pending');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(null);
  const list = useQuery({ queryKey: ['admin', 'taxi-drivers', status, search], queryFn: () => adminTaxiApi.drivers({ status, search: search || undefined }) });

  return (
    <div className="space-y-5">
      <PageHeader title="Taxi drivers" description="Check each driver's licence, ID and car before they can take passengers." />
      <div className="flex flex-wrap items-center gap-2">
        {STATUSES.map(([key, label]) => (
          <button key={key} type="button" onClick={() => setStatus(key)} className={`px-3 py-1.5 rounded-full text-xs font-bold ${status === key ? 'bg-gray-900 text-white' : 'bg-stone-100 text-stone-600'}`}>
            {label}{list.data?.counts?.[key] != null ? ` (${list.data.counts[key]})` : ''}
          </button>
        ))}
        <div className="relative ml-auto">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-stone-400" />
          <Input className="pl-9" placeholder="Name, phone or plate" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>
      {list.isPending ? <LoadingBlock /> : list.isError ? <ErrorNote error={list.error} /> : !(list.data.items || []).length ? (
        <EmptyState icon={CarFront} title="No drivers here" description="Drivers appear here when they apply from Taxi → Drive." />
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {list.data.items.map((d) => (
            <button key={d.id} type="button" onClick={() => setOpen(d.id)} className="text-left rounded-2xl border border-stone-200 bg-white p-4 hover:shadow-md transition">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold text-gray-900">{d.full_name}</p>
                <Badge tone={tone(d.status)}>{STATUSES.find((s) => s[0] === d.status)?.[1]}</Badge>
              </div>
              <p className="text-xs text-stone-500">{d.phone} · {[d.vehicle.make, d.vehicle.model].filter(Boolean).join(' ')} · {d.vehicle.plate_number}</p>
              <p className="text-xs text-stone-400 mt-1">Applied {formatDate(d.created_at)}</p>
            </button>
          ))}
        </div>
      )}
      {open && <DriverModal driverId={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function DriverModal({ driverId, onClose }) {
  const client = useQueryClient();
  const [reason, setReason] = useState('');
  const [docError, setDocError] = useState('');
  const { data, isPending, error } = useQuery({ queryKey: ['admin', 'taxi-driver', driverId], queryFn: () => adminTaxiApi.driver(driverId) });
  const review = useMutation({
    mutationFn: (decision) => adminTaxiApi.review(driverId, decision, reason),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['admin', 'taxi-drivers'] });
      client.invalidateQueries({ queryKey: ['admin', 'taxi-driver', driverId] });
      onClose();
    },
  });
  const d = data?.driver;
  const openDoc = async (index) => {
    setDocError('');
    try {
      window.open(await adminTaxiApi.documentUrl(driverId, index), '_blank', 'noopener');
    } catch (e) {
      setDocError(e.message);
    }
  };
  const decisions = d ? { pending: ['approve', 'reject'], rejected: ['approve'], approved: ['suspend'], suspended: ['reinstate'] }[d.status] || [] : [];
  const LABELS = { approve: 'Verify driver', reject: 'Ask for changes', suspend: 'Suspend', reinstate: 'Reinstate' };

  return (
    <Modal open title={d ? d.full_name : 'Driver'} onClose={onClose} width="max-w-2xl">
      {isPending ? <LoadingBlock /> : error ? <ErrorNote error={error} /> : (
        <div className="space-y-4">
          <Card title="Identity">
            <dl className="grid sm:grid-cols-2 gap-2 text-sm">
              <div><dt className="text-stone-500 text-xs">Phone</dt><dd className="font-bold">{d.phone}</dd></div>
              {d.national_id_number && <div><dt className="text-stone-500 text-xs">National ID</dt><dd className="font-bold">{d.national_id_number}</dd></div>}
              {d.licence_number && <div><dt className="text-stone-500 text-xs">Licence</dt><dd className="font-bold">{d.licence_number}{d.licence_expiry ? ` · until ${formatDate(d.licence_expiry, { withTime: false })}` : ''}</dd></div>}
              <div><dt className="text-stone-500 text-xs">Journeys</dt><dd className="font-bold">{d.journeys}</dd></div>
            </dl>
          </Card>
          <Card title="Vehicle">
            <p className="text-sm font-bold">{[d.vehicle.colour, d.vehicle.make, d.vehicle.model, d.vehicle.year].filter(Boolean).join(' ')} · {d.vehicle.plate_number} · {d.vehicle.seats} passenger seats</p>
          </Card>
          <Card title="Documents">
            <div className="flex flex-wrap gap-2">
              {d.documents.map((doc) => (
                <Button key={doc.index} variant="secondary" size="sm" onClick={() => openDoc(doc.index)}><FileText className="w-4 h-4" /> {doc.label}</Button>
              ))}
              {d.profile_photo_url && <a href={d.profile_photo_url} target="_blank" rel="noreferrer" className="text-sm font-bold text-[#6d391d] self-center">Profile photo</a>}
            </div>
            {docError && <ErrorNote error={{ message: docError }} className="mt-2" />}
          </Card>
          {d.rejection_reason && <p className="text-sm text-stone-600">Last note: {d.rejection_reason}</p>}
          <Can permission="drivers:write">
            {decisions.length > 0 && (
              <div className="space-y-2">
                {decisions.some((x) => ['reject', 'suspend'].includes(x)) && (
                  <Field label="Reason (sent to the driver; needed to ask for changes or suspend)">
                    <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
                  </Field>
                )}
                {review.error && <ErrorNote error={review.error} />}
                <div className="flex flex-wrap gap-2">
                  {decisions.map((x) => (
                    <Button key={x} variant={x === 'approve' || x === 'reinstate' ? 'primary' : 'danger'} disabled={review.isPending} onClick={() => review.mutate(x)}>{LABELS[x]}</Button>
                  ))}
                </div>
              </div>
            )}
          </Can>
        </div>
      )}
    </Modal>
  );
}
