import React, { useState } from 'react';
import { Star } from 'lucide-react';
import { reviewOrder } from '../../api/endpoints';

/**
 * After a delivered order: rate the kitchen or shop (1–5 stars and an
 * optional comment), once. Shows the rating given when there is one.
 */
export default function OrderReviewCard({ order }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(null);
  const given = sent || order.myReview;
  const who = order.service === 'grocery' ? 'the shop' : 'the kitchen';

  if (given) {
    return (
      <div className="mb-8 rounded-3xl border border-[#ebd7c5] bg-[#faf6f2] p-5 text-sm text-[#3d1b0c]">
        <p className="font-bold flex items-center gap-1.5">
          <Star className="w-4 h-4 fill-amber-400 text-amber-400" /> You rated this order {given.rating} / 5
        </p>
        {given.comment && <p className="mt-1 text-stone-600">"{given.comment}"</p>}
      </div>
    );
  }
  const send = async () => {
    setBusy(true);
    setError('');
    try {
      await reviewOrder(order.id, { rating, comment: comment.trim() || undefined });
      setSent({ rating, comment: comment.trim() });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mb-8 rounded-3xl border border-stone-200 bg-white p-5 space-y-3">
      <p className="font-black text-gray-900">How was it? Rate {who}.</p>
      <div className="flex gap-1" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n === 1 ? '' : 's'}`} onClick={() => setRating(n)}>
            <Star className={`w-7 h-7 ${n <= rating ? 'fill-amber-400 text-amber-400' : 'text-stone-300'}`} />
          </button>
        ))}
      </div>
      <textarea className="w-full rounded-2xl border border-stone-200 p-3 text-sm" rows={2} maxLength={1000} placeholder="A few words (optional)" value={comment} onChange={(e) => setComment(e.target.value)} />
      {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
      <button type="button" disabled={!rating || busy} onClick={send} className="px-5 py-2.5 rounded-2xl bg-[#2b1206] text-white font-bold text-sm disabled:opacity-50">
        {busy ? 'Sending…' : 'Send'}
      </button>
    </div>
  );
}
