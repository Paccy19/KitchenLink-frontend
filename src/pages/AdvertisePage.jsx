import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ImagePlus, LogIn, Megaphone, Smartphone, Timer } from 'lucide-react';
import { advertsApi } from '../api/endpoints';
import { formatRwf } from '../api/normalize';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/common/Toast';
import ModalPortal from '../components/common/ModalPortal';
import { ErrorState } from '../components/common/EmptyState';
import { shrinkImage } from '../utils/shrinkImage';
import { useLanguage } from '../i18n/LanguageContext';
import { sanitizePhoneInput } from '../utils/validation';

const SERVICES = [
  { key: 'food', label: 'Food (home page)' },
  { key: 'grocery', label: 'Groceries' },
  { key: 'marketplace', label: 'Marketplace' },
  { key: 'taxi', label: 'Taxi' },
];
const serviceLabel = (key) => SERVICES.find((s) => s.key === key)?.label || key;

const STATUS = {
  pending_review: { label: 'Waiting for approval', tone: 'bg-amber-100 text-amber-800' },
  awaiting_payment: { label: 'Approved: pay to start', tone: 'bg-emerald-100 text-emerald-800' },
  payment_pending: { label: 'Approve the payment on your phone', tone: 'bg-amber-100 text-amber-800' },
  running: { label: 'Showing now', tone: 'bg-emerald-600 text-white' },
  paused: { label: 'Paused by KitchenLink', tone: 'bg-stone-200 text-stone-700' },
  ended: { label: 'Finished', tone: 'bg-stone-200 text-stone-700' },
  rejected: { label: 'Not approved', tone: 'bg-rose-100 text-rose-700' },
};

const day = (iso) => (iso ? new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const input = 'w-full rounded-2xl border border-stone-200 bg-white px-3 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#b5652b]/40';

/**
 * Advertise here: anyone with an account asks to show their picture and a few
 * words in a service's hero, where it takes turns with the other adverts every
 * 5 seconds. KitchenLink approves it first, then they pay the server's price
 * (RWF 3,000 a week) by mobile money and it runs for the weeks paid.
 */
export default function AdvertisePage() {
  const { isAuthenticated, openAuthModal } = useAuth();
  const { data: terms } = useQuery({ queryKey: ['advert-terms'], queryFn: advertsApi.terms, staleTime: 10 * 60 * 1000 });
  const week = terms?.price_per_week_rwf;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 animate-fade-in">
      <div className="rounded-[1.75rem] bg-[#2b1206] text-white p-6 sm:p-8">
        <p className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-wide text-[#f3c48f]"><Megaphone className="w-4 h-4" /> Advertise here</p>
        <h1 className="mt-2 font-display text-3xl sm:text-4xl">Show your product to everyone who opens KitchenLink</h1>
        <p className="mt-2 text-sm sm:text-base text-white/80 max-w-2xl">
          Your picture and a few words show at the top of Food, Groceries, the Marketplace or Taxi, taking turns with the other adverts every 5 seconds.
        </p>
        {week ? <p className="mt-4 inline-block rounded-full bg-white/10 px-4 py-2 font-black" data-testid="advert-price">{`${formatRwf(week)} a week`}</p> : null}
        <ol className="mt-5 grid gap-3 sm:grid-cols-3 text-sm">
          <li className="rounded-2xl bg-white/10 p-3"><span className="font-black">1. Send your advert.</span> A picture, a title and a few words.</li>
          <li className="rounded-2xl bg-white/10 p-3"><span className="font-black">2. KitchenLink checks it.</span> You get a message when it is approved.</li>
          <li className="rounded-2xl bg-white/10 p-3"><span className="font-black">3. Pay by mobile money.</span> It shows at once, for the weeks you paid.</li>
        </ol>
      </div>

      {!isAuthenticated ? (
        <div className="mt-5 rounded-3xl bg-white border border-stone-200 p-8 text-center">
          <p className="font-extrabold text-gray-900">Sign in to advertise</p>
          <p className="mt-1 text-sm text-stone-500">Your adverts and payments are kept in your account.</p>
          <button type="button" onClick={openAuthModal} className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#2b1206] text-white font-bold text-sm">
            <LogIn className="w-4 h-4" /> Sign in
          </button>
        </div>
      ) : (
        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-start">
          <AdvertForm terms={terms} />
          <MyAdverts />
        </div>
      )}
    </div>
  );
}

/** The request: where, picture, title, a few words, how many weeks (and a link under More details). */
function AdvertForm({ terms }) {
  const toast = useToast();
  const { t } = useLanguage();
  const client = useQueryClient();
  const [params] = useSearchParams();
  const first = SERVICES.some((s) => s.key === params.get('service')) ? params.get('service') : 'marketplace';
  const blank = { service: first, title: '', text: '', weeks: 1, link: '' };
  const [form, setForm] = useState(blank);
  const [picture, setPicture] = useState('');
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const maxWeeks = terms?.max_weeks || 12;

  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setPicture(await shrinkImage(file));
    } catch (err) {
      toast.error(err.message);
    }
  };

  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await advertsApi.submit({ ...form, weeks: Number(form.weeks), image_base64: picture || undefined });
      toast.success(t('Sent. KitchenLink will check it and let you know.'));
      setForm(blank);
      setPicture('');
      client.invalidateQueries({ queryKey: ['my-adverts'] });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={send} className="rounded-3xl bg-white border border-stone-200 p-5 space-y-3" data-testid="advert-form">
      <h2 className="font-extrabold text-lg text-[#2b1206]">Your advert</h2>
      <label className="block">
        <span className="block text-xs font-bold text-stone-500 mb-1">Where it shows</span>
        <select value={form.service} onChange={set('service')} className={input}>
          {SERVICES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
      </label>
      <label className="block cursor-pointer">
        <span className="block text-xs font-bold text-stone-500 mb-1">Picture</span>
        {picture ? (
          <img src={picture} alt="" className="w-full h-40 object-cover rounded-2xl" />
        ) : (
          <span className="flex h-32 items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-stone-200 text-sm font-bold text-stone-500"><ImagePlus className="w-5 h-5" /> Add a picture</span>
        )}
        <input type="file" accept="image/*" onChange={pick} className="sr-only" />
      </label>
      <label className="block">
        <span className="block text-xs font-bold text-stone-500 mb-1">Title</span>
        <input value={form.title} onChange={set('title')} maxLength={60} required placeholder="Handmade baskets" className={input} />
      </label>
      <label className="block">
        <span className="block text-xs font-bold text-stone-500 mb-1">A few words under it</span>
        <input value={form.text} onChange={set('text')} maxLength={160} placeholder="Woven in Huye. Delivered in Kigali." className={input} />
      </label>
      <label className="block">
        <span className="block text-xs font-bold text-stone-500 mb-1">How many weeks</span>
        <input type="number" min={1} max={maxWeeks} value={form.weeks} onChange={set('weeks')} required className={input} />
        {terms?.price_per_week_rwf ? <span className="mt-1 block text-xs text-stone-500">{`${formatRwf(terms.price_per_week_rwf)} a week. You see the total before you pay.`}</span> : null}
      </label>
      <button type="button" onClick={() => setMore((v) => !v)} className="text-xs font-bold text-[#b5652b]">{more ? 'Fewer details' : 'More details (optional)'}</button>
      {more && (
        <label className="block">
          <span className="block text-xs font-bold text-stone-500 mb-1">Opens when tapped</span>
          <input value={form.link} onChange={set('link')} maxLength={500} placeholder="/vendor/… or https://…" className={input} />
          <span className="mt-1 block text-xs text-stone-500">Your shop or product page on KitchenLink, or your own https:// site.</span>
        </label>
      )}
      <button type="submit" disabled={busy || !picture || !form.title.trim()} className="w-full px-4 py-3 rounded-2xl bg-[#2b1206] text-white font-bold text-sm disabled:opacity-50">
        {busy ? '…' : 'Send for approval'}
      </button>
    </form>
  );
}

/** The customer's adverts: where each stands, and pay / withdraw when the server allows it. */
function MyAdverts() {
  const toast = useToast();
  const { t } = useLanguage();
  const client = useQueryClient();
  const [paying, setPaying] = useState(null);
  const { data, error, refetch, isPending } = useQuery({
    queryKey: ['my-adverts'],
    queryFn: advertsApi.mine,
    // Every 4 s while a payment waits on the phone, else every 30 s (approval news).
    refetchInterval: (q) => (q.state.data?.adverts?.some((a) => a.status === 'payment_pending') ? 4000 : 30000),
  });
  const run = async (fn, done) => {
    try {
      await fn();
      if (done) toast.success(done);
    } catch (err) {
      toast.error(err.message);
    } finally {
      client.invalidateQueries({ queryKey: ['my-adverts'] });
    }
  };

  if (error) return <ErrorState message={error.message} onRetry={refetch} />;
  if (isPending) return <div className="h-64 rounded-3xl bg-stone-100 animate-pulse" />;
  const adverts = data?.adverts ?? [];

  return (
    <section className="rounded-3xl bg-white border border-stone-200 p-5" data-testid="my-adverts">
      <h2 className="font-extrabold text-lg text-[#2b1206]">My adverts</h2>
      {!adverts.length && <p className="mt-2 text-sm text-stone-500">Nothing yet. Your adverts show here with where they stand.</p>}
      <ul className="mt-3 space-y-3">
        {adverts.map((a) => {
          const st = STATUS[a.status] || { label: a.status, tone: 'bg-stone-100 text-stone-700' };
          return (
            <li key={a.id} className="rounded-2xl border border-stone-200 overflow-hidden">
              <div className="flex gap-3 p-3">
                <img src={a.image_url} alt="" className="w-20 h-20 rounded-xl object-cover flex-shrink-0 bg-stone-100" />
                <div className="min-w-0 flex-1">
                  <p className="font-extrabold text-sm text-[#2b1206] truncate">{a.title}</p>
                  <p className="text-xs text-stone-500">{`${serviceLabel(a.service)} · ${a.weeks} week${a.weeks === 1 ? '' : 's'} · ${formatRwf(a.price_rwf)}`}</p>
                  <span className={`mt-1.5 inline-block rounded-full px-2.5 py-0.5 text-[11px] font-black ${st.tone}`}>{st.label}</span>
                  {a.status === 'running' && a.ends_at && <p className="mt-1 text-xs text-stone-500 inline-flex items-center gap-1"><Timer className="w-3.5 h-3.5" /> <span>{`Until ${day(a.ends_at)}`}</span></p>}
                  {a.status === 'rejected' && a.reject_reason && <p className="mt-1 text-xs text-rose-700">{a.reject_reason}</p>}
                </div>
              </div>
              {(a.can_pay || a.can_withdraw || a.status === 'payment_pending') && (
                <div className="flex flex-wrap gap-2 border-t border-stone-100 px-3 py-2">
                  {a.can_pay && <button type="button" onClick={() => setPaying(a)} className="px-3 py-2 rounded-xl bg-[#2b1206] text-white font-bold text-xs inline-flex items-center gap-1.5"><Smartphone className="w-4 h-4" /> <span>{`Pay ${formatRwf(a.price_rwf)}`}</span></button>}
                  {a.status === 'payment_pending' && <button type="button" onClick={() => run(() => advertsApi.checkPayment(a.id))} className="px-3 py-2 rounded-xl bg-stone-100 font-bold text-xs">I approved it: check again</button>}
                  {a.can_withdraw && <button type="button" onClick={() => window.confirm(t('Cancel this advert?')) && run(() => advertsApi.withdraw(a.id), t('Cancelled.'))} className="px-3 py-2 rounded-xl bg-stone-100 font-bold text-xs">Cancel this advert</button>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-xs text-stone-500 flex flex-wrap items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-emerald-600" /> <span>See how it looks:</span> <Link to="/groceries" className="font-bold text-[#b5652b]">Groceries</Link> <Link to="/marketplace" className="font-bold text-[#b5652b]">Marketplace</Link></p>
      {paying && (
        <PayDialog
          advert={paying}
          onClose={() => setPaying(null)}
          onPay={(phone) => run(async () => {
            const res = await advertsApi.pay(paying.id, phone);
            toast.success(t(res.payment_status === 'paid' ? 'Paid. Your advert is showing now.' : 'Approve the payment on your phone.'));
          })}
        />
      )}
    </section>
  );
}

/** Mobile money for an approved advert: the server's price, to this number. */
function PayDialog({ advert, onClose, onPay }) {
  const { user } = useAuth();
  const [phone, setPhone] = useState(() => sanitizePhoneInput(user?.phone || ''));
  useEffect(() => {
    if (user?.phone) setPhone((current) => current || sanitizePhoneInput(user.phone));
  }, [user?.phone]);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      await onPay(phone);
      onClose();
    } finally {
      setBusy(false);
    }
  };
  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-4" onClick={(e) => e.target === e.currentTarget && onClose()}>
        <div role="dialog" aria-modal="true" aria-label="Pay for your advert" className="w-full max-w-md rounded-3xl bg-white p-5 space-y-3">
          <h2 className="font-extrabold text-lg text-gray-900">Pay for your advert</h2>
          <p className="text-sm text-stone-600">{`You pay ${formatRwf(advert.price_rwf)} by Mobile Money for ${advert.weeks} week${advert.weeks === 1 ? '' : 's'}. It starts as soon as the payment arrives.`}</p>
          <label className="block">
            <span className="block text-xs font-bold text-stone-500 mb-1">Mobile money number</span>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="07XXXXXXXX" className={input} />
          </label>
          <div className="flex gap-2 justify-end pt-1">
            <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl bg-stone-100 font-bold text-sm">Back</button>
            <button type="button" disabled={busy || phone.trim().length < 10} onClick={submit} className="px-4 py-2.5 rounded-xl bg-[#2b1206] text-white font-bold text-sm disabled:opacity-50">{busy ? '…' : 'Pay'}</button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
