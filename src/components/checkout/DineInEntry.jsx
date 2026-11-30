import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, BellRing, Camera, Check, ChevronDown, Hand, Keyboard, Loader2, QrCode, X } from 'lucide-react';
import TableQrScanner from './TableQrScanner';
import {
  cancelSeatAssistance,
  claimSeatManually,
  fetchSeatAssistance,
  requestSeatAssistance,
  seatSessionStorageKey,
} from '../../api/tableApi';

const NO_RESTAURANT = 'We could not identify the restaurant. Please scan the restaurant QR code or ask a waiter for assistance.';
const MANUAL_KEYS = 'ofk_dinein_manual_keys';
const assistKey = (vendorId) => `ofk_dinein_assist_${vendorId}`;

/** The table token from a scanned table link (…/menu/<token>) or a bare code. */
const tableToken = (text) => {
  const value = String(text || '').trim();
  const match = value.match(/\/menu\/([A-Za-z0-9_-]+)/);
  if (match) return match[1];
  return /^[A-Za-z0-9_-]{6,}$/.test(value) ? value : '';
};

const readJson = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};

const inputClass = (error) =>
  `w-full px-3 py-3 text-sm rounded-xl border bg-white outline-none focus:border-[#542813] focus:ring-2 focus:ring-[#542813]/10 ${
    error ? 'border-red-300' : 'border-stone-200'
  }`;

/** Hands the seat session to the table menu, which recovers it exactly as after a QR scan. */
function useOpenSeat() {
  const navigate = useNavigate();
  return useCallback((seatToken, sessionKey) => {
    if (sessionKey) localStorage.setItem(seatSessionStorageKey(seatToken), sessionKey);
    navigate(`/menu/${seatToken}`);
  }, [navigate]);
}

/**
 * Eating in: the guest tells the kitchen where they sit, by scanning the QR
 * code (recommended), typing the table and seat numbers, or asking a waiter.
 * All three end on the same table menu with the same private seat session,
 * and the basket comes along.
 */
export default function DineInEntry({ activeVendor }) {
  const vendorId = activeVendor?.id || '';
  // A guest already waiting for a waiter comes back to that panel.
  const [method, setMethod] = useState(() => (vendorId && readJson(assistKey(vendorId), null) ? 'waiter' : null));

  return (
    <div className="p-4 rounded-2xl bg-[#faf6f2] border border-[#ebd7c5] space-y-3">
      <div>
        <p className="font-black text-sm text-[#3d1b0c]">Welcome! How would you like to identify your seat?</p>
        <p className="text-xs text-stone-600 mt-0.5">
          You'll get {activeVendor?.name ? `${activeVendor.name}'s` : 'the kitchen\'s'} menu for your seat, with your basket.
        </p>
      </div>

      <QrOption />

      <div role="radiogroup" aria-label="Other ways to find your seat" className="grid grid-cols-2 gap-2">
        <MethodTile
          icon={Keyboard}
          label="Enter table & seat"
          hint="Type the numbers on your table"
          selected={method === 'manual'}
          onClick={() => setMethod(method === 'manual' ? null : 'manual')}
        />
        <MethodTile
          icon={Hand}
          label="Ask a waiter"
          hint="We'll find you a seat"
          selected={method === 'waiter'}
          onClick={() => setMethod(method === 'waiter' ? null : 'waiter')}
        />
      </div>

      {method === 'manual' && <ManualEntry vendorId={vendorId} onAskWaiter={() => setMethod('waiter')} />}
      {method === 'waiter' && <WaiterAssistance vendorId={vendorId} />}
    </div>
  );
}

function MethodTile({ icon: Icon, label, hint, selected, onClick }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={`flex flex-col items-start gap-1.5 p-3 rounded-2xl border text-left transition bg-white ${
        selected ? 'border-[#542813] ring-1 ring-[#542813]/20 shadow-sm' : 'border-stone-200 hover:border-stone-300'
      }`}
    >
      <span className="flex items-center justify-between w-full">
        <span className={`w-8 h-8 rounded-xl flex items-center justify-center ${selected ? 'bg-[#542813] text-white' : 'bg-[#faf6f2] text-[#8a5332]'}`}>
          <Icon className="w-4 h-4" />
        </span>
        <ChevronDown className={`w-4 h-4 text-stone-400 transition ${selected ? 'rotate-180' : ''}`} />
      </span>
      <span className="block font-bold text-xs text-gray-900">{label}</span>
      <span className="block text-[11px] text-stone-500 leading-snug">{hint}</span>
    </button>
  );
}

/** Option 1 (recommended): the existing QR scan, or pasting the table link. */
function QrOption() {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [scanning, setScanning] = useState(false);
  const [pasting, setPasting] = useState(false);
  const open = (text) => {
    const token = tableToken(text);
    if (!token) {
      setError("That isn't a table code. Scan the QR code on your table.");
      return false;
    }
    navigate(`/menu/${token}`);
    return true;
  };
  const onScanned = useCallback((text) => {
    setScanning(false);
    open(text);
  }, []);
  return (
    <div className="rounded-2xl bg-gradient-to-br from-[#2b1206] to-[#542813] text-white p-4 space-y-3 shadow-sm">
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center flex-shrink-0">
          <QrCode className="w-5 h-5" />
        </span>
        <div className="min-w-0">
          <p className="font-bold text-sm flex items-center gap-2 flex-wrap">
            Scan QR code
            <span className="text-[10px] font-black uppercase tracking-wide bg-white/15 rounded-full px-2 py-0.5">Recommended</span>
          </p>
          <p className="text-xs text-white/75 mt-0.5">The code on your table or seat tells the kitchen exactly where you are.</p>
        </div>
      </div>
      <button
        type="button"
        onClick={() => { setError(''); setScanning(true); }}
        className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-white text-[#2b1206] text-sm font-bold active:scale-[0.99] transition"
      >
        <Camera className="w-4 h-4" /> Scan with camera
      </button>
      {pasting ? (
        <form onSubmit={(e) => { e.preventDefault(); open(code); }} className="flex gap-2">
          <input
            type="text"
            value={code}
            onChange={(e) => { setCode(e.target.value); setError(''); }}
            placeholder="Paste the table link"
            aria-label="Table link"
            className={`${inputClass(Boolean(error))} !py-2.5 text-xs text-gray-900`}
          />
          <button type="submit" className="px-3 rounded-xl border border-white/60 text-white text-xs font-bold inline-flex items-center gap-1 flex-shrink-0">
            Open <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </form>
      ) : (
        <button type="button" onClick={() => setPasting(true)} className="text-[11px] font-semibold text-white/75 underline underline-offset-2">
          Have the table link? Paste it instead
        </button>
      )}
      {error && <p className="text-xs font-semibold text-red-200">{error}</p>}
      {scanning && <TableQrScanner onResult={onScanned} onClose={() => setScanning(false)} />}
    </div>
  );
}

/** Option 2: type the table and seat numbers; the server checks them like a scan. */
function ManualEntry({ vendorId, onAskWaiter }) {
  const openSeat = useOpenSeat();
  const [table, setTable] = useState('');
  const [seat, setSeat] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const next = {};
    if (!table.trim()) next.table = 'Enter your table number.';
    if (!/^\d+$/.test(seat.trim()) || Number(seat) < 1) next.seat = 'Enter your seat number.';
    setFieldErrors(next);
    setError(null);
    if (Object.keys(next).length) return;
    if (!vendorId) {
      setError({ message: NO_RESTAURANT });
      return;
    }
    // The same guest submitting again gets the same session back.
    const entryKey = `${vendorId}|${table.trim().toLowerCase()}|${Number(seat)}`;
    const savedKeys = readJson(MANUAL_KEYS, {});
    setBusy(true);
    try {
      const result = await claimSeatManually(vendorId, { table_number: table.trim(), seat_number: Number(seat) }, savedKeys[entryKey] || '');
      const key = result.session_key || savedKeys[entryKey] || '';
      if (key) {
        const kept = Object.entries({ ...savedKeys, [entryKey]: key }).slice(-10);
        localStorage.setItem(MANUAL_KEYS, JSON.stringify(Object.fromEntries(kept)));
      }
      openSeat(result.seat_token, key);
    } catch (err) {
      setError({ message: err.message || 'Something went wrong. Please try again.', code: err.code });
      setBusy(false);
    }
  };

  const offerWaiter = ['SEAT_SESSION_OCCUPIED', 'TABLE_AMBIGUOUS', 'TABLE_NOT_FOUND', 'SEAT_NOT_FOUND', 'SEAT_UNAVAILABLE', 'DINING_SESSION_RATE_LIMITED'].includes(error?.code);

  return (
    <form onSubmit={submit} noValidate className="rounded-2xl bg-white border border-stone-200 p-4 space-y-3">
      <p className="text-xs text-stone-600">Find the numbers on the sign or sticker on your table.</p>
      <div className="grid grid-cols-2 gap-2.5">
        <label className="block">
          <span className="block text-[11px] font-bold text-stone-700 mb-1">Table number</span>
          <input
            type="text"
            autoComplete="off"
            maxLength={30}
            value={table}
            onChange={(e) => { setTable(e.target.value); setFieldErrors((f) => ({ ...f, table: '' })); setError(null); }}
            placeholder="e.g. 7"
            aria-invalid={Boolean(fieldErrors.table)}
            className={inputClass(fieldErrors.table)}
          />
          {fieldErrors.table && <span className="block text-[11px] text-red-600 font-semibold mt-1">{fieldErrors.table}</span>}
        </label>
        <label className="block">
          <span className="block text-[11px] font-bold text-stone-700 mb-1">Seat number</span>
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            maxLength={3}
            value={seat}
            onChange={(e) => { setSeat(e.target.value.replace(/\D/g, '')); setFieldErrors((f) => ({ ...f, seat: '' })); setError(null); }}
            placeholder="e.g. 2"
            aria-invalid={Boolean(fieldErrors.seat)}
            className={inputClass(fieldErrors.seat)}
          />
          {fieldErrors.seat && <span className="block text-[11px] text-red-600 font-semibold mt-1">{fieldErrors.seat}</span>}
        </label>
      </div>
      {error && (
        <div role="alert" className="text-xs rounded-xl bg-red-50 border border-red-200 text-red-700 px-3 py-2.5 space-y-1.5">
          <p className="font-semibold">{error.message}</p>
          {offerWaiter && (
            <button type="button" onClick={onAskWaiter} className="font-bold underline underline-offset-2 text-red-800">
              Ask a waiter instead
            </button>
          )}
        </div>
      )}
      <button
        type="submit"
        disabled={busy}
        className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-[#2b1206] text-white text-sm font-bold disabled:opacity-60 transition active:scale-[0.99]"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
        {busy ? 'Checking your seat…' : 'Continue'}
      </button>
    </form>
  );
}

/** Option 3: ask a waiter, then wait here until they assign a seat to this phone. */
function WaiterAssistance({ vendorId }) {
  const openSeat = useOpenSeat();
  const [pending, setPending] = useState(() => (vendorId ? readJson(assistKey(vendorId), null) : null));
  const [request, setRequest] = useState(null);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const opened = useRef(false);

  const forget = useCallback(() => {
    if (vendorId) localStorage.removeItem(assistKey(vendorId));
    setPending(null);
    setRequest(null);
  }, [vendorId]);

  // Follow the request until a waiter assigns a seat (or it is closed).
  useEffect(() => {
    if (!pending?.id) return undefined;
    let cancelled = false;
    const check = async () => {
      try {
        const { request: current } = await fetchSeatAssistance(pending.id, pending.key);
        if (cancelled) return;
        setRequest(current);
        if (current.status === 'assigned' && current.assignment && !opened.current) {
          opened.current = true;
          localStorage.removeItem(assistKey(vendorId));
          openSeat(current.assignment.seat_token, pending.key);
        } else if (current.status === 'closed' || current.status === 'cancelled') {
          forget();
          setNotice(current.status === 'closed' ? 'Your request was closed by the staff. Ask again if you still need a seat.' : '');
        }
      } catch (err) {
        if (cancelled) return;
        if (err.status === 404) {
          forget();
          setNotice('We could not find your request. Please ask again.');
        }
      }
    };
    check();
    const timer = setInterval(check, 4000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [pending?.id, pending?.key, vendorId, openSeat, forget]);

  const ask = async (event) => {
    event.preventDefault();
    if (busy) return;
    setError('');
    setNotice('');
    if (!vendorId) {
      setError(NO_RESTAURANT);
      return;
    }
    setBusy(true);
    try {
      const result = await requestSeatAssistance(vendorId, { guest_name: name.trim(), note: note.trim() });
      const saved = { id: result.request.id, key: result.assistance_key };
      localStorage.setItem(assistKey(vendorId), JSON.stringify(saved));
      setRequest(result.request);
      setPending(saved);
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!pending || busy) return;
    setBusy(true);
    try {
      await cancelSeatAssistance(pending.id, pending.key);
    } catch {
      // Already closed: nothing left to cancel.
    }
    forget();
    setBusy(false);
  };

  if (pending) {
    const assigned = request?.status === 'assigned' && request.assignment;
    const onTheWay = request?.status === 'acknowledged';
    return (
      <div className="rounded-2xl bg-white border border-stone-200 p-4 space-y-3" aria-live="polite">
        <div className="flex items-start gap-3">
          <span className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${assigned ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
            {assigned ? <Check className="w-5 h-5" /> : <BellRing className="w-5 h-5 animate-pulse" />}
          </span>
          <div className="text-xs min-w-0">
            {assigned ? (
              <>
                <p className="font-bold text-sm text-gray-900">{request.assignment.table_label}, seat {request.assignment.seat_number}</p>
                <p className="text-stone-600 mt-0.5">Your seat is ready. Opening your menu…</p>
              </>
            ) : (
              <>
                <p className="font-bold text-sm text-gray-900">{onTheWay ? 'A waiter is on the way' : 'A waiter has been notified'}</p>
                <p className="text-stone-600 mt-0.5">
                  Stay on this screen. When the waiter assigns your table and seat, your menu opens here automatically.
                </p>
              </>
            )}
          </div>
        </div>
        {!assigned && (
          <button
            type="button"
            onClick={cancel}
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-stone-200 text-stone-600 text-xs font-bold disabled:opacity-60"
          >
            <X className="w-3.5 h-3.5" /> I no longer need help
          </button>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={ask} className="rounded-2xl bg-white border border-stone-200 p-4 space-y-3">
      <p className="text-xs text-stone-600">
        Not sure of your table or seat? A waiter will come to you and connect this phone to your seat.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <input
          type="text"
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your name (optional)"
          aria-label="Your name"
          className={inputClass(false)}
        />
        <input
          type="text"
          value={note}
          maxLength={140}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Where are you? (optional)"
          aria-label="Where are you?"
          className={inputClass(false)}
        />
      </div>
      {notice && <p className="text-xs font-semibold text-stone-600">{notice}</p>}
      {error && <p role="alert" className="text-xs font-semibold text-red-600">{error}</p>}
      <button
        type="submit"
        disabled={busy}
        className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-[#2b1206] text-white text-sm font-bold disabled:opacity-60 transition active:scale-[0.99]"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Hand className="w-4 h-4" />}
        {busy ? 'Calling a waiter…' : 'Call a waiter'}
      </button>
    </form>
  );
}
