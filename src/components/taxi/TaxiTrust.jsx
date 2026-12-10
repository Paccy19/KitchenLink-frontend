import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, Send, Smartphone, Star } from 'lucide-react';
import ModalPortal from '../common/ModalPortal';
import { taxiApi } from '../../api/taxiApi';
import { useToast } from '../common/Toast';
import { rwf } from './TaxiShell';
import { useAuth } from '../../context/AuthContext';
import { sanitizePhoneInput } from '../../utils/validation';

/** A dialog box in the Taxi style. */
export function TaxiDialog({ title, onClose, children }) {
  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-4" onClick={(e) => e.target === e.currentTarget && onClose()}>
        <div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-md max-h-[90vh] overflow-auto rounded-3xl bg-white p-5 space-y-3">
          <h2 className="font-extrabold text-lg text-gray-900">{title}</h2>
          {children}
        </div>
      </div>
    </ModalPortal>
  );
}

/**
 * Confirming a seat (or paying again): mobile money through KitchenLink
 * (held until the ride ends) or cash to the driver in the car.
 */
export function PaymentDialog({ amount, title = 'Confirm your seat', onClose, onSubmit }) {
  const { user } = useAuth();
  const [method, setMethod] = useState('mobile_money');
  // Starts with the account's number, like food checkout; the rider can change it.
  const [phone, setPhone] = useState(() => sanitizePhoneInput(user?.phone || ''));
  useEffect(() => {
    if (user?.phone) setPhone((current) => current || sanitizePhoneInput(user.phone));
  }, [user?.phone]);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      await onSubmit({ paymentMethod: method, phone });
      onClose();
    } finally {
      setBusy(false);
    }
  };
  const option = (value, Icon, label, hint) => (
    <button type="button" onClick={() => setMethod(value)} className={`w-full flex items-start gap-3 rounded-2xl border p-3 text-left ${method === value ? 'border-[#2b1206] bg-[#faf6f2] ring-2 ring-[#2b1206]/15' : 'border-stone-200'}`}>
      <Icon className="w-5 h-5 text-[#b5652b] mt-0.5" />
      <span><span className="block text-sm font-extrabold text-gray-900">{label}</span><span className="block text-xs text-stone-500">{hint}</span></span>
    </button>
  );
  return (
    <TaxiDialog title={title} onClose={onClose}>
      <p className="text-sm text-stone-600">You contribute <span className="font-black text-[#2b1206]">{rwf(amount)}</span>.</p>
      {option('mobile_money', Smartphone, 'Mobile money now', 'KitchenLink keeps it safe and pays the driver after the ride. Refunded if the driver cancels.')}
      {option('cash', Banknote, 'Cash in the car', 'Pay the driver when you get in.')}
      {method === 'mobile_money' && (
        <label className="block">
          <span className="block text-xs font-bold text-stone-500 mb-1">Mobile money number</span>
          <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="07XXXXXXXX" className="w-full rounded-2xl border border-stone-200 px-3 py-3 text-sm" />
        </label>
      )}
      <div className="flex gap-2 justify-end pt-1">
        <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl bg-stone-100 font-bold text-sm">Back</button>
        <button type="button" disabled={busy || (method === 'mobile_money' && phone.trim().length < 10)} onClick={submit} className="px-4 py-2.5 rounded-xl bg-[#2b1206] text-white font-bold text-sm disabled:opacity-50">{busy ? '…' : method === 'cash' ? 'Confirm' : 'Confirm and pay'}</button>
      </div>
    </TaxiDialog>
  );
}

/** Stars (1-5) and a comment, once after the ride. */
export function RateDialog({ who, onClose, onSubmit }) {
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <TaxiDialog title={`Rate your ${who}`} onClose={onClose}>
      <div className="flex gap-1" role="radiogroup" aria-label="Stars">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} star${n === 1 ? '' : 's'}`} onClick={() => setStars(n)}>
            <Star className={`w-8 h-8 ${n <= stars ? 'fill-amber-400 text-amber-400' : 'text-stone-300'}`} />
          </button>
        ))}
      </div>
      <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} rows={3} placeholder="Anything to add? (optional)" className="w-full rounded-2xl border border-stone-200 px-3 py-2 text-sm" />
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl bg-stone-100 font-bold text-sm">Later</button>
        <button type="button" disabled={!stars || busy} onClick={async () => { setBusy(true); try { await onSubmit(stars, comment); onClose(); } finally { setBusy(false); } }} className="px-4 py-2.5 rounded-xl bg-[#2b1206] text-white font-bold text-sm disabled:opacity-50">Send</button>
      </div>
    </TaxiDialog>
  );
}

/** Messages between passenger and driver: phone numbers are hidden by KitchenLink. */
export function ChatPanel({ bookingId, title = 'Messages' }) {
  const toast = useToast();
  const client = useQueryClient();
  const [text, setText] = useState('');
  const end = useRef(null);
  const { data } = useQuery({ queryKey: ['taxi', 'messages', bookingId], queryFn: () => taxiApi.messages(bookingId), refetchInterval: 10000 });
  const messages = data?.messages ?? [];
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [messages.length]);
  const send = async (event) => {
    event.preventDefault();
    if (!text.trim()) return;
    try {
      const next = await taxiApi.sendMessage(bookingId, text.trim());
      client.setQueryData(['taxi', 'messages', bookingId], next);
      setText('');
    } catch (e) {
      toast.error(e.message);
    }
  };
  return (
    <div className="rounded-3xl bg-white border border-stone-200 p-4 space-y-2">
      <p className="font-extrabold text-sm text-gray-900">{title}</p>
      <div className="max-h-64 overflow-auto space-y-1.5">
        {messages.length === 0 ? <p className="text-xs text-stone-500">No messages yet. Phone numbers are hidden: talk here.</p> : messages.map((m, i) => (
          <div key={i} className={`flex ${m.mine ? 'justify-end' : 'justify-start'}`}>
            <p className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${m.mine ? 'bg-[#2b1206] text-white' : 'bg-stone-100 text-gray-900'}`}>{m.body}</p>
          </div>
        ))}
        <div ref={end} />
      </div>
      {data?.can_message !== false && (
        <form onSubmit={send} className="flex gap-2">
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Write a message" className="flex-1 rounded-2xl border border-stone-200 px-3 py-2 text-sm" aria-label="Message" />
          <button type="submit" aria-label="Send" className="w-10 h-10 rounded-2xl bg-[#2b1206] text-white flex items-center justify-center"><Send className="w-4 h-4" /></button>
        </form>
      )}
    </div>
  );
}

export const REPORT_CATEGORIES = [
  ['unsafe_driving', 'Unsafe driving'],
  ['harassment', 'Harassment or rude behaviour'],
  ['wrong_vehicle', 'Not the car or person shown'],
  ['no_show', 'Did not show up'],
  ['overcharging', 'Asked for more money'],
  ['payment', 'A payment problem'],
  ['other', 'Something else'],
];

export function ReportDialog({ bookingId, onClose }) {
  const toast = useToast();
  const [category, setCategory] = useState('unsafe_driving');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      const r = await taxiApi.report(bookingId, category, details);
      toast.success(`Report ${r.reference} sent. KitchenLink will look into it.`);
      onClose();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <TaxiDialog title="Report a problem" onClose={onClose}>
      <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full rounded-2xl border border-stone-200 px-3 py-3 text-sm bg-white">
        {REPORT_CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={2000} rows={4} placeholder="What happened?" className="w-full rounded-2xl border border-stone-200 px-3 py-2 text-sm" />
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl bg-stone-100 font-bold text-sm">Back</button>
        <button type="button" disabled={busy || details.trim().length < 5} onClick={send} className="px-4 py-2.5 rounded-xl bg-red-600 text-white font-bold text-sm disabled:opacity-50">Send report</button>
      </div>
    </TaxiDialog>
  );
}
