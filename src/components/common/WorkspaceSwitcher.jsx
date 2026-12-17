import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bike, BriefcaseBusiness, Check, Plus, ShoppingBasket, Store, User, Users } from 'lucide-react';
import { useIdentity } from '../../context/IdentityContext';
import { useToast } from './Toast';

/**
 * My accounts: every account on this person's verified phone (customer,
 * restaurants and shops they own or work in, delivery, host), opened without
 * another code or another number. Not the public service tiles (ServiceSwitcher).
 */
const iconFor = (workspace) => {
  if (workspace.type === 'vendor') return workspace.service === 'grocery' ? ShoppingBasket : Store;
  return { customer: User, host: BriefcaseBusiness, driver: Bike }[workspace.type] || Users;
};

const STATUS_LABEL = { pending: 'Waiting for approval', rejected: 'Not approved', suspended: 'Suspended', approved: '' };

/** Opens one of my accounts: switches to it (no new code) and goes to its dashboard. */
export function useOpenWorkspace(onDone) {
  const navigate = useNavigate();
  const toast = useToast();
  const { refresh, switchWorkspace } = useIdentity();
  const [busy, setBusy] = useState('');
  const open = async (workspace) => {
    setBusy(workspace.id);
    try {
      if (!workspace.current) await switchWorkspace(workspace.id);
      if (workspace.type === 'vendor') navigate('/vendor-dashboard');
      else if (workspace.type === 'host') navigate('/host-dashboard');
      else if (workspace.type === 'driver') navigate('/driver-dashboard');
      else navigate('/');
      refresh();
      onDone?.();
    } catch (requestError) {
      toast.error(requestError?.message || 'Could not open that account.');
    } finally {
      setBusy('');
    }
  };
  return { open, busy };
}

export default function WorkspaceSwitcher({ compact = false, onDone }) {
  const { workspaces, host, canAddBusiness, loading, error, refresh } = useIdentity();
  const { open, busy } = useOpenWorkspace(onDone);

  if (loading && !workspaces.length) return <p className="text-xs text-stone-500">Loading your accounts…</p>;
  if (error && !workspaces.length) {
    return (
      <div className="flex items-center gap-2 text-xs text-red-600">
        <span>{error}</span>
        <button type="button" onClick={refresh} className="underline font-bold">Try again</button>
      </div>
    );
  }

  const hostSpace = workspaces.find((w) => w.type === 'host');
  const row = compact ? 'px-2.5 py-2' : 'px-3 py-3';
  return (
    <div className={compact ? 'space-y-1' : 'space-y-2'}>
      {workspaces.filter((w) => w.type !== 'host' || w.status === 'approved').map((workspace) => {
        const Icon = iconFor(workspace);
        const status = STATUS_LABEL[workspace.status] ?? workspace.status;
        return (
          <button
            type="button"
            key={workspace.id}
            disabled={Boolean(busy) || workspace.membership_status === 'invited'}
            onClick={() => open(workspace)}
            aria-current={workspace.current ? 'true' : undefined}
            className={`w-full flex items-center gap-3 rounded-2xl border ${row} text-left transition disabled:opacity-60 ${workspace.current ? 'border-[#542813] bg-[#faf6f2]' : 'border-stone-200 hover:border-[#542813] hover:bg-[#faf6f2]'}`}
          >
            <span className="w-9 h-9 rounded-xl bg-[#f4ede6] text-[#542813] flex items-center justify-center flex-shrink-0">
              <Icon className="w-4 h-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-extrabold text-stone-800 truncate" data-no-translate>{workspace.name}</span>
              <span className="block text-xs text-stone-500">{workspace.label}{status ? ` · ${status}` : ''}</span>
            </span>
            {busy === workspace.id
              ? <span className="text-xs text-stone-500">Opening…</span>
              : workspace.current && <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#542813]"><Check className="w-3.5 h-3.5" /> Open now</span>}
          </button>
        );
      })}
      {!workspaces.length && <p className="text-xs text-stone-500">Sign in to see your accounts.</p>}

      {workspaces.length > 0 && (
        <div className={`flex flex-wrap gap-2 ${compact ? 'pt-1' : 'pt-2'}`}>
          {canAddBusiness && (
            <Link to="/vendor-register?add=1" onClick={() => onDone?.()} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-bold text-stone-700">
              <Plus className="w-3.5 h-3.5" /> Add a restaurant or shop
            </Link>
          )}
          {!hostSpace && (
            <Link to="/host-dashboard" onClick={() => onDone?.()} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-bold text-stone-700">
              <BriefcaseBusiness className="w-3.5 h-3.5" /> {host ? `Host application · ${STATUS_LABEL[host.status] || host.status}` : 'Become a host'}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
