import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Package, Search } from 'lucide-react';
import { adminApi } from '../../api/adminApi';
import Can from '../../components/admin-dashboard/Can';
import { Badge, Button, EmptyState, ErrorNote, Input, LoadingBlock, Modal, PageHeader, Select, Textarea, formatDate, formatRwf } from '../../components/admin-dashboard/ui';

const STATUS_TONE = { published: 'emerald', draft: 'amber', archived: 'slate' };
const STATUS_LABEL = { published: 'In the shop', draft: 'Draft', archived: 'Hidden' };

/**
 * GROCERIES: every grocery shop's products. Hide one that should not be sold
 * (the shop is told why) or show it again. The shops themselves are under
 * People -> Kitchens & shops (filter by service).
 */
export default function AdminGroceryProductsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ search: '', status: '', shop_id: '' });
  const [hiding, setHiding] = useState(null);
  const [reason, setReason] = useState('');
  const { data, isPending, error } = useQuery({ queryKey: ['admin', 'grocery-products', filters], queryFn: () => adminApi.groceryProducts(filters) });
  const change = useMutation({
    mutationFn: ({ id, body }) => adminApi.setGroceryProductStatus(id, body),
    onSuccess: () => {
      setHiding(null);
      setReason('');
      queryClient.invalidateQueries({ queryKey: ['admin', 'grocery-products'] });
    },
  });
  return (
    <div className="space-y-4">
      <PageHeader title="Grocery products" description="What grocery shops sell. Hide a product that should not be sold; the shop sees your reason." />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <form className="relative" onSubmit={(e) => { e.preventDefault(); setFilters({ ...filters, search: search.trim() }); }}>
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
          <Input className="pl-9" placeholder="Search products…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </form>
        <Select value={filters.shop_id} aria-label="Shop" onChange={(e) => setFilters({ ...filters, shop_id: e.target.value })}>
          <option value="">All shops</option>
          {(data?.shops || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
        <Select value={filters.status} aria-label="Status" onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
          <option value="">Every status</option>
          <option value="published">In the shop</option>
          <option value="draft">Draft</option>
          <option value="archived">Hidden</option>
        </Select>
      </div>
      <ErrorNote error={change.error} />
      {isPending ? <LoadingBlock /> : error ? <ErrorNote error={error} /> : !data.items.length ? <EmptyState icon={Package} title="No products here" /> : (
        <div className="space-y-2">
          {data.items.map((p) => (
            <div key={p.id} className="rounded-2xl border border-stone-200 bg-white p-3 flex items-center gap-3 text-sm">
              {p.image_url ? <img src={p.image_url} alt="" className="w-12 h-12 rounded-xl object-cover" /> : <div className="w-12 h-12 rounded-xl bg-stone-100 flex items-center justify-center"><Package className="w-5 h-5 text-stone-400" /></div>}
              <div className="flex-1 min-w-0">
                <p className="font-bold truncate">{p.name}{p.brand ? <span className="text-stone-400 font-semibold"> · {p.brand}</span> : null}</p>
                <p className="text-xs text-stone-500">{p.shop.name} · {formatRwf(p.price_rwf)} / {p.step_label} · stock {p.stock_label} · changed {formatDate(p.updated_at)}</p>
              </div>
              <Badge tone={STATUS_TONE[p.status]}>{STATUS_LABEL[p.status] || p.status}</Badge>
              <Can permission="vendors:write">
                {p.status === 'archived'
                  ? <Button variant="secondary" size="sm" disabled={change.isPending} onClick={() => change.mutate({ id: p.id, body: { status: 'published' } })}>Show again</Button>
                  : p.status === 'published' && <Button variant="danger" size="sm" onClick={() => setHiding(p)}>Hide</Button>}
              </Can>
            </div>
          ))}
        </div>
      )}
      <Modal
        open={Boolean(hiding)}
        title={hiding ? `Hide ${hiding.name}` : ''}
        onClose={() => setHiding(null)}
        footer={<Button variant="danger" disabled={!reason.trim() || change.isPending} onClick={() => change.mutate({ id: hiding.id, body: { status: 'archived', reason: reason.trim() } })}>Hide it</Button>}
      >
        <p className="text-sm text-stone-600 mb-2">Customers stop seeing it. {hiding?.shop.name} is told why and can fix it.</p>
        <Textarea rows={3} placeholder="Why (the shop sees this)" value={reason} onChange={(e) => setReason(e.target.value)} />
      </Modal>
    </div>
  );
}
