/**
 * Thin HTTP client for the KitchenLink API.
 *
 * - Reads the base URL from `VITE_API_BASE_URL`
 * - Applies request timeouts and normalises errors into `ApiError`
 * - Sends requests to the backend and surfaces API and network errors.
 *
 * @module api/client
 */

import { notifyDataChanged } from './liveUpdates';

const RAW_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';
const BASE_URL = String(RAW_BASE).replace(/\/+$/, '');
const TIMEOUT_MS = Number(import.meta.env.VITE_API_TIMEOUT ?? 8000);

export class ApiError extends Error {
  constructor(message, { status = 0, path = '', cause = null, code = '', details = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.path = path;
    this.cause = cause;
    // Machine-readable error code from the API (e.g. 'BOOKS_UNBALANCED').
    this.code = code;
    // Structured extra info from the API's `error.details`, when present.
    this.details = details;
  }
}

/** Build an absolute-ish request URL with query params (skips null/undefined/''). */
export function buildUrl(path, params = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    query.set(key, String(value));
  }
  const qs = query.toString();
  return `${BASE_URL}${path}${qs ? `?${qs}` : ''}`;
}

async function http(path, params = {}, { method = 'GET', body, headers = {}, token } = {}) {
  const url = buildUrl(path, params);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  let response;
  try {
    const requestHeaders = {
      Accept: 'application/json',
      ...headers,
    };
    const requestToken = token === undefined ? localStorage.getItem('ofk_access_token') : token;
    if (requestToken) requestHeaders.Authorization = `Bearer ${requestToken}`;
    const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
    // Multipart: the browser sets the Content-Type (with its boundary).
    if (body !== undefined && !isForm) requestHeaders['Content-Type'] = 'application/json';

    response = await fetch(url, {
      method,
      headers: requestHeaders,
      ...(body !== undefined ? { body: isForm ? body : JSON.stringify(body) } : {}),
      signal: controller.signal,
    });
  } catch (error) {
    throw new ApiError(
      error?.name === 'AbortError'
        ? 'The request took too long. Check your connection.'
        : 'Cannot reach the KitchenLink API.',
      { path, cause: error },
    );
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    if (response.status === 401) {
      const customerToken = localStorage.getItem('ofk_access_token');
      const requestToken = token === undefined ? customerToken : token;
      if (requestToken && requestToken === customerToken) {
        localStorage.removeItem('ofk_access_token');
        window.dispatchEvent(new Event('ofk:unauthorized'));
      } else if (requestToken && requestToken === localStorage.getItem('ofk_vendor_token')) {
        window.dispatchEvent(new Event('ofk:vendor-unauthorized'));
      } else if (requestToken && requestToken === localStorage.getItem('ofk_driver_token')) {
        window.dispatchEvent(new Event('ofk:driver-unauthorized'));
      }
    }
    let detail = '';
    let code = '';
    let details = null;
    try {
      const body = await response.json();
      detail =
        body?.message ||
        body?.error?.message ||
        (typeof body?.error === 'string' ? body.error : '');
      code = body?.error?.code || '';
      details = body?.error?.details || null;
    } catch {
      /* ignore malformed error bodies */
    }
    throw new ApiError(detail || `Request failed (${response.status}).`, {
      status: response.status,
      path,
      code,
      details,
    });
  }

  const contentType = response.headers?.get?.('content-type') ?? '';
  if (contentType.includes('text/html')) {
    // e.g. an SPA dev server answering API paths with index.html
    throw new ApiError('The API returned an unexpected response.', { path });
  }

  let data;
  try {
    data = await response.json();
  } catch (error) {
    throw new ApiError('The API returned malformed JSON.', { path, cause: error });
  }
  notifyDataChanged(method, path);
  return data;
}

/**
 * Request an API endpoint.
 *
 * @template T
 * @param {string} path    Endpoint path, e.g. `/home/feed`
 * @param {Record<string, any>} params Query parameters
 * @returns {Promise<T>} Parsed JSON payload (raw contract shape)
 */
export function apiRequest(path, params = {}) {
  return http(path, params);
}

/** Request with the active role's token rather than assuming a customer session. */
export function apiRequestWithToken(path, token, params = {}) {
  return http(path, params, { token });
}

/** GET with extra headers (e.g. a guest's order key, kept out of the URL). */
export function apiGet(path, params = {}, headers = {}) {
  return http(path, params, { headers });
}

/** Make an authenticated JSON request. */
export function apiJson(method, path, body, headers = {}, token) {
  return http(path, {}, { method, body, headers, token });
}
