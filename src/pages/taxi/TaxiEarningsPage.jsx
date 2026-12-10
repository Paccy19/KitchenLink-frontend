import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Wallet } from 'lucide-react';
import TaxiShell, { SignInFirst, rwf, timeText } from '../../components/taxi/TaxiShell';
import EmptyState, { ErrorState } from '../../components/common/EmptyState';
import { taxiApi } from '../../api/taxiApi';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/common/Toast';

const PAYOUT = { processing: 'Being sent', completed: 'Sent', failed: 'Failed' };

/**
 * Driver earnings: the taxi balance (mobile money rides after the platform
 * fee, minus fees owed for cash rides), each settled ride, and payouts.
 * A payout is "Sent" only once KitchenLink records the transfer reference.
 */
export default function TaxiEarningsPage() {
  const { isAuthenticated } = useAuth();
  return (
    <TaxiShell title="My earnings">
      <Link to="/taxi/drive" className="inline-flex items-center gap-1.5 text-sm font-bold text-[#6d391d] mb-3"><ArrowLeft className="w-4 h-4" /> My journeys</Link>
      {isAuthenticated ? <Earnings /> : <SignInFirst message="Sign in to see your earnings." />}
    </TaxiShell>
  );
}

function Earnings() {
  const toast = useToast();
  const { data, error, refetch, isPending } = useQuery({ queryKey: ['taxi', 'earnings'], queryFn: taxiApi.earnings });
  const [amount, setAmount] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  if (error) return <ErrorState message={error.message} onRetry={refetch} />;
  if (isPending) return <div className="h-40 rounded-3xl bg-stone-100 animate-pulse" />;

  const request = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await taxiApi.requestPayout(Number(amount), phone || undefined);
      toast.success('Payout requested. You will be told when it is sent.');
      setAmount('');
      refetch();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="rounded-3xl bg-[#2b1206] text-white p-5">
        <p className="flex items-center gap-2 text-sm font-bold text-white/70"><Wallet className="w-4 h-4" /> Balance</p>
        <p className="mt-1 font-black text-4xl">{rwf(data.balance_rwf)}</p>
        <p className="mt-1 text-xs text-white/70">Earned so far {rwf(data.total_earned_rwf)}. KitchenLink keeps {data.platform_fee_percent}% of each contribution; for cash rides that fee comes off this balance.</p>
      </div>
      <form onSubmit={request} className="rounded-3xl bg-white border border-stone-200 p-4 grid sm:grid-cols-[1fr_1fr_auto] gap-2 items-end">
        <label className="block">
          <span className="block text-xs font-bold text-stone-500 mb-1">Amount (at least {rwf(data.min_payout_rwf)})</span>
          <input type="number" min={data.min_payout_rwf} max={Math.max(0, data.balance_rwf)} value={amount} onChange={(e) => setAmount(e.target.value)} required className="w-full rounded-2xl border border-stone-200 px-3 py-2.5 text-sm" />
        </label>
        <label className="block">
          <span className="block text-xs font-bold text-stone-500 mb-1">Mobile money number (your phone if empty)</span>
          <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="07XXXXXXXX" className="w-full rounded-2xl border border-stone-200 px-3 py-2.5 text-sm" />
        </label>
        <button type="submit" disabled={busy || data.balance_rwf < data.min_payout_rwf} className="px-4 py-2.5 rounded-xl bg-[#2b1206] text-white font-bold text-sm disabled:opacity-50">Get paid</button>
      </form>
      <section>
        <h2 className="font-extrabold text-gray-900 mb-2">Payouts</h2>
        {data.payouts.length === 0 ? <p className="text-sm text-stone-500">No payouts yet.</p> : (
          <div className="rounded-3xl bg-white border border-stone-200 divide-y divide-stone-100">
            {data.payouts.map((p) => (
              <div key={p.id} className="p-3 flex items-center justify-between gap-3 text-sm">
                <span>{rwf(p.amount_rwf)} to {p.phone} · {timeText(p.created_at)}</span>
                <span className="text-xs font-bold text-stone-600">{PAYOUT[p.status]}{p.reference ? ` · ref ${p.reference}` : ''}{p.failure_reason ? ` · ${p.failure_reason}` : ''}</span>
              </div>
            ))}
          </div>
        )}
      </section>
      <section>
        <h2 className="font-extrabold text-gray-900 mb-2">Rides</h2>
        {data.rides.length === 0 ? <EmptyState title="No settled rides yet" message="A ride is settled when you drop the passenger off." /> : (
          <div className="rounded-3xl bg-white border border-stone-200 divide-y divide-stone-100">
            {data.rides.map((r) => (
              <div key={r.booking_id} className="p-3 flex items-center justify-between gap-3 text-sm">
                <span>{r.reference} · {r.status === 'completed' ? 'ride' : r.status} · {r.payment_method === 'cash' ? 'cash' : 'mobile money'}</span>
                <span className="font-bold">{r.payment_method === 'cash' && r.status === 'completed' ? `fee ${rwf(r.platform_fee_rwf)}` : `+${rwf(r.driver_earning_rwf)}`}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
