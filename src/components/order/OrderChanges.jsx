import React, { useState } from 'react';
import { Minus, Trash2, Plus, Loader2, CheckCircle2, Clock, XCircle, Pencil } from 'lucide-react';

const money = (value) => `RWF ${Math.round(Number(value) || 0).toLocaleString('en-US')}`;
const STATUS_ICON = { pending: Clock, approved: CheckCircle2, declined: XCircle };
const STATUS_TONE = { pending: 'text-amber-700', approved: 'text-emerald-700', declined: 'text-stone-600' };

/**
 * "Change my order": fewer of a dish, or take it off. The server says, per
 * dish, whether that happens now (`change.mode === 'now'`), goes to the
 * kitchen to answer ('ask'), or can't (null, with the reason). Adding is
 * ordering more (`onAddMore`). This only shows the server's answers.
 *
 * items: [{ id (order line), name, quantity, change }]
 * changes: the requests the kitchen answered or is answering.
 * onChange(itemId, quantity) → promise of { change_result }.
 */
export default function OrderChanges({ items = [], changes = [], onChange, onAddMore, addMoreLabel = 'Add something' }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const changeable = items.filter((item) => item.change);
  const anyChange = changeable.some((item) => item.change.mode);
  if (!changeable.length && !changes.length && !onAddMore) return null;

  const send = async (item, quantity) => {
    if (quantity === 0 && !window.confirm(`Take ${item.name} off your order?`)) return;
    setBusy(`${item.id}:${quantity}`);
    setError('');
    setMessage('');
    try {
      const result = await onChange(item.id, quantity);
      const outcome = result?.change_result;
      if (outcome?.result === 'asked') setMessage(`${item.name} is already being made. We asked the kitchen; you'll see its answer here.`);
      else if (outcome?.result === 'cancelled') setMessage('That was the only dish, so the order is cancelled.');
      else setMessage(outcome?.refund_rwf ? `Done. ${money(outcome.refund_rwf)} goes back to you.` : 'Done. Your bill was updated.');
    } catch (err) {
      setError(err?.message || 'That did not work. Try again.');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="space-y-2">
      {changes.length > 0 && (
        <ul className="space-y-1">
          {changes.slice().reverse().map((c) => {
            const Icon = STATUS_ICON[c.status] || Clock;
            return (
              <li key={c.id} className={`text-xs flex items-start gap-1.5 ${STATUS_TONE[c.status] || ''}`}>
                <Icon className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
                <span>
                  <span className="font-bold">{c.summary}</span> · {c.status_label}
                  {c.refund_rwf > 0 ? ` · ${money(c.refund_rwf)} back to you` : ''}
                  {c.answer_note ? ` (${c.answer_note})` : ''}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {!open ? (
        <div className="flex flex-wrap gap-2">
          {anyChange && (
            <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-50">
              <Pencil className="w-3.5 h-3.5" /> Change my order
            </button>
          )}
          {onAddMore && (
            <button type="button" onClick={onAddMore} className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-50">
              <Plus className="w-3.5 h-3.5" /> {addMoreLabel}
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-stone-200 p-3 space-y-2">
          {changeable.map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-2 text-sm">
              <div className="min-w-0">
                <p className="font-bold text-gray-900 truncate">{item.quantity}× {item.name}</p>
                {item.change.mode === 'ask' && <p className="text-[11px] text-amber-700">Being made: the kitchen will answer</p>}
                {!item.change.mode && <p className="text-[11px] text-stone-500">{item.change.reason}</p>}
              </div>
              {item.change.mode && (
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  {item.quantity > 1 && (
                    <button type="button" aria-label={`One less ${item.name}`} disabled={Boolean(busy)} onClick={() => send(item, item.quantity - 1)} className="w-8 h-8 inline-flex items-center justify-center rounded-full border border-stone-300 hover:bg-stone-50 disabled:opacity-50">
                      {busy === `${item.id}:${item.quantity - 1}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Minus className="w-4 h-4" />}
                    </button>
                  )}
                  <button type="button" aria-label={`Remove ${item.name}`} disabled={Boolean(busy)} onClick={() => send(item, 0)} className="w-8 h-8 inline-flex items-center justify-center rounded-full border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-50">
                    {busy === `${item.id}:0` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                  </button>
                </div>
              )}
            </div>
          ))}
          <div className="flex flex-wrap gap-2 pt-1">
            {onAddMore && (
              <button type="button" onClick={onAddMore} className="inline-flex items-center gap-1.5 rounded-full bg-[#2b1206] text-white px-3 py-1.5 text-xs font-bold">
                <Plus className="w-3.5 h-3.5" /> {addMoreLabel}
              </button>
            )}
            <button type="button" onClick={() => setOpen(false)} className="rounded-full px-3 py-1.5 text-xs font-bold text-stone-600 hover:bg-stone-100">
              Done
            </button>
          </div>
        </div>
      )}
      {message && <p role="status" className="text-xs font-semibold text-emerald-700">{message}</p>}
      {error && <p role="alert" className="text-xs font-semibold text-red-700">{error}</p>}
    </div>
  );
}
