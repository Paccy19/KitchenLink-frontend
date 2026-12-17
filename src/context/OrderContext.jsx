import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { cancelRemoteOrder, changeOrderItem, respondToOrderIssue, createOrder as createRemoteOrder, fetchOrder, fetchOrders } from '../api/endpoints';
import { normalizeOrder } from '../api/normalize';
import { useAuth } from './AuthContext';
import useAutoRefresh from '../hooks/useAutoRefresh';

const OrderContext = createContext(null);

export const ORDER_STATUSES = [
  { id: 'placed', label: 'Order placed', icon: 'clipboard', description: 'Your order was sent to the kitchen.' },
  { id: 'confirmed', label: 'Confirmed by kitchen', icon: 'check-circle', description: 'The kitchen accepted your order.' },
  { id: 'preparing', label: 'Preparing your food', icon: 'chef-hat', description: 'Fresh ingredients are being cooked.' },
  { id: 'ready', label: 'Ready for pickup', icon: 'shopping-bag', description: 'Food packed and waiting for delivery.' },
  { id: 'assigned', label: 'Assigned to a delivery worker', icon: 'bike', description: 'A delivery worker is heading to the vendor to collect your order.' },
  { id: 'picked_up', label: 'Picked up', icon: 'package', description: 'Your order is with the delivery worker — on the way to you.' },
  { id: 'out_for_delivery', label: 'Out for delivery', icon: 'bike', description: 'Your order is on the way.' },
  { id: 'delivered', label: 'Delivered', icon: 'package', description: 'Enjoy your meal!' },
  { id: 'cancelled', label: 'Cancelled', icon: '×', description: 'This order has been cancelled.' },
];

// Orders the customer collects at the kitchen: no delivery worker steps.
export const PICKUP_ORDER_STATUSES = [
  { id: 'placed', label: 'Order placed', icon: 'clipboard', description: 'Your order was sent to the kitchen.' },
  { id: 'confirmed', label: 'Confirmed by kitchen', icon: 'check-circle', description: 'The kitchen accepted your order.' },
  { id: 'preparing', label: 'Preparing your food', icon: 'chef-hat', description: 'Fresh ingredients are being cooked.' },
  { id: 'ready', label: 'Ready to collect', icon: 'shopping-bag', description: 'Go to the kitchen and give them your pickup code.' },
  { id: 'delivered', label: 'Collected', icon: 'package', description: 'You collected your order. Enjoy your meal!' },
  { id: 'cancelled', label: 'Cancelled', icon: '×', description: 'This order has been cancelled.' },
];

// Too far for delivery workers: a nationwide kitchen brings the order itself.
export const KITCHEN_DELIVERY_ORDER_STATUSES = [
  { id: 'placed', label: 'Order placed', icon: 'clipboard', description: 'Your order was sent to the kitchen.' },
  { id: 'confirmed', label: 'Confirmed by kitchen', icon: 'check-circle', description: 'The kitchen accepted your order.' },
  { id: 'preparing', label: 'Preparing your food', icon: 'chef-hat', description: 'Fresh ingredients are being cooked.' },
  { id: 'ready', label: 'On the way', icon: 'shopping-bag', description: 'The kitchen is bringing your order. Give them your code when it arrives.' },
  { id: 'delivered', label: 'Delivered', icon: 'package', description: 'The kitchen delivered your order. Enjoy!' },
  { id: 'cancelled', label: 'Cancelled', icon: '×', description: 'This order has been cancelled.' },
];

/**
 * The words of the tracking steps for what the order brings: dishes are
 * cooked, products are packed, both together are "your order".
 */
const CONTENT_WORDS = {
  products: {
    goods: 'your products', enjoy: 'Enjoy your purchase!',
    preparing: { label: 'Preparing your products', description: 'Your products are being picked and packed.' },
    ready: 'Products packed and waiting for delivery.',
  },
  mixed: {
    goods: 'your order', enjoy: 'Enjoy!',
    preparing: { label: 'Preparing your order', description: 'Your food is being cooked and your products packed.' },
    ready: 'Order packed and waiting for delivery.',
  },
};
// GROCERIES: a shop packs them (the order's `service` is 'grocery').
const GROCERY_WORDS = {
  goods: 'your groceries', enjoy: 'Enjoy!',
  preparing: { label: 'Packing your groceries', description: 'The shop is picking and packing your groceries.' },
  ready: 'Groceries packed and waiting for delivery.',
};
const toShop = (text) => text.replace(/\bthe kitchen\b/g, 'the shop').replace(/\bThe kitchen\b/g, 'The shop').replace(/\bkitchen\b/g, 'shop');

export const wordsForContents = (contents, service) =>
  (service === 'grocery' ? GROCERY_WORDS : CONTENT_WORDS[contents]) || { goods: 'your food', enjoy: 'Enjoy your meal!' };
export function wordStatuses(statuses, contents, service) {
  if (service === 'grocery') {
    return wordStatuses(statuses, 'products').map((s) => ({
      ...s,
      label: toShop(s.id === 'preparing' ? GROCERY_WORDS.preparing.label : s.label),
      description: toShop(
        s.id === 'preparing' ? GROCERY_WORDS.preparing.description
          : s.id === 'ready' && s.description === CONTENT_WORDS.products.ready ? GROCERY_WORDS.ready
            : s.description.replace('Enjoy your purchase!', GROCERY_WORDS.enjoy),
      ),
    }));
  }
  const w = CONTENT_WORDS[contents];
  if (!w) return statuses;
  return statuses.map((s) => {
    if (s.id === 'preparing') return { ...s, ...w.preparing, icon: contents === 'products' ? 'package' : s.icon };
    if (s.id === 'ready' && s.description === 'Food packed and waiting for delivery.') return { ...s, description: w.ready };
    if (s.description === 'Enjoy your meal!' || s.description === 'You collected your order. Enjoy your meal!') return { ...s, description: s.description.replace('Enjoy your meal!', w.enjoy) };
    return s;
  });
}

export const OrderProvider = ({ children }) => {
  const { accessToken } = useAuth();
  const apiEnabled = Boolean(accessToken);
  const [orders, setOrders] = useState([]);
  const [activeTrackingOrderId, setActiveTrackingOrderId] = useState('');
  const [apiError, setApiError] = useState('');

  useEffect(() => {
    localStorage.removeItem('ofk_orders');
    localStorage.removeItem('ofk_complaints');
  }, []);

  const refreshOrders = async () => {
    if (!apiEnabled) return;
    try {
      const response = await fetchOrders({ limit: 50 });
      const nextOrders = (response.orders ?? []).map(normalizeOrder);
      setOrders(nextOrders);
      setApiError('');
      setActiveTrackingOrderId((current) =>
        current && nextOrders.some((order) => order.id === current)
          ? current
          : nextOrders[0]?.id ?? '',
      );
    } catch (error) {
      setApiError(error.message);
    }
  };

  useEffect(() => {
    if (!apiEnabled) {
      setOrders([]);
      setActiveTrackingOrderId('');
      return undefined;
    }
    refreshOrders();
    return undefined;
  }, [accessToken]);

  // Order status follows the kitchen and delivery worker live.
  useAutoRefresh(refreshOrders, { enabled: apiEnabled, intervalMs: 10000 });

  const placeOrder = async ({
    deliveryLocation,
    paymentMethod,
    paymentDetails,
    referralCode = '',
    orderType = 'immediate',
    fulfillment = 'delivery',
    scheduledFor = null,
    specialText = '',
    // Which basket to check out: 'food' or 'grocery'.
    service = 'food',
  }) => {
    if (!apiEnabled) {
      const error = new Error('Sign in before placing an order.');
      setApiError(error.message);
      throw error;
    }
    setApiError('');
    try {
      const result = await createRemoteOrder({
        delivery_location: deliveryLocation,
        payment_method: paymentMethod.code,
        payment_details: paymentDetails,
        referral_code: referralCode,
        order_type: orderType,
        fulfillment,
        scheduled_for: scheduledFor,
        special_text: specialText,
        service,
      });
      const order = normalizeOrder(result);
      setOrders((current) => [order, ...current.filter((item) => item.id !== order.id)]);
      setActiveTrackingOrderId(order.id);
      return order.id;
    } catch (error) {
      setApiError(error.message);
      throw error;
    }
  };

  const refreshOrder = async (orderId) => {
    if (!apiEnabled) return null;
    try {
      const result = await fetchOrder(orderId);
      const order = normalizeOrder(result);
      setOrders((current) => [order, ...current.filter((item) => item.id !== order.id)]);
      setApiError('');
      return order;
    } catch (error) {
      setApiError(error.message);
      return null;
    }
  };

  const cancelOrder = async (orderId, reason = '') => {
    if (!apiEnabled) return false;
    setApiError('');
    try {
      const result = await cancelRemoteOrder(orderId, reason);
      const updated = normalizeOrder(result);
      setOrders((current) => current.map((order) => order.id === orderId ? updated : order));
      return true;
    } catch (error) {
      setApiError(error.message);
      return false;
    }
  };

  /** The customer answers the kitchen about a missing dish; throws so the screen can show why. */
  const respondToIssue = async (orderId, issueId, choice) => {
    const result = await respondToOrderIssue(orderId, issueId, choice);
    const updated = normalizeOrder(result);
    setOrders((current) => current.map((order) => (order.id === orderId ? updated : order)));
    return updated;
  };

  /** Fewer of a dish or take it off; returns the server's answer (changed now, or asked the kitchen). */
  const changeItem = async (orderId, lineId, quantity) => {
    const result = await changeOrderItem(orderId, lineId, quantity);
    const updated = normalizeOrder(result);
    setOrders((current) => current.map((order) => (order.id === orderId ? updated : order)));
    return result;
  };

  const getOrderById = (id) => orders.find((order) => order.id === id);

  const value = useMemo(() => ({
    orders,
    activeTrackingOrderId,
    setActiveTrackingOrderId,
    placeOrder,
    cancelOrder,
    respondToIssue,
    changeItem,
    getOrderById,
    refreshOrders,
    refreshOrder,
    apiError,
    clearApiError: () => setApiError(''),
    apiEnabled,
  }), [orders, activeTrackingOrderId, apiError, apiEnabled]);

  return <OrderContext.Provider value={value}>{children}</OrderContext.Provider>;
};

export const useOrders = () => useContext(OrderContext);
