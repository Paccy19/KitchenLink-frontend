import React, { useEffect, useState } from 'react';
import { AlertTriangle, Bike, MapPin, Plus, Store, UtensilsCrossed } from 'lucide-react';
import DineInEntry from './DineInEntry';
import StepCard from './StepCard';
import KitchenLocationFields from '../vendor-dashboard/KitchenLocationFields';

const FULFILLMENT_OPTIONS = [
  { id: 'delivery', label: 'Bring it to me', hint: 'Someone brings it to you', icon: Bike },
  { id: 'pickup', label: "I'll pick it up", hint: 'Get it at the kitchen. No delivery cost.', icon: Store },
];
// Groceries: the same two ways, worded for a shop (no eating at a table).
const GROCERY_OPTIONS = [
  { id: 'delivery', label: 'Bring it to me', hint: 'A delivery worker brings your groceries', icon: Bike },
  { id: 'pickup', label: "I'll pick it up", hint: 'Collect it at the shop. No delivery cost.', icon: Store },
];

/** The map pin of a saved address ({ lat, lng } numbers), or null when it has none. */
export const addressPoint = (address) => {
  const lat = Number(address?.lat);
  const lng = Number(address?.lng);
  return address?.lat != null && address?.lng != null && Number.isFinite(lat) && Number.isFinite(lng)
    ? { lat, lng }
    : null;
};

const EMPTY_FORM = { title: 'Home', area: '', street: '', coords: { lat: '', lng: '' }, instructions: '' };

/** The place from the form, once it is on the map (the words are optional: the pin is what counts). */
const placeFromForm = (form) => {
  const lat = Number(form.coords.lat);
  const lng = Number(form.coords.lng);
  if (form.coords.lat === '' || form.coords.lng === '' || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return {
    title: form.title.trim() || 'Home',
    street: form.street.trim() || 'Place on the map',
    district: form.area.trim(),
    city: 'Kigali',
    instructions: form.instructions.trim(),
    lat,
    lng,
  };
};

const inputClass = (error) =>
  `w-full p-2.5 text-xs rounded-xl border bg-white outline-none focus:border-[#542813] ${
    error ? 'border-red-300' : 'border-stone-200'
  }`;

/**
 * Checkout step 1: delivery, pickup or eating in, then where to deliver. Each delivery
 * address has a map pin (searched or tapped), and the delivery fee is priced
 * by road from the kitchen to that pin — not to wherever the customer's phone
 * is right now. Addresses saved before pins existed ask for one.
 */
export default function FulfillmentSection({
  fulfillment,
  onFulfillmentChange,
  activeVendor,
  addresses,
  selectedAddressId,
  onSelectAddress,
  onAddAddress,
  onUpdateAddress,
  onError,
  // The place being typed, before "Save": checkout can order with it straight away.
  onDraft = () => {},
  // A grocery basket: a shop, not a kitchen.
  isGrocery = false,
}) {
  const isPickup = fulfillment === 'pickup';
  const isDineIn = fulfillment === 'dine_in';

  // The address form: a new address, or `editingId` when pinning a saved one.
  // No address saved yet: it is open straight away (one tap less).
  const [showForm, setShowForm] = useState(() => !(addresses && addresses.length));
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});

  const openNew = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setErrors({});
    setShowForm(true);
  };

  const openPin = (address) => {
    setEditingId(address.id);
    setForm({
      title: address.title || 'Home',
      area: address.district || '',
      street: address.street || '',
      coords: { lat: '', lng: '' },
      instructions: address.instructions || '',
    });
    setErrors({});
    setShowForm(true);
  };

  useEffect(() => {
    onDraft(showForm && !editingId ? placeFromForm(form) : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showForm, editingId, form]);

  const closeForm = () => {
    setShowForm(false);
    setEditingId(null);
    setErrors({});
  };

  const handleSave = (e) => {
    e.preventDefault();
    const saved = placeFromForm(form);
    if (!saved) {
      const next = { coords: 'Show us the place on the map: tap "Use where I am now", or tap the map.' };
      setErrors(next);
      onError(next.coords);
      return;
    }
    setErrors({});
    if (editingId) {
      onUpdateAddress(editingId, saved);
      onSelectAddress(editingId);
    } else {
      const created = onAddAddress(saved);
      if (created?.id) onSelectAddress(created.id);
    }
    closeForm();
    onError('');
  };

  return (
    <StepCard
      step={1}
      title={isDineIn ? 'At the restaurant' : 'How do you get it?'}
      action={
        !isPickup && !isDineIn && !showForm && (
          <button
            onClick={openNew}
            className="text-xs font-bold text-[#542813] hover:underline flex items-center gap-1 whitespace-nowrap flex-shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New place</span>
          </button>
        )
      }
    >
      <div role="radiogroup" aria-label="How do you get it?" className="grid grid-cols-2 gap-2.5">
        {(isGrocery ? GROCERY_OPTIONS : FULFILLMENT_OPTIONS).map((option) => {
          const Icon = option.icon;
          const selected = fulfillment === option.id;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onFulfillmentChange(option.id)}
              className={`flex items-start gap-2.5 p-3.5 rounded-2xl border text-left transition ${
                selected
                  ? 'border-[#542813] bg-[#faf6f2] ring-1 ring-[#542813]/20 shadow-sm'
                  : 'border-stone-200 hover:bg-stone-50'
              }`}
            >
              <Icon className={`w-5 h-5 flex-shrink-0 ${selected ? 'text-[#542813]' : 'text-stone-400'}`} />
              <span className="min-w-0">
                <span className="block font-bold text-xs text-gray-900">{option.label}</span>
                <span className="block text-[11px] text-stone-500 mt-0.5">{option.hint}</span>
              </span>
            </button>
          );
        })}
      </div>

      {!isGrocery && (
        <button type="button" onClick={() => onFulfillmentChange(isDineIn ? 'delivery' : 'dine_in')} className="text-xs font-bold text-[#542813] underline underline-offset-2">
          {isDineIn ? 'Not at the restaurant? Go back' : 'Eating at the restaurant now? Order from your table'}
        </button>
      )}

      {isDineIn ? (
        <DineInEntry activeVendor={activeVendor} />
      ) : isPickup ? (
        <div className="p-3.5 rounded-2xl bg-[#faf6f2] border border-[#ebd7c5] flex items-start gap-3 text-xs">
          <Store className="w-5 h-5 text-[#8a5332] flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-bold text-[#3d1b0c]">
              Get it at {activeVendor?.name || (isGrocery ? 'the shop' : 'the kitchen')}
              {activeVendor?.location ? ` · ${activeVendor.location}` : ''}
            </p>
            <p className="text-stone-600 mt-0.5">
              {isGrocery
                ? 'After you order, you get a code. We tell you when your groceries are packed. Show the code at the shop.'
                : 'After you order, you get a code. We tell you when it is ready. Show the code at the kitchen.'}
            </p>
          </div>
        </div>
      ) : !showForm ? (
        <div className="space-y-2.5">
          {addresses && addresses.length > 0 ? (
            addresses.map((addr) => {
              const pinned = Boolean(addressPoint(addr));
              const selected = selectedAddressId === addr.id;
              return (
                <label
                  key={addr.id}
                  className={`flex items-start gap-3 p-3.5 rounded-2xl border cursor-pointer transition ${
                    selected
                      ? 'border-[#542813] bg-[#faf6f2] ring-1 ring-[#542813]/20 shadow-sm'
                      : 'border-stone-200 hover:bg-stone-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="delivery_address"
                    checked={selected}
                    onChange={() => onSelectAddress(addr.id)}
                    className="mt-1 accent-[#542813]"
                  />
                  <div className="text-xs min-w-0">
                    <div className="font-bold text-gray-900 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#8a5332]" />
                      <span>{addr.title}</span>
                      {addr.isDefault && (
                        <span className="text-[10px] bg-stone-100 text-stone-600 px-1.5 py-0.5 rounded">
                          Default
                        </span>
                      )}
                    </div>
                    <p className="text-stone-700 mt-0.5 font-medium">{addr.street}, {addr.district}</p>
                    {addr.instructions && (
                      <p className="text-stone-400 italic mt-0.5">Note: {addr.instructions}</p>
                    )}
                    {!pinned && (
                      <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-amber-800 font-semibold">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>We need this place on the map to know the delivery price.</span>
                        <button
                          type="button"
                          onClick={(event) => {
                            event.preventDefault();
                            openPin(addr);
                          }}
                          className="underline font-bold"
                        >
                          Show it on the map
                        </button>
                      </p>
                    )}
                  </div>
                </label>
              );
            })
          ) : (
            <div className="text-xs text-stone-500 space-y-2">
              <p>Where should we bring it?</p>
              <button
                type="button"
                onClick={openNew}
                className="inline-flex items-center gap-1 font-bold text-[#542813] hover:underline"
              >
                <Plus className="w-3.5 h-3.5" /> Add a place
              </button>
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={handleSave} className="p-4 bg-stone-50 rounded-2xl space-y-3 border border-stone-200">
          <div className="font-bold text-xs text-stone-800">
            {editingId ? 'Show this place on the map' : 'Where should we bring it?'}
          </div>
          <KitchenLocationFields
            area={form.area}
            address={form.street}
            coords={form.coords}
            onChange={(patch) => {
              setErrors({});
              setForm((prev) => ({
                ...prev,
                ...(patch.area !== undefined ? { area: patch.area } : {}),
                ...(patch.address !== undefined ? { street: patch.address } : {}),
                ...(patch.coords !== undefined ? { coords: patch.coords } : {}),
              }));
            }}
            errors={errors}
            inputClass={inputClass}
            areaLabel="Area (optional)"
            addressLabel="Street or a place near you (optional)"
            place="the place"
            placeSpot="the place where we bring it"
            simple
            currentLocationHint="Are you there now? Tap Use where I am now. Somewhere else? Tap the map."
          />
          <input
            type="text"
            value={form.instructions}
            onChange={(e) => setForm((prev) => ({ ...prev, instructions: e.target.value }))}
            placeholder="Help us find you (optional): gate colour, floor..."
            className={inputClass(false)}
          />
          <div className="flex gap-2">
            <button
              type="submit"
              className="px-4 py-2 bg-gradient-to-r from-[#2b1206] to-[#542813] text-white rounded-xl text-xs font-bold shadow-sm transition active:scale-95"
            >
              Save this place
            </button>
            {addresses?.length > 0 && (
              <button
                type="button"
                onClick={closeForm}
                className="px-4 py-2 bg-stone-200 text-stone-700 rounded-xl text-xs font-bold hover:bg-stone-300 transition"
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      )}
    </StepCard>
  );
}
