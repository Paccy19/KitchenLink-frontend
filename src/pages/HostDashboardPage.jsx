import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Copy, Share2, Clock, LogIn, Check, CalendarDays, Store, Ticket, Wallet, LayoutDashboard, MapPin } from 'lucide-react';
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
  searchHostBusinesses,
} from '../api/endpoints';
import { formatRwf } from '../api/normalize';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/common/Toast';
import useAutoRefresh from '../hooks/useAutoRefresh';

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

const TABS = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'restaurants', label: 'Businesses', icon: Store },
  { key: 'codes', label: 'Codes', icon: Ticket },
  { key: 'events', label: 'Events', icon: CalendarDays },
  { key: 'money', label: 'Money', icon: Wallet },
];
const EARNING_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'customer_referral', label: 'Customers' },
  { key: 'events', label: 'Events' },
];
const UPCOMING_EVENTS = ['proposed', 'pending_restaurant_approval', 'approved', 'scheduled'];
const EVENT_TONE = {
  approved: 'bg-green-100 text-green-800',
  scheduled: 'bg-green-100 text-green-800',
  verified: 'bg-green-100 text-green-800',
  cancelled: 'bg-stone-200 text-stone-600',
  disputed: 'bg-red-100 text-red-800',
};
const WITHDRAWAL_TONE = { completed: 'text-green-700', failed: 'text-red-700', processing: 'text-amber-700' };

// Dates in Rwanda time, e.g. "18 Dec 2026".
const dateText = (value, withTime = false) => {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return date.toLocaleString('en-GB', {
    timeZone: 'Africa/Kigali',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
};
const monthKey = (value) => {
  const date = new Date(new Date(value).getTime() + 2 * 3600000); // UTC+2
  return `${date.getUTCFullYear()}-${date.getUTCMonth()}`;
};
const counted = (rows) => rows.filter((e) => e.status !== 'reversed');
const sumOf = (rows) => counted(rows).reduce((total, e) => total + (e.amount_rwf || 0), 0);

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
        Send people to restaurants and shops and host events. You earn from every order they make with your code. An admin checks every application first.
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
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = TABS.some((item) => item.key === searchParams.get('tab')) ? searchParams.get('tab') : 'overview';
  const openTab = (key) => setSearchParams(key === 'overview' ? {} : { tab: key }, { replace: true });
  const [earningFilter, setEarningFilter] = useState('all');
  const [earningsShown, setEarningsShown] = useState(15);
  const [withdrawAmount, setWithdrawAmount] = useState('');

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

  // Codes, invitations and earnings change when other people act: keep them fresh.
  useAutoRefresh(load, { enabled: isAuthenticated && loaded, intervalMs: 30000 });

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
  const thisMonth = monthKey(now);
  const earnedThisMonth = sumOf(earnings.filter((e) => e.created_at && monthKey(e.created_at) === thisMonth));
  const customersSent = counted(referralEarnings).length;
  const codeUses = referrals.reduce((total, code) => total + (code.redemption_count || 0), 0);
  const upcomingEvents = events
    .filter((event) => UPCOMING_EVENTS.includes(event.status))
    .sort((a, b) => new Date(a.scheduled_for) - new Date(b.scheduled_for));
  const pastEvents = events.filter((event) => !UPCOMING_EVENTS.includes(event.status));
  const nextEvent = upcomingEvents.find((event) => new Date(event.scheduled_for).getTime() >= now) || null;

  // Per restaurant: what you earned there, how many customers you sent, whether a code is working.
  const statsFor = (vendorId) => {
    const rows = earnings.filter((e) => String(e.business_id) === String(vendorId));
    return {
      earned: sumOf(rows),
      customers: counted(rows.filter((e) => e.source_type === 'customer_referral')).length,
      liveCode: liveCodes.find((code) => String(code.vendor_id) === String(vendorId)) || null,
    };
  };
  const bestRestaurants = activePartners
    .map((partner) => ({ partner, ...statsFor(partner.vendor_id) }))
    .filter((row) => row.earned > 0)
    .sort((a, b) => b.earned - a.earned)
    .slice(0, 3);

  const steps = [
    { done: activePartners.length > 0, label: 'Partner with a restaurant or shop', tab: 'restaurants' },
    { done: referrals.length > 0, label: 'Get a code', tab: 'restaurants' },
    { done: codeUses > 0, label: 'Share it: a customer orders with your code', tab: 'codes' },
    { done: withdrawals.length > 0, label: 'Withdraw what you earned', tab: 'money' },
  ];
  const stepsLeft = steps.filter((step) => !step.done).length;

  const shownEarnings = earnings.filter((e) => (
    earningFilter === 'all'
    || (earningFilter === 'events' ? e.source_type !== 'customer_referral' : e.source_type === earningFilter)
  ));

  const searchPartners = (event) => {
    event.preventDefault();
    return run(async () => {
      // Kitchens, grocery shops and Marketplace shops: hosts work with all of them.
      const result = await searchHostBusinesses(partnerSearch.trim());
      setVendorCandidates((result.businesses || []).filter((vendor) => !partnerVendorIds.has(String(vendor.id))));
    }, 'Could not search restaurants and shops.');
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
    const amount = Number(withdrawAmount);
    return run(async () => {
      await requestHostWithdrawal({ amount_rwf: amount });
      setWithdrawAmount('');
      notify('Payout requested.');
    }, 'Could not request the payout.');
  };

  const stat = (label, value, hint) => (
    <div className={card}>
      <p className="text-xs text-stone-500">{label}</p>
      <p className="mt-1 text-xl font-black" data-no-translate>{value}</p>
      {hint && <p className="mt-1 text-xs text-stone-500">{hint}</p>}
    </div>
  );

  const invitationsBox = invitations.length > 0 && (
    <section className={`${card} border-amber-300`}>
      <h2 className="font-black">Invitations</h2>
      <div className="mt-3 space-y-2">
        {invitations.map((partner) => (
          <div key={partner.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm">
            <span className="min-w-0"><b data-no-translate>{partner.vendor_name || 'A restaurant'}</b> {`wants you as a host · ${termsText(partner.terms)}`}</span>
            <span className="flex gap-3">
              <button type="button" disabled={busy} onClick={() => run(() => acceptHostPartner(partner.id), 'Could not accept.')} className="font-bold text-green-700">Accept</button>
              <button type="button" disabled={busy} onClick={() => run(() => declineHostPartner(partner.id), 'Could not decline.')} className="font-bold text-red-700">Decline</button>
            </span>
          </div>
        ))}
      </div>
    </section>
  );

  const codeRow = (code) => (
    <div key={code.id} className="rounded-xl bg-stone-50 px-3 py-3">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-lg font-black tracking-widest" data-no-translate>{code.code || `${code.code_prefix}••••`}</span>
        <span className="flex gap-1">
          {code.code && <button type="button" onClick={() => copyCode(code)} aria-label="Copy code" className="p-2 rounded-lg hover:bg-stone-200"><Copy className="w-4 h-4" /></button>}
          {code.code && <button type="button" onClick={() => shareCode(code)} aria-label="Share code" className="p-2 rounded-lg hover:bg-stone-200"><Share2 className="w-4 h-4" /></button>}
        </span>
      </div>
      <p className="mt-1 text-xs text-stone-500 flex flex-wrap items-center gap-1">
        <span data-no-translate>{code.vendor_name}</span> · <Clock className="w-3 h-3" /> {timeLeft(code.expires_at, now)} · {`used ${code.redemption_count || 0} times`}
      </p>
    </div>
  );

  const eventRow = (event) => (
    <div key={event.id} className="rounded-xl bg-stone-50 px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <b className="min-w-0 truncate" data-no-translate>{event.title}</b>
        <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${EVENT_TONE[event.status] || 'bg-amber-100 text-amber-800'}`}>{EVENT_STATUS[event.status] || event.status}</span>
      </div>
      <p className="mt-1 text-xs text-stone-500">
        <span data-no-translate>{event.vendor_name}</span> · <span data-no-translate>{dateText(event.scheduled_for, true)}</span> · {event.actual_attendance != null ? `${event.actual_attendance} of ${event.expected_attendance} guests came` : `${event.expected_attendance} guests expected`}
      </p>
    </div>
  );

  return (
    <main className="max-w-5xl mx-auto px-4 py-8">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-widest text-[#8a5a3c]">Host</p>
          <h1 className="mt-1 text-3xl font-black text-[#1c120b] truncate" data-no-translate>{host.name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500">
            {host.location && <span className="inline-flex items-center gap-1"><MapPin className="w-3 h-3" /><span data-no-translate>{host.location}</span></span>}
            {host.approved_at && <span>{`Host since ${dateText(host.approved_at)}`}</span>}
          </p>
        </div>
        <Link to="/profile#my-accounts" className="shrink-0 text-sm font-bold text-[#542813] underline">My accounts</Link>
      </div>
      {error && <p className="mt-4 text-sm text-red-600">{error}</p>}

      <nav className="mt-6 flex gap-2 overflow-x-auto pb-1" aria-label="Host sections">
        {TABS.map(({ key, label, icon: Icon }) => {
          const badge = key === 'restaurants' ? invitations.length : key === 'codes' ? liveCodes.length : 0;
          return (
            <button
              key={key}
              type="button"
              onClick={() => openTab(key)}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-bold ${tab === key ? 'bg-[#542813] text-white' : 'border border-stone-300 bg-white text-stone-700'}`}
            >
              <Icon className="w-4 h-4" /> {label}
              {badge > 0 && <span className={`rounded-full px-1.5 text-xs ${tab === key ? 'bg-white text-[#542813]' : 'bg-amber-200 text-amber-900'}`} data-no-translate>{badge}</span>}
            </button>
          );
        })}
      </nav>

      {tab === 'overview' && (
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {stat('Ready to withdraw', formatRwf(summary.available_rwf))}
            {stat('Waiting', formatRwf((summary.pending_rwf || 0) + (summary.awaiting_business_rwf || 0)))}
            {stat('Paid to you', formatRwf(summary.paid_rwf))}
            {stat('Active partners', activePartners.length)}
            {stat('Earned this month', formatRwf(earnedThisMonth))}
            {stat('Customers you sent', customersSent)}
            {stat('Working codes', liveCodes.length)}
            {stat('Upcoming events', upcomingEvents.length)}
          </div>
          {summary.awaiting_business_rwf > 0 && (
            <p className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-sm text-stone-700">
              {`${formatRwf(summary.awaiting_business_rwf)} is waiting for the restaurant: it pays you from its KitchenLink earnings, and you can withdraw it once it has.`}
            </p>
          )}
          {summary.recovery_due_rwf > 0 && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              {formatRwf(summary.recovery_due_rwf)} from refunded orders will come out of your next payout.
            </p>
          )}

          {invitationsBox}

          {stepsLeft > 0 && (
            <section className={card}>
              <h2 className="font-black">Get started</h2>
              <ol className="mt-3 space-y-2">
                {steps.map((step) => (
                  <li key={step.label}>
                    <button type="button" onClick={() => openTab(step.tab)} className="flex w-full items-center gap-3 rounded-xl bg-stone-50 px-3 py-2 text-left text-sm">
                      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${step.done ? 'bg-green-600 text-white' : 'border-2 border-stone-300'}`}>
                        {step.done && <Check className="w-4 h-4" />}
                      </span>
                      <span className={step.done ? 'text-stone-400 line-through' : 'font-bold'}>{step.label}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className={card}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-black">My codes</h2>
                <button type="button" onClick={() => openTab('codes')} className="text-sm font-bold text-[#542813]">See all</button>
              </div>
              <div className="mt-3 space-y-2">
                {liveCodes.length === 0 && <p className="text-sm text-stone-500">No working codes. Press “Get a code” next to a restaurant.</p>}
                {liveCodes.slice(0, 2).map(codeRow)}
              </div>
            </section>

            <section className={card}>
              <h2 className="font-black">Next event</h2>
              <div className="mt-3 space-y-2">
                {nextEvent ? eventRow(nextEvent) : <p className="text-sm text-stone-500">No events coming up.</p>}
                <button type="button" onClick={() => openTab('events')} className="text-sm font-bold text-[#542813]">Plan an event</button>
              </div>
            </section>

            <section className={card}>
              <h2 className="font-black">Best restaurants</h2>
              <div className="mt-3 space-y-2">
                {bestRestaurants.length === 0 && <p className="text-sm text-stone-500">Your restaurants show here once you earn from them.</p>}
                {bestRestaurants.map((row) => (
                  <div key={row.partner.id} className="flex items-center justify-between gap-2 rounded-xl bg-stone-50 px-3 py-2 text-sm">
                    <span className="min-w-0 truncate"><b data-no-translate>{row.partner.vendor_name || 'Restaurant'}</b> · {`${row.customers} customers`}</span>
                    <b className="shrink-0" data-no-translate>{formatRwf(row.earned)}</b>
                  </div>
                ))}
              </div>
            </section>

            <section className={card}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-black">Latest earnings</h2>
                <button type="button" onClick={() => openTab('money')} className="text-sm font-bold text-[#542813]">See all</button>
              </div>
              <div className="mt-3 space-y-2">
                {earnings.length === 0 && <p className="text-sm text-stone-500">No earnings yet.</p>}
                {earnings.slice(0, 4).map((earning) => (
                  <div key={String(earning.id || earning._id)} className="flex items-center justify-between gap-2 rounded-xl bg-stone-50 px-3 py-2 text-sm">
                    <span className="min-w-0 truncate">{EARNING_SOURCE[earning.source_type] || 'Earning'} · <span data-no-translate>{earning.business_name}</span></span>
                    <b className={`shrink-0 ${earning.status === 'reversed' ? 'text-stone-400 line-through' : ''}`} data-no-translate>{formatRwf(earning.amount_rwf)}</b>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}

      {tab === 'restaurants' && (
        <div className="mt-4 space-y-4">
          {invitationsBox}
          <section className={card}>
            <h2 className="font-black">My restaurants and shops</h2>
            <p className="text-xs text-stone-500 mt-1">Get a code for a restaurant and share it. A code works for 24 hours and for many customers.</p>
            <div className="mt-3 space-y-2">
              {activePartners.length === 0 && <p className="text-sm text-stone-500">No active restaurants yet. Find one below.</p>}
              {activePartners.map((partner) => {
                const stats = statsFor(partner.vendor_id);
                return (
                  <div key={partner.id} className="rounded-xl bg-stone-50 px-3 py-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate"><b data-no-translate>{partner.vendor_name || 'Restaurant'}</b> · {partner.vendor_kind || 'Kitchen'} · {termsText(partner.terms)}</span>
                      <button type="button" disabled={busy} onClick={() => generateCode(partner)} className="shrink-0 font-bold text-[#542813]">Get a code</button>
                    </div>
                    <p className="mt-1 text-xs text-stone-500">
                      {`${formatRwf(stats.earned)} earned · ${stats.customers} customers`}
                      {partner.start_at && <>{' · '}{`Partner since ${dateText(partner.start_at)}`}</>}
                      {stats.liveCode && <>{' · '}<span className="font-mono font-bold">{`Code ${stats.liveCode.code || stats.liveCode.code_prefix} working`}</span></>}
                    </p>
                  </div>
                );
              })}
              {otherPartners.map((partner) => (
                <p key={partner.id} className="rounded-xl bg-stone-50 px-3 py-2 text-sm text-stone-600">
                  <b data-no-translate>{partner.vendor_name || 'Restaurant'}</b> · {PARTNER_STATUS[partner.status] || partner.status}
                </p>
              ))}
            </div>
          </section>
          <section className={card}>
            <h2 className="font-black">Find a restaurant or shop</h2>
            <p className="text-xs text-stone-500 mt-1">Ask a restaurant or shop to work with you. It sees the share you ask for and accepts or declines.</p>
            <form onSubmit={searchPartners} className="mt-3 flex gap-2">
              <input value={partnerSearch} onChange={(event) => setPartnerSearch(event.target.value)} minLength="2" required placeholder="Find a restaurant or shop" className={`min-w-0 flex-1 ${input}`} />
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
                      <span className="min-w-0 truncate"><span data-no-translate>{vendor.name}</span> · {vendor.kind}</span>
                      <button type="button" disabled={busy} onClick={() => requestPartner(vendor)} className="shrink-0 font-bold text-[#542813]">Ask to partner</button>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {tab === 'codes' && (
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            {stat('Working codes', liveCodes.length)}
            {stat('Times your codes were used', codeUses)}
          </div>
          <section className={card}>
            <h2 className="font-black">My codes</h2>
            <p className="text-xs text-stone-500 mt-1">Customers enter your code at checkout. It does not change their price.</p>
            <div className="mt-3 space-y-2">
              {liveCodes.length === 0 && <p className="text-sm text-stone-500">No working codes. Press “Get a code” next to a restaurant.</p>}
              {liveCodes.map(codeRow)}
              {activePartners.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {activePartners.filter((partner) => !statsFor(partner.vendor_id).liveCode).map((partner) => (
                    <button key={partner.id} type="button" disabled={busy} onClick={() => generateCode(partner)} className="rounded-full border border-stone-300 px-3 py-1.5 text-xs font-bold text-[#542813]">
                      {'Get a code'}<span data-no-translate>{` · ${partner.vendor_name || 'Restaurant'}`}</span>
                    </button>
                  ))}
                </div>
              )}
              {oldCodes.length > 0 && (
                <details className="text-sm">
                  <summary className="cursor-pointer text-stone-500">Old codes</summary>
                  <div className="mt-2 space-y-1">
                    {oldCodes.map((code) => (
                      <p key={code.id} className="text-xs text-stone-500"><span className="font-mono" data-no-translate>{code.code || `${code.code_prefix}••••`}</span> · <span data-no-translate>{code.vendor_name}</span> · {`used ${code.redemption_count || 0} times`}</p>
                    ))}
                  </div>
                </details>
              )}
            </div>
          </section>
        </div>
      )}

      {tab === 'events' && (
        <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className={card}>
            <h2 className="font-black">Plan an event</h2>
            <p className="text-xs text-stone-500 mt-1">Events are paid on their own, after the restaurant and KitchenLink confirm them.</p>
            <form onSubmit={submitEvent} className="mt-3 space-y-2">
              <select name="vendor_id" required className={input}>
                <option value="">Choose a restaurant</option>
                {activePartners.map((partner) => <option key={partner.id} value={partner.vendor_id} data-no-translate>{partner.vendor_name || 'Restaurant'}</option>)}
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
              {activePartners.length === 0 && <p className="text-xs text-stone-500">Partner with a restaurant first.</p>}
            </form>
          </section>
          <section className={card}>
            <h2 className="font-black">Coming up</h2>
            <div className="mt-3 space-y-2">
              {upcomingEvents.length === 0 && <p className="text-sm text-stone-500">No events coming up.</p>}
              {upcomingEvents.map(eventRow)}
            </div>
            {pastEvents.length > 0 && (
              <>
                <h2 className="mt-5 font-black">Past events</h2>
                <div className="mt-3 space-y-2">{pastEvents.map(eventRow)}</div>
              </>
            )}
          </section>
        </div>
      )}

      {tab === 'money' && (
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {stat('Ready to withdraw', formatRwf(summary.available_rwf))}
            {stat('Waiting', formatRwf((summary.pending_rwf || 0) + (summary.awaiting_business_rwf || 0)))}
            {stat('From customers you sent', formatRwf(sumOf(referralEarnings)))}
            {stat('From events', formatRwf(sumOf(eventEarnings)))}
          </div>
          {summary.recovery_due_rwf > 0 && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              {formatRwf(summary.recovery_due_rwf)} from refunded orders will come out of your next payout.
            </p>
          )}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className={card}>
              <h2 className="font-black">Withdraw</h2>
              <p className="text-xs text-stone-500 mt-1">Paid to the mobile money number on your host account.</p>
              <form onSubmit={requestWithdrawal} className="mt-3 flex gap-2">
                <input name="amount" type="number" min="1" max={summary.available_rwf} required value={withdrawAmount} onChange={(event) => setWithdrawAmount(event.target.value)} placeholder="Amount (RWF)" className={`min-w-0 flex-1 ${input}`} />
                <button disabled={busy || summary.available_rwf <= 0} className={primary}>Withdraw</button>
              </form>
              {summary.available_rwf > 0 && (
                <button type="button" onClick={() => setWithdrawAmount(String(summary.available_rwf))} className="mt-2 text-sm font-bold text-[#542813]">Withdraw all</button>
              )}
              <h3 className="mt-5 text-sm font-black">Payouts</h3>
              <div className="mt-2 space-y-2">
                {withdrawals.length === 0 && <p className="text-sm text-stone-500">No payouts yet.</p>}
                {withdrawals.map((withdrawal) => (
                  <div key={withdrawal.id} className="rounded-xl bg-stone-50 px-3 py-2 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span>{`Payout ${formatRwf(withdrawal.amount_rwf)}`}</span>
                      <b className={WITHDRAWAL_TONE[withdrawal.status] || ''}>{WITHDRAWAL_STATUS[withdrawal.status] || withdrawal.status}</b>
                    </div>
                    <p className="mt-1 text-xs text-stone-500">
                      <span data-no-translate>{dateText(withdrawal.created_at, true)}</span>
                      {withdrawal.reference && <> · <span data-no-translate>{withdrawal.reference}</span></>}
                      {withdrawal.recovery_rwf > 0 && <span>{` · ${formatRwf(withdrawal.recovery_rwf)} kept back for refunds`}</span>}
                    </p>
                    {withdrawal.status === 'failed' && withdrawal.failure_reason && <p className="mt-1 text-xs text-red-700">{withdrawal.failure_reason}</p>}
                  </div>
                ))}
              </div>
            </section>
            <section className={card}>
              <h2 className="font-black">Earnings and payouts</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {EARNING_FILTERS.map((filter) => (
                  <button key={filter.key} type="button" onClick={() => { setEarningFilter(filter.key); setEarningsShown(15); }} className={`rounded-full px-3 py-1 text-xs font-bold ${earningFilter === filter.key ? 'bg-[#542813] text-white' : 'border border-stone-300'}`}>{filter.label}</button>
                ))}
              </div>
              <div className="mt-3 space-y-2">
                {shownEarnings.length === 0 && <p className="text-sm text-stone-500">No earnings yet.</p>}
                {shownEarnings.slice(0, earningsShown).map((earning) => (
                  <div key={String(earning.id || earning._id)} className="rounded-xl bg-stone-50 px-3 py-2 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate">{EARNING_SOURCE[earning.source_type] || 'Earning'} · <span data-no-translate>{earning.business_name}</span></span>
                      <b className={`shrink-0 ${earning.status === 'reversed' ? 'text-stone-400 line-through' : ''}`} data-no-translate>{formatRwf(earning.amount_rwf)}</b>
                    </div>
                    <p className="mt-1 text-xs text-stone-500">
                      <span data-no-translate>{dateText(earning.created_at)}</span> · {earning.waiting_for_business ? 'Waiting for the restaurant' : (EARNING_STATUS[earning.status] || earning.status)}
                    </p>
                  </div>
                ))}
                {shownEarnings.length > earningsShown && (
                  <button type="button" onClick={() => setEarningsShown((count) => count + 15)} className="text-sm font-bold text-[#542813]">Show more</button>
                )}
              </div>
            </section>
          </div>
        </div>
      )}
    </main>
  );
}
