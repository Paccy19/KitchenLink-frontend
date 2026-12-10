import React, { useState } from 'react';
import { Repeat, Check, X } from 'lucide-react';
import { answerSubstitution } from '../../api/endpoints';

/**
 * Groceries, "ask me first": an item ran out and the shop offers another.
 * The customer says yes (packed instead, never for more) or no (taken off
 * and refunded). The shop waits for the answer before packing the order.
 */
export default function SubstitutionQuestions({ order, onAnswered }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const questions = order.items.filter((i) => !i.cancelled && i.proposedSubstitute);
  if (!questions.length) return null;
  const answer = async (item, accept) => {
    setBusy(`${item.lineId}:${accept}`);
    setError('');
    try {
      await answerSubstitution(order.id, item.lineId, accept);
      onAnswered?.();
    } catch (e) {
      setError(e.message || 'Could not send your answer. Try again.');
    } finally {
      setBusy('');
    }
  };
  return (
    <div className="mt-4 space-y-3">
      {questions.map((item) => {
        const offer = item.proposedSubstitute;
        const cheaper = offer.subtotal < item.subtotal;
        return (
          <div key={item.lineId} className="rounded-3xl border-2 border-amber-300 bg-amber-50 p-5 text-sm text-[#3d1b0c]">
            <p className="font-black flex items-center gap-1.5"><Repeat className="w-4 h-4" /> Can we replace an item?</p>
            <p className="mt-1">
              <b>{item.quantityLabel || `${item.quantity}×`} {item.name}</b> ran out. The shop can pack <b>{offer.quantityLabel} {offer.name}</b> instead.
            </p>
            <p className="mt-1 text-stone-600">
              {cheaper
                ? `It costs ${(item.subtotal - Math.min(item.subtotal, offer.subtotal)).toLocaleString()} RWF less${order.payment?.status === 'paid' ? ': we refund you the difference' : ''}.`
                : 'You pay the same as before, never more.'}
              {' '}If you say no, it comes off your order{order.payment?.status === 'paid' ? ' and you get your money back' : ''}.
            </p>
            {error && <p className="mt-2 text-xs font-bold text-red-700">{error}</p>}
            <div className="mt-3 flex gap-2">
              <button type="button" disabled={Boolean(busy)} onClick={() => answer(item, true)} className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2b1206] text-white font-bold py-2.5 disabled:opacity-60">
                <Check className="w-4 h-4" /> {busy === `${item.lineId}:true` ? 'Sending…' : 'Yes, replace it'}
              </button>
              <button type="button" disabled={Boolean(busy)} onClick={() => answer(item, false)} className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white font-bold py-2.5 disabled:opacity-60">
                <X className="w-4 h-4" /> {busy === `${item.lineId}:false` ? 'Sending…' : 'No, refund me'}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
