import React, { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Clock3, Inbox, Loader2, Volume2, VolumeX } from 'lucide-react';
import { kitchenApi } from '../../api/kitchenApi';
import { useVendor } from '../../context/VendorContext';
import { useToast } from '../../components/common/Toast';
import useTeamQueue, { TEAM_QUEUE_KEY } from '../../hooks/useTeamQueue';
import { isTicketSoundMuted, onTicketSoundMutedChange, setTicketSoundMuted } from '../../utils/ticketSound';
import { ErrorNote, Loading, Modal, inputClass } from '../../components/vendor-dashboard/ops/ui';

// A new ticket nobody has accepted turns red after this many minutes.
export const WAIT_ALERT_MINUTES = 5;

const TABS = [
  { id: 'all', label: 'All open', count: (c) => c.open },
  { id: 'new', label: 'To accept', count: (c) => c.new },
  { id: 'preparing', label: 'Preparing', count: (c) => c.preparing },
  { id: 'ready', label: 'Ready at counter', count: (c) => c.ready },
  { id: 'done', label: 'Done today', count: () => null },
];
// The main button per action (the server sends the actions, main one first).
const MAIN_LABEL = { accept: 'Accept & start', ready: 'Mark ready', pick_up: 'Collect', serve: 'Served', reopen: 'Reopen' };
const API_ACTION = { accept: 'accept', ready: 'ready', pick_up: 'pick-up', serve: 'serve', reopen: 'reassign', decline: 'decline', reassign: 'reassign', override: 'override' };
// Where a ticket goes right away (optimistic), before the server confirms.
const NEXT_STAGE = { accept: 'preparing', ready: 'ready', pick_up: 'picked_up', serve: 'served', reopen: 'new', decline: 'declined' };
const GROUP_OF = { new: 'new', preparing: 'preparing', ready: 'ready', picked_up: 'ready', declined: 'declined', served: 'done' };
const DECLINE_REASONS = [
  { id: 'out_of_stock', label: 'Out of stock' },
  { id: 'too_busy', label: 'Too busy' },
  { id: 'other', label: 'Other' },
];
const OVERRIDE_STAGES = [
  { id: 'new', label: 'New' },
  { id: 'preparing', label: 'Preparing' },
  { id: 'ready', label: 'Ready' },
  { id: 'served', label: 'Served' },
  { id: 'cancelled', label: 'Cancel this part' },
];

const minutesSince = (iso, now) => (iso ? Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000)) : 0);
const clock = (iso, now) => {
  if (!iso) return '';
  const seconds = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
};
const timeOf = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Kigali' }) : '');
const itemsText = (ticket) => ticket.items.map((i) => `${i.quantity}× ${i.name}`).join(' · ');
const where = (ticket) => {
  const d = ticket.destination;
  if (d.kind === 'table') return `${d.label}${d.seatNumber ? ` · Seat ${d.seatNumber}` : ''} · Dine-in`;
  return `${d.kind === 'pickup' ? 'Pickup' : 'Delivery'} · Order online`;
};
const urgency = (ticket, now) => {
  if (ticket.status === 'declined') return { border: 'border-l-red-600', pill: 'bg-red-50 text-red-700', label: 'Declined' };
  if (ticket.status === 'new') {
    const waited = minutesSince(ticket.createdAt, now);
    return waited >= WAIT_ALERT_MINUTES
      ? { border: 'border-l-red-500', pill: 'bg-red-50 text-red-700', label: `Waiting ${waited} min`, late: true }
      : { border: 'border-l-[#e88532]', pill: 'bg-orange-50 text-[#c2410c]', label: 'New' };
  }
  if (ticket.status === 'preparing') return { border: 'border-l-sky-500', pill: 'bg-sky-50 text-sky-700', label: `Preparing · ${minutesSince(ticket.acceptedAt || ticket.createdAt, now)} min` };
  if (ticket.status === 'picked_up') return { border: 'border-l-emerald-500', pill: 'bg-emerald-50 text-emerald-700', label: 'Picked up' };
  if (ticket.status === 'served') return { border: 'border-l-stone-300', pill: 'bg-stone-100 text-stone-600', label: 'Served' };
  return { border: 'border-l-emerald-500', pill: 'bg-emerald-50 text-emerald-700', label: 'Ready · at counter' };
};

/** Moves a ticket in the cached (raw) queue: the screen changes at once. */
function moveTicket(raw, ticketId, update) {
  if (!raw?.groups) return raw;
  let found = null;
  const groups = Object.fromEntries(Object.entries(raw.groups).map(([key, list]) => [key, list.filter((t) => {
    if (t.id !== ticketId) return true;
    found = t;
    return false;
  })]));
  if (found && update) {
    const next = typeof update === 'function' ? update(found) : update;
    const group = GROUP_OF[next.status] || 'new';
    groups[group] = [...(groups[group] || []), next];
  }
  const count = (key) => (groups[key] || []).length;
  return {
    ...raw,
    groups,
    counts: { ...raw.counts, new: count('new'), preparing: count('preparing'), ready: count('ready'), declined: count('declined'), done: count('done'), open: count('new') + count('preparing') + count('ready') + count('declined') },
  };
}

/**
 * Team inbox: an action queue for everyone on the team. Each person sees the
 * tickets they can act on (department staff: their department's; waiters:
 * ready food for their tables; managers: everything) and acts right here.
 * The buttons are the server's (`actions`), so the rules live in one place.
 */
export default function VendorTeamQueuePage() {
  const { workspace } = useVendor();
  const me = workspace?.actor?.name || '';
  const queue = useTeamQueue();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState('all');
  const [busy, setBusy] = useState(null);
  const [declining, setDeclining] = useState(null);
  const [managing, setManaging] = useState(null);
  const [muted, setMuted] = useState(isTicketSoundMuted);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => onTicketSoundMutedChange(setMuted), []);
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  const run = async (ticket, action, body = {}) => {
    if (busy) return;
    const snapshot = queryClient.getQueryData(TEAM_QUEUE_KEY);
    const next = NEXT_STAGE[action];
    if (next) queryClient.setQueryData(TEAM_QUEUE_KEY, (raw) => moveTicket(raw, ticket.id, (t) => ({ ...t, status: next, actions: [] })));
    setBusy(ticket.id);
    try {
      const result = await kitchenApi.ticketAction(ticket.orderId, ticket.id, API_ACTION[action], body);
      if (result?.ticket) queryClient.setQueryData(TEAM_QUEUE_KEY, (raw) => moveTicket(raw, ticket.id, result.ticket));
      return true;
    } catch (error) {
      if (['TICKET_ALREADY_ACCEPTED', 'TICKET_ALREADY_DECLINED'].includes(error.code)) {
        // Someone else got there first: say who, and take the card away.
        toast.info(error.message);
        queryClient.setQueryData(TEAM_QUEUE_KEY, (raw) => moveTicket(snapshot ?? raw, ticket.id, null));
      } else {
        queryClient.setQueryData(TEAM_QUEUE_KEY, snapshot);
        toast.error(error.message || 'That did not work. Try again.');
      }
      return false;
    } finally {
      setBusy(null);
      queryClient.invalidateQueries({ queryKey: TEAM_QUEUE_KEY });
    }
  };

  const data = queue.data;
  const counts = data?.counts || { open: 0, new: 0, preparing: 0, ready: 0, done: 0 };
  const g = data?.groups || { new: [], preparing: [], ready: [], declined: [], done: [] };
  // "Needs you now": what has just arrived for this person (to accept, to collect or serve, declined for a manager).
  const needsNow = (t) => t.status === 'new' || t.status === 'declined' || t.actions.includes('pick_up') || t.actions.includes('serve');
  const sections = {
    all: [
      { title: 'Needs you now', tickets: [...g.new, ...g.declined, ...g.ready.filter(needsNow)], cards: true, dot: true },
      { title: 'Preparing', tickets: g.preparing },
      { title: 'Ready at counter', tickets: g.ready.filter((t) => !needsNow(t)) },
    ],
    new: [{ title: 'To accept', tickets: g.new, cards: true }],
    preparing: [{ title: 'Preparing', tickets: g.preparing }],
    ready: [{ title: 'Ready at counter', tickets: g.ready }],
    done: [{ title: 'Done today', tickets: g.done }],
  }[tab];
  const empty = sections.every((s) => !s.tickets.length);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-display text-4xl sm:text-5xl text-gray-900">Team inbox</h1>
        <button
          type="button"
          onClick={() => setTicketSoundMuted(!muted)}
          aria-pressed={muted}
          className="inline-flex items-center gap-2 min-h-11 px-4 rounded-full border border-stone-200 bg-white text-sm font-bold text-stone-700 hover:bg-stone-50"
        >
          {muted ? <VolumeX className="w-4 h-4" aria-hidden="true" /> : <Volume2 className="w-4 h-4" aria-hidden="true" />}
          {muted ? 'Sound off' : 'Sound on'}
        </button>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" role="tablist" aria-label="Tickets">
        {TABS.map((t) => {
          const n = t.count(counts);
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`flex-shrink-0 inline-flex items-center gap-2 min-h-11 px-4 rounded-full text-sm font-bold border transition ${active ? 'bg-[#2b1206] text-white border-[#2b1206]' : 'bg-white text-gray-900 border-stone-200 hover:bg-stone-50'}`}
            >
              {t.label}
              {n != null && n > 0 && (
                <span className={`min-w-5 h-5 px-1.5 rounded-full text-[11px] font-black flex items-center justify-center ${active ? 'bg-[#e88532] text-white' : 'bg-stone-100 text-stone-600'}`}>{n}</span>
              )}
            </button>
          );
        })}
      </div>

      <ErrorNote message={queue.error?.message} />
      {queue.isPending ? (
        <Loading />
      ) : empty ? (
        <div className="rounded-3xl bg-white border border-stone-200/80 px-6 py-14 text-center">
          <Inbox className="w-10 h-10 text-stone-300 mx-auto" aria-hidden="true" />
          <p className="font-black text-gray-900 mt-3">{tab === 'done' ? 'Nothing finished yet today' : 'All clear'}</p>
          <p className="text-sm text-stone-500 mt-1">{tab === 'done' ? 'Served tickets show here.' : 'New tickets for you appear here as soon as they arrive.'}</p>
        </div>
      ) : (
        sections.filter((s) => s.tickets.length).map((section) => (
          <section key={section.title} aria-label={section.title} className="space-y-3">
            <p className="text-xs font-black uppercase tracking-[0.18em] text-stone-500 flex items-center gap-2">
              {section.dot && <span className="w-2.5 h-2.5 rounded-full bg-[#e88532] ring-4 ring-[#e88532]/20" aria-hidden="true" />}
              {section.title}
            </p>
            {section.cards ? (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {section.tickets.map((t) => (
                  <TicketCard key={t.id} ticket={t} now={now} busy={busy === t.id} onAction={run} onDecline={setDeclining} onManage={setManaging} />
                ))}
              </div>
            ) : (
              <div className="space-y-2.5">
                {section.tickets.map((t) => (
                  <TicketRow key={t.id} ticket={t} now={now} me={me} busy={busy === t.id} onAction={run} onDecline={setDeclining} onManage={setManaging} />
                ))}
              </div>
            )}
          </section>
        ))
      )}

      {declining && (
        <DeclineSheet
          ticket={declining}
          onClose={() => setDeclining(null)}
          onSubmit={async (body) => { if (await run(declining, 'decline', body)) setDeclining(null); }}
        />
      )}
      {managing && (
        <ManageSheet
          ticket={managing}
          onClose={() => setManaging(null)}
          onSubmit={async (action, body) => { if (await run(managing, action, body)) setManaging(null); }}
        />
      )}
    </div>
  );
}

function Actions({ ticket, busy, onAction, onDecline, onManage, compact = false }) {
  const main = ticket.actions.find((a) => MAIN_LABEL[a]);
  const canDecline = ticket.actions.includes('decline');
  const canManage = ticket.actions.includes('override') || ticket.actions.includes('reassign');
  const height = compact ? 'min-h-12 px-5' : 'min-h-12 sm:min-h-14 px-5';
  return (
    <div className={compact ? 'flex flex-wrap items-center justify-end gap-2' : 'flex flex-col sm:flex-row gap-2.5'}>
      {canManage && (
        <button type="button" onClick={() => onManage(ticket)} disabled={busy} className={`${height} rounded-2xl border border-stone-200 bg-white text-sm font-bold text-stone-600 hover:bg-stone-50 disabled:opacity-50`}>
          Manage
        </button>
      )}
      {canDecline && (
        <button type="button" onClick={() => onDecline(ticket)} disabled={busy} className={`${height} rounded-2xl border border-stone-200 bg-white text-base font-bold text-gray-900 hover:bg-stone-50 disabled:opacity-50 ${compact ? '' : 'sm:w-36'}`}>
          Decline
        </button>
      )}
      {main && (
        <button
          type="button"
          onClick={() => onAction(ticket, main)}
          disabled={busy}
          className={`${height} rounded-2xl text-base font-black text-white inline-flex items-center justify-center gap-2 transition active:scale-[0.99] disabled:opacity-60 ${compact ? '' : 'flex-1'} ${main === 'ready' && compact ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-[#2b1206] hover:bg-[#3d1b0c]'}`}
        >
          {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          {MAIN_LABEL[main]}
        </button>
      )}
    </div>
  );
}

function TicketCard({ ticket, now, busy, onAction, onDecline, onManage }) {
  const u = urgency(ticket, now);
  const others = ticket.otherParts.filter((p) => p.status !== 'served').map((p) => p.departmentName);
  return (
    <article className={`rounded-3xl bg-white border border-stone-200/80 border-l-[6px] ${u.border} shadow-sm p-5 sm:p-6 space-y-3 ${busy ? 'opacity-80' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex flex-wrap items-center gap-2">
          <span className={`px-2.5 py-1 rounded-md text-[11px] font-black uppercase tracking-wide ${u.pill}`}>{u.label}</span>
          <span className="font-bold text-gray-900">{where(ticket)}</span>
        </div>
        <span className={`flex-shrink-0 inline-flex items-center gap-1 text-sm font-bold tabular-nums ${u.late ? 'text-red-600' : 'text-stone-500'}`} title="Since the order arrived">
          <Clock3 className="w-3.5 h-3.5" aria-hidden="true" /> {clock(ticket.createdAt, now)}
        </span>
      </div>
      <p className="text-sm text-stone-500">
        {ticket.orderNumber}
        {ticket.waiter ? ` · Waiter: ${ticket.waiter.name}` : ''}
        {ticket.destination.kind !== 'table' && ticket.destination.at ? ` · ${ticket.destination.kind === 'pickup' ? 'Pickup' : 'Delivery'} at ${timeOf(ticket.destination.at)}` : ''}
        {ticket.department.name ? ` · ${ticket.department.name}` : ''}
      </p>
      <p className="text-xl sm:text-2xl font-black text-gray-900 leading-snug">{itemsText(ticket)}</p>
      {ticket.items.some((i) => i.options.length || i.note) && (
        <ul className="text-sm text-stone-600 space-y-0.5">
          {ticket.items.filter((i) => i.options.length || i.note).map((i) => (
            <li key={i.id}>{i.name}: {[...i.options, i.note].filter(Boolean).join(', ')}</li>
          ))}
        </ul>
      )}
      {ticket.note && <p className="rounded-xl bg-orange-50 border border-orange-100 px-3 py-2 text-sm text-[#c2410c]">Note: {ticket.note}</p>}
      {ticket.declined && (
        <p className="rounded-xl bg-red-50 border border-red-100 px-3 py-2 text-sm text-red-700">
          Declined{ticket.declined.by ? ` by ${ticket.declined.by}` : ''}: {ticket.declined.reasonLabel}{ticket.declined.note ? ` — ${ticket.declined.note}` : ''}
        </p>
      )}
      {others.length > 0 && (
        <p className="rounded-xl bg-stone-50 border border-stone-100 px-3 py-2 text-sm text-stone-600">
          The rest of this order goes to {others.join(', ')} — you only see your part
        </p>
      )}
      <Actions ticket={ticket} busy={busy} onAction={onAction} onDecline={onDecline} onManage={onManage} />
    </article>
  );
}

function TicketRow({ ticket, now, me, busy, onAction, onDecline, onManage }) {
  const u = urgency(ticket, now);
  const who = ticket.status === 'preparing'
    ? ticket.acceptedBy && (ticket.acceptedBy === me ? 'Accepted by you' : `Accepted by ${ticket.acceptedBy}`)
    : ticket.status === 'picked_up'
      ? `Picked up${ticket.pickedUpBy ? ` by ${ticket.pickedUpBy}` : ''}`
      : ticket.status === 'served'
        ? `Served${ticket.servedAt ? ` at ${timeOf(ticket.servedAt)}` : ''}`
        : ticket.waiter ? `Waiter: ${ticket.waiter.name}` : 'Waiter notified';
  return (
    <article className={`rounded-2xl bg-white border border-stone-200/80 border-l-4 ${u.border} px-4 py-3 flex flex-col md:flex-row md:items-center gap-3 ${busy ? 'opacity-80' : ''}`}>
      <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className={`px-2.5 py-1 rounded-md text-[11px] font-black uppercase tracking-wide ${u.pill}`}>{u.label}</span>
        <span className="font-bold text-gray-900">{ticket.destination.kind === 'table' ? ticket.destination.label : where(ticket)}</span>
        <span className="font-bold text-gray-900">{itemsText(ticket)}</span>
      </div>
      <div className="flex flex-wrap items-center justify-between md:justify-end gap-3">
        {who && <span className="text-sm text-stone-500">{who}</span>}
        <Actions ticket={ticket} busy={busy} onAction={onAction} onDecline={onDecline} onManage={onManage} compact />
      </div>
    </article>
  );
}

/** Why the department can't make it: the managers are told at once. */
function DeclineSheet({ ticket, onClose, onSubmit }) {
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const needNote = reason === 'other' && !note.trim();
  return (
    <Modal title={`Decline · ${itemsText(ticket)}`} onClose={onClose}>
      <div className="space-y-3">
        <p className="text-sm text-stone-600">Your manager is told right away, so the order doesn't get stuck.</p>
        <div className="grid gap-2" role="radiogroup" aria-label="Reason">
          {DECLINE_REASONS.map((r) => (
            <button
              key={r.id}
              type="button"
              role="radio"
              aria-checked={reason === r.id}
              onClick={() => setReason(r.id)}
              className={`min-h-12 px-4 rounded-2xl border text-left text-base font-bold transition ${reason === r.id ? 'border-[#2b1206] bg-[#faf6f2] ring-1 ring-[#2b1206]/20' : 'border-stone-200 bg-white hover:bg-stone-50'}`}
            >
              {r.label}
            </button>
          ))}
        </div>
        <textarea
          className={inputClass}
          rows={2}
          maxLength={200}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={reason === 'other' ? 'What is the problem? (needed)' : 'Anything to add? (optional)'}
          aria-label="Details"
        />
        <button
          type="button"
          disabled={!reason || needNote || sending}
          onClick={async () => { setSending(true); await onSubmit({ reason, note: note.trim() || undefined }); setSending(false); }}
          className="w-full min-h-12 rounded-2xl bg-red-600 hover:bg-red-700 text-white text-base font-black disabled:opacity-50"
        >
          {sending ? 'Sending…' : 'Decline and tell the manager'}
        </button>
      </div>
    </Modal>
  );
}

/** Manager: move the ticket to any stage, or give it back to its department / one person. */
function ManageSheet({ ticket, onClose, onSubmit }) {
  const { can } = useVendor();
  const [staff, setStaff] = useState([]);
  const [staffId, setStaffId] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => {
    if (!can('staff.view')) return;
    kitchenApi.staff().then((r) => setStaff((r.staff || []).filter((s) => s.is_active !== false))).catch(() => null);
  }, [can]);
  return (
    <Modal title={`Manage · ${ticket.code}`} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-stone-600">{where(ticket)} · {itemsText(ticket)}</p>
        {ticket.actions.includes('override') && (
          <div>
            <p className="text-xs font-black uppercase tracking-wide text-stone-500 mb-2">Move to</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {OVERRIDE_STAGES.filter((s) => s.id !== ticket.status).map((s) => (
                <button key={s.id} type="button" onClick={() => onSubmit('override', { status: s.id, note: note.trim() || undefined })} className={`min-h-12 rounded-2xl border text-sm font-bold ${s.id === 'cancelled' ? 'border-red-200 text-red-700 hover:bg-red-50' : 'border-stone-200 text-gray-900 hover:bg-stone-50'}`}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {ticket.actions.includes('reassign') && staff.length > 0 && (
          <div className="flex gap-2">
            <select className={inputClass} value={staffId} onChange={(e) => setStaffId(e.target.value)} aria-label="Give it to">
              <option value="">Give it to…</option>
              {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <button type="button" disabled={!staffId} onClick={() => onSubmit('reassign', { staff_id: staffId })} className="min-h-12 px-5 rounded-2xl bg-[#2b1206] text-white text-sm font-black disabled:opacity-50">
              Assign
            </button>
          </div>
        )}
        <input className={inputClass} value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Note for the record (optional)" aria-label="Note" />
      </div>
    </Modal>
  );
}
