import { apiJson, apiRequest } from './client';
import { adminFileUrl, adminRequest } from './adminApi';

/**
 * TAXI (route-based ride sharing), backend /taxi/* and /admin/taxi/*.
 * One customer account, two modes: passenger (search, seats, ride requests)
 * and driver (verification, journeys, answering seat requests).
 */
const id = (value) => encodeURIComponent(value);
const qs = (params) => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, value);
  });
  const text = query.toString();
  return text ? `?${text}` : '';
};

/** A place as the API wants it: { latitude, longitude, address }. */
export const toApiPlace = (place) => (place ? { latitude: place.lat, longitude: place.lng, address: place.address || place.label || '' } : null);

export const taxiApi = {
  status: () => apiRequest('/taxi/status'),

  // Driver mode.
  driver: () => apiJson('GET', '/taxi/driver'),
  /** form: FormData with the fields and files licence, national_id, vehicle_registration, insurance?, profile_photo?. */
  applyDriver: (form) => apiJson('POST', '/taxi/driver', form),
  myJourneys: (scope = 'upcoming') => apiJson('GET', `/taxi/driver/journeys${qs({ scope })}`),
  previewRoute: (origin, destination) => apiJson('POST', '/taxi/routes/preview', { origin: toApiPlace(origin), destination: toApiPlace(destination) }),
  createJourney: (body) => apiJson('POST', '/taxi/journeys', body),
  journey: (journeyId) => apiJson('GET', `/taxi/journeys/${id(journeyId)}`),
  updateJourney: (journeyId, body) => apiJson('PATCH', `/taxi/journeys/${id(journeyId)}`, body),
  publishJourney: (journeyId) => apiJson('POST', `/taxi/journeys/${id(journeyId)}/publish`, {}),
  cancelJourney: (journeyId, reason) => apiJson('POST', `/taxi/journeys/${id(journeyId)}/cancel`, { reason }),
  journeyRideRequests: (journeyId) => apiJson('GET', `/taxi/journeys/${id(journeyId)}/ride-requests`),
  offerSeats: (journeyId, rideRequestId) => apiJson('POST', `/taxi/journeys/${id(journeyId)}/offers`, { ride_request_id: rideRequestId }),

  // Passengers.
  search: ({ from, to, at, seats, timeFlexMinutes }) => apiJson('GET', `/taxi/search${qs({
    from_lat: from.lat, from_lng: from.lng, from_label: from.address,
    to_lat: to.lat, to_lng: to.lng, to_label: to.address,
    at, seats, time_flex_minutes: timeFlexMinutes,
  })}`),
  requestSeats: (journeyId, { seats, pickup, dropoff, message }) => apiJson('POST', `/taxi/journeys/${id(journeyId)}/bookings`, {
    seats,
    pickup: { latitude: pickup.lat ?? pickup.latitude, longitude: pickup.lng ?? pickup.longitude, label: pickup.label || pickup.address || '' },
    dropoff: { latitude: dropoff.lat ?? dropoff.latitude, longitude: dropoff.lng ?? dropoff.longitude, label: dropoff.label || dropoff.address || '' },
    message,
  }),
  bookings: (scope = 'active') => apiJson('GET', `/taxi/bookings${qs({ scope })}`),
  booking: (bookingId) => apiJson('GET', `/taxi/bookings/${id(bookingId)}`),
  bookingAction: (bookingId, action, body = {}) => apiJson('POST', `/taxi/bookings/${id(bookingId)}/${action}`, body),

  // Paying, the trip, trust and safety.
  confirm: (bookingId, { paymentMethod, phone }) => apiJson('POST', `/taxi/bookings/${id(bookingId)}/confirm`, { payment_method: paymentMethod, phone }),
  pay: (bookingId, { paymentMethod, phone }) => apiJson('POST', `/taxi/bookings/${id(bookingId)}/pay`, { payment_method: paymentMethod, phone }),
  checkPayment: (bookingId) => apiJson('POST', `/taxi/bookings/${id(bookingId)}/payment/check`, {}),
  pickUp: (bookingId, code) => apiJson('POST', `/taxi/bookings/${id(bookingId)}/pick-up`, { code }),
  rate: (bookingId, stars, comment) => apiJson('POST', `/taxi/bookings/${id(bookingId)}/rate`, { stars, comment }),
  dispute: (bookingId, reason) => apiJson('POST', `/taxi/bookings/${id(bookingId)}/dispute`, { reason }),
  messages: (bookingId) => apiJson('GET', `/taxi/bookings/${id(bookingId)}/messages`),
  sendMessage: (bookingId, body) => apiJson('POST', `/taxi/bookings/${id(bookingId)}/messages`, { body }),
  share: (bookingId) => apiJson('POST', `/taxi/bookings/${id(bookingId)}/share`, {}),
  sos: (bookingId, details) => apiJson('POST', `/taxi/bookings/${id(bookingId)}/sos`, { details }),
  report: (bookingId, category, details) => apiJson('POST', '/taxi/reports', { booking_id: bookingId, category, details }),
  safety: () => apiJson('GET', '/taxi/safety'),
  updateSafety: (contact) => apiJson('PUT', '/taxi/safety', { emergency_contact: contact }),
  shared: (token) => apiRequest(`/taxi/shared/${id(token)}`),
  startJourney: (journeyId) => apiJson('POST', `/taxi/journeys/${id(journeyId)}/start`, {}),
  completeJourney: (journeyId) => apiJson('POST', `/taxi/journeys/${id(journeyId)}/complete`, {}),
  sendLocation: (journeyId, { lat, lng }) => apiJson('POST', `/taxi/journeys/${id(journeyId)}/location`, { latitude: lat, longitude: lng }),
  earnings: () => apiJson('GET', '/taxi/driver/earnings'),
  requestPayout: (amount, phone) => apiJson('POST', '/taxi/driver/payouts', { amount_rwf: amount, phone }),

  // Ride requests (passenger first).
  createRideRequest: (body) => apiJson('POST', '/taxi/ride-requests', body),
  rideRequests: () => apiJson('GET', '/taxi/ride-requests'),
  cancelRideRequest: (requestId) => apiJson('POST', `/taxi/ride-requests/${id(requestId)}/cancel`, {}),
};

export const adminTaxiApi = {
  drivers: (params = {}) => adminRequest(`/admin/taxi/drivers${qs(params)}`),
  driver: (driverId) => adminRequest(`/admin/taxi/drivers/${id(driverId)}`),
  review: (driverId, decision, reason = '') => adminRequest(`/admin/taxi/drivers/${id(driverId)}/review`, { method: 'POST', body: { decision, reason } }),
  documentUrl: (driverId, index) => adminFileUrl(`/admin/taxi/drivers/${id(driverId)}/documents/${index}`),
  overview: () => adminRequest('/admin/taxi/overview'),
  journeys: (params = {}) => adminRequest(`/admin/taxi/journeys${qs(params)}`),
  bookings: (params = {}) => adminRequest(`/admin/taxi/bookings${qs(params)}`),
  resolve: (bookingId, body) => adminRequest(`/admin/taxi/bookings/${id(bookingId)}/resolve`, { method: 'POST', body }),
  reports: (params = {}) => adminRequest(`/admin/taxi/reports${qs(params)}`),
  updateReport: (reportId, body) => adminRequest(`/admin/taxi/reports/${id(reportId)}`, { method: 'POST', body }),
  payouts: (params = {}) => adminRequest(`/admin/taxi/payouts${qs(params)}`),
  completePayout: (withdrawalId, reference) => adminRequest(`/admin/taxi/payouts/${id(withdrawalId)}/complete`, { method: 'POST', body: { reference } }),
  failPayout: (withdrawalId, reason) => adminRequest(`/admin/taxi/payouts/${id(withdrawalId)}/fail`, { method: 'POST', body: { reason } }),
};

/** "45 min", "1 h 20 min". */
export const formatDuration = (seconds) => {
  const minutes = Math.max(1, Math.round((seconds || 0) / 60));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
};
/** "850 m", "12.4 km". */
export const formatMeters = (meters) => (meters < 1000 ? `${Math.round(meters || 0)} m` : `${(meters / 1000).toFixed(1)} km`);
