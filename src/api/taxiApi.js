import { apiJson, apiRequest } from './client';
import { adminFileUrl, adminRequest } from './adminApi';

/**
 * TAXI, kept simple, backend /taxi/* and /admin/taxi/*. One customer account,
 * two modes: passenger (every upcoming ride, its price, instant booking paid in
 * the app) and driver (verification, posting rides, the trip).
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
/** A chosen place as a pickup or drop-off point, or undefined (the ride's own start or end). */
const point = (place) => (place ? { latitude: place.lat ?? place.latitude, longitude: place.lng ?? place.longitude, label: place.label || place.address || '' } : undefined);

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

  // Passengers.
  /** Every upcoming ride with a free seat, soonest first; `q` filters by place name. */
  rides: (q = '') => apiJson('GET', `/taxi/rides${qs({ q })}`),
  /** The server's price for seats on a ride: the whole way, or from `pickup` to `dropoff` on its route. */
  quote: (journeyId, { seats, pickup, dropoff }) => apiJson('POST', `/taxi/journeys/${id(journeyId)}/quote`, { seats, pickup: point(pickup), dropoff: point(dropoff) }),
  /** Book seats: held, priced by the server, and a mobile money prompt to `phone`. */
  book: (journeyId, { seats, pickup, dropoff, phone }) => apiJson('POST', `/taxi/journeys/${id(journeyId)}/bookings`, { seats, pickup: point(pickup), dropoff: point(dropoff), phone }),
  /** My rides: `scope` active | past | all; `service` ride | taxi | move narrows it. */
  bookings: (scope = 'active', service = '') => apiJson('GET', `/taxi/bookings${qs({ scope, service })}`),

  // TAXI and MOVE IN/OUT hires.
  /** The trip's price (road km x the vehicle's price per km) and the available vehicles of that type near the pickup. */
  hireVehicles: ({ service, kind, pickup, dropoff, when, loaders, items }) => apiJson('POST', '/taxi/hire/vehicles', { service, kind, pickup: toApiPlace(pickup), dropoff: toApiPlace(dropoff), when, loaders, items }),
  /** Hire one of them: paid in the app like a seat (mobile money prompt to `phone`). */
  hire: ({ service, kind, driverId, pickup, dropoff, phone, when, loaders, items }) => apiJson('POST', '/taxi/hire', { service, kind, driver_id: driverId, pickup: toApiPlace(pickup), dropoff: toApiPlace(dropoff), phone, when, loaders, items }),
  /** TAXI: every taxi near a point, always listed (available, in use, off duty). */
  taxis: (point) => apiJson('GET', `/taxi/taxis${qs(point ? { latitude: point.lat, longitude: point.lng } : {})}`),
  /** MOVE IN/OUT: the three vehicles with what each fits and costs, and the loader price. */
  moveOptions: () => apiJson('GET', '/taxi/move/vehicles'),
  /** A move's customer adds a photo of what is moved. */
  itemsPhoto: (bookingId, file) => {
    const form = new FormData();
    form.append('photo', file);
    return apiJson('POST', `/taxi/bookings/${id(bookingId)}/items-photo`, form);
  },
  /** Driver: switch Ride / Taxi (cars), set the taxi's stage. */
  updateDriver: (body) => apiJson('PATCH', '/taxi/driver', { ...body, ...(body.stage ? { stage: toApiPlace(body.stage) } : {}) }),
  /** Driver: accept a move. */
  acceptJourney: (journeyId) => apiJson('POST', `/taxi/journeys/${id(journeyId)}/accept`, {}),
  /** Driver: taking hires now (with the current position) or not. */
  setAvailability: (available, position) => apiJson('PUT', '/taxi/driver/availability', { available, ...(position ? { latitude: position.lat, longitude: position.lng } : {}) }),
  booking: (bookingId) => apiJson('GET', `/taxi/bookings/${id(bookingId)}`),
  bookingAction: (bookingId, action, body = {}) => apiJson('POST', `/taxi/bookings/${id(bookingId)}/${action}`, body),

  // Paying, the trip, trust and safety.
  /** Send the mobile money prompt again. */
  pay: (bookingId, phone) => apiJson('POST', `/taxi/bookings/${id(bookingId)}/pay`, { phone }),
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
