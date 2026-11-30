import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Puzzle, Search, Store } from 'lucide-react';
import { adminApi } from '../../api/adminApi';
import { adminModulesApi } from '../../api/moduleApi';
import { useAdmin } from '../../context/AdminContext';
import { Badge, Button, Card, EmptyState, ErrorNote, Input, LoadingBlock, PageHeader, StatCard, formatDate } from '../../components/admin-dashboard/ui';

/**
 * Kitchen modules for the whole platform: how many kitchens use each one,
 * turning a module off everywhere, and restricting or allowing it for one
 * kitchen. Only counts are shown: no kitchen's own data.
 */
export default function AdminModulesPage() {
  const { can } = useAdmin();
  const client = useQueryClient();
  const canWrite = can('vendors:write');
  const overview = useQuery({ queryKey: ['admin', 'modules'], queryFn: () => adminModulesApi.overview() });
  const platform = useMutation({
    mutationFn: ({ key, available }) => adminModulesApi.setAvailable(key, available),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin', 'modules'] }),
  });
  const [search, setSearch] = useState('');
  const [vendorId, setVendorId] = useState(null);
  const vendors = useQuery({ queryKey: ['admin', 'vendors', { search, modules: true }], queryFn: () => adminApi.listVendors({ search: search || undefined, limit: 10 }), enabled: search.length >= 2 });

  return (
    <div className="space-y-5">
      <PageHeader title="Kitchen modules" description="Optional features kitchens add on top of KitchenLink. Turning one off never deletes a kitchen's records." />
      <ErrorNote error={overview.error || platform.error} />
      {overview.isLoading ? <LoadingBlock /> : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <StatCard label="Kitchens" value={overview.data?.kitchens ?? 0} icon={Store} />
            {(overview.data?.modules || []).slice(0, 2).map((m) => <StatCard key={m.key} label={`Using ${m.label}`} value={m.kitchens_using} icon={Puzzle} tone="amber" />)}
          </div>
          <Card title="Modules on the platform">
            <div className="divide-y divide-stone-100">
              {(overview.data?.modules || []).map((m) => (
                <div key={m.key} className="flex flex-col sm:flex-row sm:items-center gap-3 py-3">
                  <div className="flex-1 min-w-0">
                    <p className="font-black text-gray-900">{m.label} {m.default_on && <Badge tone="slate">On by default</Badge>}</p>
                    <p className="text-xs text-stone-500">{m.description}</p>
                    <p className="text-[11px] text-stone-400 mt-1">{m.kitchens_using} kitchen{m.kitchens_using === 1 ? '' : 's'} using it · {m.kitchens_restricted} restricted</p>
                  </div>
                  <Badge tone={m.available ? 'green' : 'red'}>{m.available ? 'Available' : 'Off for everyone'}</Badge>
                  {canWrite && (
                    <Button variant={m.available ? 'danger' : 'primary'} size="sm" disabled={platform.isPending} onClick={() => (!m.available || window.confirm(`Turn ${m.label} off for every kitchen? Their records stay.`)) && platform.mutate({ key: m.key, available: !m.available })}>
                      {m.available ? 'Turn off everywhere' : 'Make available'}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </Card>
        </>
      )}
      <Card title="One kitchen" description="Find a kitchen to see its modules, or restrict one for it.">
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-3 text-stone-400" />
          <Input className="pl-9" placeholder="Kitchen name or phone (2+ letters)" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {search.length >= 2 && (
          <div className="mt-3 divide-y divide-stone-100">
            {(vendors.data?.items || vendors.data?.vendors || []).map((v) => (
              <button key={v.id || v._id} type="button" onClick={() => setVendorId(v.id || v._id)} className={`w-full text-left py-2 px-2 rounded-lg hover:bg-stone-50 ${vendorId === (v.id || v._id) ? 'bg-stone-50' : ''}`}>
                <span className="font-bold text-sm">{v.name}</span> <span className="text-xs text-stone-400">{v.phone || v.phone_number || ''}</span>
              </button>
            ))}
            {!vendors.isLoading && !(vendors.data?.items || vendors.data?.vendors || []).length && <p className="text-sm text-stone-500 py-2">No kitchen found.</p>}
          </div>
        )}
        {vendorId && <VendorModules vendorId={vendorId} canWrite={canWrite} />}
      </Card>
    </div>
  );
}

function VendorModules({ vendorId, canWrite }) {
  const client = useQueryClient();
  const query = useQuery({ queryKey: ['admin', 'modules', vendorId], queryFn: () => adminModulesApi.forVendor(vendorId) });
  const change = useMutation({
    mutationFn: ({ key, allowed }) => adminModulesApi.setForVendor(vendorId, key, allowed),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['admin', 'modules'] });
    },
  });
  const data = query.data;
  if (query.isLoading) return <LoadingBlock />;
  if (!data) return <ErrorNote error={query.error} />;
  return (
    <div className="mt-4 rounded-2xl border border-stone-200 p-4 space-y-3">
      <p className="font-black">{data.vendor.name}</p>
      <ErrorNote error={change.error} />
      {data.modules.map((m) => {
        const restricted = data.restricted.includes(m.key);
        return (
          <div key={m.key} className="flex flex-wrap items-center gap-2">
            <span className="flex-1 text-sm font-bold">{m.label}</span>
            <Badge tone={m.active ? 'green' : 'slate'}>{m.active ? 'On' : 'Off'}</Badge>
            {restricted && <Badge tone="red">Restricted</Badge>}
            {m.reason === 'unavailable_on_platform' && <Badge tone="red">Off on the platform</Badge>}
            {canWrite && <Button size="sm" variant={restricted ? 'primary' : 'secondary'} disabled={change.isPending} onClick={() => change.mutate({ key: m.key, allowed: restricted })}>{restricted ? 'Allow' : 'Restrict'}</Button>}
          </div>
        );
      })}
      {data.history.length > 0 && (
        <div className="text-[11px] text-stone-400 space-y-0.5 pt-2 border-t border-stone-100">
          {data.history.slice(0, 10).map((h, i) => <p key={i}>{formatDate(h.at)} · {h.key} {h.action}{h.by?.name ? ` · ${h.by.name}` : ''}</p>)}
        </div>
      )}
      {!data.modules.length && <EmptyState title="No modules" />}
    </div>
  );
}
