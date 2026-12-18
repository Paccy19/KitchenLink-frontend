// Trusted-device sessions in the browser (src/api/authSession.js):
// tokens only in memory, renewal from the cookie, migration of old tokens.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// A browser's storage and fetch, recorded.
const storage = new Map();
globalThis.localStorage = {
  getItem: (key) => (storage.has(key) ? storage.get(key) : null),
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: (key) => storage.delete(key),
};
globalThis.window = globalThis.window || { dispatchEvent: () => true, location: { origin: 'http://localhost' } };
let calls = [];
let answer = () => new Response('{}', { status: 200 });
globalThis.fetch = async (url, init = {}) => {
  calls.push({ url: String(url), init });
  return answer(String(url), init, calls.length);
};
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const jwt = (payload) => `h.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.s`;

const auth = await import('../src/api/authSession.js');

beforeEach(() => {
  storage.clear();
  calls = [];
  for (const role of Object.keys(auth.ROLES)) auth.clearToken(role);
  answer = () => json(200, {});
});

test('a token is kept in memory only; storage holds just which roles are signed in', () => {
  auth.setToken('customer', jwt({ sid: 's1' }));
  assert.equal(auth.getToken('customer'), jwt({ sid: 's1' }));
  assert.deepEqual([...storage.keys()], ['ofk_signed_in_roles']);
  assert.ok(![...storage.values()].some((value) => value.includes(jwt({ sid: 's1' }))));
  auth.clearToken('customer');
  assert.equal(auth.getToken('customer'), '');
  assert.equal(storage.has('ofk_signed_in_roles'), false);
});

test('renewing asks the server once with the cookie, even when several requests need it', async () => {
  answer = () => json(200, { token: jwt({ sid: 'v1', n: 2 }) });
  const [a, b] = await Promise.all([auth.refreshSession('vendor'), auth.refreshSession('vendor')]);
  assert.equal(calls.length, 1);
  assert.equal(a, b);
  assert.equal(calls[0].url, '/api/v1/vendor/auth/session/refresh');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.credentials, 'include');
  assert.equal(calls[0].init.headers['X-Auth-Mode'], 'cookie');
  assert.equal(auth.getToken('vendor'), a);
  assert.equal(auth.hasHint('vendor'), true);
});

test('a device that is no longer trusted is signed out here', async () => {
  auth.setToken('driver', jwt({ sid: 'd1' }));
  answer = () => json(401, { error: { code: 'SESSION_REVOKED' } });
  assert.equal(await auth.refreshSession('driver'), '');
  assert.equal(auth.getToken('driver'), '');
  assert.equal(auth.hasHint('driver'), false);
});

test('an expired access token is renewed and the request retried once', async () => {
  const old = jwt({ sid: 'c1', n: 1 });
  const fresh = jwt({ sid: 'c1', n: 2 });
  auth.setToken('customer', old);
  answer = (url, init) => {
    if (url.endsWith('/auth/session/refresh')) return json(200, { token: fresh });
    return init.headers.Authorization === `Bearer ${fresh}` ? json(200, { ok: true }) : json(401, { error: { code: 'TOKEN_EXPIRED' } });
  };
  const response = await auth.authFetch('customer', '/api/v1/orders', { method: 'GET', headers: {} });
  assert.equal(response.status, 200);
  assert.deepEqual(calls.map((call) => call.url), ['/api/v1/orders', '/api/v1/auth/session/refresh', '/api/v1/orders']);
  assert.equal(calls[0].init.credentials, undefined, 'reads send no cookie headers');
  assert.equal(auth.sessionKey('customer'), 'c1', 'same device session after renewal');
});

test('a signed-out device is not renewed behind the user\'s back', async () => {
  auth.setToken('customer', jwt({ sid: 'c2' }));
  answer = () => json(401, { error: { code: 'SESSION_REVOKED' } });
  const response = await auth.authFetch('customer', '/api/v1/orders', {});
  assert.equal(response.status, 401);
  assert.equal(calls.length, 1);
});

test('requests that change something carry the cookie headers (a sign-in answer sets the cookie)', async () => {
  await auth.authFetch('vendor', '/api/v1/vendor/auth/verify-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(calls[0].init.credentials, 'include');
  assert.equal(calls[0].init.headers['X-Auth-Mode'], 'cookie');
});

test('at start-up an old stored token moves to the cookie once; guests make no request', async () => {
  await auth.restoreSessions();
  assert.equal(calls.length, 0, 'a guest page load calls nothing');

  storage.set('ofk_admin_token', 'legacy-admin-token');
  answer = () => json(200, { token: jwt({ sid: 'a1' }) });
  await auth.restoreSessions();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/v1/admin/auth/session/upgrade');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer legacy-admin-token');
  assert.equal(storage.has('ofk_admin_token'), false, 'old token removed from storage');
  assert.equal(auth.sessionKey('admin'), 'a1');
});

test('at start-up a signed-in role gets its token back from the cookie', async () => {
  storage.set('ofk_signed_in_roles', JSON.stringify(['customer']));
  answer = () => json(200, { token: jwt({ sid: 'c9' }) });
  await auth.restoreSessions();
  assert.deepEqual(calls.map((call) => call.url), ['/api/v1/auth/session/refresh']);
  assert.equal(auth.sessionKey('customer'), 'c9');
});
