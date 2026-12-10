import React, { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { 
  ArrowLeft, 
  CheckCircle2, 
  Clock, 
  MapPin, 
  Phone, 
  Bike, 
  Star, 
  ChefHat, 
  RefreshCw,
  Check,
  ClipboardList,
  PackageCheck,
  ShoppingBag,
  ShieldCheck,
  CalendarClock,
  LifeBuoy,
  Store,
  Navigation,
} from 'lucide-react';
import OrderIssues from '../components/order/OrderIssues';
import OrderChanges from '../components/order/OrderChanges';
import { useOrders, ORDER_STATUSES, PICKUP_ORDER_STATUSES, KITCHEN_DELIVERY_ORDER_STATUSES, wordStatuses, wordsForContents } from '../context/OrderContext';
import RefundCard from '../components/orders/RefundCard';
import DeliveryCodeCard from '../components/orders/DeliveryCodeCard';
import EventBalanceCard from '../components/orders/EventBalanceCard';
import MobileMoneyPending from '../components/orders/MobileMoneyPending';
import OrderReviewCard from '../components/orders/OrderReviewCard';
import SubstitutionQuestions from '../components/orders/SubstitutionQuestions';
import SwitchToDeliveryModal from '../components/orders/SwitchToDeliveryModal';
import CallKitchenButton from '../components/orders/CallKitchenButton';
import KitchenDirectionsModal from '../components/orders/KitchenDirectionsModal';
import ContactKitchen from '../components/orders/ContactKitchen';
import LiveDeliveryTracker from '../components/tracking/LiveDeliveryTracker';
import { formatScheduledFor } from '../utils/schedule';

function StepIcon({ iconKey, className = "w-4 h-4" }) {
  switch (iconKey) {
    case 'clipboard': return <ClipboardList className={className} />;
    case 'check-circle': return <CheckCircle2 className={className} />;
    case 'chef-hat': return <ChefHat className={className} />;
    case 'shopping-bag': return <ShoppingBag className={className} />;
    case 'bike': return <Bike className={className} />;
    case 'package': return <PackageCheck className={className} />;
    default: return <Check className={className} />;
  }
}

export default function OrderTrackingPage() {
  const { orderId } = useParams();
  const { 
    orders, 
    activeTrackingOrderId, 
    cancelOrder,
    respondToIssue,
    changeItem,
    apiEnabled,
    apiError,
    refreshOrder,
  } = useOrders();
  const navigate = useNavigate();

  const [switchOpen, setSwitchOpen] = useState(false);
  const [switchedNotice, setSwitchedNotice] = useState(false);
  const [directionsOpen, setDirectionsOpen] = useState(false);

  const targetOrderId = orderId || activeTrackingOrderId;
  const order = targetOrderId
    ? orders.find((existingOrder) => existingOrder.id === targetOrderId)
    : orders[0];

  useEffect(() => {
    if (apiEnabled && orderId && !order) refreshOrder(orderId);
  }, [apiEnabled, orderId, order?.id]);

  if (!order) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center space-y-4">
        <h2 className="text-xl font-black text-gray-900">
          {apiError ? 'Unable to load this order' : 'No active order found'}
        </h2>
        {apiError && <p role="alert" className="text-sm text-red-700">{apiError}</p>}
        <Link to="/" className="px-5 py-2.5 bg-gradient-to-r from-[#2b1206] to-[#542813] text-white rounded-xl font-bold text-xs shadow-md">
          Return to Marketplace
        </Link>
      </div>
    );
  }

  // Pickup orders: collected at the kitchen with a code, no delivery worker.
  const isPickup = order.fulfillment === 'pickup';
  // Too far for delivery workers: the kitchen brings it and takes the same kind of code.
  const kitchenDelivers = order.fulfillment === 'vendor_delivery';
  const statuses = wordStatuses(isPickup ? PICKUP_ORDER_STATUSES : kitchenDelivers ? KITCHEN_DELIVERY_ORDER_STATUSES : ORDER_STATUSES, order.contents, order.service);
  const words = wordsForContents(order.contents, order.service);
  // Groceries come from a shop, food from a kitchen.
  const place = order.service === 'grocery' ? 'shop' : 'kitchen';
  const currentStatusIndex = statuses.findIndex((s) => s.id === order.status);
  const isDeliveredOrDone = order.status === 'delivered';
  const isCancelled = order.status === 'cancelled';
  const canCancel = ['placed', 'confirmed', 'preparing', 'ready'].includes(order.status);
  const progressStatuses = statuses.filter((status) => status.id !== 'cancelled');
  // Directions open on our own map, from the customer's position to the kitchen.
  const pickupKitchen =
    isPickup && order.pickup?.latitude != null
      ? {
          lat: order.pickup.latitude,
          lng: order.pickup.longitude,
          label: order.vendorName,
          address: [order.pickup.address, order.pickup.neighborhood].filter(Boolean).join(', '),
        }
      : null;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-fade-in">
      
      {/* Top Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 mb-6">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-xs font-bold text-stone-600 hover:text-[#542813] transition whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`/support?order=${order.id}`}
            className="inline-flex items-center gap-1 text-xs font-bold text-[#542813] hover:underline mr-2 whitespace-nowrap"
          >
            <LifeBuoy className="w-3.5 h-3.5" /> Get help
          </Link>
          <span className="text-xs text-stone-500 font-medium">Order:</span>
          <span className="font-extrabold text-xs text-stone-900 bg-stone-100 px-2.5 py-1 rounded-lg border border-stone-200 whitespace-nowrap">
            {order.orderNumber || order.id}
          </span>
        </div>
      </div>

      {apiError && (
        <div role="alert" className="mb-6 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {apiError}
        </div>
      )}

      <div className="flex flex-wrap gap-2 mb-6">
        {/* Pickup customer who can't collect: switch to delivery (pays the delivery fee). */}
        {apiEnabled && isPickup && !isDeliveredOrDone && !isCancelled && (
          <button
            type="button"
            onClick={() => setSwitchOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#ebd7c5] bg-[#faf6f2] text-[#542813] hover:bg-[#f5ebe1] font-bold text-xs transition"
          >
            <Bike className="w-4 h-4" />
            Can't collect? Get it delivered
          </button>
        )}
        {apiEnabled && canCancel && (
          <button
            type="button"
            onClick={() => cancelOrder(order.id, 'Cancelled by customer')}
            className="px-4 py-2 rounded-xl border border-red-200 bg-white text-red-700 hover:bg-red-50 font-bold text-xs transition"
          >
            Cancel order
          </button>
        )}
      </div>

      <KitchenDirectionsModal open={directionsOpen} onClose={() => setDirectionsOpen(false)} kitchen={pickupKitchen} />

      <SwitchToDeliveryModal
        order={order}
        open={switchOpen}
        onClose={() => setSwitchOpen(false)}
        onSwitched={() => {
          refreshOrder(order.id);
          setSwitchedNotice(true);
        }}
      />
      {switchedNotice && !isPickup && (
        <div className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          Done — your order will be delivered. Give your new delivery code to the delivery worker when they arrive.
        </div>
      )}

      {/* Main Status Header Card */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-stone-200/80 shadow-md mb-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-stone-100">
          <div>
            <span className="text-xs font-black uppercase tracking-wider text-[#542813]">
              {isDeliveredOrDone ? 'Order complete' : isCancelled ? 'Order cancelled' : 'Order status'}
            </span>
            <h1 className="font-display text-3xl sm:text-4xl text-[#2b1206] mt-1">
              {statuses[currentStatusIndex]?.label || order.status.replaceAll('_', ' ')}
            </h1>
            <p className="text-xs sm:text-sm text-stone-600 mt-1 font-medium">
              {statuses[currentStatusIndex]?.description}
            </p>
            {isPickup && (
              <span className="inline-flex items-center gap-1.5 mt-3 mr-2 text-[11px] font-black uppercase tracking-wide px-2.5 py-1 rounded-full bg-[#faf6f2] text-[#542813] border border-[#ebd7c5]">
                <Store className="w-3.5 h-3.5" />
                You pick up
              </span>
            )}
            {kitchenDelivers && (
              <span className="inline-flex items-center gap-1.5 mt-3 mr-2 text-[11px] font-black uppercase tracking-wide px-2.5 py-1 rounded-full bg-violet-50 text-violet-800 border border-violet-200">
                <Store className="w-3.5 h-3.5" />
                The {place} delivers
              </span>
            )}
            {order.orderType && order.orderType !== 'immediate' && (
              <span className="inline-flex items-center gap-1.5 mt-3 text-[11px] font-black uppercase tracking-wide px-2.5 py-1 rounded-full bg-[#f5f6e9] text-[#6b6f3a] border border-[#d9dcc0]">
                <CalendarClock className="w-3.5 h-3.5" />
                {order.orderTypeLabel}
                {order.scheduledFor ? ` · ${formatScheduledFor(order.scheduledFor)}` : ''}
              </span>
            )}
          </div>

          <div className="text-left sm:text-right">
            <span className="text-[10px] uppercase font-bold text-stone-400 block">
              {isPickup ? 'Expected ready' : 'Estimated Delivery'}
            </span>
            <div className="text-lg font-black text-[#4e2410] flex items-center sm:justify-end gap-1.5">
              <Clock className="w-4 h-4 text-[#8a5332]" />
              <span>{order.estimatedDeliveryTime || 'Not available'}</span>
            </div>
            {order.prepMinutes > 0 && !isDeliveredOrDone && (
              <span className="text-[11px] text-stone-500 font-semibold block">About {order.prepMinutes} min to prepare</span>
            )}
            <span className="text-xs text-stone-500 font-medium">
              {order.vendorName}
              {order.vendorLocation ? ` (${order.vendorLocation})` : ''}
            </span>
            <ContactKitchen order={order} className="mt-2 sm:justify-end" />
          </div>
        </div>

        {/* The kitchen's news: a dish running late, or one it can't make (with choices). */}
        <div className="mt-4">
          <OrderIssues issues={order.issues || []} onRespond={(issueId, choice) => respondToIssue(order.id, issueId, choice)} />
        </div>

        {/* Groceries: a replacement the shop offers, waiting for a yes or no. */}
        {!isCancelled && <SubstitutionQuestions order={order} onAnswered={() => refreshOrder(order.id)} />}

        {/* Fewer of a dish or take it off (the server says what's possible); more is another order. */}
        {!isCancelled && order.status !== 'delivered' && (
          <div className="mt-4">
            <OrderChanges
              items={order.items.filter((i) => !i.cancelled).map((i) => ({ id: i.lineId, name: i.name, quantity: i.quantity, change: i.change }))}
              changes={order.changes || []}
              onChange={(lineId, quantity) => changeItem(order.id, lineId, quantity)}
              onAddMore={order.vendorId ? () => navigate(`/vendor/${order.vendorId}`) : undefined}
              addMoreLabel="Order something else"
            />
          </div>
        )}

        {order.payment.status === 'pending' && ['processing', 'failed'].includes(order.payment.attempt) && !isCancelled && (
          <MobileMoneyPending order={order} onChanged={() => refreshOrder(order.id)} />
        )}

        {/* Big events: deposit paid, balance due a day before the event */}
        {order.deposit && !isCancelled && (
          <EventBalanceCard
            orderId={order.id}
            deposit={order.deposit}
            paymentLabel={[order.payment.method, order.payment.details?.phone].filter(Boolean).join(' · ')}
            onPaid={() => refreshOrder(order.id)}
          />
        )}

        {/* Step-by-Step Progress Tracker */}
        {isCancelled ? (
          <>
            <div className="mt-6 rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
              This order was cancelled. {order.cancelReason || ''}
            </div>
            <RefundCard orderId={order.id} refund={order.refund} onChanged={() => refreshOrder(order.id)} />
          </>
        ) : (
        <div className="pt-8 pb-4">
          <div className="relative">
            {/* Progress line */}
            <div className="hidden sm:block absolute top-1/2 left-4 right-4 h-1 bg-stone-200 -translate-y-1/2 z-0" />
            <div
              className="hidden sm:block absolute top-1/2 left-4 h-1 bg-gradient-to-r from-[#2b1206] to-[#6d391d] -translate-y-1/2 z-0 transition-all duration-500"
              style={{
                width: `${Math.min(100, Math.max(0, (currentStatusIndex / (progressStatuses.length - 1)) * 100))}%`
              }}
            />

            {/* Stepper nodes */}
            <div className={`grid grid-cols-2 gap-3 relative z-10 ${isPickup || kitchenDelivers ? 'sm:grid-cols-5' : 'sm:grid-cols-4 lg:grid-cols-8'}`}>
              {progressStatuses.map((step, idx) => {
                const isPassed = idx <= currentStatusIndex;
                const isCurrent = idx === currentStatusIndex;

                return (
                  <div key={step.id} className="flex flex-col items-center text-center">
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm transition-all duration-300 shadow-sm ${
                        isCurrent
                          ? 'bg-gradient-to-br from-[#2b1206] to-[#542813] text-white ring-4 ring-[#ebd7c5] scale-110 shadow-lg shadow-[#2b1206]/35'
                          : isPassed
                          ? 'bg-emerald-600 text-white'
                          : 'bg-white border-2 border-stone-200 text-stone-400'
                      }`}
                    >
                      {isPassed && !isCurrent ? (
                        <Check className="w-5 h-5 stroke-[2.5]" />
                      ) : (
                        <StepIcon iconKey={step.icon} className="w-4 h-4" />
                      )}
                    </div>
                    <span
                      className={`text-[11px] font-bold mt-2 max-w-[90px] leading-tight ${
                        isCurrent
                          ? 'text-[#542813] font-black'
                          : isPassed
                          ? 'text-gray-900'
                          : 'text-stone-400'
                      }`}
                    >
                      {step.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        )}

      </div>

      {/* Pickup code: shown from placement until collected, like the delivery code */}
      {(isPickup || kitchenDelivers) && order.pickup?.code && !isDeliveredOrDone && (
        <div className="mb-8 rounded-3xl border-2 border-dashed border-[#6d391d]/40 bg-gradient-to-br from-[#fff7ee] to-[#faf6f2] p-6 sm:p-8 relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-1.5 bg-gradient-to-r from-[#2b1206] via-[#8a5332] to-[#2b1206]" />
          <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-[#6d391d]">
            <ShieldCheck className="w-3.5 h-3.5" />
            {kitchenDelivers ? 'Your delivery code' : 'Your pickup code'}
          </div>
          <div className="mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6">
            <div className="flex items-center gap-4 sm:gap-6">
              <div className="font-mono text-5xl sm:text-6xl tracking-[0.25em] font-black text-[#2b1206] bg-white/80 border border-[#ebd7c5] rounded-2xl px-5 py-3 shadow-sm select-all">
                {order.pickup.code}
              </div>
              <p className="text-xs sm:text-sm text-stone-600 font-medium max-w-[240px] leading-relaxed">
                {kitchenDelivers
                  ? order.pickup.readyForCollection
                    ? `The ${place} is on the way. Give them this code when they hand you ${words.goods}.`
                    : `The ${place} brings this order to you. Give them this code when they hand you ${words.goods}, never before.`
                  : order.pickup.readyForCollection
                    ? `${words.goods.replace(/^your/, 'Your')} ${order.contents === 'products' ? 'are' : 'is'} ready. Give this code to the ${place} when you collect your order.`
                    : `Give this code to the ${place} when you collect your order. We'll tell you when ${words.goods} ${order.contents === 'products' ? 'are' : 'is'} ready.`}
              </p>
            </div>
            <span className="text-[11px] font-bold text-stone-400 self-start sm:self-center">
              Sent to your phone and stored here in your account
            </span>
          </div>
        </div>
      )}
      {kitchenDelivers && isDeliveredOrDone && (
        <div className="mb-8 rounded-3xl border border-emerald-200 bg-emerald-50 p-5 flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
          <p className="text-sm font-semibold text-emerald-800">The {place} delivered your order. Enjoy!</p>
        </div>
      )}
      {isPickup && isDeliveredOrDone && (
        <div className="mb-8 rounded-3xl border border-emerald-200 bg-emerald-50 p-5 flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
          <p className="text-sm font-semibold text-emerald-800">You collected your order. {words.enjoy}</p>
        </div>
      )}

      {apiEnabled && isDeliveredOrDone && <OrderReviewCard order={order} />}

      {/* Delivery confirmation code: where it was sent (never the code itself) */}
      <DeliveryCodeCard order={order} />
      {order.deliveryConfirmed && (
        <div className="mb-8 rounded-3xl border border-emerald-200 bg-emerald-50 p-5 flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
          <p className="text-sm font-semibold text-emerald-800">
            Delivery confirmed. {words.enjoy}
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Left Column: Driver Information & Live Map Simulation */}
        <div className="lg:col-span-7 space-y-6">
          
          {/* Live map of the delivery worker, from the moment one accepts */}
          {!isPickup && !kitchenDelivers && !isCancelled && !isDeliveredOrDone && (
            <LiveDeliveryTracker orderId={order.id} enabled={apiEnabled} />
          )}

          {/* The kitchen's own courier: who brings it and where they are in the trip. */}
          {kitchenDelivers && (order.kitchenCourier || order.packingStatus) && !isCancelled && (
            <KitchenCourierCard courier={order.kitchenCourier} packing={order.packingStatus} place={place} />
          )}

          {/* Driver Card (after delivery) */}
          {order.driver && isDeliveredOrDone && (
            <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-sm">
              <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                Assigned Delivery Worker
              </span>

              <div className="flex items-center justify-between mt-3">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-[#faf6f2] text-[#542813] border border-[#ebd7c5] flex items-center justify-center font-black text-base shadow-sm">
                    <Bike className="w-6 h-6 text-[#6d391d]" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-gray-900 text-sm sm:text-base">
                      {order.driver.name}
                    </h3>
                    <p className="text-xs text-stone-500 font-medium">
                      {order.driver.vehicle || 'Delivery worker'}
                    </p>
                    {order.driver.rating && <div className="flex items-center gap-1 text-[11px] text-amber-600 font-bold mt-0.5">
                      <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                      <span>{order.driver.rating} rating</span>
                    </div>}
                  </div>
                </div>

                {order.driver.phone && (
                  <CallKitchenButton phone={order.driver.phone} kitchenName={order.driver.name || 'your delivery worker'} label="Call Delivery Worker" />
                )}
              </div>
            </div>
          )}

          {/* Pickup location */}
          {isPickup && (
            <div className="bg-gradient-to-br from-stone-50 to-[#faf6f2] rounded-3xl p-6 border border-stone-200/80">
              <span className="text-xs font-bold uppercase text-stone-500 flex items-center gap-1 mb-4">
                <Store className="w-4 h-4 text-[#8a5332]" />
                <span>Pick up at</span>
              </span>
              <div className="bg-white/85 rounded-2xl p-4 border border-stone-100 shadow-sm flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="text-xs flex-1 min-w-0">
                  <p className="font-bold text-gray-900">{order.vendorName}</p>
                  <p className="text-stone-600">
                    {[order.pickup?.address, order.pickup?.neighborhood].filter(Boolean).join(', ') || (place === 'shop' ? 'Shop address unavailable' : 'Kitchen address unavailable')}
                  </p>
                </div>
                <div className="flex gap-2 flex-shrink-0">
                  {pickupKitchen && (
                    <button
                      type="button"
                      onClick={() => setDirectionsOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#faf6f2] hover:bg-[#f5ebe1] text-[#3d1b0c] border border-[#ebd7c5] font-bold text-xs transition"
                    >
                      <Navigation className="w-3.5 h-3.5 text-[#6d391d]" /> Directions
                    </button>
                  )}
                  {order.vendorPhone && <CallKitchenButton phone={order.vendorPhone} kitchenName={order.vendorName} />}
                </div>
              </div>
            </div>
          )}

          {/* Delivery destination */}
          {!isPickup && (
          <div className="bg-gradient-to-br from-stone-50 to-[#faf6f2] rounded-3xl p-6 border border-stone-200/80 relative overflow-hidden">
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs font-bold uppercase text-stone-500 flex items-center gap-1">
                <MapPin className="w-4 h-4 text-[#8a5332]" />
                <span>Delivery destination</span>
              </span>
            </div>

            <div className="bg-white/85 backdrop-blur-md rounded-2xl p-4 border border-stone-100 shadow-sm space-y-3">
              <div className="flex items-start gap-3">
                <div className="w-3 h-3 rounded-full bg-emerald-600 mt-1 flex-shrink-0 ring-4 ring-emerald-200" />
                <div className="text-xs">
                  <span className="font-bold text-gray-900">Drop-off address:</span>
                  <p className="text-stone-600">{order.deliveryAddress?.street || order.deliveryAddress?.address || 'Address unavailable'}</p>
                </div>
              </div>
            </div>
          </div>
          )}

        </div>

        {/* Right Column: Order Items Summary */}
        <div className="lg:col-span-5">
          <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-sm space-y-4">
            <h3 className="font-black text-base text-gray-900 border-b border-stone-100 pb-3">
              Receipt
            </h3>

            <div className="space-y-3">
              {order.items.map((item, idx) => (
                <div key={idx} className={`flex justify-between text-xs ${item.cancelled ? 'opacity-50 line-through' : ''}`}>
                  <div>
                    <span className="font-bold text-gray-900">{item.unit !== 'piece' && item.quantityLabel ? item.quantityLabel : `${item.quantity}x`} {item.name}{item.cancelled ? (order.service === 'grocery' ? ' (not available, refunded)' : ' (removed)') : ''}</span>
                    {item.substitutedFor && <p className="text-[10px] text-blue-700">Replaces {item.substitutedFor} (out of stock)</p>}
                    {item.actualLabel && !item.cancelled && <p className="text-[10px] text-stone-500">Weighed: {item.actualLabel}</p>}
                    {item.proposedSubstitute && !item.cancelled && <p className="text-[10px] text-amber-700">Ran out: the shop asks about {item.proposedSubstitute.name}</p>}
                    {item.selectedOptions && Object.keys(item.selectedOptions).length > 0 && (
                      <p className="text-[10px] text-stone-400">
                        {Object.values(item.selectedOptions).join(', ')}
                      </p>
                    )}
                  </div>
                  <span className="font-bold text-stone-800">
                    {item.cancelled ? 0 : item.subtotal.toLocaleString()} RWF
                  </span>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-stone-100 space-y-1.5 text-xs">
              <div className="flex justify-between text-stone-600">
                <span>Subtotal</span>
                <span>{order.pricing.subtotal.toLocaleString()} RWF</span>
              </div>
              <div className="flex justify-between text-stone-600">
                <span>{kitchenDelivers ? "Kitchen's travel fee" : `Delivery Fee${isPickup ? ' (you pick up)' : ''}`}</span>
                <span>{isPickup ? 'Free' : `${order.pricing.deliveryFee.toLocaleString()} RWF`}</span>
              </div>
              <div className="flex justify-between text-sm font-black text-gray-900 pt-2 border-t border-stone-200">
                <span>{order.deposit && !order.deposit.balance_paid_at ? 'Total' : 'Total paid'}</span>
                <span className="text-[#4e2410]">{order.pricing.total.toLocaleString()} RWF</span>
              </div>
              {order.deposit && !order.deposit.balance_paid_at && (
                <>
                  <div className="flex justify-between text-stone-600">
                    <span>Paid so far (deposit)</span>
                    <span>{Number(order.deposit.amount_paid_rwf || 0).toLocaleString()} RWF</span>
                  </div>
                  <div className="flex justify-between font-bold text-[#8a5332]">
                    <span>Balance due</span>
                    <span>{Number(order.deposit.balance_rwf || 0).toLocaleString()} RWF</span>
                  </div>
                </>
              )}
            </div>

            <div className="p-3 bg-stone-50 rounded-xl text-[11px] text-stone-500 font-medium border border-stone-100">
              Payment via <span className="font-bold text-gray-700">{order.payment.method}</span>
              {order.payment.details?.phone ? (
                <> · <span className="font-bold text-gray-700">{order.payment.details.phone}</span></>
              ) : order.payment.details?.card_last4 ? (
                <> · <span className="font-bold text-gray-700">•••• {order.payment.details.card_last4}</span></>
              ) : null}
              {' '}· Status:{' '}
              {order.refund && order.refund.status !== 'completed' ? (
                <span className="font-bold text-sky-600">{order.refund.status_label.toLowerCase()}</span>
              ) : (
                <span className={`font-bold ${order.payment.status === 'paid' ? 'text-emerald-600' : order.payment.status === 'refunded' ? 'text-blue-600' : 'text-amber-600'}`}>
                  {order.payment.status}
                </span>
              )}
            </div>

          </div>
        </div>

      </div>

    </div>
  );
}

const COURIER_STEPS = [
  ['packed', 'Packed'],
  ['collected', 'Left the kitchen'],
  ['in_transit', 'On the way'],
  ['delivered', 'Delivered'],
];
const COURIER_NOTE = {
  assigned: 'A courier from the kitchen will bring your order.',
  acknowledged: 'Your courier accepted the delivery.',
  failed: 'Your courier could not deliver yet. The kitchen will contact you.',
  customer_unavailable: "Your courier couldn't reach you. Keep your phone close; they'll try again.",
  returned: 'Your order went back to the kitchen. The kitchen will contact you.',
};

/** Progress of a delivery the kitchen makes itself (its own courier). */
function KitchenCourierCard({ courier, packing, place = 'kitchen' }) {
  // "kitchen" or "shop" in the courier's steps and notes.
  const say = (text) => text.replace(/kitchen/g, place);
  const status = courier?.status || '';
  const reached = (step) => {
    if (step === 'packed') return ['packed', 'handed_over'].includes(packing) || ['collected', 'in_transit', 'delivered'].includes(status);
    const order = ['collected', 'in_transit', 'delivered'];
    return order.indexOf(status) >= order.indexOf(step) && order.includes(status);
  };
  return (
    <div className="bg-white rounded-3xl p-6 border border-stone-200/80 shadow-sm kl-rise">
      <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#b5652b]">Delivered by the kitchen</p>
      <p className="font-display text-2xl text-[#2b1206] mt-1">{courier?.name ? `${courier.name} is your courier` : 'Getting your order ready'}</p>
      {COURIER_NOTE[status] && <p className="text-sm text-stone-600 mt-1">{say(COURIER_NOTE[status])}</p>}
      <ol className="mt-5 grid grid-cols-4 gap-2">
        {COURIER_STEPS.map(([id, label]) => (
          <li key={id} className="text-center">
            <span className={`block h-1.5 rounded-full transition-colors duration-700 ${reached(id) ? 'bg-[#e88532]' : 'bg-stone-200'}`} />
            <span className={`block mt-2 text-[11px] font-bold ${reached(id) ? 'text-[#2b1206]' : 'text-stone-400'}`}>{say(label)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
