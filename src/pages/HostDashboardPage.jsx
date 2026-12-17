import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, Share2, Clock, LogIn } from 'lucide-react';
import {
  applyHost,
  acceptHostPartner,
  declineHostPartner,
  fetchHost,
  fetchHostPartners,
  fetchHostEvents,
  fetchHostEarnings,
  fetchHostReferrals,
  fetchHostWithdrawals,
  requestHostWithdrawal,
  generateHostReferral,
  proposeHostEvent,
  requestHostPartner,
  searchHome,
} from '../api/endpoints';
import { formatRwf } from '../api/normalize';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/common/Toast';

const EMPTY_SUMMARY = { pending_rwf: 0, available_rwf: 0, awaiting_business_rwf: 0, paid_rwf: 0, recovery_due_rwf: 0 };

const PARTNER_STATUS = {
  pending_host: 'Invited you',
  pending_vendor: 'Waiting for the restaurant',
  active: 'Active',
  rejected: 'Declined',
  cancelled: 'Ended',
  suspended: 'Paused',
};
const EVENT_STATUS = {
  proposed: 'Sent',
  pending_restaurant_approval: 'Waiting for the restaurant',
  approved: 'Approved',
  scheduled: 'Scheduled',
  completed_pending_verification: 'Done · being checked',
  verified: 'Verified · paid to you',
  cancelled: 'Cancelled',
  disputed: 'Under review',
};
const EARNING_SOURCE = {
  customer_referral: 'Customer you sent',
  event_hosting: 'Event you hosted',
  event_attendance: 'Event guests',
};
const EARNING_STATUS = {
  pending: 'Waiting for the order to finish',
  approved: 'Approved',
  available: 'Ready to withdraw',
  paid: 'Paid',
  reversed: 'Reversed (refund)',
  disputed: 'Under review',
};
const WITHDRAWAL_STATUS = { processing: 'Being paid', completed: 'Paid', failed: 'Failed' };

const termsText = (terms = {}) => {
  if (!terms) return '';
  if (terms.referral_type === 'fixed') return `${formatRwf(terms.referral_amount)} per order`;
  return `${terms.referral_amount || 0}% of each order`;
};

function timeLeft(expiresAt, now) {
  const ms = new Date(expiresAt).getTime() - now;
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const hours = Math.floor(ms / 3600000);
  const minutes = Math.floor((ms % 3600000) / 60000);
  return hours > 0 ? `${hours}h ${minutes}m left` : `${minutes}m left`;
}

const card = 'rounded-3xl border border-stone-200 bg-white p-5';
const input = 'w-full rounded-xl border border-stone-300 px-3 py-2 text-sm';
const primary = 'rounded-xl bg-[#542813] px-4 py-2 text-sm font-bold text-white disabled:opacity-50';

function ApplyForm({ host, busy, error, onSubmit }) {
  const rejected = host?.status === 'rejected';
  const [more, setMore] = useState(false);
  return (
    <main className="max-w-2xl mx-auto px-4 py-10">
      <h1 className="text-3xl font-black text-[#1c120b]">{rejected ? 'Apply again to be a host' : 'Become a KitchenLink host'}</h1>
      <p className="text-sm text-stone-600 mt-2">
        Send people to restaurants and host events. You earn from every order they make with your code. An admin checks every application first.
      </p>
      {rejected && host.rejection_reason && (
        <p className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">Why it was not approved: {host.rejection_reason}</p>
      )}
      <form onSubmit={onSubmit} className={`mt-6 ${card} space-y-4`}>
        <label className="block text-sm font-bold">Your name<input name="name" required minLength={2} defaultValue={host?.name || ''} className={`mt-2 ${input}`} /></label>
        <label className="block text-sm font-bold">Where you work<input name="location" defaultValue={host?.location || ''} placeholder="e.g. Kimihurura, Kigali" className={`mt-2 ${input}`} /></label>
        <label className="block text-sm font-bold">Mobile money number for payouts<input name="account_number" inputMode="tel" required className={`mt-2 ${input}`} /></label>
        <button type="button" onClick={() => setMore((v) => !v)} className="block text-sm font-bold text-[#542813]">{more ? 'Fewer details' : 'More details'}</button>
        {more && (
          <div className="space-y-4">
            <label className="block text-sm font-bold">Name on the mobile money account<input name="account_name" className={`mt-2 ${input}`} /></label>
            <label className="block text-sm font-bold">Your experience<textarea name="experience" defaultValue={host?.experience || ''} placeholder="Events you have hosted, people you reach…" className={`mt-2 ${input} min-h-24`} /></label>
          </div>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button disabled={busy} className={`${primary} px-5 py-3`}>{rejected ? 'Send again' : 'Send application'}</button>
      </form>
    </main>
  );
}

export default function HostDashboardPage() {
  const { isAuthenticated, openAuthModal } = useAuth();
  const toast = useToast();
  const [loaded, setLoaded] = useState(false);
  const [host, setHost] = useState(null);
  const [partners, setPartners] = useState([]);
  const [events, setEvents] = useState([]);
  const [earnings, setEarnings] = useState([]);
  const [summary, setSummary] = useState(EMPTY_SUMMARY);
  const [referrals, setReferrals] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [partnerSearch, setPartnerSearch] = useState('');
  const [vendorCandidates, setVendorCandidates] = useState([]);
  const [referralPercent, setReferralPercent] = useState('10');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => Date.now());

  const notify = (message, type = 'success') => {
    if (toast?.[type]) toast[type](message);
    else if (type === 'error') setError(message);
  };

  const load = useCallback(async () => {
    setError('');
    try {
      const hostResult = await fetchHost();
      setHost(hostResult.host);
      if (hostResult.host?.status === 'approved') {
        const [partnerResult, eventResult, earningResult, referralResult, withdrawalResult] = await Promise.all([
          fetchHostPartners(),
          fetchHostEvents(),
          fetchHostEarnings(),
          fetchHostReferrals(),
          fetchHostWithdrawals(),
        ]);
        setPartners(partnerResult.partnerships || []);
        setEvents(eventResult.events || []);
        setEarnings(earningResult.earnings || []);
        setSummary(earningResult.summary || EMPTY_SUMMARY);
        setReferrals(referralResult.codes || []);
        setWithdrawals(withdrawalResult.withdrawals || []);
      }
    } catch (requestError) {
      setError(requestError?.message || 'Could not load your host page.');
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) load();
  }, [isAuthenticated, load]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const run = async (work, fallback) => {
    setBusy(true);
    setError('');
    try {
      await work();
      await load();
    } catch (requestError) {
      const message = requestError?.message || fallback;
      setError(message);
      notify(message, 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <main className="max-w-xl mx-auto px-4 py-16 text-center">
        <h1 className="text-3xl font-black text-[#1c120b]">KitchenLink hosts</h1>
        <p className="mt-2 text-sm text-stone-600">Sign in with your phone number to apply or to open your host page.</p>
        <button type="button" onClick={openAuthModal} className={`mt-6 inline-flex items-center gap-2 ${primary} px-5 py-3`}>
          <LogIn className="w-4 h-4" /> Sign in
        </button>
      </main>
    );
  }

  if (!loaded) {
    return <main className="max-w-xl mx-auto px-4 py-16 text-center text-sm text-stone-500">Loading…</main>;
  }

  const apply = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    return run(() => applyHost({
      name: form.get('name'),
      location: form.get('location') || '',
      experience: form.get('experience') || '',
      payout_details: {
        method: 'mobile_money',
        account_name: form.get('account_name') || form.get('name'),
        account_number: form.get('account_number'),
      },
    }), 'Could not send your application.');
  };

  if (!host || host.status === 'rejected') {
    return <ApplyForm host={host} busy={busy} error={error} onSubmit={apply} />;
  }

  if (host.status !== 'approved') {
    const suspended = host.status === 'suspended';
    return (
      <main className="max-w-2xl mx-auto px-4 py-10">
        <h1 className="text-3xl font-black text-[#1c120b]">Your host application</h1>
        <div className="mt-6 rounded-3xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
          <p className="font-bold">{suspended ? 'Your host account is paused.' : 'Waiting for approval'}</p>
          <p className="mt-2 text-sm">
            {suspended
              ? 'Contact KitchenLink support to find out more.'
              : 'An admin will check your details. Come back here, or open My accounts, to see when you are approved.'}
          </p>
        </div>
        <Link to="/profile#my-accounts" className="mt-4 inline-block text-sm font-bold text-[#542813] underline">My accounts</Link>
      </main>
    );
  }

  const activePartners = partners.filter((item) => item.status === 'active');
  const invitations = partners.filter((item) => item.status === 'pending_host');
  const otherPartners = partners.filter((item) => item.status !== 'active' && item.status !== 'pending_host');
  const partnerVendorIds = new Set(partners.filter((p) => ['active', 'pending_host', 'pending_vendor'].includes(p.status)).map((p) => p.vendor_id));
  const liveCodes = referrals.filter((code) => code.status === 'active' && timeLeft(code.expires_at, now));
  const oldCodes = referrals.filter((code) => !liveCodes.includes(code)).slice(0, 10);
  const referralEarnings = earnings.filter((e) => e.source_type === 'customer_referral');
  const eventEarnings = earnings.filter((e) => e.source_type !== 'customer_referral');
  const sumOf = (rows) => rows.filter((e) => e.status !== 'reversed').reduce((total, e) => total + (e.amount_rwf || 0), 0);

  const searchPartners = (event) => {
    event.preventDefault();
    return run(async () => {
      const result = await searchHome({ q: partnerSearch.trim() });
      setVendorCandidates((result.vendors || []).filter((vendor) => !partnerVendorIds.has(String(vendor.id))));
    }, 'Could not search restaurants.');
  };

  const requestPartner = (vendor) => run(async () => {
    await requestHostPartner(vendor.id, {
      referral_type: 'percent',
      referral_amount: Number(referralPercent),
      event_type: 'none',
    });
    setVendorCandidates([]);
    setPartnerSearch('');
    notify(`Request sent to ${vendor.name}.`);
  }, 'Could not send the request.');

  const generateCode = (partner) => run(async () => {
    await generateHostReferral({ vendor_id: partner.vendor_id, partnership_id: partner.id });
    notify(`New code for ${partner.vendor_name || 'this restaurant'}. It works for 24 hours.`);
  }, 'Could not make a code.');

  const copyCode = async (code) => {
    try {
      await navigator.clipboard.writeText(code.code);
      notify('Code copied.');
    } catch {
      notify(`Your code is ${code.code}`);
    }
  };
  const shareCode = async (code) => {
    const text = `Order from ${code.vendor_name || 'this restaurant'} on KitchenLink and enter my host code ${code.code} at checkout.`;
    if (navigator.share) {
      try { await navigator.share({ text }); } catch { /* closed */ }
    } else {
      copyCode(code);
    }
  };

  const submitEvent = (event) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    return run(async () => {
      await proposeHostEvent({
        vendor_id: form.get('vendor_id'),
        title: form.get('title'),
        description: form.get('description') || '',
        scheduled_for: new Date(form.get('scheduled_for')).toISOString(),
        expected_attendance: Number(form.get('expected_attendance')),
      });
      formElement.reset();
      notify('Event sent to the restaurant.');
    }, 'Could not send the event.');
  };

  const requestWithdrawal = (event) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const amount = Number(new FormData(formElement).get('amount'));
    return run(async () => {
      await requestHostWithdrawal({ amount_rwf: amount });
      formElement.reset();
      notify('Payout requested.');
    }, 'Could not request the payout.');
  };

  return (
    <main className="max-w-5xl mx-auto px-4 py-8">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-widest text-[#8a5a3c]">Host</p>
          <h1 className="mt-1 text-3xl font-black text-[#1c120b] truncate">{host.name}</h1>
        </div>
        <Link to="/profile#my-accounts" className="shrink-0 text-sm font-bold text-[#542813] underline">My accounts</Link>
      </div>
      {error && <p className="mt-4 text-sm text-red-600">{error}</p>}

      {/* Overview */}
      <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className={card}><p className="text-xs text-stone-500">Ready to withdraw</p><p className="mt-1 text-xl font-black">{formatRwf(summary.available_rwf)}</p></div>
        <div className={card}><p className="text-xs text-stone-500">Waiting</p><p className="mt-1 text-xl font-black">{formatRwf((summary.pending_rwf || 0) + (summary.awaiting_business_rwf || 0))}</p></div>
        <div className={card}><p className="text-xs text-stone-500">Paid to you</p><p className="mt-1 text-xl font-black">{formatRwf(summary.paid_rwf)}</p></div>
        <div className={card}><p className="text-xs text-stone-500">Active partners</p><p className="mt-1 text-xl font-black">{activePartners.length}</p></div>
      </div>
      {summary.awaiting_business_rwf > 0 && (
        <p className="mt-3 rounded-xl border border-stone-200 bg-stone-50 p-3 text-sm text-stone-700">
          {`${formatRwf(summary.awaiting_business_rwf)} is waiting for the restaurant: it pays you from its KitchenLink earnings, and you can withdraw it once it has.`}
        </p>
      )}
      {summary.recovery_due_rwf > 0 && (
        <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          {formatRwf(summary.recovery_due_rwf)} from refunded orders will come out of your next payout.
        </p>
      )}

      {invitations.length > 0 && (
        <section className={`mt-6 ${card} border-amber-300`}>
          <h2 className="font-black">Invitations</h2>
          <div className="mt-3 space-y-2">
            {invitations.map((partner) => (
              <div key={partner.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm">
                <span className="min-w-0"><b>{partner.vendor_name || 'A restaurant'}</b> wants you as a host · {termsText(partner.terms)}</span>
                <span className="flex gap-3">
                  <button type="button" disabled={busy} onClick={() => run(() => acceptHostPartner(partner.id), 'Could not accept.')} className="font-bold text-green-700">Accept</button>
                  <button type="button" disabled={busy} onClick={() => run(() => declineHostPartner(partner.id), 'Could not decline.')} className="font-bold text-red-700">Decline</button>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Partners and codes */}
        <div className={card}>
          <h2 className="font-black">My restaurants</h2>
          <p className="text-xs text-stone-500 mt-1">Get a code for a restaurant and share it. A code works for 24 hours and for many customers.</p>
          <div className="mt-3 space-y-2">
            {activePartners.length === 0 && <p className="text-sm text-stone-500">No active restaurants yet. Find one below.</p>}
            {activePartners.map((partner) => (
              <div key={partner.id} className="flex items-center justify-between gap-2 rounded-xl bg-stone-50 px-3 py-2 text-sm">
                <span className="min-w-0 truncate"><b>{partner.vendor_name || 'Restaurant'}</b> · {termsText(partner.terms)}</span>
                <button type="button" disabled={busy} onClick={() => generateCode(partner)} className="shrink-0 font-bold text-[#542813]">Get a code</button>
              </div>
            ))}
            {otherPartners.map((partner) => (
              <p key={partner.id} className="rounded-xl bg-stone-50 px-3 py-2 text-sm text-stone-600">
                <b>{partner.vendor_name || 'Restaurant'}</b> · {PARTNER_STATUS[partner.status] || partner.status}
              </p>
            ))}
          </div>
          <form onSubmit={searchPartners} className="mt-4 flex gap-2">
            <input value={partnerSearch} onChange={(event) => setPartnerSearch(event.target.value)} minLength="2" required placeholder="Find a restaurant" className={`min-w-0 flex-1 ${input}`} />
            <button disabled={busy} className="rounded-xl border border-stone-300 px-3 py-2 text-sm font-bold">Search</button>
          </form>
          {vendorCandidates.length > 0 && (
            <>
              <label className="mt-2 block text-xs font-bold text-stone-600">Share you ask for (%)
                <input type="number" min="0" max="100" value={referralPercent} onChange={(event) => setReferralPercent(event.target.value)} className="ml-2 w-20 rounded-lg border px-2 py-1" />
              </label>
              <div className="mt-2 space-y-2">
                {vendorCandidates.map((vendor) => (
                  <div key={vendor.id} className="flex items-center justify-between gap-2 rounded-xl bg-stone-50 px-3 py-2 text-sm">
                    <span className="truncate">{vendor.name}</span>
                    <button type="button" disabled={busy} onClick={() => requestPartner(vendor)} className="shrink-0 font-bold text-[#542813]">Ask to partner</button>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <div className={card}>
          <h2 className="font-black">My codes</h2>
          <div className="mt-3 space-y-2">
            {liveCodes.length === 0 && <p className="text-sm text-stone-500">No working codes. Press “Get a code” next to a restaurant.</p>}
            {liveCodes.map((code) => (
              <div key={code.id} className="rounded-xl bg-stone-50 px-3 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-lg font-black tracking-widest" data-no-translate>{code.code || `${code.code_prefix}••••`}</span>
                  <span className="flex gap-1">
                    {code.code && <button type="button" onClick={() => copyCode(code)} aria-label="Copy code" className="p-2 rounded-lg hover:bg-stone-200"><Copy className="w-4 h-4" /></button>}
                    {code.code && <button type="button" onClick={() => shareCode(code)} aria-label="Share code" className="p-2 rounded-lg hover:bg-stone-200"><Share2 className="w-4 h-4" /></button>}
                  </span>
                </div>
                <p className="mt-1 text-xs text-stone-500 flex items-center gap-1">
                  <span data-no-translate>{code.vendor_name}</span> · <Clock className="w-3 h-3" /> {timeLeft(code.expires_at, now)} · used {code.redemption_count || 0} times
                </p>
              </div>
            ))}
            {oldCodes.length > 0 && (
              <details className="text-sm">
                <summary className="cursor-pointer text-stone-500">Old codes</summary>
                <div className="mt-2 space-y-1">
                  {oldCodes.map((code) => (
                    <p key={code.id} className="text-xs text-stone-500"><span className="font-mono" data-no-translate>{code.code || `${code.code_prefix}••••`}</span> · {code.vendor_name} · used {code.redemption_count || 0} times</p>
                  ))}
                </div>
              </details>
            )}
          </div>
        </div>

        {/* Events */}
        <div className={card}>
          <h2 className="font-black">Events</h2>
          <p className="text-xs text-stone-500 mt-1">Events are paid on their own, after the restaurant and KitchenLink confirm them.</p>
          <form onSubmit={submitEvent} className="mt-3 space-y-2">
            <select name="vendor_id" required className={input}>
              <option value="">Choose a restaurant</option>
              {activePartners.map((partner) => <option key={partner.id} value={partner.vendor_id}>{partner.vendor_name || 'Restaurant'}</option>)}
            </select>
            <input name="title" required minLength={3} placeholder="Event name" className={input} />
            <div className="grid gap-2 sm:grid-cols-2">
              <input name="scheduled_for" type="datetime-local" required className={`min-w-0 ${input}`} />
              <input name="expected_attendance" type="number" min="1" required placeholder="Expected guests" className={`min-w-0 ${input}`} />
            </div>
            <details className="text-sm">
              <summary className="cursor-pointer font-bold text-[#542813]">More details</summary>
              <textarea name="description" placeholder="What is the event about?" className={`mt-2 ${input}`} />
            </details>
            <button disabled={busy || activePartners.length === 0} className={primary}>Send to the restaurant</button>
          </form>
          <div className="mt-3 space-y-2">
            {events.map((event) => (
              <p key={event.id} className="rounded-xl bg-stone-50 px-3 py-2 text-sm">
                <b>{event.title}</b> · <span data-no-translate>{event.vendor_name}</span> · {EVENT_STATUS[event.status] || event.status}
              </p>
            ))}
          </div>
        </div>

        {/* Earnings and payouts */}
        <div className={card}>
          <h2 className="font-black">Earnings and payouts</h2>
          <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-xl bg-stone-50 p-3"><p className="text-xs text-stone-500">From customers you sent</p><p className="font-black">{formatRwf(sumOf(referralEarnings))}</p></div>
            <div className="rounded-xl bg-stone-50 p-3"><p className="text-xs text-stone-500">From events</p><p className="font-black">{formatRwf(sumOf(eventEarnings))}</p></div>
          </div>
          <form onSubmit={requestWithdrawal} className="mt-3 flex gap-2">
            <input name="amount" type="number" min="1" max={summary.available_rwf} required placeholder="Amount (RWF)" className={`min-w-0 flex-1 ${input}`} />
            <button disabled={busy || summary.available_rwf <= 0} className={primary}>Withdraw</button>
          </form>
          <div className="mt-3 space-y-2">
            {withdrawals.map((withdrawal) => (
              <p key={withdrawal.id} className="rounded-xl bg-stone-50 px-3 py-2 text-sm">Payout {formatRwf(withdrawal.amount_rwf)} · {WITHDRAWAL_STATUS[withdrawal.status] || withdrawal.status}{withdrawal.recovery_rwf > 0 && <span>{` · ${formatRwf(withdrawal.recovery_rwf)} kept back for refunds`}</span>}</p>
            ))}
            {earnings.slice(0, 30).map((earning) => (
              <p key={String(earning.id || earning._id)} className="rounded-xl bg-stone-50 px-3 py-2 text-sm">
                {EARNING_SOURCE[earning.source_type] || 'Earning'} · <span data-no-translate>{earning.business_name}</span> · <b>{formatRwf(earning.amount_rwf)}</b> · {earning.waiting_for_business ? 'Waiting for the restaurant' : (EARNING_STATUS[earning.status] || earning.status)}
              </p>
            ))}
            {earnings.length === 0 && <p className="text-sm text-stone-500">No earnings yet.</p>}
          </div>
        </div>
      </section>
    </main>
  );
}
