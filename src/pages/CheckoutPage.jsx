import React, { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { useOrders } from '../context/OrderContext';
import { buildScheduledFor } from '../utils/schedule';
import { basketRuleProblem } from '../data/vendorTypes';
import { sanitizePhoneInput } from '../utils/validation';
import FulfillmentSection, { addressPoint } from '../components/checkout/FulfillmentSection';
import ScheduleSection from '../components/checkout/ScheduleSection';
import PaymentSection from '../components/checkout/PaymentSection';
import OrderSummary from '../components/checkout/OrderSummary';
import { EMPTY_PAYMENT_INPUTS, PAYMENT_METHODS, buildPaymentDetails } from '../components/checkout/paymentMethods';

export default function CheckoutPage() {
  const navigate = useNavigate();
  const {
    cartItems,
    activeVendor,
    subtotal,
    deliveryFee,
    deliveryQuote,
    grandTotal,
    clearCart,
    clearAfterCheckout,
    waitForCartSync,
    apiError: cartApiError,
    isSyncing,
    orderType,
    fulfillment,
    setFulfillment,
    scheduledDate,
    scheduledTime,
    preorderSpecial,
    orderingRules,
    totalItemCount,
    setCheckoutPoint,
    cartService,
  } = useCart();
  const { user, isAuthenticated, openAuthModal, addAddress, updateAddress } = useAuth();
  const { placeOrder, apiEnabled, apiError, clearApiError } = useOrders();

  const scheduledFor =
    orderType === 'scheduled'
      ? buildScheduledFor(scheduledDate, scheduledTime)
      : orderType === 'preorder' && preorderSpecial?.deliveryAt
        ? preorderSpecial.deliveryAt
        : null;

  // Pickup: the customer collects the food at the kitchen — no delivery fee,
  // no delivery worker, and the kitchen confirms with the customer's code.
  const isPickup = fulfillment === 'pickup';
  // Eating in is ordered from the table's QR menu, so it never reaches checkout's payment.
  const [eatHere, setEatHere] = useState(false);

  // Selected address state
  const [selectedAddressId, setSelectedAddressId] = useState(() => {
    return user.addresses && user.addresses.length > 0 ? user.addresses[0].id : 'new';
  });

  // Payment method state. Mobile Money starts with the number the customer
  // signed in with; they can still change it.
  const accountPhone = sanitizePhoneInput(user.phone);
  const [paymentMethod, setPaymentMethod] = useState('mobile_money');
  const [paymentInputs, setPaymentInputs] = useState(() => ({
    ...EMPTY_PAYMENT_INPUTS,
    mobile_money: { phone: accountPhone },
  }));

  // Signing in on this page fills the number in, unless one was already typed.
  useEffect(() => {
    if (!accountPhone) return;
    setPaymentInputs((prev) =>
      prev.mobile_money.phone ? prev : { ...prev, mobile_money: { phone: accountPhone } },
    );
  }, [accountPhone]);
  // A place typed in the form but not saved yet counts too (it is saved when ordering).
  const [draftPlace, setDraftPlace] = useState(null);
  const selectedAddress =
    user.addresses?.find((a) => a.id === selectedAddressId) || user.addresses?.[0] || draftPlace || null;
  // The delivery fee is priced to the chosen address's map pin (never to where
  // the customer's phone is now). No pin yet: no price until they add one.
  const deliveryPoint = addressPoint(selectedAddress);
  useEffect(() => {
    setCheckoutPoint(deliveryPoint || false);
  }, [deliveryPoint?.lat, deliveryPoint?.lng, setCheckoutPoint]);
  // Leaving checkout: the basket goes back to estimating from the current location.
  useEffect(() => () => setCheckoutPoint(null), [setCheckoutPoint]);
  const [orderNotes, setOrderNotes] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [showReferral, setShowReferral] = useState(false);
  const [showNote, setShowNote] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const setPaymentInput = (code, field, value) =>
    setPaymentInputs((prev) => ({
      ...prev,
      [code]: { ...prev[code], [field]: value },
    }));

  if (cartItems.length === 0) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center space-y-4 animate-scale-in">
        <div className="w-16 h-16 rounded-2xl bg-[#faf6f2] text-[#542813] border border-[#ebd7c5] mx-auto flex items-center justify-center shadow-sm">
          <AlertCircle className="w-8 h-8 text-[#6d391d]" />
        </div>
        <h2 className="text-2xl font-black text-gray-900">Your basket is empty</h2>
        <p className="text-sm text-stone-500">Choose food first.</p>
        <Link
          to="/"
          className="inline-block px-6 py-3 rounded-2xl bg-gradient-to-r from-[#2b1206] via-[#481f0d] to-[#200d05] text-white font-bold text-sm shadow-md shadow-[#2b1206]/20 transition-all hover:scale-[1.01] active:scale-95"
        >
          Find food
        </Link>
      </div>
    );
  }

  const handleConfirmOrder = async () => {
    if (isSyncing) {
      setErrorMsg('Please wait a moment and try again.');
      return;
    }
    if (!isAuthenticated) {
      openAuthModal();
      return;
    }

    const savedAddr = user.addresses?.find((a) => a.id === selectedAddressId) || user.addresses?.[0];
    // The form is open with a place on the map: order with it, and keep it for next time.
    const currentAddr = draftPlace && !addressPoint(savedAddr) ? draftPlace : savedAddr;
    if (currentAddr === draftPlace && draftPlace) {
      Promise.resolve(addAddress(draftPlace)).catch(() => null);
    }
    if (!isPickup && !currentAddr?.street) {
      setErrorMsg('Tell us where to bring it first.');
      return;
    }
    const currentPoint = addressPoint(currentAddr);
    if (!isPickup && !currentPoint) {
      setErrorMsg('Show your place on the map first, so we know the delivery price.');
      return;
    }
    if (!isPickup && deliveryQuote.unavailableReason) {
      setErrorMsg(deliveryQuote.unavailableReason);
      return;
    }
    if (!isPickup && deliveryFee == null) {
      setErrorMsg(
        deliveryQuote.errorMessage ||
          "We could not find the delivery price for this place. Check it on the map and try again.",
      );
      return;
    }

    // The kitchen type's minimum order / dishes-per-order rules.
    const ruleProblem = basketRuleProblem(orderingRules, { subtotal, itemCount: totalItemCount });
    if (ruleProblem) {
      setErrorMsg(ruleProblem);
      return;
    }

    const { error: paymentError, details: paymentDetails } = buildPaymentDetails(paymentMethod, paymentInputs);
    if (paymentError) {
      setErrorMsg(paymentError);
      return;
    }

    setIsSubmitting(true);
    setErrorMsg('');
    clearApiError();
    const method = PAYMENT_METHODS.find((m) => m.code === paymentMethod);
    try {
      if (!(await waitForCartSync())) {
        setErrorMsg('Your basket changed. Check it and tap the button again.');
        return;
      }
      const orderId = await placeOrder({
        items: cartItems,
        vendor: activeVendor,
        deliveryAddress: isPickup ? null : currentAddr,
        fulfillment,
        deliveryLocation: isPickup
          ? { note: orderNotes }
          : {
              address: currentAddr.street,
              neighborhood: currentAddr.district,
              // The chosen address's pin: the same point the fee was quoted for.
              latitude: currentPoint.lat,
              longitude: currentPoint.lng,
              note: [currentAddr.instructions, orderNotes].filter(Boolean).join(' | '),
            },
        paymentMethod: {
          code: method.code,
          label: method.label,
        },
        paymentDetails,
        orderType,
        scheduledFor,
        scheduledInfo: { date: scheduledDate, time: scheduledTime },
        specialText: orderType === 'preorder' ? preorderSpecial?.text ?? '' : '',
        referralCode,
        service: cartService,
        pricing: { subtotal, deliveryFee: deliveryFee ?? 0, total: grandTotal },
        specialNotes: orderNotes
      });

      if (apiEnabled) clearAfterCheckout();
      else await clearCart();
      navigate(`/track/${orderId}`);
    } catch (error) {
      setErrorMsg(error.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-fade-in">

      <h1 className="font-display text-3xl sm:text-4xl text-[#2b1206] mb-6">Check and pay</h1>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">

        {/* Left Column: Form & Information */}
        <div className="lg:col-span-7 space-y-6">

          <FulfillmentSection
            fulfillment={eatHere ? 'dine_in' : fulfillment}
            onFulfillmentChange={(value) => {
              setEatHere(value === 'dine_in');
              if (value !== 'dine_in') setFulfillment(value);
              setErrorMsg('');
            }}
            activeVendor={activeVendor}
            addresses={user.addresses}
            selectedAddressId={selectedAddressId}
            onSelectAddress={setSelectedAddressId}
            onAddAddress={addAddress}
            onUpdateAddress={updateAddress}
            onError={setErrorMsg}
            onDraft={setDraftPlace}
            isGrocery={cartService === 'grocery'}
          />

          {!eatHere && (<>
          <PaymentSection
            paymentMethod={paymentMethod}
            onMethodChange={setPaymentMethod}
            paymentInputs={paymentInputs}
            onInputChange={setPaymentInput}
            accountPhone={accountPhone}
          />

          {/* A host's code: optional, so it stays a small link until needed. */}
          {showReferral || referralCode ? (
            <div className="bg-white rounded-3xl p-5 border border-stone-200/80 shadow-sm">
              <label htmlFor="referral-code" className="block text-sm font-bold text-stone-700">Host's code</label>
              <input
                id="referral-code"
                value={referralCode}
                autoFocus={!referralCode}
                onChange={(event) => setReferralCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20))}
                placeholder="e.g. K7M2QX9PLA"
                className="mt-2 w-full text-sm p-3 rounded-xl border border-stone-200 outline-none focus:border-[#542813] focus:ring-2 focus:ring-[#542813]/15 tracking-widest"
              />
              <p className="mt-1 text-[11px] text-stone-500">From the person who sent you here. It does not change your price.</p>
            </div>
          ) : (
            <button type="button" onClick={() => setShowReferral(true)} className="self-start text-xs font-bold text-[#542813] underline underline-offset-2">
              Have a host's code?
            </button>
          )}

          {/* "Now" needs no card of its own: only a later or pre-ordered time is shown. */}
          {orderType !== 'immediate' && (
          <ScheduleSection
            orderType={orderType}
            isPickup={isPickup}
            isGrocery={cartService === 'grocery'}
            preorderSpecial={preorderSpecial}
            scheduledFor={scheduledFor}
            scheduledDate={scheduledDate}
            scheduledTime={scheduledTime}
            apiEnabled={apiEnabled}
          />
          )}

          {/* A note is optional: hidden behind one tap. */}
          {showNote || orderNotes ? (
            <div className="bg-white rounded-3xl p-5 border border-stone-200/80 shadow-sm space-y-2">
              <label htmlFor="order-note" className="block text-sm font-bold text-stone-700">{cartService === 'grocery' ? 'A note for the shop (e.g. ripe bananas please)' : 'A note for the kitchen'}</label>
              <textarea
                id="order-note"
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                placeholder="For example: no onions"
                rows={2}
                autoFocus
                className="w-full text-sm p-3 rounded-xl border border-stone-200 outline-none focus:border-[#542813] focus:ring-2 focus:ring-[#542813]/15 transition resize-none"
              />
            </div>
          ) : (
            <button type="button" onClick={() => setShowNote(true)} className="text-sm font-bold text-[#542813] underline underline-offset-2">{cartService === 'grocery' ? '+ Add a note for the shop' : '+ Add a note for the kitchen'}</button>
          )}
          </>)}

        </div>

        {/* Right Column: Order Summary & Placement */}
        {!eatHere && (
        <div className="lg:col-span-5">
          <OrderSummary
            activeVendor={activeVendor}
            cartItems={cartItems}
            subtotal={subtotal}
            deliveryFee={deliveryFee}
            deliveryQuote={deliveryQuote}
            deliveryPlace={{
              address: [selectedAddress?.street, selectedAddress?.district].filter(Boolean).join(', '),
              label: deliveryPoint ? 'pinned on the map' : 'no map pin yet',
            }}
            grandTotal={grandTotal}
            isPickup={isPickup}
            error={errorMsg || apiError || cartApiError}
            onPlaceOrder={handleConfirmOrder}
            isSubmitting={isSubmitting}
            disabled={isSubmitting || isSyncing || deliveryQuote.isLoading}
          />
        </div>
        )}

      </div>

    </div>
  );
}
