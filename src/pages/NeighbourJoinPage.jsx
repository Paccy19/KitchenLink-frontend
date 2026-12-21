import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Users } from 'lucide-react';
import { registerNeighbourAccount } from '../api/endpoints';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';
import { PasswordField, RecoveryCodeNotice } from '../components/auth/PasswordSignIn';

/**
 * A My Neighbour account: for people who mainly want My Neighbour, for
 * example to offer a service that isn't on KitchenLink (plumbing,
 * electrician, tailoring...). Name, username, password and, optionally, the
 * services they offer. No phone needed (it can be added later in the
 * profile). It is a normal customer account: every service stays open.
 */
const input = 'w-full px-3 py-3 text-sm rounded-xl border border-stone-200 focus:border-[#542813] focus:ring-2 focus:ring-[#542813]/10 outline-none';

export default function NeighbourJoinPage() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { acceptUnifiedCustomerSession, isAuthenticated } = useAuth();
  const [form, setForm] = useState({ name: '', username: '', password: '', services: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const set = (patch) => setForm((prev) => ({ ...prev, ...patch }));

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await registerNeighbourAccount({
        name: form.name.trim(),
        username: form.username.trim(),
        password: form.password,
        services: form.services.trim() || undefined,
      });
      acceptUnifiedCustomerSession(result);
      setRecoveryCode(result.recovery_code);
    } catch (err) {
      setError(err.message || t('Could not create your account.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[65vh] flex items-center justify-center bg-[#faf7f4] px-4 py-12">
      <div className="w-full max-w-md">
        <div className="text-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#2b1206] via-[#481f0d] to-[#1c0a03] mx-auto flex items-center justify-center shadow-md">
            <Users className="w-7 h-7 text-[#f5ebe1]" />
          </div>
          <h1 className="mt-4 text-2xl font-black text-[#172033] tracking-tight">Create a My Neighbour account</h1>
          <p className="mt-1 text-sm text-stone-500">Talk to people near you, offer your services and find help. You can still order food and use every service.</p>
        </div>

        {recoveryCode ? (
          <RecoveryCodeNotice code={recoveryCode} doneLabel="Open My Neighbour" onDone={() => navigate('/neighbour', { replace: true })} />
        ) : isAuthenticated ? (
          <div className="bg-white rounded-3xl border border-stone-200/80 shadow-sm p-6 sm:p-8 space-y-3 text-center">
            <p className="text-sm text-stone-600">You are already signed in. Add the services you offer in My Neighbour settings.</p>
            <Link to="/neighbour" className="inline-flex px-5 py-2.5 rounded-xl bg-[#542813] text-white text-sm font-bold">Open My Neighbour</Link>
          </div>
        ) : (
          <form onSubmit={submit} className="bg-white rounded-3xl border border-stone-200/80 shadow-sm p-6 sm:p-8 space-y-4">
            <div>
              <label htmlFor="nb-name" className="text-xs font-bold text-stone-500 block mb-1.5">Your name</label>
              <input id="nb-name" className={input} value={form.name} onChange={(e) => set({ name: e.target.value.slice(0, 80) })} autoComplete="name" required autoFocus placeholder="e.g. Jean Habimana" />
            </div>
            <div>
              <label htmlFor="nb-username" className="text-xs font-bold text-stone-500 block mb-1.5">Username</label>
              <span className="flex items-center px-3 rounded-xl border border-stone-200 focus-within:border-[#542813] focus-within:ring-2 focus-within:ring-[#542813]/10">
                <span className="text-stone-400 text-sm">@</span>
                <input id="nb-username" className="flex-1 py-3 pl-1 text-sm outline-none bg-transparent min-w-0" value={form.username} onChange={(e) => set({ username: e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, '').slice(0, 20) })} autoCapitalize="none" spellCheck={false} autoComplete="username" required placeholder="jean_plumber" />
              </span>
              <p className="mt-1 text-[11px] text-stone-500">You sign in with it. 3 to 20 letters, numbers, _ or dots.</p>
            </div>
            <div>
              <PasswordField id="nb-password" label="Password" autoComplete="new-password" value={form.password} onChange={(password) => set({ password })} />
              <p className="mt-1 text-[11px] text-stone-500">At least 8 characters, with letters and a number.</p>
            </div>
            <div>
              <label htmlFor="nb-services" className="text-xs font-bold text-stone-500 block mb-1.5">What service can you offer? (optional)</label>
              <input id="nb-services" className={input} value={form.services} onChange={(e) => set({ services: e.target.value.slice(0, 220) })} placeholder="e.g. Plumbing, Electrician" />
              <p className="mt-1 text-[11px] text-stone-500">Anything people may need. Separate several with commas (up to 5).</p>
            </div>
            {error && <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{error}</p>}
            <button type="submit" disabled={busy} className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-[#2b1206] via-[#481f0d] to-[#200d05] text-white font-bold text-sm shadow-md disabled:opacity-60">
              {busy ? 'Please wait…' : 'Create my account'} <ArrowRight className="w-4 h-4" />
            </button>
            <p className="text-center text-xs text-stone-500">
              Already have an account? <Link to="/login" className="font-bold text-[#542813] underline underline-offset-2">Sign in</Link>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
