import React, { useState } from 'react';
import { Check, Copy, Eye, EyeOff, KeyRound } from 'lucide-react';
import { passwordLogin, recoverAccount, resetPassword, sendPasswordResetCode } from '../../api/endpoints';
import { useLanguage } from '../../i18n/LanguageContext';

/**
 * Customer sign-in with a username (or phone) and a password, and the ways
 * back in: a code to the phone ("Forgot password") or, when the phone is
 * lost, the recovery code given when the password was set. The server
 * decides everything; these forms only send what the person typed.
 */
const input = 'w-full px-3 py-3 text-sm rounded-xl border border-stone-200 focus:border-[#542813] focus:ring-2 focus:ring-[#542813]/10 outline-none';
const primary = 'w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-[#2b1206] via-[#481f0d] to-[#200d05] text-white font-bold text-sm shadow-md disabled:opacity-60';
const linkButton = 'text-xs font-bold text-[#542813] hover:text-[#2b1206] underline underline-offset-2';

export function PasswordField({ id, value, onChange, autoComplete = 'current-password', label = 'Password', autoFocus = false }) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="text-xs font-bold text-stone-500 block mb-1.5">{label}</label>
      <div className="relative">
        <input id={id} className={`${input} pr-12`} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value.slice(0, 72))} autoComplete={autoComplete} autoFocus={autoFocus} required />
        <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-800">
          {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
}

/** The recovery code, shown once: copy it or write it down. */
export function RecoveryCodeNotice({ code, onDone, doneLabel = 'I saved it, continue' }) {
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="bg-white rounded-3xl border border-stone-200/80 shadow-sm p-6 sm:p-8 space-y-4">
      <div className="flex items-center gap-2">
        <KeyRound className="w-5 h-5 text-[#8a5332]" />
        <h2 className="text-lg font-black text-gray-900">Your recovery code</h2>
      </div>
      <p className="text-sm text-stone-600">If you lose your phone and forget your password, this code gets you back into your account with all your data. It is shown only now.</p>
      <p className="text-center font-mono text-xl font-black tracking-wider text-gray-900 bg-[#fbf6ee] border border-[#e8d9c6] rounded-2xl py-4 select-all" data-no-translate>{code}</p>
      <button type="button" onClick={copy} className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl border border-stone-200 text-sm font-bold text-gray-800 hover:bg-stone-50">
        {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />} {copied ? 'Copied' : 'Copy the code'}
      </button>
      <label className="flex items-start gap-2 text-sm text-stone-700">
        <input type="checkbox" className="mt-1" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
        I wrote it down or saved it somewhere safe. Nobody from KitchenLink will ever ask for it.
      </label>
      <button type="button" disabled={!saved} onClick={onDone} className={primary}>{doneLabel}</button>
    </div>
  );
}

export function PasswordLoginForm({ onSignedIn, onForgot }) {
  const { t } = useLanguage();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      onSignedIn(await passwordLogin(identifier.trim(), password));
    } catch (err) {
      setError(err.message || t('Could not sign in.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="bg-white rounded-3xl border border-stone-200/80 shadow-sm p-6 sm:p-8 space-y-4">
      <p className="text-sm font-bold text-gray-800">Sign in with your password</p>
      <div>
        <label htmlFor="pw-identifier" className="text-xs font-bold text-stone-500 block mb-1.5">Username or phone number</label>
        <input id="pw-identifier" className={input} value={identifier} onChange={(e) => setIdentifier(e.target.value.slice(0, 40))} autoCapitalize="none" spellCheck={false} autoComplete="username" required autoFocus placeholder="e.g. jean_plumber or 078…" />
      </div>
      <PasswordField id="pw-password" value={password} onChange={setPassword} />
      {error && <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{error}</p>}
      <button type="submit" disabled={busy} className={primary}>{busy ? 'Please wait…' : 'Sign in'}</button>
      <div className="text-center">
        <button type="button" onClick={onForgot} className={linkButton}>Forgot your password or lost your phone?</button>
      </div>
    </form>
  );
}

/**
 * Two ways back in: a code to the phone (or email) the account uses, or the
 * recovery code when that phone is lost. Both end signed in; the recovery
 * path then shows the new recovery code.
 */
export function ForgotPasswordForm({ onSignedIn, onBack }) {
  const { t } = useLanguage();
  const [way, setWay] = useState('phone'); // 'phone' | 'recovery'
  const [identifier, setIdentifier] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [devOtp, setDevOtp] = useState('');
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (fn) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (err) {
      setError(err.message || t('Something went wrong. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const submit = (event) => {
    event.preventDefault();
    if (way === 'recovery') {
      run(async () => onSignedIn(await recoverAccount(identifier.trim(), recovery.trim(), password)));
    } else if (!codeSent) {
      run(async () => {
        const sent = await sendPasswordResetCode(identifier.trim());
        setCodeSent(true);
        setDevOtp(sent.dev_otp || '');
      });
    } else {
      run(async () => onSignedIn(await resetPassword(identifier.trim(), code, password)));
    }
  };

  const switchWay = (next) => {
    setWay(next);
    setCodeSent(false);
    setCode('');
    setError('');
  };

  return (
    <form onSubmit={submit} className="bg-white rounded-3xl border border-stone-200/80 shadow-sm p-6 sm:p-8 space-y-4">
      <p className="text-sm font-bold text-gray-800">Get back into your account</p>
      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-stone-100" role="tablist">
        {[['phone', 'I have my phone'], ['recovery', 'I lost my phone']].map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={way === key} onClick={() => switchWay(key)} className={`py-2 rounded-lg text-xs font-bold ${way === key ? 'bg-white shadow-sm text-gray-900' : 'text-stone-500'}`}>
            {label}
          </button>
        ))}
      </div>
      {way === 'phone' ? (
        <>
          <div>
            <label htmlFor="reset-identifier" className="text-xs font-bold text-stone-500 block mb-1.5">Phone number or email of your account</label>
            <input id="reset-identifier" className={input} value={identifier} disabled={codeSent} onChange={(e) => setIdentifier(e.target.value.slice(0, 80))} autoCapitalize="none" spellCheck={false} required placeholder="078… or you@example.com" />
          </div>
          {codeSent && (
            <>
              <div>
                <label htmlFor="reset-code" className="text-xs font-bold text-stone-500 block mb-1.5">Code</label>
                <input id="reset-code" className={`${input} text-center tracking-[0.5em] text-lg`} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" required autoFocus />
              </div>
              {devOtp && <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">Development code: <strong>{devOtp}</strong></p>}
              <PasswordField id="reset-password" label="New password" autoComplete="new-password" value={password} onChange={setPassword} />
              <p className="text-[11px] text-stone-500">At least 8 characters, with letters and a number.</p>
            </>
          )}
        </>
      ) : (
        <>
          <p className="text-xs text-stone-500">Use the recovery code you saved when you set your password. You keep all your data, and you can add your new phone in your profile.</p>
          <div>
            <label htmlFor="recover-identifier" className="text-xs font-bold text-stone-500 block mb-1.5">Username or old phone number</label>
            <input id="recover-identifier" className={input} value={identifier} onChange={(e) => setIdentifier(e.target.value.slice(0, 40))} autoCapitalize="none" spellCheck={false} required />
          </div>
          <div>
            <label htmlFor="recover-code" className="text-xs font-bold text-stone-500 block mb-1.5">Recovery code</label>
            <input id="recover-code" className={`${input} font-mono uppercase tracking-wider`} value={recovery} onChange={(e) => setRecovery(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 19))} autoCapitalize="characters" spellCheck={false} required placeholder="XXXX-XXXX-XXXX-XXXX" data-no-translate />
          </div>
          <PasswordField id="recover-password" label="New password" autoComplete="new-password" value={password} onChange={setPassword} />
          <p className="text-[11px] text-stone-500">At least 8 characters, with letters and a number.</p>
        </>
      )}
      {error && <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{error}</p>}
      <button type="submit" disabled={busy} className={primary}>
        {busy ? 'Please wait…' : way === 'phone' && !codeSent ? 'Send me a code' : 'Set the new password'}
      </button>
      <div className="text-center">
        <button type="button" onClick={onBack} className={linkButton}>Back to sign-in</button>
      </div>
    </form>
  );
}
