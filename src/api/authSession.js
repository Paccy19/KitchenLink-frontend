/**
 * Trusted-device sessions for the website.
 *
 * After a sign-in code, the server trusts this browser: it sets an HttpOnly
 * cookie (JavaScript can never read it) and answers with a short access token.
 * Access tokens live only in memory here, never in localStorage. When the page
 * loads, or a token expires, `refreshSession` gets a new one from the cookie:
 * no code is asked again until the device's trust ends (30 days; 12 hours for
 * admins), it is signed out, or it is revoked from another device.
 *
 * localStorage keeps only a hint of which roles were signed in
 * (`ofk_signed_in_roles`), so a guest's page load doesn't call the server
 * for nothing. The hint grants nothing: the server decides from the cookie.
 *
 * @module api/authSession
 */

// client.js imports this module too; buildUrl is only called later, so the
// circular import is safe.
import { buildUrl } from './client';

export const ROLES = {
  // base: the role's auth routes (where its cookie goes); legacyKey: where
  // older versions of the site stored its token.
  customer: { base: '/auth', legacyKey: 'ofk_access_token' },
  vendor: { base: '/vendor/auth', legacyKey: 'ofk_vendor_token' },
  driver: { base: '/driver/auth', legacyKey: 'ofk_driver_token' },
  admin: { base: '/admin/auth', legacyKey: 'ofk_admin_token' },
};

const HINT_KEY = 'ofk_signed_in_roles';
// Sent on every request that may start, renew or end a session: the server
// only uses cookies when asked, and the custom header makes browsers check
// with the server first (CORS), so other sites can't use the cookie.
export const AUTH_MODE_HEADERS = { 'X-Auth-Mode': 'cookie' };

const tokens = {};
// Every token handed out recently, to know whose a stale token was.
const tokenRoles = new Map();
const refreshing = {};

const readHints = () => {
  try {
    const roles = JSON.parse(localStorage.getItem(HINT_KEY) || '[]');
    return Array.isArray(roles) ? roles.filter((role) => ROLES[role]) : [];
  } catch {
    return [];
  }
};
const writeHints = (roles) => {
  try {
    if (roles.length) localStorage.setItem(HINT_KEY, JSON.stringify([...new Set(roles)]));
    else localStorage.removeItem(HINT_KEY);
  } catch {
    /* storage may be unavailable (private mode) */
  }
};
export const hasHint = (role) => readHints().includes(role);

/** The role's current access token ('' when not signed in). */
export const getToken = (role) => tokens[role] || '';

/** Keeps a token the server just issued for `role` (memory only). */
export function setToken(role, token) {
  if (!token || !ROLES[role]) return;
  tokens[role] = token;
  tokenRoles.set(token, role);
  if (tokenRoles.size > 40) tokenRoles.delete(tokenRoles.keys().next().value);
  writeHints([...readHints(), role]);
}

/** Forgets the role's token here (the server session is ended separately). */
export function clearToken(role) {
  delete tokens[role];
  writeHints(readHints().filter((entry) => entry !== role));
}

/** Which role a token (current or recently replaced) belongs to, or null. */
export const roleOfToken = (token) => (token ? tokenRoles.get(token) || null : null);

/**
 * A stable id of the role's signed-in device session (the token's `sid`),
 * unchanged when the access token is renewed; '' when signed out.
 */
export function sessionKey(role) {
  const token = getToken(role);
  if (!token) return '';
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return String(payload.sid || payload.jti || token.slice(-12));
  } catch {
    return token.slice(-12);
  }
}

/**
 * A new access token for `role` from its cookie (one request at a time per
 * role). Resolves to the token, or '' when this device isn't signed in
 * (anymore); the role is then signed out here too.
 */
export function refreshSession(role) {
  if (!ROLES[role]) return Promise.resolve('');
  if (!refreshing[role]) {
    refreshing[role] = (async () => {
      try {
        const response = await fetch(buildUrl(`${ROLES[role].base}/session/refresh`), {
          method: 'POST',
          credentials: 'include',
          headers: { Accept: 'application/json', ...AUTH_MODE_HEADERS },
        });
        if (!response.ok) {
          // 401/403: no session on this device (expired, revoked, blocked).
          if (response.status === 401 || response.status === 403) clearToken(role);
          return '';
        }
        const data = await response.json();
        if (!data?.token) return '';
        setToken(role, data.token);
        return data.token;
      } catch {
        // Offline: keep the hint, try again next time.
        return '';
      } finally {
        refreshing[role] = null;
      }
    })();
  }
  return refreshing[role];
}

/**
 * fetch() for a signed-in role: adds its token; for requests that change
 * something also the cookie headers (a sign-in answer sets the cookie). A
 * 401 renews the token from the cookie once and tries again.
 *
 * @param {keyof ROLES} role
 * @param {string} url
 * @param {RequestInit} init
 * @param {{ token?: string }} [options] an explicit token (e.g. the identity calls)
 */
export async function authFetch(role, url, init = {}, { token } = {}) {
  const method = String(init.method || 'GET').toUpperCase();
  const changes = method !== 'GET' && method !== 'HEAD';
  const build = (bearer) => {
    const headers = { ...(init.headers || {}) };
    if (bearer) headers.Authorization = `Bearer ${bearer}`;
    if (changes) Object.assign(headers, AUTH_MODE_HEADERS);
    return { ...init, headers, ...(changes ? { credentials: 'include' } : {}) };
  };
  const used = token === undefined ? getToken(role) : token;
  let response = await fetch(url, build(used));
  if (response.status === 401 && used && role && ROLES[role]) {
    let body = null;
    try {
      body = await response.clone().json();
    } catch {
      /* not JSON */
    }
    // An expired token is renewed from the cookie; a token another request
    // already replaced is retried with the new one. A signed-out or revoked
    // device stays out (the caller then signs the role out).
    const current = getToken(role);
    if (current && current !== used) {
      response = await fetch(url, build(current));
    } else if (body?.error?.code === 'TOKEN_EXPIRED') {
      const fresh = await refreshSession(role);
      if (fresh && fresh !== used) response = await fetch(url, build(fresh));
    }
  }
  return response;
}

/**
 * At start-up, before the app shows anything: each role that was signed in
 * gets its token back from its cookie. A token saved by an older version of
 * the site (localStorage) moves to the cookie once, then is deleted.
 * Waits at most `timeoutMs` (a slow network shows the site signed out
 * rather than nothing; the first request then renews the token).
 */
export async function restoreSessions({ timeoutMs = 5000 } = {}) {
  const jobs = Object.entries(ROLES).map(async ([role, { base, legacyKey }]) => {
    let legacy = '';
    try {
      legacy = localStorage.getItem(legacyKey) || '';
    } catch {
      /* storage may be unavailable */
    }
    if (legacy) {
      try {
        const response = await fetch(buildUrl(`${base}/session/upgrade`), {
          method: 'POST',
          credentials: 'include',
          headers: { Accept: 'application/json', Authorization: `Bearer ${legacy}`, ...AUTH_MODE_HEADERS },
        });
        const data = response.ok ? await response.json().catch(() => null) : null;
        if (data?.token) {
          setToken(role, data.token);
          localStorage.removeItem(legacyKey);
          return;
        }
        // The old token no longer works: drop it and try the cookie.
        if (response.status === 401 || response.status === 403) localStorage.removeItem(legacyKey);
      } catch {
        return;
      }
    }
    if (hasHint(role)) await refreshSession(role);
  });
  let timer;
  await Promise.race([
    Promise.allSettled(jobs),
    new Promise((resolve) => {
      timer = setTimeout(resolve, timeoutMs);
    }),
  ]);
  clearTimeout(timer);
}

/**
 * Ends the role's session on this device on the server, with the cookie
 * (works even after the access token expired). Fire-and-forget: keepalive
 * survives a page change.
 */
export function signOutDevice(role) {
  if (!ROLES[role]) return;
  fetch(buildUrl(`${ROLES[role].base}/session/logout`), {
    method: 'POST',
    credentials: 'include',
    headers: { Accept: 'application/json', ...AUTH_MODE_HEADERS },
    keepalive: true,
  }).catch(() => {
    /* offline: the session still ends when it expires */
  });
}
