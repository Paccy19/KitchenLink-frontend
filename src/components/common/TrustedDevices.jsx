import React, { useCallback, useEffect, useState } from 'react';
import { Laptop, LogOut, Smartphone } from 'lucide-react';
import { fetchMyDevices, revokeMyDevice, revokeMyOtherDevices } from '../../api/endpoints';
import { vendorApi } from '../../api/vendorApi';
import { driverApi } from '../../api/driverApi';
import { adminApi } from '../../api/adminApi';

// The same three calls for each kind of account.
const DEVICE_APIS = {
  customer: { list: fetchMyDevices, revoke: revokeMyDevice, revokeOthers: revokeMyOtherDevices },
  vendor: { list: vendorApi.devices, revoke: vendorApi.revokeDevice, revokeOthers: vendorApi.revokeOtherDevices },
  driver: { list: driverApi.devices, revoke: driverApi.revokeDevice, revokeOthers: driverApi.revokeOtherDevices },
  admin: { list: adminApi.devices, revoke: adminApi.revokeDevice, revokeOthers: adminApi.revokeOtherDevices },
};

const formatWhen = (value) => {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

/**
 * "Signed-in devices": every phone or browser where this account is signed
 * in. A device that verified a sign-in code stays signed in until the date
 * shown; each one can be signed out on its own, or all but this one at once.
 * Signing out this device itself calls `onSignedOutHere` (the role's logout).
 *
 * @param {{ role: 'customer'|'vendor'|'driver'|'admin', onSignedOutHere?: () => void, className?: string }} props
 */
export default function TrustedDevices({ role, onSignedOutHere, className = '' }) {
  const api = DEVICE_APIS[role];
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const result = await api.list();
      setDevices(result.sessions || []);
    } catch (requestError) {
      setError(requestError?.message || 'Could not load your devices.');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const signOut = async (device) => {
    setBusy(device.id);
    setError('');
    setNotice('');
    try {
      await api.revoke(device.id);
      if (device.current) {
        onSignedOutHere?.();
        return;
      }
      setNotice(`${device.device} was signed out. It needs a new code to sign in again.`);
      await load();
    } catch (requestError) {
      setError(requestError?.message || 'Could not sign that device out.');
    } finally {
      setBusy('');
    }
  };

  const signOutOthers = async () => {
    setBusy('others');
    setError('');
    setNotice('');
    try {
      const result = await api.revokeOthers();
      setNotice(result.revoked ? 'Every other device was signed out.' : 'No other device was signed in.');
      await load();
    } catch (requestError) {
      setError(requestError?.message || 'Could not sign the other devices out.');
    } finally {
      setBusy('');
    }
  };

  const others = devices.filter((device) => !device.current).length;

  return (
    <div className={className || 'bg-white rounded-3xl p-6 border border-stone-200/80 shadow-sm'}>
      <h2 className="text-base font-black text-gray-900">Signed-in devices</h2>
      <p className="mt-1 text-xs text-stone-600">
        {role === 'admin'
          ? 'Where your administrator account is signed in. Admin sessions end after 12 hours, or 30 minutes without use.'
          : 'A device stays signed in for 30 days after you enter a sign-in code on it. New devices always need a code.'}
      </p>

      {loading ? (
        <p className="mt-4 text-xs text-stone-500">Loading…</p>
      ) : (
        <ul className="mt-4 divide-y divide-stone-100">
          {devices.map((device) => {
            const Icon = device.client === 'app' || /iPhone|Android|app/i.test(device.device) ? Smartphone : Laptop;
            return (
              <li key={device.id} className="flex items-center gap-3 py-3">
                <Icon className="w-5 h-5 shrink-0 text-stone-500" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-gray-900">
                    {device.device}
                    {device.current && (
                      <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">This device</span>
                    )}
                  </p>
                  <p className="text-xs text-stone-500">
                    Last used {formatWhen(device.last_used_at)} · Signed in until {formatWhen(device.expires_at)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => signOut(device)}
                  disabled={Boolean(busy)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-xs font-bold text-stone-700 hover:bg-stone-50 disabled:opacity-50"
                >
                  <LogOut className="w-3.5 h-3.5" /> {busy === device.id ? 'Signing out…' : 'Sign out'}
                </button>
              </li>
            );
          })}
          {devices.length === 0 && !error && <li className="py-3 text-xs text-stone-500">No signed-in devices.</li>}
        </ul>
      )}

      {notice && <p className="mt-3 text-xs font-bold text-emerald-700" role="status">{notice}</p>}
      {error && <p className="mt-3 text-xs font-bold text-red-700" role="alert">{error}</p>}

      {others > 0 && (
        <button
          type="button"
          onClick={signOutOthers}
          disabled={Boolean(busy)}
          className="mt-4 inline-flex items-center gap-2 rounded-xl border border-red-300 px-4 py-2.5 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"
        >
          <LogOut className="w-4 h-4" /> {busy === 'others' ? 'Signing out…' : 'Sign out all other devices'}
        </button>
      )}
    </div>
  );
}
