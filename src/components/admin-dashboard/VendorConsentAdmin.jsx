import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminApi } from '../../api/adminApi';
import Can from './Can';
import { Badge, Button, ErrorNote, Input, Select, formatDate } from './ui';
import VendorTypeBadge from '../common/VendorTypeBadge';
import { ALL_SELLER_TYPES as VENDOR_TYPES, getVendorType } from '../../data/vendorTypes';

/**
 * A kitchen's vendor type and nationwide events change only with the
 * kitchen's consent: the admin proposes or invites, the kitchen accepts or
 * rejects. These panels keep three things apart: the current setting, a
 * proposal still waiting for the kitchen, and what the kitchen approved.
 */

const STATUS_TONE = { pending: 'amber', accepted: 'green', rejected: 'red', withdrawn: 'slate', expired: 'slate' };
const STATUS_LABEL = { pending: 'Waiting for the kitchen', accepted: 'Accepted', rejected: 'Rejected', withdrawn: 'Withdrawn', expired: 'Expired' };
const closedNote = (r) => (r.closed_reason === 'outdated' ? 'no longer applied' : r.closed_reason === 'time_limit' ? 'not answered in time' : r.closed_reason === 'cancelled' ? 'withdrawn by KitchenLink' : '');

/** The kitchen's consent requests (newest first), shared by the panels below. */
export function useVendorConsent(vendorId) {
  return useQuery({
    queryKey: ['admin', 'vendor', vendorId, 'consent'],
    queryFn: () => adminApi.vendorConsentRequests(vendorId),
    enabled: Boolean(vendorId),
  });
}

function useConsentActions(vendorId, onDone) {
  const queryClient = useQueryClient();
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['admin', 'vendor'] });
    queryClient.invalidateQueries({ queryKey: ['admin', 'vendors'] });
  };
  const propose = useMutation({
    mutationFn: (body) => adminApi.proposeVendorChange(vendorId, body),
    onSuccess: (result) => {
      refresh();
      onDone?.(result.request.kind === 'vendor_type' ? 'Proposal sent. The type changes only if the kitchen accepts.' : 'Invitation sent. Nothing changes unless the kitchen accepts.');
    },
  });
  const withdraw = useMutation({
    mutationFn: (requestId) => adminApi.withdrawConsentRequest(requestId),
    onSuccess: () => {
      refresh();
      onDone?.('Request withdrawn. Nothing changed.');
    },
  });
  return { propose, withdraw };
}

function PendingProposal({ request, withdraw }) {
  return (
    <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2.5 space-y-1.5">
      <p className="text-xs font-semibold text-amber-900">
        {`Proposed (not active): ${request.current_label} → ${request.proposed_label}`}
      </p>
      <p className="text-[11px] text-amber-800">
        {`Sent by ${request.requested_by?.name || 'an administrator'} on ${formatDate(request.created_at)}`}
        {request.expires_at ? ` · expires ${formatDate(request.expires_at)}` : ''}
        {request.reason ? ` · “${request.reason}”` : ''}
      </p>
      <Can permission="vendors:write">
        <Button size="sm" variant="secondary" disabled={withdraw.isPending} onClick={() => withdraw.mutate(request.id)}>
          Withdraw request
        </Button>
      </Can>
      {withdraw.isError && <ErrorNote error={withdraw.error} />}
    </div>
  );
}

/**
 * Vendor type: the kitchen's own request (approve / decline), or the admin's
 * proposal (sent to the kitchen, which accepts or rejects). Never set directly.
 */
export function VendorTypeAdmin({ vendor, typeMutation, consent, onDone }) {
  const request = vendor.vendor_type_request;
  const [newType, setNewType] = useState('');
  const [reason, setReason] = useState('');
  const { propose, withdraw } = useConsentActions(vendor.id, (message) => {
    setNewType('');
    setReason('');
    onDone?.(message);
  });
  const pending = (consent.data?.requests || []).find((r) => r.kind === 'vendor_type' && r.status === 'pending');
  const lastAccepted = (consent.data?.requests || []).find((r) => r.kind === 'vendor_type' && r.status === 'accepted');

  return (
    <div className="rounded-2xl border border-stone-200 px-4 py-3 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-black uppercase tracking-wider text-stone-400">Vendor type</p>
        <span className="flex items-center gap-1.5 text-[11px] text-stone-500">
          Current: <VendorTypeBadge type={vendor.vendor_type} size="xs" />
        </span>
      </div>
      {lastAccepted && (
        <p className="text-[11px] text-stone-500">
          {`Approved by the kitchen: ${lastAccepted.current_label} → ${lastAccepted.proposed_label}, by ${lastAccepted.responded_by?.name || 'the kitchen'} on ${formatDate(lastAccepted.responded_at)}.`}
        </p>
      )}
      {request && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2.5 space-y-2">
          <p className="text-xs font-semibold text-amber-900 flex flex-wrap items-center gap-1.5">
            The kitchen asked to change from <VendorTypeBadge type={vendor.vendor_type} size="xs" /> to{' '}
            <VendorTypeBadge type={request.vendor_type} size="xs" />
            {request.requested_at ? <span className="text-amber-800">· {formatDate(request.requested_at)}</span> : null}
          </p>
          {request.reason && <p className="text-xs text-amber-800">“{request.reason}”</p>}
          <Can permission="vendors:write">
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={typeMutation.isPending} onClick={() => typeMutation.mutate({ decision: 'approve' })}>
                Approve change
              </Button>
              <Button size="sm" variant="secondary" disabled={typeMutation.isPending} onClick={() => typeMutation.mutate({ decision: 'reject' })}>
                Decline
              </Button>
            </div>
          </Can>
          {typeMutation.isError && <ErrorNote error={typeMutation.error} />}
        </div>
      )}
      {pending && <PendingProposal request={pending} withdraw={withdraw} />}
      {!request && !pending && (
        <Can permission="vendors:write">
          <div className="space-y-2">
            <p className="text-[11px] text-stone-500">The kitchen chose its type. You can propose another one: it changes only if the kitchen accepts.</p>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={newType} onChange={(event) => setNewType(event.target.value)} className="max-w-xs">
                <option value="">Propose type…</option>
                {VENDOR_TYPES.filter((type) => type.code !== getVendorType(vendor.vendor_type).code).map((type) => (
                  <option key={type.code} value={type.code}>
                    {type.label}
                  </option>
                ))}
              </Select>
              <Input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={300} placeholder="Why? (shown to the kitchen)" className="max-w-xs" />
              <Button
                size="sm"
                variant="secondary"
                disabled={!newType || propose.isPending}
                onClick={() => propose.mutate({ kind: 'vendor_type', proposed_value: newType, reason })}
              >
                {propose.isPending ? 'Sending…' : 'Send proposal'}
              </Button>
            </div>
          </div>
        </Can>
      )}
      {propose.isError && <ErrorNote error={propose.error} />}
    </div>
  );
}

const CONSENT_TEXT = {
  opted_in: 'The kitchen agreed',
  opted_out: 'The kitchen stopped taking part',
  not_given: 'Not taking part',
  legacy_unconfirmed: 'On without the kitchen’s consent (from before consent was asked): needs review',
};

/** Nationwide events: the kitchen's own choice. The admin invites; the kitchen accepts, declines or stops. */
export function NationwideAdmin({ vendor, consent, onDone }) {
  const nationwide = vendor.nationwide || {};
  const status = nationwide.consent?.status || (nationwide.enabled ? 'legacy_unconfirmed' : 'not_given');
  const [reason, setReason] = useState('');
  const { propose, withdraw } = useConsentActions(vendor.id, (message) => {
    setReason('');
    onDone?.(message);
  });
  const pending = (consent.data?.requests || []).find((r) => r.kind === 'nationwide' && r.status === 'pending');
  const confirm = status === 'legacy_unconfirmed';

  return (
    <div className="rounded-2xl border border-stone-200 px-4 py-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-black uppercase tracking-wider text-stone-400">Nationwide events</p>
        <Badge tone={nationwide.enabled ? 'violet' : 'slate'}>{nationwide.enabled ? 'On' : 'Off'}</Badge>
      </div>
      <p className={`text-xs ${confirm ? 'text-amber-800 font-semibold' : 'text-stone-600'}`}>
        {CONSENT_TEXT[status] || CONSENT_TEXT.not_given}
        {nationwide.consent?.by?.name && (status === 'opted_in' || status === 'opted_out')
          ? ` (${nationwide.consent.by.name}, ${formatDate(nationwide.consent.at)})`
          : ''}
        .
      </p>
      <p className="text-xs text-stone-500">
        Takes orders anywhere in Rwanda. Orders beyond the delivery workers' range are brought by the kitchen itself, for its travel fee
        ({Number(nationwide.travel_base_fee_rwf || 0).toLocaleString()} RWF + {Number(nationwide.travel_per_km_rwf || 0).toLocaleString()} RWF/km).
        Optional for every kitchen{nationwide.by_type ? '; Caterers are good candidates' : ''}.
      </p>
      {pending && <PendingProposal request={pending} withdraw={withdraw} />}
      {!pending && status !== 'opted_in' && (
        <Can permission="vendors:write">
          <div className="flex flex-wrap items-center gap-2">
            <Input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={300} placeholder="Why? (shown to the kitchen)" className="max-w-xs" />
            <Button size="sm" variant="secondary" disabled={propose.isPending} onClick={() => propose.mutate({ kind: 'nationwide', proposed_value: true, reason })}>
              {propose.isPending ? 'Sending…' : confirm ? 'Ask the kitchen to confirm' : 'Invite to nationwide events'}
            </Button>
          </div>
        </Can>
      )}
      {propose.isError && <ErrorNote error={propose.error} />}
    </div>
  );
}

/** Every request for this kitchen: who asked, what, who answered and when. */
export function ConsentHistoryAdmin({ consent }) {
  const requests = consent.data?.requests || [];
  if (consent.isError) return <ErrorNote error={consent.error} />;
  if (!requests.length) return null;
  return (
    <div className="rounded-2xl border border-stone-200 px-4 py-3 space-y-2">
      <p className="text-xs font-black uppercase tracking-wider text-stone-400">Consent requests</p>
      <ul className="divide-y divide-stone-100">
        {requests.map((r) => (
          <li key={r.id} className="py-2 flex items-start justify-between gap-3 text-xs">
            <span className="text-stone-700 min-w-0">
              <span className="font-semibold">{r.kind === 'vendor_type' ? 'Vendor type' : 'Nationwide events'}:</span>{' '}
              {r.origin === 'vendor' ? 'the kitchen stopped taking part' : `${r.current_label} → ${r.proposed_label}`}
              <span className="block text-stone-500">
                {r.origin === 'vendor' ? 'By' : 'Asked by'} {r.requested_by?.name || '—'} · {formatDate(r.created_at)}
                {r.responded_by && r.origin !== 'vendor' ? ` · answered by ${r.responded_by.name} (${r.responded_by.type === 'staff' ? 'kitchen administrator' : 'kitchen account'}) ${formatDate(r.responded_at)}` : ''}
                {closedNote(r) ? ` · ${closedNote(r)}` : ''}
              </span>
              {(r.reason || r.response_note) && (
                <span className="block text-stone-500">
                  {r.reason ? `“${r.reason}”` : ''} {r.response_note ? `Kitchen: “${r.response_note}”` : ''}
                </span>
              )}
            </span>
            <Badge tone={STATUS_TONE[r.status] || 'slate'}>{STATUS_LABEL[r.status] || r.status}</Badge>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Kitchens taking nationwide orders without recorded consent (switched on
 * before consent was asked): listed for review, never switched off silently.
 * Open one to ask the kitchen to confirm.
 */
export function ConsentReviewList({ onOpen }) {
  const query = useQuery({ queryKey: ['admin', 'consent-review'], queryFn: () => adminApi.consentRequests({ status: 'pending', limit: 1 }) });
  const kitchens = query.data?.needs_review || [];
  if (!kitchens.length) return null;
  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 space-y-2">
      <p className="text-xs font-bold text-amber-900">
        {`${kitchens.length} ${kitchens.length === 1 ? 'kitchen takes' : 'kitchens take'} nationwide orders without having agreed to it (switched on before consent was asked). They stay on until the kitchen confirms or stops. Open one to ask it to confirm.`}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {kitchens.slice(0, 30).map((k) => (
          <button key={k.vendor_id} type="button" onClick={() => onOpen(k.vendor_id)} className="px-2.5 py-1 rounded-full bg-white border border-amber-200 text-[11px] font-bold text-amber-900 hover:bg-amber-100">
            {k.name}
          </button>
        ))}
        {kitchens.length > 30 && <span className="text-[11px] text-amber-800 self-center">and {kitchens.length - 30} more</span>}
      </div>
    </div>
  );
}
