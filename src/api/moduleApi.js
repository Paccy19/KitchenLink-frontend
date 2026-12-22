/**
 * Optional kitchen modules (backend KITCHEN_MODULES.md): module settings,
 * the product store, programmes & cohorts, preview-first reports, and the
 * platform's module controls. Raw snake_case JSON like kitchenApi: each page
 * reads its own fields. Store products are bought through the normal cart
 * and checkout (endpoints.js addCartProduct); programme fees are invoices.
 *
 * @module api/moduleApi
 */
import { vendorRequest, vendorDownload } from './vendorApi';
import { apiRequest, apiJson } from './client';
import { adminRequest } from './adminApi';

const qs = (params = {}) => {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return entries.length ? `?${new URLSearchParams(entries).toString()}` : '';
};
const id = (value) => encodeURIComponent(value);

/** A product or programme form: multipart when it carries an image file, JSON otherwise. */
function withImage(body, file) {
  if (!file) return { body };
  const form = new FormData();
  for (const [key, value] of Object.entries(body)) {
    if (value === undefined || value === null) continue;
    form.append(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
  }
  form.append('image', file);
  return { form };
}

/** Kitchen side (the kitchen session). */
export const kitchenModulesApi = {
  modules: () => vendorRequest('/vendor/modules'),
  setModule: (key, body) => vendorRequest(`/vendor/modules/${id(key)}`, { method: 'PUT', body }),

  // Store
  // Marketplace catalogue: the global categories, a category's fields, and asking for a missing one.
  marketCategories: () => vendorRequest('/vendor/store/market-categories'),
  marketTemplate: (categoryId) => vendorRequest(`/vendor/store/market-categories/${id(categoryId)}/template`),
  categoryRequests: () => vendorRequest('/vendor/store/category-requests'),
  requestCategory: (body) => vendorRequest('/vendor/store/category-requests', { method: 'POST', body }),
  storeCategories: () => vendorRequest('/vendor/store/categories'),
  createStoreCategory: (body) => vendorRequest('/vendor/store/categories', { method: 'POST', body }),
  updateStoreCategory: (categoryId, body) => vendorRequest(`/vendor/store/categories/${id(categoryId)}`, { method: 'PATCH', body }),
  deleteStoreCategory: (categoryId) => vendorRequest(`/vendor/store/categories/${id(categoryId)}`, { method: 'DELETE' }),
  products: (params) => vendorRequest(`/vendor/store/products${qs(params)}`),
  // Selling at the till: find a product by barcode or SKU, then a sale paid in one or more ways.
  tillLookup: (code) => vendorRequest(`/vendor/store/till/lookup${qs({ code })}`),
  tillSale: (body) => vendorRequest('/vendor/store/till/sales', { method: 'POST', body }),
  // Stocktakes: count, submit, then someone else (or an administrator) approves.
  stocktakes: () => vendorRequest('/vendor/store/stocktakes'),
  stocktake: (stId) => vendorRequest(`/vendor/store/stocktakes/${id(stId)}`),
  startStocktake: (body = {}) => vendorRequest('/vendor/store/stocktakes', { method: 'POST', body }),
  saveStocktakeCounts: (stId, counts) => vendorRequest(`/vendor/store/stocktakes/${id(stId)}/counts`, { method: 'PATCH', body: { counts } }),
  submitStocktake: (stId) => vendorRequest(`/vendor/store/stocktakes/${id(stId)}/submit`, { method: 'POST' }),
  sendBackStocktake: (stId, note) => vendorRequest(`/vendor/store/stocktakes/${id(stId)}/send-back`, { method: 'POST', body: { note } }),
  approveStocktake: (stId) => vendorRequest(`/vendor/store/stocktakes/${id(stId)}/approve`, { method: 'POST' }),
  cancelStocktake: (stId) => vendorRequest(`/vendor/store/stocktakes/${id(stId)}/cancel`, { method: 'POST' }),
  // Returns: products brought back from a finished order; someone else (or an administrator) approves.
  returns: (status) => vendorRequest(`/vendor/store/returns${qs({ status })}`),
  returnable: (orderId) => vendorRequest(`/vendor/store/orders/${id(orderId)}/returnable`),
  createReturn: (body) => vendorRequest('/vendor/store/returns', { method: 'POST', body }),
  approveReturn: (returnId) => vendorRequest(`/vendor/store/returns/${id(returnId)}/approve`, { method: 'POST' }),
  rejectReturn: (returnId, reason) => vendorRequest(`/vendor/store/returns/${id(returnId)}/reject`, { method: 'POST', body: { reason } }),
  // Batches expiring within `days` (or already expired), not all written off.
  expiringBatches: (days = 30) => vendorRequest(`/vendor/store/expiring${qs({ days })}`),
  product: (productId) => vendorRequest(`/vendor/store/products/${id(productId)}`),
  createProduct: (body, file) => vendorRequest('/vendor/store/products', { method: 'POST', ...withImage(body, file) }),
  updateProduct: (productId, body, file) => vendorRequest(`/vendor/store/products/${id(productId)}`, { method: 'PATCH', ...withImage(body, file) }),
  deleteProduct: (productId) => vendorRequest(`/vendor/store/products/${id(productId)}`, { method: 'DELETE' }),
  addProductImage: (productId, file) => vendorRequest(`/vendor/store/products/${id(productId)}/images`, { method: 'POST', ...withImage({}, file) }),
  removeProductImage: (productId, imageUrl) => vendorRequest(`/vendor/store/products/${id(productId)}/images`, { method: 'DELETE', body: { image_url: imageUrl } }),
  adjustProductStock: (productId, body) => vendorRequest(`/vendor/store/products/${id(productId)}/stock`, { method: 'POST', body }),
  productStockHistory: (productId) => vendorRequest(`/vendor/store/products/${id(productId)}/stock-history`),
  // GROCERIES: an item ran out. With substitute_product_id it is replaced (only
  // if the customer allowed it, never for more); without, it is taken off and refunded.
  itemUnavailable: (orderId, itemId, body = {}) => vendorRequest(`/vendor/store/orders/${id(orderId)}/items/${id(itemId)}/unavailable`, { method: 'POST', body }),
  // Sold by weight or volume: what was actually weighed (the customer pays for that, never more).
  weighItem: (orderId, itemId, actualAmount) => vendorRequest(`/vendor/store/orders/${id(orderId)}/items/${id(itemId)}/weight`, { method: 'POST', body: { actual_amount: actualAmount } }),
  storeOrders: (params) => vendorRequest(`/vendor/store/orders${qs(params)}`),
  // The store part of a normal order: confirm, pack, ready (payment and handover are the order's).
  advanceStoreOrder: (orderId, body) => vendorRequest(`/vendor/store/orders/${id(orderId)}/status`, { method: 'PATCH', body }),

  // Programmes
  programmes: (params) => vendorRequest(`/vendor/programmes${qs(params)}`),
  programme: (programmeId) => vendorRequest(`/vendor/programmes/${id(programmeId)}`),
  createProgramme: (body, file) => vendorRequest('/vendor/programmes', { method: 'POST', ...withImage(body, file) }),
  updateProgramme: (programmeId, body, file) => vendorRequest(`/vendor/programmes/${id(programmeId)}`, { method: 'PATCH', ...withImage(body, file) }),
  deleteProgramme: (programmeId) => vendorRequest(`/vendor/programmes/${id(programmeId)}`, { method: 'DELETE' }),
  cohorts: (params) => vendorRequest(`/vendor/cohorts${qs(params)}`),
  createCohort: (body) => vendorRequest('/vendor/cohorts', { method: 'POST', body }),
  updateCohort: (cohortId, body) => vendorRequest(`/vendor/cohorts/${id(cohortId)}`, { method: 'PATCH', body }),
  deleteCohort: (cohortId) => vendorRequest(`/vendor/cohorts/${id(cohortId)}`, { method: 'DELETE' }),
  cohortAttendance: (cohortId, date) => vendorRequest(`/vendor/cohorts/${id(cohortId)}/attendance${qs({ date })}`),
  recordCohortAttendance: (cohortId, body) => vendorRequest(`/vendor/cohorts/${id(cohortId)}/attendance`, { method: 'POST', body }),
  applications: (params) => vendorRequest(`/vendor/programme-applications${qs(params)}`),
  application: (applicationId) => vendorRequest(`/vendor/programme-applications/${id(applicationId)}`),
  decideApplication: (applicationId, body) => vendorRequest(`/vendor/programme-applications/${id(applicationId)}/decision`, { method: 'POST', body }),
  participants: (params) => vendorRequest(`/vendor/participants${qs(params)}`),
  participant: (participantId) => vendorRequest(`/vendor/participants/${id(participantId)}`),
  updateParticipant: (participantId, body) => vendorRequest(`/vendor/participants/${id(participantId)}`, { method: 'PATCH', body }),

  // Reports (preview first)
  reportCatalogue: () => vendorRequest('/vendor/reports/catalogue'),
  reportPreview: (params) => vendorRequest(`/vendor/reports/preview${qs(params)}`),
  reportExportPdf: (params) => vendorDownload(`/vendor/reports/export/pdf${qs(params)}`),
  reportExportExcel: (params) => vendorDownload(`/vendor/reports/export/excel${qs(params)}`),
  savedReports: (params) => vendorRequest(`/vendor/reports/saved${qs(params)}`),
  saveReport: (body) => vendorRequest('/vendor/reports/saved', { method: 'POST', body }),
  savedReport: (reportId) => vendorRequest(`/vendor/reports/saved/${id(reportId)}`),
  deleteSavedReport: (reportId) => vendorRequest(`/vendor/reports/saved/${id(reportId)}`, { method: 'DELETE' }),
  savedReportPdf: (reportId) => vendorDownload(`/vendor/reports/saved/${id(reportId)}/pdf`),
  savedReportExcel: (reportId) => vendorDownload(`/vendor/reports/saved/${id(reportId)}/excel`),
};

/** Customers and visitors (the customer session, when signed in). */
export const customerModulesApi = {
  kitchenModules: (vendorId) => apiRequest(`/vendors/${id(vendorId)}/modules`),
  storefront: (vendorId, params) => apiRequest(`/vendors/${id(vendorId)}/store`, params),
  storeProduct: (vendorId, productId) => apiRequest(`/vendors/${id(vendorId)}/store/products/${id(productId)}`),
  programmes: (vendorId) => apiRequest(`/vendors/${id(vendorId)}/programmes`),
  programme: (vendorId, programmeId) => apiRequest(`/vendors/${id(vendorId)}/programmes/${id(programmeId)}`),
  apply: (vendorId, body) => apiJson('POST', `/vendors/${id(vendorId)}/programme-applications`, body),
  myApplications: () => apiRequest('/programme-applications'),
  withdrawApplication: (applicationId) => apiJson('POST', `/programme-applications/${id(applicationId)}/withdraw`, {}),
};

/** Platform administrators. */
export const adminModulesApi = {
  overview: () => adminRequest('/admin/modules'),
  setAvailable: (key, available) => adminRequest(`/admin/modules/${id(key)}`, { method: 'PUT', body: { available } }),
  forVendor: (vendorId) => adminRequest(`/admin/modules/vendors/${id(vendorId)}`),
  setForVendor: (vendorId, key, allowed) => adminRequest(`/admin/modules/vendors/${id(vendorId)}/${id(key)}`, { method: 'PUT', body: { allowed } }),
};

/** A fresh key for one payment attempt (the server ignores the same key twice). */
export const attemptKey = (label = 'pay') => `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
