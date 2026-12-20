import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Store,
  User,
  Phone,
  MapPin,
  FileText,
  Clock,
  CreditCard,
  Upload,
  Check,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  BadgeCheck,
  ArrowRight,
  ShieldCheck,
  ShoppingBag,
} from 'lucide-react';
import { useVendor } from '../../context/VendorContext';
import { useIdentity } from '../../context/IdentityContext';
import { useToast } from '../../components/common/Toast';
import { ALL_SELLER_TYPES, SERVICES, typesForService, vendorTypeLabel, vendorTypeTitle } from '../../data/vendorTypes';
import { fetchVendorTypes } from '../../api/endpoints';
import VendorTypeProfile from '../../components/common/VendorTypeProfile';
import { parseCoords } from '../../components/vendor-dashboard/KitchenCoordinatesPicker';
import KitchenLocationFields from '../../components/vendor-dashboard/KitchenLocationFields';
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
} from '../../utils/validation';

const BANK_ACCOUNT_MAX_LENGTH = 20;

/** "0788123456" from any Rwandan phone format ('' when not valid yet). */
const localPhone = (value) => {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.startsWith('250')) digits = digits.slice(3);
  if (!digits.startsWith('0')) digits = `0${digits}`;
  return /^07\d{8}$/.test(digits) ? digits : '';
};

/** Mobile network of a Rwandan number: 078/079 MTN, 072/073 Airtel. */
const networkOf = (phone) => {
  const local = localPhone(phone);
  if (/^07[89]/.test(local)) return 'MTN Mobile Money';
  if (/^07[23]/.test(local)) return 'Airtel Money';
  return '';
};

// The third choice: a shop selling products in the Marketplace (the kitchen
// store on its own). It runs like a grocery shop; no kitchen is needed.
const SHOP_CHOICE = {
  code: 'shop',
  description: 'Clothes, phones, beauty, home products and more, sold in the Marketplace.',
  icon: ShoppingBag,
};

const STEPS = [
  { id: 1, label: 'Business', icon: Store },
  { id: 2, label: 'Operations', icon: MapPin },
  { id: 3, label: 'Verification', icon: ShieldCheck },
];

const INITIAL = {
  // What the seller sells: 'food' (a kitchen) or 'grocery' (a shop).
  service: 'food',
  name: '',
  // Kitchen type code (home_cook, restaurant, …); the vendor must pick one.
  type: '',
  ownerName: '',
  phone: '',
  email: '',
  description: '',
  location: '',
  address: '',
  // Kitchen coordinates as typed / picked on the map (strings).
  coords: { lat: '', lng: '' },
  openTime: '08:00',
  closeTime: '20:00',
  payoutMethod: 'MTN Mobile Money',
  payoutNumber: '',
  documents: [],
  agree: false,
};

export default function VendorRegisterPage() {
  const { registerVendor } = useVendor();
  const { success, error } = useToast();

  const [step, setStep] = useState(1);
  // /vendor-register?service=grocery opens on Groceries.
  const [searchParams] = useSearchParams();
  // ?service=shop opens on Products: a Marketplace shop, no kitchen needed.
  const [form, setForm] = useState(() => ({ ...INITIAL, service: ['grocery', 'shop'].includes(searchParams.get('service')) ? searchParams.get('service') : 'food' }));
  // /vendor-register?add=1: a signed-in person adds another restaurant or shop
  // on their own phone (no new number, no new sign-in).
  const addMode = searchParams.get('add') === '1';
  const { identity, token: identityToken, canAddBusiness, loading: identityLoading, refresh: refreshIdentity, switchWorkspace } = useIdentity();
  const navigate = useNavigate();
  const ownPhone = addMode && identity?.phone ? localPhone(identity.phone) || identity.phone : '';
  useEffect(() => {
    if (ownPhone) setForm((prev) => (prev.phone === ownPhone ? prev : { ...prev, phone: ownPhone, payoutMethod: networkOf(ownPhone) || prev.payoutMethod }));
  }, [ownPhone]);
  const isShop = form.service === 'shop';
  // A Marketplace shop runs like a grocery shop (products, not a menu).
  const isGrocery = form.service === 'grocery' || isShop;
  const serviceTypes = typesForService(form.service);
  const [errors, setErrors] = useState({});
  const [created, setCreated] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  // Food categories are not picked: KitchenLink assigns the chosen type's
  // default categories when the account is created. Shown here so the vendor
  // knows what they get (GET /vendors/types → default_categories).
  const [typeDefaults, setTypeDefaults] = useState({});
  useEffect(() => {
    let alive = true;
    fetchVendorTypes('all')
      .then((data) => {
        if (!alive) return;
        const byCode = {};
        (data?.vendor_types || []).forEach((type) => {
          byCode[type.code] = (type.default_categories || []).map((category) => category.name);
        });
        setTypeDefaults(byCode);
      })
      .catch(() => null);
    return () => {
      alive = false;
    };
  }, []);
  const autoCategories = form.type ? typeDefaults[form.type] || [] : [];

  const update = (patch) => setForm((prev) => ({ ...prev, ...patch }));
  const isBankPayout = form.payoutMethod === 'Bank Transfer';

  const handleDocuments = (event) => {
    const files = Array.from(event.target.files || []);
    update({ documents: [...form.documents, ...files] });
  };

  const validateStep = (current) => {
    const next = {};
    if (current === 1) {
      if (!form.name.trim()) next.name = 'Business name is required.';
      if (!form.type) next.type = isShop ? 'Choose the type of shop you run.' : isGrocery ? 'Choose the type of grocery business you run.' : 'Choose the type of food business you run.';
      if (!form.ownerName.trim()) next.ownerName = 'Owner name is required.';
      if (!form.phone.trim()) next.phone = 'Phone number is required.';
      else if (!isValidRwandaPhone(form.phone)) next.phone = PHONE_ERROR;
      if (form.email.trim() && !isValidEmail(form.email)) next.email = EMAIL_ERROR;
      if (form.description.trim().length < 10) {
        next.description = 'Please write at least 10 characters.';
      }
    }
    if (current === 2) {
      if (!form.location.trim()) next.location = 'Your area is required.';
      if (!parseCoords(form.coords)) {
        next.coords = "Enter your kitchen's latitude and longitude, or pick it on the map.";
      }
    }
    if (current === 3) {
      if (isBankPayout) {
        if (!form.payoutNumber.trim()) next.payoutNumber = 'Bank account number is required.';
        else if (form.payoutNumber.length < 6) next.payoutNumber = 'Enter a valid bank account number.';
      } else if (!localPhone(form.phone)) {
        next.payoutNumber = 'Enter a valid phone number in step 1 first — payouts go to that number.';
      } else if (networkOf(form.phone) && networkOf(form.phone) !== form.payoutMethod) {
        next.payoutNumber = `${localPhone(form.phone)} is an ${networkOf(form.phone).split(' ')[0]} number — choose ${networkOf(form.phone)}, or Bank Transfer.`;
      }
      if (form.documents.length === 0) next.documents = 'Upload at least one verification document.';
      if (!form.agree) next.agree = 'Please accept the vendor agreement.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const goNext = () => {
    if (!validateStep(step)) {
      // Bring the first problem into view: it may be above or below the button.
      requestAnimationFrame(() =>
        document.querySelector('form .text-red-500')?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
      );
      return;
    }
    setStep((prev) => Math.min(3, prev + 1));
  };
  const goBack = () => {
    setErrors({});
    setStep((prev) => Math.max(1, prev - 1));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!validateStep(3)) return;

    setSubmitting(true);
    try {
      const vendor = await registerVendor(
        { ...form, ...parseCoords(form.coords) },
        form.documents,
        addMode ? { addToAccount: { token: identityToken } } : {},
      );
      setCreated(vendor);
      if (addMode) refreshIdentity();
      success(addMode ? 'Added to your account.' : 'Vendor account created successfully!');
    } catch (err) {
      error(err?.message || 'Could not create your vendor account.');
    } finally {
      setSubmitting(false);
    }
  };

  if (created) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 animate-fade-in">
        <div className="bg-white rounded-3xl border border-stone-200/80 shadow-sm p-8 text-center space-y-5">
          <div className="w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-600 mx-auto flex items-center justify-center">
            <BadgeCheck className="w-9 h-9" />
          </div>
          <div>
            <h1 className="text-2xl font-black text-gray-900">You're all set, {created.name}!</h1>
            <p className="text-sm text-stone-500 mt-1 max-w-md mx-auto">
              Your account has been created. Your kitchen is listed on the marketplace while its verification is pending.
              Sign in to add your menu and manage your store.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-left">
            <Summary label="Kitchen type" value={vendorTypeLabel(created.typeCode || created.type)} />
            {created.foodCategories?.length > 0 && <Summary label="Food categories" value={created.foodCategories.join(', ')} />}
            <Summary label="Location" value={created.location} />
            <Summary label="Status" value={created.verificationStatus} />
          </div>

          {addMode ? (
            <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
              <button
                type="button"
                onClick={async () => {
                  const space = (created.workspaces || []).find((w) => w.type === 'vendor' && w.workspace_id === created.id);
                  try {
                    if (space) await switchWorkspace(space.id);
                    navigate('/vendor-dashboard');
                  } catch (switchError) {
                    error(switchError?.message || 'Could not open it.');
                  }
                }}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-[#2b1206] via-[#481f0d] to-[#200d05] text-white font-bold text-sm shadow-md transition active:scale-95"
              >
                Open the new business
                <ArrowRight className="w-4 h-4" />
              </button>
              <Link to="/profile" className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-sm transition active:scale-95">
                My accounts
              </Link>
            </div>
          ) : (
          <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
            <Link
              to="/vendor-login"
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-[#2b1206] via-[#481f0d] to-[#200d05] text-white font-bold text-sm shadow-md transition active:scale-95"
            >
              Go to Vendor Login
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/"
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-sm transition active:scale-95"
            >
              Back to marketplace
            </Link>
          </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12 animate-fade-in">
      <div className="text-center mb-8">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#faf6f2] text-[#3d1b0c] border border-[#ebd7c5] text-[11px] font-bold uppercase tracking-wider">
          <Sparkles className="w-3.5 h-3.5" />
          {isShop ? 'Sell your products online' : 'Turn your cooking into a business'}
        </span>
        <h1 className="mt-3 text-2xl sm:text-3xl font-black text-gray-900 tracking-tight">
          {addMode ? 'Add a business to your account' : isShop ? 'Open your shop on the Marketplace' : isGrocery ? 'Register your grocery shop' : 'Become a Vendor'}
        </h1>
        <p className="mt-1 text-sm text-stone-500 max-w-lg mx-auto">
          {addMode
            ? 'Another restaurant or shop on the same phone number. You switch between them from My accounts.'
            : 'Create your digital storefront on KitchenLink in a few steps — no restaurant required.'}
        </p>
        {addMode && !identityLoading && (!identityToken || !canAddBusiness) && (
          <p className="mt-4 rounded-2xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900">
            {identityToken
              ? 'Add and verify a phone number on your account first: your businesses use it.'
              : 'Sign in first: the new business is added to your account, on your phone number.'}
          </p>
        )}
        {!addMode && <p className="mt-3 text-xs font-bold text-stone-500">
          Already have a vendor account?{' '}
          <Link to="/vendor-login" className="text-[#542813] hover:text-[#2b1206] underline underline-offset-2">
            Log in
          </Link>
        </p>}
      </div>

      {/* Steps */}
      <div className="flex items-center justify-between mb-8">
        {STEPS.map((entry, index) => {
          const Icon = entry.icon;
          const isActive = step === entry.id;
          const isDone = step > entry.id;
          return (
            <React.Fragment key={entry.id}>
              <div className="flex flex-col items-center gap-1.5">
                <div
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center font-black transition ${
                    isDone
                      ? 'bg-emerald-500 text-white'
                      : isActive
                      ? 'bg-gradient-to-br from-[#2b1206] to-[#542813] text-white shadow-md'
                      : 'bg-white text-stone-400 border border-stone-200'
                  }`}
                >
                  {isDone ? <Check className="w-5 h-5" /> : <Icon className="w-5 h-5" />}
                </div>
                <span className={`text-[11px] font-bold ${isActive || isDone ? 'text-[#542813]' : 'text-stone-400'}`}>
                  {entry.label}
                </span>
              </div>
              {index < STEPS.length - 1 && (
                <div className={`flex-1 h-0.5 mx-2 sm:mx-4 ${step > entry.id ? 'bg-emerald-400' : 'bg-stone-200'}`} />
              )}
            </React.Fragment>
          );
        })}
      </div>

      <form onSubmit={handleSubmit} className="bg-white rounded-3xl border border-stone-200/80 shadow-sm p-6 sm:p-8 space-y-6">
        {step === 1 && (
          <div className="space-y-4 animate-fade-in">
            <StepHeader title="Business details" />
            {/* Food or Groceries first: they are separate services with their own customers. */}
            <div>
              <p className="text-xs font-bold text-stone-500 mb-1.5">What do you sell?</p>
              <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-2.5" role="radiogroup" aria-label="What you sell">
                {[...SERVICES.filter((service) => service.code !== 'taxi'), SHOP_CHOICE].map(({ code, description, icon: Icon }) => {
                  const selected = form.service === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => update({ service: code, type: selected ? form.type : '' })}
                      className={`flex items-start gap-3 rounded-2xl border p-3 text-left transition active:scale-[0.99] ${
                        selected ? 'border-[#542813] bg-[#faf6f2] ring-2 ring-[#542813]/20' : 'border-stone-200 bg-white hover:bg-stone-50'
                      }`}
                    >
                      <span className="flex-shrink-0 w-9 h-9 rounded-xl flex items-center justify-center bg-[#fbeee0]"><Icon className="w-4 h-4 text-[#b5652b]" aria-hidden="true" /></span>
                      <span className="min-w-0">
                        <span className="block text-sm font-extrabold text-gray-900">{code === 'food' ? 'Food (a kitchen)' : code === 'shop' ? 'Products (a shop)' : 'Groceries (a shop)'}</span>
                        <span className="block text-[11px] text-stone-500 leading-snug mt-0.5">{description}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            <Field label="Business / vendor name" error={errors.name} icon={Store}>
              <input
                type="text"
                value={form.name}
                maxLength={NAME_MAX_LENGTH}
                onChange={(event) => update({ name: event.target.value })}
                placeholder={isShop ? 'e.g. Your Shop Name' : 'e.g. Your Kitchen Name'}
                className={inputClass(errors.name)}
              />
            </Field>

            {/* Kitchen type: required. Menu categories are not limited by it. */}
            <div>
              <p className="text-xs font-bold text-stone-500 mb-1.5">{isShop ? 'What kind of shop are you?' : isGrocery ? 'What kind of grocery business are you?' : 'What kind of food business are you?'}</p>
              <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2.5" role="radiogroup" aria-label={isGrocery ? 'Shop type' : 'Kitchen type'}>
                {serviceTypes.map((type) => {
                  const Icon = type.icon;
                  const selected = form.type === type.code;
                  return (
                    <button
                      key={type.code}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => update({ type: type.code })}
                      className={`flex items-start gap-3 rounded-2xl border p-3 text-left transition active:scale-[0.99] ${
                        selected
                          ? 'border-[#542813] bg-[#faf6f2] ring-2 ring-[#542813]/20'
                          : 'border-stone-200 bg-white hover:bg-stone-50'
                      }`}
                    >
                      <span className={`flex-shrink-0 w-9 h-9 rounded-xl flex items-center justify-center border ${type.badge}`}>
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-extrabold text-gray-900">{vendorTypeTitle(type)}</span>
                        <span className="block text-[11px] text-stone-500 leading-snug mt-0.5">{type.description}</span>
                      </span>
                      {selected && <Check className="w-4 h-4 text-[#542813] flex-shrink-0 ml-auto" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
              {/* The chosen type's profile: what it does well and what it's less suited for. */}
              {form.type && (
                <div className="mt-2 rounded-2xl border border-[#ebd7c5] bg-[#faf6f2] px-3.5 py-3">
                  <p className="text-xs font-black text-gray-900 mb-2">{vendorTypeTitle(ALL_SELLER_TYPES.find((type) => type.code === form.type))}</p>
                  <VendorTypeProfile type={form.type} />
                </div>
              )}
              {/* "Other": examples of what fits, so niche kitchens know they belong here. */}
              {form.type === 'other' && (
                <div className="mt-2 rounded-2xl border border-stone-200 bg-stone-50 px-3.5 py-2.5">
                  <p className="text-[11px] font-bold text-stone-600">Other is for kitchens like:</p>
                  <ul className="mt-1 grid sm:grid-cols-2 gap-x-4 gap-y-0.5 text-[11px] text-stone-500 list-disc pl-4">
                    {ALL_SELLER_TYPES.find((type) => type.code === 'other').examples.map((example) => (
                      <li key={example}>{example}</li>
                    ))}
                  </ul>
                  <p className="mt-1.5 text-[11px] text-stone-400">Same features as every kitchen type — customers can filter by Other to find unique kitchens.</p>
                </div>
              )}
              {/* The food categories this type gets automatically (no choosing needed). */}
              {form.type && autoCategories.length > 0 && (
                <div className="mt-2 rounded-2xl border border-stone-200 bg-white px-3.5 py-3">
                  <p className="text-[11px] font-bold text-stone-600 mb-1.5">
                    Your {isGrocery ? 'product' : 'food'} categories (added automatically for {vendorTypeLabel(form.type)} {isGrocery ? 'shops' : 'kitchens'})
                  </p>
                  <div className="flex flex-wrap gap-1.5" aria-label="Food categories added automatically">
                    {autoCategories.map((category) => (
                      <span
                        key={category}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#faf6f2] border border-[#ebd7c5] text-[11px] font-bold text-[#3d1b0c]"
                      >
                        <Check className="w-3 h-3" aria-hidden="true" />
                        {category}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {errors.type ? (
                <p className="text-[11px] text-red-500 font-semibold mt-1">{errors.type}</p>
              ) : (
                <p className="text-[11px] text-stone-400 mt-1">{isShop ? 'You can sell any kind of product whatever type you choose.' : 'You can sell any kind of food whatever type you choose.'}</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Owner name" error={errors.ownerName} icon={User}>
                <input
                  type="text"
                  value={form.ownerName}
                  maxLength={NAME_MAX_LENGTH}
                  onChange={(event) => update({ ownerName: formatNameInput(event.target.value) })}
                  placeholder="Full name"
                  className={inputClass(errors.ownerName)}
                />
              </Field>
              <Field label="Phone number" error={errors.phone} icon={Phone}>
                <input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  maxLength={PHONE_MAX_LENGTH}
                  value={form.phone}
                  readOnly={Boolean(ownPhone)}
                  onChange={(event) => {
                    const phone = sanitizePhoneInput(event.target.value);
                    // Mobile-money payouts use this number, so match its network.
                    const network = networkOf(phone);
                    update(network && !isBankPayout ? { phone, payoutMethod: network } : { phone });
                  }}
                  placeholder={PHONE_PLACEHOLDER}
                  className={inputClass(errors.phone)}
                />
              </Field>
            </div>

            <Field label="Email (optional)" error={errors.email}>
              <input
                type="email"
                autoComplete="email"
                maxLength={EMAIL_MAX_LENGTH}
                value={form.email}
                onChange={(event) => update({ email: sanitizeEmailInput(event.target.value) })}
                placeholder="you@example.rw"
                className={inputClass(errors.email)}
              />
            </Field>

            <Field label="Description" error={errors.description} icon={FileText}>
              <textarea
                value={form.description}
                onChange={(event) => update({ description: event.target.value })}
                rows={3}
                placeholder={isShop ? 'Describe your shop and what you sell…' : 'Describe your food, story and what makes it special…'}
                className={`${inputClass(errors.description)} resize-none`}
              />
            </Field>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4 animate-fade-in">
            <StepHeader title="Operations" />
            <div>
              <p className="text-xs font-bold text-stone-500 flex items-center gap-1.5 mb-1">
                <MapPin className="w-3.5 h-3.5 text-[#8a5332]" /> Kitchen location
              </p>
              <p className="text-[11px] text-stone-500 mb-3">
                Type your area to see it on the map, then your street to place your kitchen. When your store
                is open, customers find you on the map here. You can change it later in your profile.
              </p>
              <KitchenLocationFields
                area={form.location}
                address={form.address}
                coords={form.coords}
                onChange={({ area, ...rest }) =>
                  update(area !== undefined ? { ...rest, location: area } : rest)
                }
                errors={{ area: errors.location, coords: errors.coords }}
                inputClass={inputClass}
                addressLabel="Street address (optional)"
              />
            </div>


            <div className="grid grid-cols-2 gap-4">
              <Field label="Opens at" icon={Clock}>
                <input
                  type="time"
                  value={form.openTime}
                  onChange={(event) => update({ openTime: event.target.value })}
                  className={inputClass()}
                />
              </Field>
              <Field label="Closes at" icon={Clock}>
                <input
                  type="time"
                  value={form.closeTime}
                  onChange={(event) => update({ closeTime: event.target.value })}
                  className={inputClass()}
                />
              </Field>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4 animate-fade-in">
            <StepHeader title="Verification & payout" />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Payout method" icon={CreditCard}>
                <select
                  value={form.payoutMethod}
                  onChange={(event) => update({ payoutMethod: event.target.value, payoutNumber: '' })}
                  className={inputClass()}
                >
                  <option>MTN Mobile Money</option>
                  <option>Airtel Money</option>
                  <option>Bank Transfer</option>
                </select>
              </Field>
              <Field label={isBankPayout ? 'Bank account number' : 'Payout number'} error={errors.payoutNumber}>
                {isBankPayout ? (
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={BANK_ACCOUNT_MAX_LENGTH}
                    value={form.payoutNumber}
                    onChange={(event) =>
                      update({ payoutNumber: event.target.value.replace(/\D/g, '').slice(0, BANK_ACCOUNT_MAX_LENGTH) })
                    }
                    placeholder="Bank account number"
                    className={inputClass(errors.payoutNumber)}
                  />
                ) : (
                  <>
                    {/* Mobile-money payouts always go to the registered phone. */}
                    <input
                      type="tel"
                      readOnly
                      value={localPhone(form.phone) || form.phone}
                      placeholder={PHONE_PLACEHOLDER}
                      aria-describedby="payout-phone-hint"
                      className={`${inputClass(errors.payoutNumber)} bg-stone-50 text-stone-600 cursor-not-allowed`}
                    />
                    <p id="payout-phone-hint" className="mt-1 text-[11px] text-stone-500">
                      Your registered phone number. To use another number, change your phone in step 1.
                    </p>
                  </>
                )}
              </Field>
            </div>

            <div>
              <label className="text-xs font-bold text-stone-500 block mb-2">
                Verification documents (ID, food permit…)
              </label>
              <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-stone-300 hover:border-[#8a5332] hover:bg-[#faf6f2] rounded-2xl py-6 cursor-pointer transition">
                <Upload className="w-6 h-6 text-[#8a5332]" />
                <span className="text-xs font-bold text-stone-600">Click to upload documents</span>
                <span className="text-[11px] text-stone-400">PDF, JPG or PNG (max 5 MB each)</span>
                <input type="file" multiple accept="image/*,.pdf" className="hidden" onChange={handleDocuments} />
              </label>
              {form.documents.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {form.documents.map((file) => (
                    <li key={file.name} className="flex items-center gap-2 text-xs text-stone-600 font-medium">
                      <FileText className="w-3.5 h-3.5 text-[#8a5332]" />
                      {file.name}
                    </li>
                  ))}
                </ul>
              )}
              {errors.documents && (
                <p className="text-[11px] text-red-500 font-semibold mt-1.5">{errors.documents}</p>
              )}
            </div>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.agree}
                onChange={(event) => update({ agree: event.target.checked })}
                className="mt-0.5 w-4 h-4 accent-[#542813]"
              />
              <span className="text-xs text-stone-600 font-medium">
                I confirm the information is accurate and agree to the KitchenLink vendor terms & commission
                policy.
              </span>
            </label>
            {errors.agree && <p className="text-[11px] text-red-500 font-semibold">{errors.agree}</p>}
          </div>
        )}

        <div className="flex items-center justify-between pt-4 border-t border-stone-100">
          {step > 1 ? (
            <button
              type="button"
              onClick={goBack}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-sm transition active:scale-95"
            >
              <ChevronLeft className="w-4 h-4" />
              Back
            </button>
          ) : (
            <Link
              to="/"
              className="text-xs font-bold text-stone-500 hover:text-[#542813] transition"
            >
              Cancel
            </Link>
          )}

          {step < 3 ? (
            <button
              type="button"
              onClick={goNext}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#2b1206] via-[#481f0d] to-[#200d05] hover:from-[#3d1b0c] text-white font-bold text-sm shadow-md transition active:scale-95"
            >
              Continue
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#2b1206] via-[#481f0d] to-[#200d05] hover:from-[#3d1b0c] text-white font-bold text-sm shadow-md transition active:scale-95 disabled:opacity-60"
            >
              <BadgeCheck className="w-4 h-4 text-[#d9bda6]" />
              {submitting ? 'Creating account…' : 'Create Vendor Account'}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

function StepHeader({ title, subtitle }) {
  return (
    <div>
      <h2 className="text-lg font-black text-gray-900">{title}</h2>
      <p className="text-xs text-stone-400 font-medium">{subtitle}</p>
    </div>
  );
}

function Field({ label, error, icon: Icon, children }) {
  return (
    <div>
      <label className="text-xs font-bold text-stone-500 block mb-1.5">{label}</label>
      <div className="relative">
        {Icon && <Icon className="w-4 h-4 text-stone-400 absolute left-3 top-3.5 pointer-events-none" />}
        <div className={Icon ? '[&_input]:pl-9 [&_select]:pl-9 [&_textarea]:pl-9' : ''}>{children}</div>
      </div>
      {error && <p className="text-[11px] text-red-500 font-semibold mt-1">{error}</p>}
    </div>
  );
}

function Summary({ label, value }) {
  return (
    <div className="rounded-2xl bg-stone-50 border border-stone-100 p-3">
      <p className="text-[11px] font-bold uppercase tracking-wider text-stone-400">{label}</p>
      <p className="mt-1 text-sm font-bold text-gray-900 truncate">{value}</p>
    </div>
  );
}

function inputClass(error) {
  return `w-full text-sm p-3 rounded-xl border outline-none transition ${
    error ? 'border-red-300 focus:border-red-400' : 'border-stone-200 focus:border-[#542813] focus:ring-2 focus:ring-[#542813]/10'
  }`;
}
