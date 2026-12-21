import React, { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { newRecoveryCode, updateMyLogin } from '../../api/endpoints';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { PasswordField, RecoveryCodeNotice } from '../auth/PasswordSignIn';

/**
 * Profile: "Username and password". Sign in with a username (or the phone)
 * and a password as well as a code; the recovery code gets the account back
 * if the phone is lost. A changed password signs out the other devices.
 */
const input = 'w-full px-3 py-2.5 text-sm rounded-xl border border-stone-200 focus:border-[#542813] outline-none';

export default function LoginSettingsCard({ className = '' }) {
  const { t } = useLanguage();
  const { user, applyCustomer } = useAuth();
  const [open, setOpen] = useState(false);
  const [username, setUsername] = useState(user.username || '');
  const [password, setPassword] = useState('');
  const [current, setCurrent] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [code, setCode] = useState('');
  const [askCode, setAskCode] = useState(false);

  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      const body = {};
      if (username.trim() !== (user.username || '')) body.username = username.trim();
      if (password) {
        body.password = password;
        if (user.hasPassword) body.current_password = current;
      }
      if (!Object.keys(body).length) {
        setOpen(false);
        return;
      }
      const result = await updateMyLogin(body);
      applyCustomer(result.customer);
      setPassword('');
      setCurrent('');
      setSaved(true);
      setOpen(false);
      if (result.recovery_code) setCode(result.recovery_code);
    } catch (err) {
      setError(err.message || t('Could not save.'));
    } finally {
      setBusy(false);
    }
  };

  const regenerate = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await newRecoveryCode(current);
      setCurrent('');
      setAskCode(false);
      setCode(result.recovery_code);
    } catch (err) {
      setError(err.message || t('Could not save.'));
    } finally {
      setBusy(false);
    }
  };

  if (code) {
    return (
      <div className={className}>
        <RecoveryCodeNotice code={code} doneLabel="Done" onDone={() => setCode('')} />
      </div>
    );
  }

  return (
    <div id="sign-in-settings" className={className}>
      <div className="flex items-center gap-2">
        <KeyRound className="w-5 h-5 text-[#8a5332]" />
        <h2 className="text-base font-black text-gray-900">Username and password</h2>
      </div>
      <p className="mt-1 text-xs text-stone-600">
        {user.hasPassword
          ? <>You can sign in with {user.username ? <strong data-no-translate>@{user.username}</strong> : 'your phone'} and your password, or with a code.</>
          : 'Add a username and password to sign in without a code, and get a recovery code in case you lose your phone.'}
      </p>
      {saved && <p className="mt-2 text-xs font-semibold text-emerald-700">Saved.</p>}
      {error && !open && !askCode && <p role="alert" className="mt-2 text-xs font-semibold text-red-600">{error}</p>}

      {open ? (
        <form onSubmit={save} className="mt-4 space-y-3 max-w-sm">
          <label className="block">
            <span className="text-xs font-bold text-stone-600">Username</span>
            <span className="mt-1 flex items-center px-3 rounded-xl border border-stone-200 focus-within:border-[#542813]">
              <span className="text-stone-400 text-sm">@</span>
              <input value={username} onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, '').slice(0, 20))} autoCapitalize="none" spellCheck={false} autoComplete="username" className="flex-1 py-2.5 pl-1 text-sm outline-none bg-transparent min-w-0" placeholder="your_name" />
            </span>
          </label>
          {user.hasPassword && <PasswordField id="login-current" label="Current password" value={current} onChange={setCurrent} />}
          <div>
            <PasswordField id="login-new" label={user.hasPassword ? 'New password (optional)' : 'Password'} autoComplete="new-password" value={password} onChange={setPassword} />
            <p className="mt-1 text-[11px] text-stone-500">At least 8 characters, with letters and a number.</p>
          </div>
          {error && <p role="alert" className="text-xs font-semibold text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="px-4 py-2.5 rounded-xl bg-[#542813] text-white text-xs font-bold disabled:opacity-50">{busy ? 'Saving…' : 'Save'}</button>
            <button type="button" onClick={() => { setOpen(false); setError(''); }} className="px-4 py-2.5 rounded-xl bg-stone-100 text-stone-700 text-xs font-bold">Cancel</button>
          </div>
        </form>
      ) : askCode ? (
        <form onSubmit={regenerate} className="mt-4 space-y-3 max-w-sm">
          <p className="text-xs text-stone-600">A new recovery code replaces the old one, which stops working.</p>
          <PasswordField id="code-password" label="Your password" value={current} onChange={setCurrent} />
          {error && <p role="alert" className="text-xs font-semibold text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="px-4 py-2.5 rounded-xl bg-[#542813] text-white text-xs font-bold disabled:opacity-50">{busy ? 'Please wait…' : 'Show a new code'}</button>
            <button type="button" onClick={() => { setAskCode(false); setError(''); }} className="px-4 py-2.5 rounded-xl bg-stone-100 text-stone-700 text-xs font-bold">Cancel</button>
          </div>
        </form>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => { setOpen(true); setSaved(false); setUsername(user.username || ''); }} className="px-4 py-2.5 rounded-xl border border-stone-200 text-xs font-bold text-gray-800 hover:bg-stone-50">
            {user.hasPassword ? 'Change username or password' : 'Add a username and password'}
          </button>
          {user.hasPassword && (
            <button type="button" onClick={() => { setAskCode(true); setSaved(false); }} className="px-4 py-2.5 rounded-xl border border-stone-200 text-xs font-bold text-gray-800 hover:bg-stone-50">
              New recovery code
            </button>
          )}
        </div>
      )}
    </div>
  );
}
