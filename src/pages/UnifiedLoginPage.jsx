import React, { useEffect, useState } from 'react';
import { staffLogin } from '../api/vendorApi';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Bike, Check, Eye, EyeOff, Store, UtensilsCrossed, User } from 'lucide-react';
import { sendUnifiedLoginOtp, verifyUnifiedLoginOtp, sendOtp as sendNewCustomerOtp, verifyOtp as verifyNewCustomerOtp } from '../api/endpoints';
import { useAuth } from '../context/AuthContext';
import { useVendor } from '../context/VendorContext';
import { useDriver } from '../context/DriverContext';
import { useAdmin } from '../context/AdminContext';
import { ForgotPasswordForm, PasswordLoginForm, RecoveryCodeNotice } from '../components/auth/PasswordSignIn';
import { IDENTIFIER_ERROR, IDENTIFIER_MAX_LENGTH, IDENTIFIER_PLACEHOLDER, isValidIdentifier, looksLikeEmail, sanitizeIdentifierInput } from '../utils/validation';

const ROLE_OPTIONS = [
  { role: 'customer', label: 'Customer', Icon: User, color: 'text-[#542813]', background: 'bg-[#faf6f2]' },
  { role: 'vendor', label: 'Vendor', Icon: Store, color: 'text-[#6d391d]', background: 'bg-[#f5ebe1]' },
  { role: 'driver', label: 'Delivery Worker', Icon: Bike, color: 'text-[#3b5327]', background: 'bg-[#f2f8ee]' },
];

export default function UnifiedLoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { acceptUnifiedCustomerSession } = useAuth();
  const { acceptUnifiedLogin: acceptVendorSession } = useVendor();
  const { acceptUnifiedLogin: acceptDriverSession } = useDriver();
  const { login: adminLogin } = useAdmin();

  const [identifier, setIdentifier] = useState('');
  const [pendingIdentifier, setPendingIdentifier] = useState('');
  const [code, setCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState('');
  const [availableRoles, setAvailableRoles] = useState([]);
  const [step, setStep] = useState('identifier');
  const [devOtp, setDevOtp] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // 'staff': a kitchen employee with the username and password their kitchen gave them.
  // 'password': a customer's username (or phone) and password; 'forgot': the ways back in.
  const [mode, setMode] = useState('code');
  // A recovery code to show once before going on (after a recovery or a first reset).
  const [recoveryCode, setRecoveryCode] = useState('');
  // A number we don't know yet: this page creates the customer account (no separate sign-up page).
  const [isNew, setIsNew] = useState(false);
  const [name, setName] = useState('');
  const afterCustomerSignIn = (result) => {
    const from = location.state?.from?.pathname;
    // My Neighbour accounts start in My Neighbour.
    const home = result?.customer?.home_app === 'neighbour' ? '/neighbour' : '/';
    navigate(from && from !== '/login' && from !== '/signup' ? from : home, { replace: true });
  };
  const [signedInResult, setSignedInResult] = useState(null);
  const acceptPasswordSession = (result) => {
    acceptUnifiedCustomerSession(result);
    if (result.recovery_code) {
      setSignedInResult(result);
      setRecoveryCode(result.recovery_code);
      return;
    }
    afterCustomerSignIn(result);
  };

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = setTimeout(() => setResendCooldown((remaining) => Math.max(0, remaining - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const submitIdentifier = async (event) => {
    event.preventDefault();
    if (!isValidIdentifier(identifier)) {
      setError(IDENTIFIER_ERROR);
      return;
    }
    if (availableRoles.length > 1 && !role) {
      setError('Choose an account.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      if (isNew) {
        if (!name.trim()) {
          setError('Write your name.');
          return;
        }
        const result = await sendNewCustomerOtp(identifier.trim(), name.trim());
        setPendingIdentifier(result.identifier || result.phone_number || identifier.trim());
        setRole('customer');
        setDevOtp(result.identifier_type === 'email' ? '' : result.dev_otp || '');
        setResendCooldown(result.resend_after_seconds || 30);
        setStep('otp');
        return;
      }
      const result = await sendUnifiedLoginOtp(identifier.trim(), role || undefined);
      if (result.requires_role_selection) {
        setAvailableRoles(result.roles || []);
        setRole('');
        return;
      }
      setPendingIdentifier(result.identifier || identifier.trim());
      setRole(result.role);
      if (result.requires_password && result.role === 'admin') {
        setStep('password');
        return;
      }
      setDevOtp(result.dev_otp || '');
      setResendCooldown(result.resend_after_seconds || 30);
      setStep('otp');
    } catch (requestError) {
      if (requestError.code === 'ACCOUNT_NOT_FOUND' && !looksLikeEmail(identifier)) {
        // New here: ask their name, then the same code creates their account.
        setIsNew(true);
        return;
      }
      setError(requestError.message || 'Could not send a code.');
    } finally {
      setBusy(false);
    }
  };

  const submitPassword = async (event) => {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get('password') || '');
    if (!password) {
      setError('Enter your administrator password.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      await adminLogin(pendingIdentifier, password);
      navigate('/admin-dashboard', { replace: true });
    } catch (requestError) {
      setError(requestError.message || 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  };

  const resendCode = async () => {
    if (busy || resendCooldown > 0) return;
    setBusy(true);
    setError('');
    try {
      const result = isNew ? await sendNewCustomerOtp(pendingIdentifier, name.trim()) : await sendUnifiedLoginOtp(pendingIdentifier, role);
      if (result.requires_password && result.role === 'admin') {
        setStep('password');
        return;
      }
      setDevOtp(result.dev_otp || '');
      setResendCooldown(result.resend_after_seconds || 30);
    } catch (requestError) {
      setError(requestError.message || 'Could not resend the sign-in code.');
      setResendCooldown(requestError.details?.retry_after_seconds || 0);
    } finally {
      setBusy(false);
    }
  };

  const submitCode = async (event) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) {
      setError('Write the 6-number code.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      if (isNew) {
        const created = await verifyNewCustomerOtp(pendingIdentifier, code, name.trim());
        acceptUnifiedCustomerSession(created);
        afterCustomerSignIn(created);
        return;
      }
      const result = await verifyUnifiedLoginOtp(pendingIdentifier, code, role);
      if (result.admin_verification_required) {
        navigate('/admin-verify', {
          state: {
            challengeToken: result.challenge_token,
            expiresInSeconds: result.expires_in_seconds,
          },
        });
        return;
      }

      if (result.role === 'customer') {
        acceptUnifiedCustomerSession(result);
        afterCustomerSignIn(result);
      } else if (result.role === 'vendor') {
        acceptVendorSession(result);
        navigate('/vendor-dashboard', { replace: true });
      } else if (result.role === 'driver') {
        acceptDriverSession(result);
        navigate('/driver-dashboard', { replace: true });
      } else {
        setError('The account type could not be verified. Please try again.');
      }
    } catch (requestError) {
      setError(requestError.message || 'Could not verify the sign-in code.');
    } finally {
      setBusy(false);
    }
  };

  const changeIdentifier = () => {
    setStep('identifier');
    setPendingIdentifier('');
    setCode('');
    setDevOtp('');
    setResendCooldown(0);
    setRole('');
    setAvailableRoles([]);
    setIsNew(false);
    setName('');
    setError('');
  };

  return (
    <div className="min-h-[65vh] flex items-center justify-center bg-[#faf7f4] px-4 py-12">
      <div className="w-full max-w-md">
        <div className="text-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#2b1206] via-[#481f0d] to-[#1c0a03] mx-auto flex items-center justify-center shadow-md">
            <UtensilsCrossed className="w-7 h-7 text-[#f5ebe1]" />
          </div>
          <h1 className="mt-4 text-2xl font-black text-[#172033] tracking-tight">{isNew ? 'Welcome! You are new here' : 'Sign in'}</h1>
          <p className="mt-1 text-sm text-stone-500">
            {step === 'identifier'
              ? isNew
                ? 'Write your name. We will send you a code.'
                : 'Write your phone number. We will send you a code. New here? The same steps make your account.'
              : step === 'password'
                ? 'Write your password.'
                : 'Write the 6-number code we sent you.'}
          </p>
        </div>

        {recoveryCode ? (
          <RecoveryCodeNotice code={recoveryCode} onDone={() => afterCustomerSignIn(signedInResult)} />
        ) : mode === 'password' ? (
          <PasswordLoginForm onSignedIn={acceptPasswordSession} onForgot={() => { setMode('forgot'); setError(''); }} />
        ) : mode === 'forgot' ? (
          <ForgotPasswordForm onSignedIn={acceptPasswordSession} onBack={() => setMode('password')} />
        ) : mode === 'staff' ? (
          <StaffLoginForm
            onSignedIn={(result) => {
              acceptVendorSession(result);
              navigate('/vendor-dashboard', { replace: true });
            }}
          />
        ) : (
        <form
          onSubmit={step === 'identifier' ? submitIdentifier : step === 'password' ? submitPassword : submitCode}
          className="bg-white rounded-3xl border border-stone-200/80 shadow-sm p-6 sm:p-8 space-y-4"
        >
          {step === 'identifier' ? (
            <>
              <div>
                <label htmlFor="login-identifier" className="text-xs font-bold text-stone-500 block mb-1.5">
                  Phone number
                </label>
                <input
                  id="login-identifier"
                  type="text"
                  inputMode={looksLikeEmail(identifier) ? 'email' : 'tel'}
                  autoCapitalize="none"
                  spellCheck={false}
                  autoComplete="username"
                  maxLength={IDENTIFIER_MAX_LENGTH}
                  value={identifier}
                  onChange={(event) => {
                    setIdentifier(sanitizeIdentifierInput(event.target.value));
                    setAvailableRoles([]);
                    setRole('');
                    setIsNew(false);
                    setError('');
                  }}
                  placeholder={IDENTIFIER_PLACEHOLDER}
                  required
                  className="w-full px-3 py-3 text-sm rounded-xl border border-stone-200 focus:border-[#542813] focus:ring-2 focus:ring-[#542813]/10 outline-none"
                />
              </div>
              {isNew && (
                <div>
                  <label htmlFor="login-name" className="text-xs font-bold text-stone-500 block mb-1.5">Your name</label>
                  <input
                    id="login-name"
                    type="text"
                    value={name}
                    onChange={(event) => setName(event.target.value.slice(0, 80))}
                    autoComplete="name"
                    autoFocus
                    required
                    placeholder="e.g. Aline Uwase"
                    className="w-full px-3 py-3 text-sm rounded-xl border border-stone-200 focus:border-[#542813] focus:ring-2 focus:ring-[#542813]/10 outline-none"
                  />
                </div>
              )}

              {availableRoles.length > 1 && (
                <fieldset className="space-y-2">
                  <legend className="text-xs font-bold text-stone-600 mb-2">
                    This number has more than one account. Which one do you want?
                  </legend>
                  {ROLE_OPTIONS.filter((option) => availableRoles.includes(option.role)).map(({ role: optionRole, label, Icon, color, background }) => (
                    <button
                      key={optionRole}
                      type="button"
                      aria-pressed={role === optionRole}
                      onClick={() => {
                        setRole(optionRole);
                        setError('');
                      }}
                      className={`w-full flex items-center gap-3 p-3 rounded-xl border text-left transition ${
                        role === optionRole ? 'border-[#8a5332] ring-2 ring-[#8a5332]/15' : 'border-stone-200 hover:border-stone-300'
                      }`}
                    >
                      <span className={`w-9 h-9 rounded-lg flex items-center justify-center ${background} ${color}`}>
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <span className="flex-1 text-sm font-bold text-gray-800">{label}</span>
                      {role === optionRole && <Check className="w-4 h-4 text-[#542813]" aria-hidden="true" />}
                    </button>
                  ))}
                </fieldset>
              )}
            </>
          ) : step === 'password' ? (
            <>
              <div>
                <label htmlFor="login-password" className="text-xs font-bold text-stone-500 block mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    autoFocus
                    required
                    className="w-full px-3 py-3 pr-12 text-sm rounded-xl border border-stone-200 focus:border-[#542813] focus:ring-2 focus:ring-[#542813]/10 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((shown) => !shown)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-800"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={changeIdentifier}
                className="w-full text-xs font-bold text-[#542813] hover:text-[#2b1206]"
              >
                Back
              </button>
            </>
          ) : (
            <>
              <div>
                <label htmlFor="login-code" className="text-xs font-bold text-stone-500 block mb-1.5">
                  Code
                </label>
                <input
                  id="login-code"
                  type="text"
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Enter code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  required
                  className="w-full px-3 py-3 text-center tracking-[0.5em] text-lg rounded-xl border border-stone-200 focus:border-[#542813] focus:ring-2 focus:ring-[#542813]/10 outline-none"
                />
              </div>
              {devOtp && (
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                  Development code: <strong>{devOtp}</strong>
                </p>
              )}
              <button
                type="button"
                onClick={changeIdentifier}
                className="w-full text-xs font-bold text-[#542813] hover:text-[#2b1206]"
              >
                Change number
              </button>
              <button
                type="button"
                onClick={resendCode}
                disabled={busy || resendCooldown > 0}
                className="w-full text-xs font-bold text-[#542813] hover:text-[#2b1206] disabled:text-stone-400 disabled:cursor-not-allowed"
              >
                {resendCooldown > 0 ? `Send the code again in ${resendCooldown}s` : 'Send the code again'}
              </button>
            </>
          )}

          {error && (
            <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-[#2b1206] via-[#481f0d] to-[#200d05] hover:from-[#3d1b0c] text-white font-bold text-sm shadow-md transition active:scale-95 disabled:opacity-60"
          >
            {busy ? 'Please wait…' : step === 'identifier' ? (isNew ? 'Send me a code' : 'Continue') : 'Sign in'}
            {step === 'otp' ? <Check className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
          </button>
        </form>
        )}

        {!recoveryCode && (
          <div className="mt-4 flex flex-col items-center gap-2 text-center">
            <button
              type="button"
              onClick={() => {
                setMode((m) => (m === 'password' || m === 'forgot' ? 'code' : 'password'));
                setError('');
              }}
              className="text-xs font-bold text-[#542813] hover:text-[#2b1206] underline underline-offset-2"
            >
              {mode === 'password' || mode === 'forgot' ? 'Sign in with a code instead' : 'Sign in with your username and password'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode((m) => (m === 'staff' ? 'code' : 'staff'));
                setError('');
              }}
              className="text-xs font-bold text-[#542813] hover:text-[#2b1206] underline underline-offset-2"
            >
              {mode === 'staff' ? 'Sign in with a phone number or email instead' : 'Kitchen team member? Sign in with your username'}
            </button>
          </div>
        )}

        <p className="mt-5 text-center text-xs text-stone-500">
          Can you offer a service like plumbing or repairs?{' '}
          <Link to="/neighbour/join" className="font-bold text-[#542813] hover:text-[#2b1206] underline underline-offset-2">Create a My Neighbour account</Link>
        </p>
        <p className="mt-3 text-center text-xs text-stone-500">
          <Link to="/join" className="font-bold text-[#542813] hover:text-[#2b1206] underline underline-offset-2">Join KitchenLink</Link>
        </p>
      </div>
    </div>
  );
}

/** A kitchen employee: the username and password their kitchen administrator gave them. */
function StaffLoginForm({ onSignedIn }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      onSignedIn(await staffLogin(username.trim(), password));
    } catch (err) {
      setError(err.message || 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  };
  const input = 'w-full px-3 py-3 text-sm rounded-xl border border-stone-200 focus:border-[#542813] focus:ring-2 focus:ring-[#542813]/10 outline-none';
  return (
    <form onSubmit={submit} className="bg-white rounded-3xl border border-stone-200/80 shadow-sm p-6 sm:p-8 space-y-4">
      <p className="text-sm font-bold text-gray-800">Kitchen team sign-in</p>
      <div>
        <label htmlFor="staff-username" className="text-xs font-bold text-stone-500 block mb-1.5">Username</label>
        <input id="staff-username" className={input} value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" spellCheck={false} autoComplete="username" required autoFocus placeholder="e.g. aline.barista" />
      </div>
      <div>
        <label htmlFor="staff-password" className="text-xs font-bold text-stone-500 block mb-1.5">Password</label>
        <div className="relative">
          <input id="staff-password" className={`${input} pr-16`} type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          <button type="button" onClick={() => setShow((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-stone-500">{show ? 'Hide' : 'Show'}</button>
        </div>
      </div>
      {error && <p role="alert" className="text-sm font-semibold text-red-600">{error}</p>}
      <button type="submit" disabled={busy} className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-[#2b1206] via-[#481f0d] to-[#200d05] text-white font-bold text-sm shadow-md disabled:opacity-60">
        {busy ? 'Please wait…' : 'Sign in'}
      </button>
      <p className="text-[11px] text-stone-400 text-center">Your kitchen administrator gives you these. Forgot them? Ask them to set a new password.</p>
    </form>
  );
}
