/**
 * Cross-role session bookkeeping.
 *
 * Signing in to one role from its sign-in form signs every other role out,
 * and signing out signs out all of them, so the marketplace always returns to
 * a clean guest state. (Switching between one's own accounts keeps both.)
 *
 * Tokens live in memory and an HttpOnly cookie per role (api/authSession.js).
 * Older versions kept tokens in localStorage: those are signed out too.
 *
 * @module api/session
 */

import { buildUrl } from './client';
import { ROLES, clearToken, getToken, hasHint, signOutDevice } from './authSession';

export const SESSION_KEYS = [
  'ofk_access_token',
  'ofk_user',
  'ofk_vendor_token',
  'ofk_vendor_registered',
  'ofk_vendor_profile_v2',
  'ofk_driver_token',
  'ofk_admin_token',
];

/** Removes every stored credential/user snapshot without touching React state. */
export const clearStoredSession = ({ keep = null } = {}) => {
  Object.keys(ROLES).forEach((role) => {
    if (role !== keep) clearToken(role);
  });
  SESSION_KEYS.forEach((key) => {
    try {
      localStorage.removeItem(key);
    } catch {
      /* storage may be unavailable (private mode) */
    }
  });
};

/**
 * Tells the server to end every other role's session on this device: with
 * its cookie (works even after the access token expired), and an older
 * version's stored token with the bearer sign-out. Fire-and-forget.
 */
const revokeSessions = (keep) => {
  Object.entries(ROLES).forEach(([role, { base, legacyKey }]) => {
    if (role === keep) return;
    if (getToken(role) || hasHint(role)) signOutDevice(role);
    let legacy = '';
    try {
      legacy = localStorage.getItem(legacyKey) || '';
    } catch {
      /* storage may be unavailable (private mode) */
    }
    if (!legacy) return;
    fetch(buildUrl(`${base}/logout`), {
      method: 'POST',
      headers: { Authorization: `Bearer ${legacy}` },
      keepalive: true,
    }).catch(() => {
      /* offline: the token still expires on its own */
    });
  });
};

/**
 * Signs out every role and notifies every context to reset its state.
 * Contexts listen for `ofk:sessions-cleared` and must not re-dispatch it.
 *
 * A sign-in calls this with `keep` (its own role) right after the server
 * answered: that role's new session (already in the cookie) must stay, and
 * the context saves its new token straight after.
 */
export const clearAllSessions = ({ keep = null } = {}) => {
  revokeSessions(keep);
  clearStoredSession({ keep });
  window.dispatchEvent(new Event('ofk:sessions-cleared'));
};
