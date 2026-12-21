/**
 * Demo answers for one-number accounts (/identity/*) and the host programme
 * (/host/*, /vendor/host/*, /admin/hosts*). Same shapes as the backend
 * (identityService.serialize, hostService), kept small: the browser demo has one
 * session per role, so "switching" just points that role's session at another
 * account found on the same phone number.
 */

import { isShopType, serviceOfType } from '../data/vendorTypes';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
// Kitchen, Grocery shop or Shop (a Marketplace shop): hosts work with all of them.
const kindOf = (vendor) => (isShopType(vendor?.vendor_type) ? 'Shop' : serviceOfType(vendor?.vendor_type) === 'grocery' ? 'Grocery shop' : 'Kitchen');
const DAY_MS = 24 * 60 * 60 * 1000;

export function identityAndHostRoutes(deps) {
  const {
    getState, getSessions, TOKENS, bearer, fail, nextId, nowIso,
    findVendor, findCustomer, findDriver, vendorAccount, driverAccount,
    admin, me, serviceOf, vendorTypeLabel, registerVendor,
  } = deps;

  const db = () => {
    const state = getState();
    state.hostDemo = state.hostDemo || { hosts: [], partnerships: [], codes: [], events: [], earnings: [], withdrawals: [] };
    return state.hostDemo;
  };

  /** Which account this token is, and the phone number behind it. */
  const actorOf = (request) => {
    const token = bearer(request);
    const sessions = getSessions();
    const role = Object.keys(TOKENS).find((key) => TOKENS[key] === token && key !== 'admin');
    if (!role) fail(401, 'Please sign in again.');
    if (role === 'customer') {
      const customer = me.customer(request);
      return { type: 'customer', id: customer.id, phone: customer.phone_number || '' };
    }
    if (role === 'vendor') {
      const vendor = me.vendor(request);
      return { type: 'vendor', id: vendor.id, phone: vendor.phone || '', staff: Boolean(sessions.staff) };
    }
    const driver = me.driver(request);
    return { type: 'driver', id: driver.id, phone: driver.phone || '' };
  };

  const hostOfCustomer = (customerId) => db().hosts.find((h) => h.customer_id === customerId) || null;

  const serialize = (actor) => {
    const state = getState();
    const phone = actor.phone;
    const customer = state.customers.find((c) => phone && c.phone_number === phone)
      || (actor.type === 'customer' ? findCustomer(actor.id) : null);
    const vendors = state.vendors.filter((v) => (phone && v.phone === phone) || (actor.type === 'vendor' && v.id === actor.id));
    const driver = state.drivers.find((d) => (phone && d.phone === phone) || (actor.type === 'driver' && d.id === actor.id)) || null;
    const host = customer ? hostOfCustomer(customer.id) : null;
    const current = (type, id) => actor.type === type && actor.id === id;
    const workspaces = [];
    if (customer) workspaces.push({ id: `ws-customer-${customer.id}`, type: 'customer', workspace_id: customer.id, role: 'owner', membership_status: 'active', current: current('customer', customer.id), name: customer.name || 'My account', label: 'Customer' });
    if (host && host.status === 'approved') workspaces.push({ id: `ws-host-${host.id}`, type: 'host', workspace_id: host.id, role: 'owner', membership_status: 'active', current: false, name: host.name, label: 'Host', status: host.status });
    vendors.forEach((vendor) => workspaces.push({
      id: `ws-vendor-${vendor.id}`, type: 'vendor', workspace_id: vendor.id, role: 'owner', membership_status: 'active',
      current: current('vendor', vendor.id), name: vendor.name, vendor_type: vendor.vendor_type,
      service: serviceOf(vendor.vendor_type), label: vendorTypeLabel(vendor.vendor_type),
      status: vendor.status === 'approved' ? null : vendor.status, permissions: [],
    }));
    if (driver) workspaces.push({ id: `ws-driver-${driver.id}`, type: 'driver', workspace_id: driver.id, role: 'owner', membership_status: 'active', current: current('driver', driver.id), name: driver.name, label: 'Delivery worker' });
    return {
      identity: { id: `idn-${phone || actor.id}`, phone: phone || null, email: customer?.email || null, status: 'active' },
      host: host ? { id: host.id, status: host.status, name: host.name, rejection_reason: host.rejection_reason || '' } : null,
      can_add_business: Boolean(phone) && !actor.staff,
      workspaces,
    };
  };

  const switchTo = (request, membershipId) => {
    const actor = actorOf(request);
    const target = serialize(actor).workspaces.find((w) => w.id === membershipId);
    if (!target) fail(403, 'You do not have access to that workspace.', 'WORKSPACE_FORBIDDEN');
    const sessions = getSessions();
    const workspace = { id: target.id, type: target.type, workspace_id: target.workspace_id, role: target.role };
    if (target.type === 'vendor') {
      sessions.vendor = target.workspace_id;
      sessions.staff = null;
      return { token: TOKENS.vendor, vendor: vendorAccount(findVendor(target.workspace_id)), workspace };
    }
    if (target.type === 'driver') {
      sessions.driver = target.workspace_id;
      return { token: TOKENS.driver, driver: driverAccount(findDriver(target.workspace_id)), workspace };
    }
    const customerId = target.type === 'customer' ? target.workspace_id : db().hosts.find((h) => h.id === target.workspace_id)?.customer_id;
    sessions.customer = customerId;
    return { token: TOKENS.customer, customer: findCustomer(customerId), workspace };
  };

  /* ---------------------------- host helpers ---------------------------- */

  const myHost = (request) => {
    const customer = me.customer(request);
    return hostOfCustomer(customer.id);
  };
  const approvedHost = (request) => {
    const host = myHost(request);
    if (!host || host.status !== 'approved') fail(403, 'Only an approved host can do this.', 'HOST_NOT_APPROVED');
    return host;
  };
  const vendorName = (id) => findVendor(id)?.name || '';
  const hostName = (id) => db().hosts.find((h) => h.id === id)?.name || '';
  const withNames = (row) => ({ ...row, vendor_name: vendorName(row.vendor_id), vendor_kind: kindOf(findVendor(row.vendor_id)), host_name: hostName(row.host_id) });
  const parseTerms = (body = {}) => ({
    referral_type: body.referral_type === 'fixed' ? 'fixed' : 'percent',
    referral_amount: Math.max(0, Math.round(Number(body.referral_amount) || 0)),
    event_type: ['fixed', 'attendance', 'percent'].includes(body.event_type) ? body.event_type : 'none',
    event_amount: Math.max(0, Math.round(Number(body.event_amount) || 0)),
  });
  const summaryOf = (hostId) => {
    const rows = db().earnings.filter((e) => e.host_id === hostId);
    const sum = (status) => rows.filter((e) => e.status === status).reduce((t, e) => t + e.amount_rwf, 0);
    return { pending_rwf: sum('pending'), gross_available_rwf: sum('available'), awaiting_business_rwf: 0, recovery_due_rwf: 0, available_rwf: sum('available'), paid_rwf: sum('paid') };
  };
  const partnershipFor = (request, id, side) => {
    const p = db().partnerships.find((row) => row.id === id);
    if (!p) fail(404, 'Partnership not found.', 'PARTNERSHIP_NOT_FOUND');
    if (side === 'host' && p.host_id !== myHost(request)?.id) fail(404, 'Partnership not found.', 'PARTNERSHIP_NOT_FOUND');
    if (side === 'vendor' && p.vendor_id !== me.vendor(request).id) fail(404, 'Partnership not found.', 'PARTNERSHIP_NOT_FOUND');
    return p;
  };
  const respond = (p, side, accept) => {
    const waiting = side === 'host' ? 'pending_host' : 'pending_vendor';
    if (p.status !== waiting) fail(409, 'This request is not waiting for you.', 'PARTNERSHIP_STATUS');
    p.status = accept ? 'active' : 'rejected';
    if (accept) p.start_at = nowIso();
    return { partnership: withNames(p) };
  };

  return [
    /* ------------------------------ identity ------------------------------ */
    ['GET', '/identity/me', (r) => serialize(actorOf(r))],
    ['GET', '/identity/workspaces', (r) => serialize(actorOf(r))],
    ['POST', '/identity/workspaces/:membershipId/switch', (r, p) => switchTo(r, p.membershipId)],
    ['POST', '/identity/businesses', (r) => {
      const actor = actorOf(r);
      if (actor.staff) fail(403, 'Only the owner can add a business. Sign in with your own account.', 'WORKSPACE_FORBIDDEN');
      if (!actor.phone) fail(400, 'Add and verify a phone number on your account first: your businesses use it.', 'PHONE_REQUIRED');
      const form = r.body;
      const get = (key) => (form?.get ? form.get(key) : form?.[key]);
      const values = {};
      ['name', 'owner_name', 'email', 'vendor_type', 'description'].forEach((key) => { values[key] = get(key); });
      const result = registerVendor({ ...values, phone: actor.phone });
      return { vendor: result.vendor, ...serialize(actor) };
    }],

    /* -------------------------------- host -------------------------------- */
    ['POST', '/host/apply', (r) => {
      const customer = me.customer(r);
      const name = String(r.body.name || customer.name || '').trim();
      if (name.length < 2) fail(400, 'Enter the host name.', 'VALIDATION_ERROR');
      const existing = hostOfCustomer(customer.id);
      const details = {
        name,
        location: String(r.body.location || ''),
        experience: String(r.body.experience || ''),
        payout_details: r.body.payout_details || {},
        // Same as the backend: an admin approves it (/admin-login, Partnerships).
        status: 'pending',
        rejection_reason: '',
      };
      if (existing && existing.status !== 'rejected') return { host: existing };
      if (existing) {
        Object.assign(existing, details);
        return { host: existing };
      }
      const host = { id: nextId('host'), customer_id: customer.id, phone: customer.phone_number, created_at: nowIso(), approved_at: null, ...details };
      db().hosts.push(host);
      return { host };
    }],
    ['GET', '/host/me', (r) => ({ host: myHost(r) })],
    ['GET', '/host/partners', (r) => {
      const host = myHost(r);
      return { partnerships: host ? db().partnerships.filter((p) => p.host_id === host.id).map(withNames) : [] };
    }],
    ['GET', '/host/businesses', (r) => {
      const host = approvedHost(r);
      const q = String(r.query?.q || '').trim().toLowerCase();
      if (q.length < 2) fail(400, 'Type at least 2 letters of a name.');
      const taken = new Set(db().partnerships.filter((row) => row.host_id === host.id && ['active', 'pending_host', 'pending_vendor'].includes(row.status)).map((row) => row.vendor_id));
      const businesses = (getState().vendors || [])
        .filter((v) => v.status === 'approved' && !taken.has(v.id) && String(v.name || '').toLowerCase().includes(q))
        .slice(0, 20)
        .map((v) => ({ id: v.id, name: v.name, kind: kindOf(v), type_label: vendorTypeLabel(v.vendor_type), neighborhood: v.neighborhood || '', logo_url: v.logo_url || '' }));
      return { businesses };
    }],
    ['POST', '/host/partners/:vendorId/request', (r, p) => {
      const host = approvedHost(r);
      if (!findVendor(p.vendorId)) fail(404, 'Restaurant not found.', 'VENDOR_NOT_FOUND');
      const open = db().partnerships.find((row) => row.host_id === host.id && row.vendor_id === p.vendorId && ['active', 'pending_host', 'pending_vendor'].includes(row.status));
      if (open) fail(409, 'You already have a partnership or request with this restaurant.', 'PARTNERSHIP_EXISTS');
      const partnership = { id: nextId('hp'), host_id: host.id, vendor_id: p.vendorId, status: 'pending_vendor', initiated_by: 'host', terms: parseTerms(r.body), created_at: nowIso() };
      db().partnerships.push(partnership);
      return { partnership: withNames(partnership) };
    }],
    ['POST', '/host/partners/:partnershipId/accept', (r, p) => respond(partnershipFor(r, p.partnershipId, 'host'), 'host', true)],
    ['POST', '/host/partners/:partnershipId/decline', (r, p) => respond(partnershipFor(r, p.partnershipId, 'host'), 'host', false)],
    ['POST', '/host/referrals/generate', (r) => {
      const host = approvedHost(r);
      const partnership = db().partnerships.find((row) => row.id === r.body.partnership_id && row.host_id === host.id && row.status === 'active');
      if (!partnership) fail(403, 'You need an active partnership with this restaurant first.', 'PARTNERSHIP_NOT_ACTIVE');
      let code = '';
      for (let i = 0; i < 10; i += 1) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      const madeAt = new Date();
      const row = {
        id: nextId('hrc'), code, code_prefix: code.slice(0, 4), host_id: host.id, vendor_id: partnership.vendor_id,
        partnership_id: partnership.id, status: 'active', redemption_count: 0,
        created_at: madeAt.toISOString(), expires_at: new Date(madeAt.getTime() + DAY_MS).toISOString(),
      };
      db().codes.push(row);
      return { ...row, vendor_name: vendorName(row.vendor_id) };
    }],
    ['GET', '/host/referrals', (r) => {
      const host = myHost(r);
      const now = Date.now();
      return {
        codes: (host ? db().codes.filter((c) => c.host_id === host.id) : [])
          .map((c) => ({ ...c, status: c.status === 'active' && new Date(c.expires_at).getTime() <= now ? 'expired' : c.status, vendor_name: vendorName(c.vendor_id) }))
          .reverse(),
      };
    }],
    ['GET', '/host/events', (r) => {
      const host = myHost(r);
      return { events: host ? db().events.filter((e) => e.host_id === host.id).map(withNames).reverse() : [] };
    }],
    ['POST', '/host/events', (r) => {
      const host = approvedHost(r);
      const partnership = db().partnerships.find((row) => row.host_id === host.id && row.vendor_id === r.body.vendor_id && row.status === 'active');
      if (!partnership) fail(403, 'You need an active partnership with this restaurant first.', 'PARTNERSHIP_NOT_ACTIVE');
      const title = String(r.body.title || '').trim();
      if (title.length < 3) fail(400, 'Give the event a name.', 'VALIDATION_ERROR');
      const event = {
        id: nextId('hev'), host_id: host.id, vendor_id: partnership.vendor_id, partnership_id: partnership.id, title,
        description: String(r.body.description || ''), scheduled_for: r.body.scheduled_for || nowIso(),
        expected_attendance: Number(r.body.expected_attendance) || 0, actual_attendance: null,
        compensation_snapshot: { type: partnership.terms.event_type, amount: partnership.terms.event_amount },
        status: 'pending_restaurant_approval', verified_at: null,
      };
      db().events.push(event);
      return { event: withNames(event) };
    }],
    ['GET', '/host/earnings', (r) => {
      const host = myHost(r);
      if (!host) return { earnings: [], summary: summaryOf(null) };
      return {
        earnings: db().earnings.filter((e) => e.host_id === host.id).map((e) => ({ ...e, business_name: vendorName(e.business_id) })).reverse(),
        summary: summaryOf(host.id),
      };
    }],
    ['POST', '/host/withdrawals', (r) => {
      const host = approvedHost(r);
      const amount = Number(r.body.amount_rwf);
      if (!Number.isInteger(amount) || amount < 1) fail(400, 'Enter a whole RWF withdrawal amount.', 'VALIDATION_ERROR');
      const ready = db().earnings.filter((e) => e.host_id === host.id && e.status === 'available');
      const total = ready.reduce((t, e) => t + e.amount_rwf, 0);
      if (amount > total) fail(400, 'That is more than you can withdraw now.', 'INSUFFICIENT_HOST_BALANCE');
      ready.forEach((e) => { e.status = 'approved'; });
      const withdrawal = {
        id: nextId('hwd'), host_id: host.id, amount_rwf: total, method: 'mobile_money',
        account_name: host.payout_details?.account_name || host.name, account_number: host.payout_details?.account_number || '',
        status: 'processing', earning_ids: ready.map((e) => e.id), created_at: nowIso(),
      };
      db().withdrawals.push(withdrawal);
      return { withdrawal };
    }],
    ['GET', '/host/withdrawals', (r) => {
      const host = myHost(r);
      return { withdrawals: host ? db().withdrawals.filter((w) => w.host_id === host.id).reverse() : [] };
    }],

    /* ------------------------------ kitchen ------------------------------ */
    ['GET', '/vendor/host/partners', (r) => {
      const vendor = me.vendor(r);
      return { partnerships: db().partnerships.filter((p) => p.vendor_id === vendor.id).map(withNames).reverse() };
    }],
    ['GET', '/vendor/host/candidates', (r) => {
      me.vendor(r);
      const search = String(r.query?.search || '').toLowerCase();
      return { hosts: db().hosts.filter((h) => h.status === 'approved' && h.name.toLowerCase().includes(search)).map((h) => ({ id: h.id, name: h.name, location: h.location || '' })) };
    }],
    ['POST', '/vendor/host/partners/:hostId/invite', (r, p) => {
      const vendor = me.vendor(r);
      const host = db().hosts.find((h) => h.id === p.hostId && h.status === 'approved');
      if (!host) fail(404, 'Host not found.', 'HOST_NOT_FOUND');
      const open = db().partnerships.find((row) => row.host_id === host.id && row.vendor_id === vendor.id && ['active', 'pending_host', 'pending_vendor'].includes(row.status));
      if (open) fail(409, 'You already have a partnership or request with this host.', 'PARTNERSHIP_EXISTS');
      const partnership = { id: nextId('hp'), host_id: host.id, vendor_id: vendor.id, status: 'pending_host', initiated_by: 'vendor', terms: parseTerms(r.body), created_at: nowIso() };
      db().partnerships.push(partnership);
      return { partnership: withNames(partnership) };
    }],
    ['POST', '/vendor/host/partners/:partnershipId/accept', (r, p) => respond(partnershipFor(r, p.partnershipId, 'vendor'), 'vendor', true)],
    ['POST', '/vendor/host/partners/:partnershipId/decline', (r, p) => respond(partnershipFor(r, p.partnershipId, 'vendor'), 'vendor', false)],
    ['GET', '/vendor/host/earnings', (r) => {
      const vendor = me.vendor(r);
      const rows = db().earnings.filter((e) => e.business_id === vendor.id && e.status !== 'reversed');
      const referral = rows.filter((e) => e.source_type === 'customer_referral');
      const events = rows.filter((e) => e.source_type !== 'customer_referral');
      const sum = (list) => list.reduce((t, e) => t + e.amount_rwf, 0);
      return {
        summary: { referral_rwf: sum(referral), referral_count: referral.length, events_rwf: sum(events), events_count: events.length, paid_from_balance_rwf: sum(rows.filter((e) => e.status !== 'pending')), owed_rwf: 0 },
        earnings: db().earnings.filter((e) => e.business_id === vendor.id).map((e) => ({ ...e, host_name: hostName(e.host_id) })).reverse(),
      };
    }],
    ['GET', '/vendor/host/events', (r) => {
      const vendor = me.vendor(r);
      return { events: db().events.filter((e) => e.vendor_id === vendor.id).map(withNames).reverse() };
    }],
    ['POST', '/vendor/host/events/:eventId/:action', (r, p) => {
      const vendor = me.vendor(r);
      const event = db().events.find((e) => e.id === p.eventId && e.vendor_id === vendor.id);
      if (!event) fail(404, 'Event not found.', 'EVENT_NOT_FOUND');
      if (p.action === 'approve') event.status = 'approved';
      else if (p.action === 'reject') event.status = 'cancelled';
      else if (p.action === 'complete') {
        event.status = 'completed_pending_verification';
        event.actual_attendance = Number(r.body.actual_attendance) || 0;
      } else fail(400, 'Unknown event action.', 'INVALID_EVENT_ACTION');
      return { event: withNames(event) };
    }],

    /* ------------------------------- admin ------------------------------- */
    ['GET', '/admin/hosts', (r) => {
      admin(r);
      return { hosts: [...db().hosts].reverse() };
    }],
    ['POST', '/admin/hosts/:hostId/status', (r, p) => {
      admin(r);
      const host = db().hosts.find((h) => h.id === p.hostId);
      if (!host) fail(404, 'Host not found.', 'HOST_NOT_FOUND');
      const status = String(r.body.status || '');
      if (!['approved', 'rejected', 'suspended'].includes(status)) fail(400, 'Choose approved, rejected or suspended.', 'INVALID_HOST_STATUS');
      if (status === 'rejected' && !String(r.body.reason || '').trim()) fail(400, 'Write why the application is not approved.', 'VALIDATION_ERROR');
      host.status = status;
      host.rejection_reason = status === 'approved' ? '' : String(r.body.reason || '');
      if (status === 'approved') host.approved_at = nowIso();
      return { host };
    }],
    ['GET', '/admin/hosts/events', (r) => {
      admin(r);
      const status = r.query?.status;
      return { events: db().events.filter((e) => !status || e.status === status).map(withNames).reverse() };
    }],
    ['POST', '/admin/hosts/events/:eventId/verify', (r, p) => {
      admin(r);
      const event = db().events.find((e) => e.id === p.eventId);
      if (!event) fail(404, 'Event not found.', 'EVENT_NOT_FOUND');
      if (event.status !== 'completed_pending_verification') fail(409, 'Event is not waiting for verification.', 'EVENT_STATUS');
      if (r.body.actual_attendance != null) event.actual_attendance = Number(r.body.actual_attendance);
      event.status = 'verified';
      event.verified_at = nowIso();
      const snap = event.compensation_snapshot || {};
      const amount = snap.type === 'fixed' ? snap.amount : ['attendance', 'percent'].includes(snap.type) ? (event.actual_attendance || 0) * snap.amount : 0;
      if (amount > 0) {
        db().earnings.push({ id: nextId('hea'), host_id: event.host_id, business_id: event.vendor_id, source_id: event.id, source_type: 'event_hosting', amount_rwf: amount, status: 'available', created_at: nowIso() });
      }
      return { event: withNames(event) };
    }],
    ['GET', '/admin/host-withdrawals', (r) => {
      admin(r);
      return { withdrawals: db().withdrawals.map((w) => ({ ...w, host_name: hostName(w.host_id) })).reverse() };
    }],
    ['POST', '/admin/host-withdrawals/:withdrawalId/status', (r, p) => {
      admin(r);
      const withdrawal = db().withdrawals.find((w) => w.id === p.withdrawalId && w.status === 'processing');
      if (!withdrawal) fail(409, 'This withdrawal was already processed.', 'WITHDRAWAL_ALREADY_PROCESSED');
      const status = String(r.body.status || '');
      if (!['completed', 'failed'].includes(status)) fail(400, 'Choose completed or failed.', 'INVALID_WITHDRAWAL_STATUS');
      withdrawal.status = status;
      db().earnings.filter((e) => withdrawal.earning_ids.includes(e.id)).forEach((e) => { e.status = status === 'completed' ? 'paid' : 'available'; });
      return { withdrawal: { ...withdrawal, host_name: hostName(withdrawal.host_id) } };
    }],
  ];
}
