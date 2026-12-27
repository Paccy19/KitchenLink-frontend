import React, { useEffect, useRef, useState } from 'react';
import { shrinkAvatar } from '../utils/shrinkImage';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import WishlistPage from './WishlistPage';
import { 
  MapPin, 
  Plus, 
  Trash2, 
  ListOrdered,
  Edit2,
  Camera,
  Heart,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import FadeImage from '../components/common/FadeImage';
import KitchenLocationFields from '../components/vendor-dashboard/KitchenLocationFields';
import {
  NAME_MAX_LENGTH,
  formatNameInput,
  EMAIL_ERROR,
  EMAIL_MAX_LENGTH,
  PHONE_ERROR,
  PHONE_MAX_LENGTH,
  PHONE_PLACEHOLDER,
  isValidEmail,
  isValidRwandaPhone,
  sanitizeEmailInput,
  sanitizePhoneInput,
  toLocalRwandaPhone,
} from '../utils/validation';
import { confirmEmailVerification, confirmPhoneChange, deleteMyAccount, startEmailVerification, startPhoneChange } from '../api/endpoints';
import WorkspaceSwitcher from '../components/common/WorkspaceSwitcher';
import TrustedDevices from '../components/common/TrustedDevices';
import LoginSettingsCard from '../components/common/LoginSettingsCard';
import AccountTypeChooser from '../components/common/AccountTypeChooser';
import SwitchAccountButton from '../components/common/SwitchAccountButton';
import { ArrowLeftRight } from 'lucide-react';

/**
 * A new phone or email only replaces the old one once the code sent to it is
 * entered (the server keeps the number/address it sent the code to). Email
 * codes are never shown; an SMS code is shown only by a development server.
 */
function VerifyContactForm({ pending, onVerified, onCancel }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isPhone = pending.kind === 'phone';

  const submit = async (event) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) return setError('Enter the 6-digit code.');
    setBusy(true);
    setError('');
    try {
      const { customer } = await (isPhone ? confirmPhoneChange(code) : confirmEmailVerification(code));
      onVerified(customer);
    } catch (err) {
      setCode('');
      setError(err?.message || 'Could not verify the code.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="bg-white rounded-3xl p-6 border border-[#ebd7c5] shadow-sm mb-8 space-y-3 animate-scale-in">
      <h3 className="font-extrabold text-gray-900 text-sm">{isPhone ? 'Verify your new phone number' : 'Verify your email address'}</h3>
      <p className="text-xs text-stone-500">
        Enter the code we sent to <strong className="text-gray-900">{pending.sentTo || pending.target}</strong>.
        {isPhone ? ' Your current number stays on your account until then.' : ' Delivery codes are sent only to a verified email.'}
      </p>
      {pending.devOtp && (
        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">Development code: {pending.devOtp}</p>
      )}
      <input
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
        placeholder="6-digit code"
        className="w-full sm:w-48 text-sm p-3 rounded-xl border border-stone-200 outline-none focus:border-[#542813] tracking-widest font-bold"
      />
      {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="px-5 py-2.5 bg-gradient-to-r from-[#2b1206] via-[#481f0d] to-[#200d05] text-white font-bold text-xs rounded-xl shadow-md transition active:scale-95 disabled:opacity-60">
          {busy ? 'Verifying…' : 'Verify'}
        </button>
        <button type="button" onClick={onCancel} className="px-4 py-2.5 rounded-xl bg-stone-100 text-stone-700 font-bold text-xs">Later</button>
      </div>
    </form>
  );
}

const initialsOf = (name) => {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || '?';
};

export default function ProfilePage() {
  const { 
    user,
    logout,
    updateProfile,
    applyCustomer,
    addAddress, 
    deleteAddress, 
    setDefaultAddress 
  } = useAuth();
  const [params, setParams] = useSearchParams();
  const { hash } = useLocation();
  // "My accounts" from the account menu lands on its card.
  useEffect(() => {
    if (hash !== '#my-accounts') return undefined;
    const timer = setTimeout(() => document.getElementById('my-accounts')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
    return () => clearTimeout(timer);
  }, [hash]);
  // "Switch account": every kind of account, opened or signed up for.
  const [choosing, setChoosing] = useState(params.get('switch') === '1');
  const activeTab = params.get('tab') === 'saved' ? 'saved' : 'addresses';
  const setActiveTab = (tab) => setParams(tab === 'saved' ? { tab: 'saved' } : {}, { replace: true });
  const [avatarUrl, setAvatarUrl] = useState(user.avatar);
  const avatarInputRef = useRef(null);
  
  // Profile edit state
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone);
  const [email, setEmail] = useState(user.email || '');

  // Add Address Form
  const [showAddAddr, setShowAddAddr] = useState(false);
  const [title, setTitle] = useState('Home');
  const [street, setStreet] = useState('');
  const [district, setDistrict] = useState('');
  // The address's map pin ({ lat, lng } strings): delivery is priced to it.
  const [pin, setPin] = useState({ lat: '', lng: '' });
  const [addrError, setAddrError] = useState('');
  const [instructions, setInstructions] = useState('');

  const [profileError, setProfileError] = useState('');
  // A phone/email waiting for its code: { kind: 'phone'|'email', target, sentTo, devOtp }.
  const [pendingContact, setPendingContact] = useState(null);

  /** Sends the code that proves a new phone or email (the server refuses another customer's). */
  const requestCode = async (kind, target) => {
    const result = kind === 'phone' ? await startPhoneChange(target) : await startEmailVerification(target);
    // Only an SMS code on a development server ever comes back; never an email code.
    setPendingContact({ kind, target, sentTo: result.sent_to, devOtp: kind === 'phone' ? result.dev_otp || '' : '' });
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (phone && !isValidRwandaPhone(phone)) {
      setProfileError(PHONE_ERROR);
      return;
    }
    if (email.trim() && !isValidEmail(email)) {
      setProfileError(EMAIL_ERROR);
      return;
    }
    setProfileError('');
    const phoneChanged = Boolean(phone) && toLocalRwandaPhone(phone) !== toLocalRwandaPhone(user.phone || '');
    const emailChanged = Boolean(email.trim()) && email.trim().toLowerCase() !== (user.email || '').toLowerCase();
    try {
      // The name (and removing the email) save straight away; a new phone or
      // email is saved only after its code (the server refuses another
      // customer's number, keeping the form open with its message).
      await updateProfile({ name, ...(!email.trim() && user.email ? { email: '' } : {}) });
      if (phoneChanged) await requestCode('phone', phone.trim());
      else if (emailChanged) await requestCode('email', email.trim());
      setIsEditing(false);
    } catch (error) {
      setProfileError(error?.message || 'Could not save your profile.');
    }
  };

  const onContactVerified = (customer) => {
    applyCustomer(customer);
    setPhone(customer.phone_number || '');
    setEmail(customer.email || '');
    setPendingContact(null);
  };

  const handleAvatarChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|gif)$/i.test(file.type)) return;
    // Shrunk first: phone photos are far bigger than the 1 MB upload limit.
    shrinkAvatar(file)
      .then((dataUri) => {
        setAvatarUrl(dataUri);
        return updateProfile({ avatar: dataUri });
      })
      .catch(() => setAvatarUrl(user.avatar));
  };

  const handleAddAddress = (e) => {
    e.preventDefault();
    if (!street.trim() || !district.trim()) {
      setAddrError('Enter the area and the street or a landmark.');
      return;
    }
    const lat = Number(pin.lat);
    const lng = Number(pin.lng);
    if (pin.lat === '' || pin.lng === '' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      setAddrError('Put the pin on the delivery spot: search the street, tap the map, or use your current location.');
      return;
    }
    addAddress({ title, street: street.trim(), district: district.trim(), city: 'Kigali', instructions, lat, lng });
    setShowAddAddr(false);
    setStreet('');
    setDistrict('');
    setPin({ lat: '', lng: '' });
    setAddrError('');
    setInstructions('');
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-fade-in">
      
      {/* Profile Header */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-stone-200/80 shadow-sm mb-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <div className="relative">
            <FadeImage
              src={avatarUrl}
              alt={user.name}
              priority
              className="w-20 h-20 rounded-2xl object-cover ring-4 ring-[#ebd7c5]"
              fallback={
                <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-[#faf6f2] to-[#f5ebe1] ring-4 ring-[#ebd7c5] flex items-center justify-center text-xl font-black text-[#542813]">
                  {initialsOf(user.name)}
                </div>
              }
            />
            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              title="Upload profile picture"
              className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-[#542813] text-white flex items-center justify-center shadow-md hover:bg-[#2b1206] transition active:scale-90"
            >
              <Camera className="w-4 h-4" />
            </button>
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={handleAvatarChange}
              className="hidden"
            />
          </div>
          <div>
            <h1 className="text-2xl font-black text-gray-900">{user.name}</h1>
            <p className="text-xs text-stone-500 font-medium mt-0.5 break-all">{[user.phone, user.email].filter(Boolean).join(' · ')}</p>
            {/* Unverified contact details never sign in or receive delivery codes. */}
            {user.email && !user.emailVerified && !pendingContact && (
              <button type="button" onClick={() => requestCode('email', user.email).catch((err) => setProfileError(err?.message || 'Could not send the code.'))} className="mt-1 block text-[11px] font-bold text-amber-700 underline">
                Email not verified: send a code to verify it
              </button>
            )}
            {user.pendingPhone && !pendingContact && (
              <button type="button" onClick={() => requestCode('phone', user.pendingPhone).catch((err) => setProfileError(err?.message || 'Could not send the code.'))} className="mt-1 block text-[11px] font-bold text-amber-700 underline">
                Verify your phone number {user.pendingPhone}
              </button>
            )}
            {!isEditing && profileError && <p className="mt-1 text-[11px] font-semibold text-red-600">{profileError}</p>}
            <span className="inline-block mt-2 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
              My account
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <SwitchAccountButton />
          <Link
            to="/orders"
            className="px-4 py-2 rounded-xl bg-[#faf6f2] hover:bg-[#f5ebe1] text-[#3d1b0c] border border-[#ebd7c5] font-bold text-xs flex items-center gap-1.5 transition active:scale-95"
          >
            <ListOrdered className="w-4 h-4 text-[#6d391d]" />
            <span>My orders</span>
          </Link>
          <button
            onClick={() => setIsEditing(!isEditing)}
            className="px-4 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs flex items-center gap-1.5 transition active:scale-95"
          >
            <Edit2 className="w-3.5 h-3.5" />
            <span>{isEditing ? 'Cancel' : 'Change my details'}</span>
          </button>
        </div>
      </div>

      {pendingContact && (
        <VerifyContactForm pending={pendingContact} onVerified={onContactVerified} onCancel={() => setPendingContact(null)} />
      )}

      {/* My accounts: everything on this phone number, one tap each (not the public service tiles). */}
      <div id="my-accounts" className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-sm mb-8 scroll-mt-24">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-gray-900">My accounts</h2>
            <p className="mt-1 text-xs text-stone-500">Everything on your phone number: open any of them without signing in again.</p>
          </div>
          <button
            type="button"
            onClick={() => setChoosing((value) => !value)}
            aria-expanded={choosing}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#2b1206] to-[#542813] text-white text-xs font-bold shadow-md active:scale-95"
          >
            <ArrowLeftRight className="w-4 h-4" /> {choosing ? 'Done' : 'Switch account'}
          </button>
        </div>
        <div className="mt-4">
          {choosing ? (
            <>
              <p className="mb-3 text-xs text-stone-600">Choose an account. One you have opens; one you don't have lets you sign up with your number.</p>
              <AccountTypeChooser onDone={() => setChoosing(false)} />
            </>
          ) : <WorkspaceSwitcher />}
        </div>
      </div>

      {/* Profile Edit Form if active */}
      {isEditing && (
        <form onSubmit={handleSaveProfile} className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-sm mb-8 space-y-4 animate-scale-in">
          <h3 className="font-extrabold text-gray-900 text-sm">Edit Personal Details</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-bold text-stone-500 block mb-1">Full Name</label>
              <input
                type="text"
                value={name}
                maxLength={NAME_MAX_LENGTH}
                onChange={(e) => setName(formatNameInput(e.target.value))}
                className="w-full text-xs p-3 rounded-xl border border-stone-200 outline-none focus:border-[#542813] transition"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-stone-500 block mb-1">Phone Number</label>
              <input
                type="tel"
                inputMode="tel"
                maxLength={PHONE_MAX_LENGTH}
                placeholder={PHONE_PLACEHOLDER}
                value={phone}
                onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
                className="w-full text-xs p-3 rounded-xl border border-stone-200 outline-none focus:border-[#542813] transition"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-stone-500 block mb-1">Email</label>
              <input
                type="email"
                maxLength={EMAIL_MAX_LENGTH}
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(sanitizeEmailInput(e.target.value))}
                className="w-full text-xs p-3 rounded-xl border border-stone-200 outline-none focus:border-[#542813] transition"
              />
            </div>
          </div>
          {profileError && <p className="text-xs font-semibold text-red-600">{profileError}</p>}
          <button type="submit" className="px-5 py-2.5 bg-gradient-to-r from-[#2b1206] via-[#481f0d] to-[#200d05] text-white font-bold text-xs rounded-xl shadow-md transition active:scale-95">
            Save Changes
          </button>
        </form>
      )}

      {/* Tabs */}
      <div className="flex border-b border-stone-200 mb-6 gap-6 overflow-x-auto">
        <button
          onClick={() => setActiveTab('addresses')}
          className={`pb-3 text-xs sm:text-sm font-bold flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
            activeTab === 'addresses'
              ? 'border-[#542813] text-[#542813]'
              : 'border-transparent text-stone-500 hover:text-stone-900'
          }`}
        >
          <MapPin className="w-4 h-4 text-[#8a5332]" />
          <span>My addresses ({user.addresses?.length || 0})</span>
        </button>

        <button
          onClick={() => setActiveTab('saved')}
          className={`pb-3 text-xs sm:text-sm font-bold flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
            activeTab === 'saved'
              ? 'border-[#542813] text-[#542813]'
              : 'border-transparent text-stone-500 hover:text-stone-900'
          }`}
        >
          <Heart className="w-4 h-4 text-rose-500" />
          <span>Saved dishes</span>
        </button>

      </div>

      {/* Tab 1: Saved Addresses */}
      {activeTab === 'addresses' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="font-extrabold text-base text-gray-900">My addresses</h3>
            {!showAddAddr && (
              <button
                onClick={() => setShowAddAddr(true)}
                className="px-3.5 py-2 bg-gradient-to-r from-[#2b1206] to-[#542813] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-md transition active:scale-95"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Address</span>
              </button>
            )}
          </div>

          {showAddAddr && (
            <form onSubmit={handleAddAddress} className="p-5 bg-white rounded-3xl border border-stone-200 space-y-3 animate-scale-in">
              <h4 className="font-bold text-xs text-stone-800">Add New Address in Kigali</h4>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Label (e.g. Home, Work, Aunt's House)"
                className="w-full p-2.5 text-xs rounded-xl border border-stone-200 outline-none focus:border-[#542813]"
                required
              />
              {/* The map pin is where the delivery fee is calculated to. */}
              <KitchenLocationFields
                area={district}
                address={street}
                coords={pin}
                onChange={(patch) => {
                  setAddrError('');
                  if (patch.area !== undefined) setDistrict(patch.area.slice(0, 80));
                  if (patch.address !== undefined) setStreet(patch.address);
                  if (patch.coords !== undefined) setPin(patch.coords);
                }}
                errors={addrError ? { coords: addrError } : {}}
                inputClass={(error) =>
                  `w-full p-2.5 text-xs rounded-xl border outline-none focus:border-[#542813] ${error ? 'border-red-300' : 'border-stone-200'}`
                }
                areaLabel="Area"
                addressLabel="Street name / Landmark"
                place="the delivery spot"
                placeSpot="the exact spot where the food should arrive"
                currentLocationHint="At this address right now? Detect it. Otherwise search the area and street, or tap the map."
              />
              <input
                type="text"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="Notes for the delivery worker (gate color, doorbell, etc.)"
                className="w-full p-2.5 text-xs rounded-xl border border-stone-200 outline-none focus:border-[#542813]"
              />
              <div className="flex gap-2">
                <button type="submit" className="px-4 py-2 bg-gradient-to-r from-[#2b1206] to-[#542813] text-white font-bold text-xs rounded-xl shadow-sm active:scale-95">
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddAddr(false)}
                  className="px-4 py-2 bg-stone-100 text-stone-700 font-bold text-xs rounded-xl hover:bg-stone-200"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {user.addresses?.map((addr) => (
              <div
                key={addr.id}
                className="p-5 bg-white rounded-3xl border border-stone-200/80 shadow-sm hover:border-[#ebd7c5] hover:shadow-md transition flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-extrabold text-sm text-gray-900 flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-[#8a5332]" />
                      {addr.title}
                    </span>
                    {addr.isDefault && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                        Default
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-stone-700 font-medium">{addr.street}</p>
                  <p className="text-xs text-stone-400">{addr.district}, Kigali</p>
                  {(addr.lat == null || addr.lng == null) && (
                    <p className="text-[11px] text-amber-700 font-semibold mt-1">
                      No map pin yet: add it at checkout so the delivery fee can be calculated.
                    </p>
                  )}
                  {addr.instructions && (
                    <p className="text-[11px] text-stone-500 italic mt-2">Note: {addr.instructions}</p>
                  )}
                </div>

                <div className="flex items-center justify-between pt-4 mt-4 border-t border-stone-100 text-xs">
                  {!addr.isDefault ? (
                    <button
                      onClick={() => setDefaultAddress(addr.id)}
                      className="font-bold text-[#542813] hover:text-[#2b1206]"
                    >
                      Set as Default
                    </button>
                  ) : (
                    <span className="text-stone-400 font-medium">Primary location</span>
                  )}
                  <button
                    onClick={() => deleteAddress(addr.id)}
                    className="text-red-500 hover:text-red-700 p-1 transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 2: saved dishes (what used to be the separate Saved page) */}
      {activeTab === 'saved' && <WishlistPage embedded />}

      <LoginSettingsCard className="mt-12 bg-white rounded-3xl p-6 border border-stone-200/80 shadow-sm" />

      <TrustedDevices role="customer" onSignedOutHere={logout} className="mt-12 bg-white rounded-3xl p-6 border border-stone-200/80 shadow-sm" />

      <DeleteAccountCard onDeleted={logout} />
    </div>
  );
}

/**
 * "Delete my account": erases this customer account for good, after typing DELETE.
 * Orders and payments stay in the books without personal details; restaurants,
 * shops and delivery accounts on the same number are not deleted.
 */
function DeleteAccountCard({ onDeleted }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ready = confirm.trim().toUpperCase() === 'DELETE';

  const submit = async (event) => {
    event.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError('');
    try {
      await deleteMyAccount('DELETE');
      onDeleted();
      navigate('/', { replace: true, state: { accountDeleted: true } });
    } catch (requestError) {
      setError(requestError?.message || 'Your account could not be deleted. Please try again.');
      setBusy(false);
    }
  };

  return (
    <div id="delete-account" className="mt-12 bg-white rounded-3xl p-6 border border-red-200 shadow-sm">
      <h2 className="text-base font-black text-red-700">Delete my account</h2>
      <p className="mt-1 text-xs text-stone-600">
        Your name, phone number, email, addresses, saved dishes and messages are removed for good. This cannot be undone.
      </p>
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-red-300 text-red-700 hover:bg-red-50 text-xs font-bold"
        >
          <Trash2 className="w-4 h-4" /> Delete my account
        </button>
      ) : (
        <form onSubmit={submit} className="mt-4 space-y-3">
          <ul className="list-disc pl-5 text-xs text-stone-600 space-y-1">
            <li>Orders still in progress and refunds not yet paid must finish first.</li>
            <li>Your host profile closes too. Withdraw your host earnings first.</li>
            <li>Restaurants, shops and delivery accounts on your number are not deleted.</li>
            <li>You can join again later with the same number as a new account.</li>
          </ul>
          <label className="block text-xs font-bold text-stone-600">
            Type DELETE to confirm
            <input
              type="text"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value.slice(0, 10))}
              autoComplete="off"
              className="mt-1 w-full max-w-xs text-xs p-3 rounded-xl border border-stone-200 outline-none focus:border-red-500"
            />
          </label>
          {error && <p role="alert" className="text-xs font-semibold text-red-600">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={!ready || busy}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold disabled:opacity-50"
            >
              <Trash2 className="w-4 h-4" /> {busy ? 'Deleting…' : 'Delete my account for good'}
            </button>
            <button
              type="button"
              onClick={() => { setOpen(false); setConfirm(''); setError(''); }}
              className="px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold"
            >
              Keep my account
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
