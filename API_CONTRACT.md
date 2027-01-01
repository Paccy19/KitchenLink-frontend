# KitchenLink API contract

**What this is:** every request the KitchenLink website makes to its backend.
Any backend that answers these requests the same way can run the website —
our own backend does, and a new one built from this document will too.

- 223 endpoints: 60 for the customer website, 45 for the kitchen
  dashboard, 27 for the delivery worker app, 91 for the admin panel —
  plus 10 for table QR ordering and well over 100 for kitchen operations (departments,
  staff, tables, preparation, service, invoices, stock, reports), listed in
  their own sections below.
- 56 more for the optional kitchen modules (product store, programmes &
  cohorts, report previews, module controls): "Optional kitchen modules" at the end.
- Generated from the website's own code (`src/api/`) and checked against the
  reference backend: every endpoint below exists there with the sign-in shown.
- If this document and the code ever disagree, the code in `src/api/` wins.

## 1. Choosing which backend the website talks to

One setting, in `.env` (copy `.env.example`):

| Setting | Use |
| --- | --- |
| `VITE_API_PROXY` | **Development.** The website calls `/api/v1/...` and Vite forwards it to this address, e.g. `http://localhost:4000` (our backend) or `http://localhost:5000` (yours). |
| `VITE_API_BASE_URL` | **Live builds.** The full API address the built website calls, e.g. `https://api.example.rw/api/v1`. Default `/api/v1` (same site). |
| `VITE_UPLOADS_ORIGIN` | Where uploaded photos are served from (defaults to `VITE_API_PROXY`). |
| `VITE_API_TIMEOUT` | Milliseconds before a request is abandoned (default 8000). |

Restart `npm run dev` (or rebuild) after changing them. Nothing else in the
code needs to change to switch backends.

For live builds the website's Content Security Policy (`vite.config.js`) only
allows connections to the address in `VITE_API_BASE_URL` and the map tiles.

## 2. General rules

**Base path.** Every path below is relative to `/api/v1`
(e.g. `GET /home/feed` is `GET /api/v1/home/feed`).

**Format.** JSON in and out (`Content-Type: application/json`), except the few
uploads marked *multipart form*. Field names are `snake_case`. IDs are
strings. Money is whole Rwandan francs (fields end in `_rwf`). Dates are ISO
8601 strings. Times of day are `"HH:mm"`.

**Signing in.** Each kind of user has its own sign-in and token:

| Who | Sign-in endpoints | Role (`src/api/authSession.js`; older versions' storage key) |
| --- | --- | --- |
| Customer | `POST /auth/send-otp` then `POST /auth/verify-otp` | `ofk_access_token` |
| Kitchen | `POST /vendor/auth/send-otp` then `POST /vendor/auth/verify-otp` | `ofk_vendor_token` |
| Delivery worker | `POST /driver/auth/send-otp` then `POST /driver/auth/verify-otp` | `ofk_driver_token` |
| Admin | `POST /admin/auth/login` (email + password), then `POST /admin/auth/verify-2fa` when two-step sign-in is on | `ofk_admin_token` |

- The successful sign-in response must contain **`token`** (a bearer token) and
  the user (`customer`, `vendor`, `driver` or `admin`).
- `send-otp` may return `dev_otp` (the code) on a development server; the
  website shows it so you can test without SMS.
- Every later request sends `Authorization: Bearer <token>`.
- Answer **401** when the token is missing, expired or signed out: the website
  then signs the user out. Answer **403** when signed in but not allowed.
- Sign-out: `POST /auth/logout`, `/vendor/auth/logout`, `/driver/auth/logout`,
  `/admin/auth/logout` (the website calls them with the token; 401 is fine).

**Trusted devices (website sessions).** The website sends `X-Auth-Mode: cookie`
(and `credentials: 'include'`) on every request that changes something. A
sign-in answered with that header also sets an HttpOnly, SameSite cookie,
scoped to the role's auth path (`kl_session` on `/api/v1/auth`,
`kl_vendor_session` on `/api/v1/vendor/auth`, `kl_driver_session`,
`kl_admin_session`), and the answer's `token` is a short access token
(`expires_in: "15m"`) plus `session: { id, device, client, verified_with,
created_at, last_used_at, expires_at, current }`. The website keeps the token
in memory only (`src/api/authSession.js`) and renews it from the cookie, with
no new code, until the device's trust ends: 30 days after the code
(`TRUSTED_SESSION_DAYS`), 12 hours and 30 idle minutes for admins. Without the
header (the mobile apps) answers are as before: one bearer token for the whole
session, no cookie. Per role, under its auth base (`/auth`, `/vendor/auth`,
`/driver/auth`, `/admin/auth`):

| Method | Path | Sign-in | Notes |
| --- | --- | --- | --- |
| POST | `…/session/refresh` | Cookie + `X-Auth-Mode` | New access token; the cookie is replaced (rotation). `401 SESSION_MISSING`, `SESSION_EXPIRED`, `SESSION_REVOKED` (signed out, revoked, a replayed old cookie, or another kind of device), `INVALID_SESSION`, `SESSION_IDLE` (admins); `403` when the account is blocked. `400` without the header. |
| POST | `…/session/logout` | Cookie + `X-Auth-Mode` | Ends this device's session (works after the access token expired); `{ signed_out: true }`. |
| POST | `…/session/upgrade` | Bearer + `X-Auth-Mode` | Moves a token saved by an older website version to the cookie (same expiry, no code); the old token is signed out. |
| GET | `…/sessions` | Bearer | `{ sessions: [...] }`: this account's signed-in devices (the shape above). A kitchen employee sees only their own. |
| DELETE | `…/sessions/:id` | Bearer | Signs that device out: `{ revoked: true, current }`; `404 SESSION_NOT_FOUND` for another account's device. |
| POST | `…/sessions/revoke-others` | Bearer | Signs out every other device: `{ revoked: <count> }`. |
| POST | `/admin/sessions/revoke` | Super admin | Body `{ account_type: customer\|vendor\|staff\|driver\|admin, account_id }`: signs that account out of every device (audit log `security.sessions_revoked`). |

A verified new phone or email (`/auth/me/phone/verify`, `/auth/me/email/verify`)
signs the customer's other devices out; this one stays.

**Errors.** Any non-2xx status with this body:

```json
{ "error": { "code": "GUESTS_OUT_OF_RANGE", "message": "Shown to the user as is.", "details": { "field": "why" } } }
```

The website shows `error.message` (or a top-level `message`) to the user, so
write it for people. `code` and `details` are optional.

**Lists.** A list may be returned as a bare array or inside an object
(`{ "vendors": [...] }`, `{ "items": [...] }`, …); paged lists also return
`meta: { page, limit, total }` — the website asks for the next page while
`page × limit < total`.

**Live updates.** There are no sockets: the dashboards and order pages simply
repeat their GET requests every few seconds.

## 3. What each response must contain

The website reads responses through a few mapping functions. **Every field it
uses is named there** — a new backend only has to provide those fields:

| Data | Read by (in `src/api/`) |
| --- | --- |
| Kitchens in lists, storefront, dishes, categories, search, cart, orders, specials, offers | `normalize.js` — `normalizeVendor`, `normalizeDish`, `normalizeOrder`, … (raw shapes also described in `types.js`) |
| Kitchen account, menu items, kitchen orders, stats, wallet, specials | `vendorApi.js` — `mapVendorAccount`, `mapMenuItem`, `mapOrder`, `mapStats`, `mapWallet`, `mapSpecial` |
| Delivery worker account, deliveries, stats, earnings, wallet, notifications | `driverApi.js` — `mapDriverAccount`, `mapDelivery`, `mapDriverStats`, `mapDriverEarnings`, `mapDriverWallet`, `mapDriverNotification` |
| Admin pages | `adminApi.js` returns the raw JSON; each admin page reads the fields it shows |

The mapping functions are forgiving (most fields have fallbacks), so start with
the fields a screen actually shows and add the rest as you go.

## 4. Things the backend is trusted to do

The website shows what the backend says; it never decides these itself:

- **Prices and totals** — delivery fees, event prices, deposits, commission: the
  website displays the server's numbers and sends choices, never amounts.
- **What a user may do next** — e.g. a kitchen order's `allowed_next_statuses`.
- **Handover codes** — the 6-digit codes for delivery, pick-up and events are
  created and checked by the backend.
- **Payments** — the website sends the method and phone/card details; the
  backend charges and reports `payment_status`.

## 5. Every endpoint

"Sign-in" is who must be signed in: *Public* (nobody), *Customer*, *Kitchen*,
*Kitchen (approved)* (an admin has approved the kitchen), *Delivery worker*,
*Admin* (also limited by the admin's team role) or *Owner*.

## Customer website (and public pages)

Called from `src/api/endpoints.js` (60 endpoints). The function names are in that file; each one shows the exact body it sends and how it reads the response.

### /auth

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/auth/me` | Customer | `fetchCurrentCustomer` |  |
| PUT | `/auth/me/location` | Customer | `reportCustomerLocation` | Records the signed-in customer's current GPS position on the server. |
| PATCH | `/auth/me/profile` | Customer | `updateCurrentCustomerProfile` |  |
| POST | `/auth/me/delete` | Customer | `deleteMyAccount` | "Delete my account". Body `{ confirm: "DELETE" }` (else `400 VALIDATION_ERROR`). Erases the signed-in customer's personal data like the admin erase (orders and payments kept without personal details) and closes their host profile; returns `{ deleted: true, deleted_at }`. `409 ERASURE_BLOCKED` while an order is in progress, a refund is owed, or host earnings are waiting or being paid out. Businesses and delivery accounts on the same number stay; the number can sign up again as a new customer. Afterwards every token of that customer gets `401`. |
| POST | `/auth/send-otp` | Public | `sendOtp` |  |
| POST | `/auth/verify-otp` | Public | `verifyOtp` |  |
| POST | `/auth/neighbour/register` | Public | `registerNeighbourAccount` | A **My Neighbour account** (no phone needed): `{ name, username (3–20 of a-z 0-9 _ ., unique), password (8–72, letters and a number), services? }` (`services`: a list or "Plumbing, Electrician", up to 5, 2–40 characters each). **201** `{ token, customer, recovery_code }`: `customer.home_app` is `"neighbour"` (the website opens `/neighbour` after sign-in); `recovery_code` (`XXXX-XXXX-XXXX-XXXX`) is shown **once**. Its My Neighbour profile gets the name, the same username when free and the services. **409** `USERNAME_TAKEN`. 10 an hour per network. |
| POST | `/auth/password-login` | Public | `passwordLogin` | `{ identifier (username, @username or phone), password }` → the same session as a code sign-in. **401** `INVALID_CREDENTIALS` (same message whether the account exists or not); 5 wrong tries in a row: **429** `PASSWORD_LOCKED` for 15 minutes. |
| POST | `/auth/password-reset/send-code` | Public | `sendPasswordResetCode` | `{ identifier }` (the account's verified phone or email): a code for a password reset (`dev_otp` in development, like sign-in). **404** `ACCOUNT_NOT_FOUND`. |
| POST | `/auth/password-reset` | Public | `resetPassword` | `{ identifier, code, new_password }`: sets the password, signs out every other device and signs in. Adds `recovery_code` when the account had none. |
| POST | `/auth/recover` | Public | `recoverAccount` | Lost phone: `{ identifier (username or old phone), recovery_code, new_password }` → the **same account** (all its data), every other device signed out, a session and a **new** `recovery_code` (the used one stops working). **401** `INVALID_RECOVERY_CODE`; wrong codes count toward `PASSWORD_LOCKED`. The new phone is then added with `/auth/me/phone/send-code`. |
| PUT | `/auth/me/login` | Customer | `updateMyLogin` | `{ username?, password?, current_password? }`: sets or changes the username and password. Changing an existing password needs `current_password` and signs out the other devices. The first password returns `recovery_code` (shown once). `customer` gains `username`, `has_password`, `has_recovery_code`, `home_app` (never the password or code). |
| POST | `/auth/me/recovery-code` | Customer | `newRecoveryCode` | `{ password }` → `{ recovery_code }`; the old code stops working. |

### Identity and workspaces

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/identity/me` | Customer, vendor or delivery worker | `fetchIdentity` | One phone number, every account. Returns `{ identity: { id, phone, email, status }, host: { id, status, name, rejection_reason } \| null, can_add_business, workspaces: [{ id, type, workspace_id, role, membership_status, current, name, label, service, status, permissions }] }`. `label` is ready to show ("Restaurant", "Grocery · team", "Host", "Delivery worker", "Customer"); `current` marks the account this token is signed in to; `status` is null when approved, otherwise e.g. `pending`. Accounts are linked only from an OTP-verified phone or email, never from a number typed in a profile, and never when they already belong to another identity. Kitchen staff see only their own team workspace. A token whose account was never linked gets `403 IDENTITY_NOT_LINKED` (sign in again with the code). |
| GET | `/identity/workspaces` | Customer, vendor or delivery worker | `fetchWorkspaces` | Lists authorized workspaces for the identity represented by the current role token. Each workspace includes `membership_status` (`active` or `invited`) so clients can distinguish selectable workspaces from pending invitations. |
| POST | `/identity/workspaces/:membershipId/switch` | Customer, vendor or delivery worker | `switchWorkspace` | Verifies active membership and returns `{ token, workspace, vendor \| driver \| customer }` for that existing role (no new OTP). Host workspaces use the linked customer token. Staff cannot switch to the owner's other accounts (`403 WORKSPACE_FORBIDDEN`). Admin sign-in remains password/2FA-only and is never granted through workspace switching. |
| POST | `/identity/businesses` | Customer, vendor or delivery worker (owner) | `addBusiness` | Adds another restaurant or shop on the identity's own verified phone, without a new number. Multipart, same fields and files as `/vendor/auth/register` (`phone` is ignored: the identity's phone is used). The business is pending admin approval like any new one. 201 `{ vendor, identity, host, can_add_business, workspaces }`. Staff get 403; no verified phone gives `400 PHONE_REQUIRED`. Public `/vendor/auth/register` still refuses a phone already in use (409); vendor OTP sign-in with a shared phone opens the oldest business, and the others are one switch away. Rate limit 10/hour. |

### Host and referral ecosystem

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| POST | `/host/apply` | Customer | `applyHost` | Creates a pending host application (`name`, optional `location`, `experience`, `payout_details: { account_name, account_number }`). A rejected host may apply again with new details (pending again). |
| GET | `/host/me` | Customer | `fetchHost` | Returns host application status. |
| GET | `/host/partners` | Customer | `fetchHostPartners` | Lists the host's partnerships, each with `vendor_name`, `vendor_kind` (`Kitchen`, `Grocery shop` or `Shop`) and `host_name`. |
| GET | `/host/businesses` | Customer (approved host) | `searchHostBusinesses` | `q` (2+ letters). Live kitchens, grocery shops and Marketplace shops whose name matches, without the ones the host already partners with or asked: `{ businesses: [{ id, name, kind, type_label, neighborhood, logo_url }] }` (at most 20). Hosts work with shops the same way as kitchens. 30 a minute. |
| POST | `/host/partners/:vendorId/request` | Customer | `requestHostPartner` | Approved hosts request a restaurant partnership. |
| POST | `/host/partners/:partnershipId/accept` | Customer | `acceptHostPartner` | Accepts a restaurant's invitation. |
| POST | `/host/partners/:partnershipId/decline` | Customer | `declineHostPartner` | Declines a restaurant's pending invitation (status `rejected`). |
| POST | `/host/referrals/generate` | Customer | `generateHostReferral` | Body `{ vendor_id, partnership_id }`. Approved hosts with an active partnership get `{ code, id, vendor_id, vendor_name, created_at, expires_at, status, redemption_count }`: a 10-character code valid for exactly 24 hours and for many customers. Rate limit 30/hour. |
| GET | `/host/referrals` | Customer | `fetchHostReferrals` | `{ codes: [{ id, code, code_prefix, vendor_id, vendor_name, status, created_at, expires_at, redemption_count }] }` (latest 100). |
| GET | `/host/events` | Customer | `fetchHostEvents` | Lists host events, each with `vendor_name` and `host_name`. |
| POST | `/host/events` | Customer | `proposeHostEvent` | Creates an event proposal for an active partner (`vendor_id`, `title` of 3+ characters, `scheduled_for`, `expected_attendance`, optional `description`). Event pay is separate from referrals and needs no code. |
| GET | `/host/earnings` | Customer | `fetchHostEarnings` | Lists host earnings (`source_type` `customer_referral`, `event_hosting` or `event_attendance`, with `business_name`) and a summary; `available_rwf` is net of `recovery_due_rwf`. A referral from an online order is `pending` once paid and becomes `available` when the order completes (settlement); a refund reverses it. Table and counter invoices count when paid; events when an admin verifies them. **The business pays its hosts:** an available earning is taken from that business's KitchenLink balance; if the balance is short the rest is taken from its next earnings, and until then the earning shows `waiting_for_business: true` and counts in `summary.awaiting_business_rwf`, not `available_rwf`. |
| POST | `/host/withdrawals` | Customer | `requestHostWithdrawal` | Requests a payout from whole available host earning records that the business has fully paid in, conditionally reserved against concurrent requests. What the host owes for refunded orders they were already paid for (`recovery_due_rwf`) is kept back from it (`recovery_rwf` on the withdrawal) and returned to those businesses when the payout completes. |
| GET | `/host/withdrawals` | Customer | `fetchHostWithdrawals` | Lists the host's withdrawal history. |
| GET | `/vendor/host/partners` | Kitchen | `vendorApi.hostPartnerships` | Lists restaurant partnerships with `host_name`. |
| GET | `/vendor/host/candidates?search=` | Kitchen administrator | `vendorApi.hostCandidates` | Searches approved hosts by name; returns only id, name and location. |
| POST | `/vendor/host/partners/:hostId/invite` | Kitchen administrator | `vendorApi.inviteHost` | Invites an approved host with referral and event compensation terms. |
| POST | `/vendor/host/partners/:partnershipId/accept` | Kitchen administrator | `vendorApi.acceptHostPartnership` | Accepts a host request. |
| POST | `/vendor/host/partners/:partnershipId/decline` | Kitchen administrator | `vendorApi.declineHostPartnership` | Declines a pending host request (status `rejected`). |
| GET | `/vendor/host/earnings` | Kitchen administrator | `vendorApi.hostEarnings` | What hosts earned from this business: `summary { referral_rwf, referral_count, events_rwf, events_count }` (reversed rows excluded), plus `paid_from_balance_rwf` (taken from this business's balance for its hosts) and `owed_rwf` (still to take from its next earnings); and `earnings [{ id, host_id, host_name, source_type, amount_rwf, paid_from_balance_rwf, status, created_at }]`. |
| GET | `/vendor/host/events` | Kitchen |  | Lists restaurant events. |
| POST | `/vendor/host/events/:eventId/:action` | Kitchen administrator | `vendorApi.hostEventAction` | Approve, reject or report an event complete. |
| GET | `/admin/hosts` | Admin |  | Lists host applications. |
| POST | `/admin/hosts/:hostId/status` | Admin | `adminApi.setHostStatus` | Body `{ status: approved \| rejected \| suspended, reason }`; a rejection needs a reason (shown to the applicant). Audited as `host.<status>`. |
| GET | `/admin/hosts/events` | Admin | `adminApi.listHostEvents` | Lists host events for verification. |
| POST | `/admin/hosts/events/:eventId/verify` | Admin |  | Verifies event completion and creates event earnings. |
| GET | `/admin/host-withdrawals` | Admin | `adminApi.listHostWithdrawals` | Lists host withdrawals (with `host_name`) awaiting processing and their history. |
| POST | `/admin/host-withdrawals/:withdrawalId/status` | Admin | `adminApi.setHostWithdrawalStatus` | Completes or fails a host payout; failed payouts release reserved earnings. |

### /banks

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/banks` | Public | `fetchBanks` | banks for withdrawals, each with its account-number length (min/max digits). |

### /cart

One cart, **one basket per service**: `food` (one kitchen) and `grocery` (one grocery shop), checked out separately. A line's basket is its seller's service. Without `?service`, requests use the food basket (older apps keep working). Every cart reply has `service` (the basket shown) and `services: [{ service, item_count, vendor_id, vendor_name }]` for both baskets. A second seller in the same basket is refused: 409 `CART_VENDOR_CONFLICT` with `details.service`.

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| DELETE | `/cart` | Customer | `clearRemoteCart` | Query: `service=food\|grocery` (default food). Empties that basket only. |
| GET | `/cart` | Customer | `fetchCart` | Query: `service=food\|grocery` (default food). |
| POST | `/cart` | Customer | `addCartItem` | A dish goes in the food basket; a product goes in its seller's basket (a grocery shop's products in the grocery basket). The reply is that basket. |
| PUT | `/cart` | Customer | `replaceRemoteCart` |  |
| DELETE | `/cart/:menuItemId` | Customer | `removeCartItem` |  |
| PATCH | `/cart/:menuItemId` | Customer | `updateCartItem` | `{ quantity, substitution? }`. `substitution` (`similar`\|`ask`\|`none`) only changes a product line. |

**Groceries in the cart.** `POST /cart` with a product also takes `substitution: similar|ask|none` (default `similar`; `ask`: the shop offers a replacement and waits for the customer's yes or no): what the shop does if the item runs out (replace it with something similar, never for more; or take it off and refund it). Product lines carry `unit`, `unit_amount`, `quantity_label` (e.g. `1.5 kg`) and `substitution`; on promotion, `price_rwf` is the promotional price, with `on_promotion: true` and `regular_price_rwf`. Quantities stay whole numbers of steps: 3 × 0.5 kg = 1.5 kg; `price_rwf` is the price of one step.

### /grocery

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/marketplace/products` | None | `fetchMarketplaceProducts` | MARKETPLACE. Query `q` (2+ letters, optional), `page`, `limit` (≤ 60, default 24). The published products of every Marketplace shop and of every food kitchen whose store module is on (grocery shops are under Groceries), featured and newest first: `{ products: [<storefront product> + kitchen: { id, name, is_open, service, is_shop }], meta: { page, limit, total } }`. A kitchen's products (`service: 'food'`) go in the food cart like its other store products; a shop's (`service: 'grocery'`, `is_shop: true`) go in the shop basket, like a grocery shop's. |
| GET | `/grocery/products` | None | `searchGroceryProducts` | Query `q` (2+ letters) or `category` (a category name), `limit` (≤ 60, default 30). Products of every open grocery shop, in stock first, then cheapest per unit: `{ products: [{ id, name, brand, image_url, price_rwf, unit, unit_amount, step_label, unit_price_rwf, has_variants, in_stock, shop: { id, name, is_open, service } }] }`. |
| POST | `/orders/:id/review` | Customer | `reviewOrder` | `{ rating 1–5, comment? }`, once, after the order is delivered (409 `ORDER_NOT_FINISHED`, 409 `FEEDBACK_EXISTS`). Food or groceries; the seller's rating follows. `GET /orders/:id` and the order list then have `my_review: { rating, comment }` (null before). |

### /chats

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/chats` | Customer | `list` |  |
| GET | `/chats/:id` | Customer | `get` |  |
| POST | `/chats/:id/messages` | Customer | `send` |  |
| POST | `/chats/:id/read` | Customer | `markRead` |  |
| GET | `/chats/unread-count` | Customer | `unreadCount` |  |
| POST | `/chats/with/:vendorId` | Customer | `openWithVendor` | Only for a kitchen the customer has placed an order with; otherwise **403** (`NO_ORDER_WITH_VENDOR`) with a message to show. |

### /neighbour (My Neighbour: messages between people)

Any signed-in **customer, kitchen or delivery worker** token works (`neighbourApi.js` uses whichever is signed in); the server resolves it to the person's one-number identity. Answers never contain phone numbers, emails or account ids: people are shown as `{ handle, display_name, username, online, available }` and addressed by `handle` (a random public code) or `username`. Direct chats need no approval. Polled, no sockets: an open chat every 4 s (`after=<ISO date>` returns only newer messages), the inbox every 10 s.

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/neighbour/me` | Any role | `me` | `{ profile: { handle, display_name, username, services, discoverable, show_online, restricted_until } }`. |
| PUT | `/neighbour/me` | Any role | `updateMe` | Any of `display_name` (2–40, no phone numbers), `username` (3–20 of `a-z 0-9 _ .`, unique: **409** `USERNAME_TAKEN`; `""` removes it), `services` (the services I offer: up to 5, 2–40 characters each; `[]` removes them), `discoverable`, `show_online` (booleans). |
| GET | `/neighbour/people` | Any role | `searchPeople` | Without `q`: everyone who can be found, most recently active first (`meta.everyone: true`, up to 50 pages of 20), so anyone can pick someone to message. With `q` (2+ letters of a name, or `@username`; 1 letter is a 400): a name search, `page` (at most 5 pages of 20). `provides=1` ("Other services"): only people offering a service or who joined through My Neighbour, and `q` also matches their services (`meta.providers: true`). Each person has `services` (list). Only active people who allow it; never people who blocked you or you blocked. `meta.has_more`, no total. 30 a minute. |
| GET | `/neighbour/unread-count` | Any role | `unreadCount` | `{ unread_count }` of direct chats (not archived). Also marks waiting messages as delivered. |
| GET | `/neighbour/conversations` | Any role | `inbox` | `filter` (`all` \| `unread` \| `archived`), `category` (`direct` \| `group` \| `order` \| `event` \| `taxi` \| `support`), `q`, `page`, `limit`. Items: `{ id, category, title, with, last_message_at, last_message_preview, last_message_mine, unread_count, archived, open_url, workspace, read_only }`. Kitchen, big-event, taxi and support conversations are `read_only` links (`open_url`) to where they are answered. Groups (`category: 'group'`) show from their creation, with `group: { name, description, member_count, i_am_admin }` and `with: null`; their preview starts with the author's name. |
| POST | `/neighbour/conversations` | Any role | `open` | `{ handle }` → the one direct chat with that person (created if needed; at once, no approval). **404** `PERSON_NOT_FOUND`, **403** `NEIGHBOUR_BLOCKED`. |
| GET | `/neighbour/conversations/:id` | Any role | `conversation` | `before` / `after` (ISO dates), `limit` (≤ 100). `{ conversation: { …, typing, blocked_by_me, can_send, cannot_send_reason }, messages: [{ id, kind, mine, system, body, attachment, created_at, status }], has_more_before }`. `status` (own messages): `sent` \| `delivered` \| `read` (in groups: by every other member). Groups also return `conversation.members: [person + admin, me]` and `typing_names`, and each message's `author: { handle, display_name }` (null for mine and system notes). Marks the chat read. |
| POST | `/neighbour/conversations/:id/messages` | Any role | `sendMessage` | JSON `{ body }` (≤ 1000) or multipart `file` (JPG, PNG, WebP or PDF ≤ 10 MB, or a short video MP4, WebM or MOV ≤ 25 MB, `kind: 'video'`; checked by content) + optional `body`. Works the same in groups (no first-contact limit there). **201** `{ message }`. **403** `NEIGHBOUR_BLOCKED` / `NEIGHBOUR_RESTRICTED` / `NEIGHBOUR_WAIT_FOR_REPLY` (5 messages until a new contact replies), **429** `NEIGHBOUR_RATE_LIMITED` / `NEIGHBOUR_DUPLICATE`. |
| POST | `/neighbour/conversations/:id/read` | Any role | `markRead` |  |
| POST | `/neighbour/conversations/:id/typing` | Any role | `typing` | "Typing…" shows to the other person for 6 s. |
| PUT | `/neighbour/conversations/:id/archive` | Any role | `archive` | `{ archived: boolean }`. A new message brings it back. |
| GET | `/neighbour/conversations/:id/messages/:messageId/attachment` | Any role | `attachmentUrl` | The photo, video or PDF, for the chat's people only (private file; photos and videos `inline`). |
| GET | `/neighbour/blocks` | Any role | `blocked` | `{ blocked: [person + blocked_at] }`. |
| POST | `/neighbour/blocks` | Any role | `block` | `{ handle }`. |
| DELETE | `/neighbour/blocks/:handle` | Any role | `unblock` |  |
| POST | `/neighbour/reports` | Any role | `report` | `{ handle, reason (spam \| harassment \| scam \| inappropriate \| other), details?, conversation_id?, message_id? (one of their messages), post_id? (one of their posts), vehicle_id? (one of their rental cars), block? }`. **201**. 10 an hour. |
| POST | `/neighbour/groups` | Any role | `createGroup` | `{ name (2–60), description?, handles: [] }` (people found by handle or username; not people who blocked you or you blocked; people hidden from search only if you already chat). I am its first admin. **201** = the group conversation (like `GET /neighbour/conversations/:id`). Up to 256 people. 60 group changes per 10 minutes. |
| PUT | `/neighbour/groups/:id` | Group admin | `updateGroup` | `{ name?, description? }`. A rename adds a system note. **403** `GROUP_ADMIN_ONLY`. |
| POST | `/neighbour/groups/:id/members` | Group admin | `addGroupMembers` | `{ handles: [] }`; the new people get a notification. |
| DELETE | `/neighbour/groups/:id/members/:handle` | Group admin (anyone for themselves) | `removeGroupMember` | Removing yourself = leaving. |
| PUT | `/neighbour/groups/:id/admins/:handle` | Group admin | `setGroupAdmin` | `{ admin: boolean }`. The last admin can't remove themselves as admin. |
| POST | `/neighbour/groups/:id/leave` | Member | `leaveGroup` | `{ left: true }`. When the last admin leaves, the oldest member becomes admin. |
| GET | `/neighbour/posts` | Any role | `posts` | Posts asking for a service, newest first: `q` (text or service), `mine=1`, `page`, `limit` (≤ 50). `{ posts: [{ id, body, service, media: { kind: image \| video, type, size, url } \| null, author: person, mine, comment_count, edited_at \| null, created_at }], meta: { page, limit, total } }`. Never posts of people who blocked you or you blocked. |
| POST | `/neighbour/posts` | Any role | `createPost` | JSON or multipart: `body` (3–1000), `service?` (≤ 40), optional `media` (a photo ≤ 10 MB or a short video MP4, WebM or MOV ≤ 25 MB, checked by content). **201** `{ post }`. 10 an hour per person; **403** `NEIGHBOUR_RESTRICTED`. Others answer with `POST /neighbour/conversations { handle }`. |
| PUT | `/neighbour/posts/:id` | Author | `updatePost` | `{ body?, service? }`, the same limits as a new post; the photo or video stays. `{ post }` with `edited_at` set when something changed. **404** `POST_NOT_FOUND` for others' posts; **403** `NEIGHBOUR_RESTRICTED`. |
| DELETE | `/neighbour/posts/:id` | Author | `deletePost` | `{ deleted: true }`; **404** `POST_NOT_FOUND` for others' posts. |
| GET | `/neighbour/posts/:id/comments` | Any role | `postComments` | Comments oldest first, 20 a page (`page`, `limit` ≤ 50), each with its replies: `{ comments: [{ id, parent_id: null, body, author: person, mine, by_post_author, can_delete, created_at, reply_count, replies: [comment] }], comment_count, meta: { page, limit, total } }`. Never comments of people who blocked you or you blocked; **404** `POST_NOT_FOUND` for a post you can't see. |
| POST | `/neighbour/posts/:id/comments` | Any role | `addPostComment` | `{ body (1–500), parent_id? }`. Anyone who can see the post comments; `parent_id` replies to a comment, and a reply to a reply joins the same thread (one level). **201** `{ comment }`. The post's author and the person answered get a notification (link `/neighbour?tab=posts&post=:id`). 60 an hour; **403** `NEIGHBOUR_RESTRICTED`; **404** `COMMENT_NOT_FOUND`. To talk privately, `POST /neighbour/conversations { handle }`. |
| DELETE | `/neighbour/posts/:id/comments/:commentId` | Commenter or post author | `deletePostComment` | `{ deleted: true }`; its replies go with it. **404** `COMMENT_NOT_FOUND` for anyone else. |
| GET | `/neighbour/posts/:id/media` | Any role | `attachmentUrl` | The post's photo or video (private file, signed-in people only). |

### /neighbour/services and /neighbour/bookings (Nearby services)

People book a nearby service (barber, salon, laundry, car wash, home cleaning, spa, or any service a provider adds) and pay by mobile money in the app. The server works out free times, fees and refunds. Money is held until the job is done; then the provider gets the price minus the platform fee (`SERVICE_PLATFORM_FEE_PERCENT`, 10%). Customers cancel free until `free_cancel_minutes` (60) before the start; later `late_cancel_fee_percent` (50%) goes to the provider. A provider who cancels refunds everything. Refunds go through the normal refunds queue (`kind: neighbour_booking`). Times are Rwanda time (UTC+2). `listing` = `{ id, category, category_name, category_label, name, description, price_rwf (the lowest price: "from"), price_label ("RWF 3,000", "From RWF 5,000", "RWF 800 per kg", "Quotation"; with a running discount, the price after it), from_price_rwf (after a running discount), regular_price_label (the price before a running discount, or null), discount_active, discount_label ("Holiday price", "20% off", "RWF 500 off", or null), discount? (own only: `{ kind: percent \| amount, value, starts_on, ends_on, label }` \| null), price_equivalents (code → the shown price in each currency KitchenLink turned on: `{ USD: "From ≈ $3.45" }`; `{}` when none; display only), duration_minutes, pricing, option_groups, add_ons, quantities, requirements, image_url, template_key, template_version, team_member_ids, location: { label, lat, lng }, hours: [{ day (0 = Sunday), open "HH:MM", close "HH:MM" }], status (draft \| active \| paused), provider: { handle, display_name }, is_mine, review? (own: { status: pending \| kept \| paused, note }), distance_km, created_at }`.

**Service menus** (backend `NEARBY_SERVICES_MENU.md`). Categories and default services (templates) come from the catalogue that super admins manage. A service is priced one of seven ways, `pricing.model`: `FIXED` (`price_rwf`), `VARIANT` (`price_rwf` base + chosen options), `PER_UNIT` (`price_rwf` per `unit` / `unit_label`, `min_quantity`, `max_quantity`, `minutes_per_unit`), `DURATION` (`durations: [{ id, minutes, price_rwf }]`), `PACKAGE` (`price_rwf`, `includes: [names]`), `STARTING_FROM` (`price_rwf` + extras; the price is an estimate) or `QUOTATION` (`price_from_rwf` guide; the provider prices the request). Any model may add `minimum_charge_rwf`. `option_groups: [{ id, name, kind (single \| multiple), required, min, max, show_if? { group_id, option_ids }, options: [{ id, name, price_rwf, duration_minutes }] }]`, `add_ons: [{ id, name, price_rwf, duration_minutes, max_quantity }]`, `quantities: [{ id, name, unit, price_rwf, minutes_per_unit, included, min, max }]` (counted things, charged beyond `included`), `requirements: [{ id, label, kind (text \| number \| choice \| yes_no), choices, required }]`. Ids are assigned by the server and kept when sent back. A service made before menus reads as `FIXED`. A **selection** = `{ options: { [group_id]: option_id \| [option_id] }, add_ons: { [id]: quantity } \| [id], quantity, quantities: { [id]: n }, duration_id, answers: { [requirement_id]: value } }`. The server prices every selection; totals sent by a client are ignored. `policy` = `{ platform_fee_percent, free_cancel_minutes, late_cancel_fee_percent, pay_within_minutes, booking_days_ahead, min_payout_rwf, payment_methods }`.

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/neighbour/services/categories` | Any role | `serviceCategories` | `{ categories: [{ key (barbershop \| beauty_salon \| laundry \| car_wash \| home_cleaning \| spa_massage, plus any an admin adds), name, icon, description, pricing_models, allow_custom, form_words, suggestions: [template names], templates_count, count }], other_categories: [{ key: 'other', name, count }], other_form_words, settings: { custom_services, quotations, multi_service, teams, discounts, car_rental, car_rental_review, currencies }, car_rental: { enabled, vehicles_count } (the Car rental tile), policy }`. Active categories only. `currencies` = `[{ code, name, symbol, rwf_per_unit, rate_label ("1 USD ≈ RWF 1,450"), updated_at }]`, the currencies prices are also shown in (display only: everything is paid in RWF; the customer's choice stays on their device). `form_words` = `{ service_name, types, type_group, type_name, extra_name, description }`: the examples and names the provider's service form shows for this category ("e.g. Saloon car, SUV", "vehicle types"); `other_form_words` the same for a category of the provider's own. |
| GET | `/neighbour/services/templates` | Any role | `serviceTemplates` | `category?`. `{ templates: [{ id, key, category, name, description, duration_minutes, pricing, option_groups, add_ons, quantities, requirements, price_label, from_price_rwf, version }] }`. |
| POST | `/neighbour/services/from-template` | Any role | `addServiceTemplate` | `{ template_id, …any create field to change }`. A copy of the template on your menu, a **draft** unless `status: active`; location and hours default to your latest service's. Or `{ template_ids: [2–20 ids of one category], … }`: one service whose types are those services (`VARIANT`, one required choice named "Service", each with its own time and lowest price; extras merged by name; named after the category); 400 for one id or two categories. **201** `{ service: listing }`. |
| GET | `/neighbour/services/menu` | Any role | `myServiceMenu` | `{ menu: { handle, published, title, about, buffer_minutes, team: [{ id, name, active, days }] }, services: [listing] (drafts too), settings }`. |
| PUT | `/neighbour/services/menu` | Any role | `updateServiceMenu` | Any of `published` (false hides every service), `title` (≤ 60), `about` (≤ 300), `buffer_minutes` (0–120, steps of 5: kept free after each booking), `team: [{ id?, name, active?, days? }]` (≤ 20; **403** `TEAMS_CLOSED`). Same answer as GET. |
| GET | `/neighbour/services/providers/:handle` | Any role | `providerServiceMenu` | A provider's published menu: `{ provider, menu: { title, about, buffer_minutes }, team: [{ id, name }], sections: [{ key, label, services: [listing] }], settings, policy }`. **404** when unpublished (except your own). |
| GET | `/neighbour/services` | Any role | `services` | `category?`, `category_name?` (with `category=other`), `q?`, `lat?`/`lng?` (nearest first, `distance_km`), `page`. `{ services: [listing], meta: { page, limit: 20, total }, currencies }` (as in the categories `settings`). Active listings only. |
| GET | `/neighbour/services/mine` | Any role | `myServices` | `{ services: [listing] }` (paused ones too). |
| POST | `/neighbour/services` | Any role | `createService` | `{ category, category_name (category 'other', 2–40), name (2–60), price_rwf (100–5,000,000; without `pricing`), duration_minutes (10–600, steps of 5), location: { label (2–120), lat?, lng? }, hours? (default Mon–Sat 08:00–18:00), description? (≤ 300), pricing?, option_groups?, add_ons?, quantities?, requirements?, team_member_ids?, image_base64?, status?, discount? ({ kind: percent (1–90) \| amount (100–5,000,000), value, starts_on? / ends_on? YYYY-MM-DD, label? (≤ 40) }; null ends it; not for `QUOTATION`) }`. **201** `{ service: listing }`. Up to 30 per person. A service of your own (not from a template) waits for a super admin's review but is live meanwhile. **403** `CUSTOM_SERVICES_CLOSED` (switched off, or the category takes templates only), `QUOTATIONS_CLOSED`, `DISCOUNTS_CLOSED` (a new discount while the switch is off; removing one is always allowed). |
| GET | `/neighbour/services/:id` | Any role | `service` | `{ service: listing, team: [{ id, name }] (who does it), buffer_minutes, settings: { multi_service, teams, quotations, discounts, currencies }, policy }`; **404** when removed, paused, a draft or the menu is off (except your own). |
| PUT | `/neighbour/services/:id` | Provider | `updateService` | Any create field, plus `status: draft \| active \| paused`; `image_url: ''` removes the photo. With `pricing`, `price_rwf` is worked out (an older client sending `price_rwf` changes a `FIXED` price only). Bookings keep their price. **403** `SERVICE_PAUSED_BY_ADMIN` to switch on a service KitchenLink paused. |
| PUT | `/neighbour/services/:id/image` | Provider | `setServiceImage` | Multipart `image` (or JSON `image_base64`; `image_url: ''` removes it). `{ service }`. |
| POST | `/neighbour/services/:id/price` | Any role | `priceService` | `{ selection, more_services?: [{ service_id, selection }] }` (up to 4 more of the same provider's services). Nothing is saved. `{ items: [{ listing_id, name, pricing_model, lines: [{ kind (base \| option \| add_on \| quantity \| duration \| minimum \| discount: a negative amount), id, group_id?, name, quantity, unit_price_rwf, amount_rwf, minutes }], answers, subtotal_rwf (before the discount), discount_rwf, total_rwf, duration_minutes, price_status }], subtotal_rwf, discount_rwf, total_rwf (what is paid), currency (RWF), total_equivalents (code → "≈ $5.00"), duration_minutes, buffer_minutes, price_status (confirmed \| estimated \| quote), missing: [{ field, message, item }], ready }`. Call it on every change for the live total (its own limit: 120 a minute per person, `429 NEIGHBOUR_PRICE_LIMITED`). |
| DELETE | `/neighbour/services/:id` | Provider | `deleteService` | `{ removed: true }`. Existing bookings stay. |
| GET | `/neighbour/services/:id/slots` | Any role | `serviceSlots` | `date` (YYYY-MM-DD, Rwanda; today to `booking_days_ahead`), `duration_minutes?` (the preview's, for several services or extras), `team_member_id?`. `{ date, slots: [{ starts_at (ISO), time "HH:MM", team_member_ids }], first_date, last_date, duration_minutes }`. From 30 minutes ahead, every 30 minutes, never overlapping the provider's (or that team member's) other bookings and the break after them. |
| POST | `/neighbour/services/:id/bookings` | Customer account | `bookService` | `{ starts_at (one of the slots), phone, note? (≤ 300), selection?, more_services?, team_member_id? }` (no team member: the first one free). The server prices it again; **400** for a missing required choice; **409** `QUOTE_REQUIRED` for a quotation service. **201** `{ booking, payment: { payment_status: paid \| pending \| failed } }`. Paid in time (`pay_within_minutes`, 15) or the slot is freed. **409** `SLOT_TAKEN`, `TOO_MANY_UNPAID`; **403** `CUSTOMER_ACCOUNT_REQUIRED` (kitchen or delivery sign-in without a customer account); **400** for your own service. |
| GET | `/neighbour/bookings` | Any role | `bookings` | `as` (customer \| provider), `when` (upcoming, quotations included \| past), `kind?` (service \| rental), `page`. Car rentals are bookings too: `kind: 'rental'`, `vehicle_id`, `rental` (vehicle copy, period, options, price lines, deposit, agreement, driver details, pickup and return records, extra charges, `charges_status`: none \| pending \| accepted \| disputed \| resolved, `deposit_refund_rwf`), statuses `requested`, `active`, `returned` too, and `can_accept`, `can_handover`, `can_return`, `can_answer_charges`, `handover_blocked` (`can_complete` is false: a rental finishes at its return). `{ bookings: [booking], meta, policy }`. `booking` = `{ id, reference, listing_id, role (customer \| provider), status (quote_requested \| quoted \| pending_payment \| confirmed \| completed \| cancelled \| expired), payment_status, service: { name (several services joined with " + "), category_label, location_label, lat, lng }, price_rwf (the total), items (the snapshot: like the preview's items; [] before service menus), subtotal_rwf, discount_rwf, currency (always RWF), price_equivalents (the total in other currencies at today's rate), price_status, team_member: { id, name } \| null, duration_minutes, starts_at, ends_at, note, provider, customer, paid_rwf, refunded_rwf, fee_rwf, expires_at, cancelled_by, cancel_reason, created_at, quote: { requested_at, price_rwf, duration_minutes, message, valid_until, sent_at, accepted_at } \| null, adjustments: [{ id, from_rwf, to_rwf, reason, status (pending \| awaiting_payment \| accepted \| declined \| closed), created_at, answered_at }], pending_adjustment }`; the customer also gets `confirmation_code` (4 digits, when confirmed), `can_pay`, `can_cancel`, `cancellation_fee_rwf`, `can_complete`, `can_accept_quote`, `can_answer_adjustment`; the provider `provider_earning_rwf`, `platform_fee_rwf`, `can_cancel`, `can_complete`, `needs_code`, `can_quote`, `can_adjust`. |
| GET | `/neighbour/bookings/:id` | Customer or provider | `booking` | `{ booking, policy }`; **404** for anyone else. |
| POST | `/neighbour/bookings/:id/pay` | Customer | `payBooking` | `{ phone? }`: try again while unpaid. `{ booking, payment }`; **409** `PAYMENT_PENDING`. |
| POST | `/neighbour/bookings/:id/payment/check` | Customer | `checkBookingPayment` | Asks mobile money for the answer. `{ booking }`. Paypack's webhook settles it too. |
| POST | `/neighbour/bookings/:id/cancel` | Customer or provider | `cancelBooking` | `{ reason? }`. `{ booking, fee_rwf, refund_rwf }`. **409** `INVALID_TRANSITION`. |
| POST | `/neighbour/bookings/:id/complete` | Customer or provider | `completeBooking` | The provider sends `{ code }` (the customer's 4 digits), at any time once the booking is paid and confirmed (the job may be done before the booked time); the customer sends nothing. A booking's `complete_blocked` (provider) says why it can't be finished yet (not paid, a price change waiting), or null. Pays the provider. `{ booking }`. |
| POST | `/neighbour/services/:id/quote-requests` | Customer account | `requestQuote` | A `QUOTATION` service: `{ starts_at (one of the slots), selection: { answers }, note? }`. The required questions must be answered (**400**). Nothing is paid and no time is held. **201** `{ booking }` with `status: quote_requested`, `price_status: quote`, `price_rwf: 0`, `quote.requested_at`. **400** for a priced service or your own; **403** `QUOTATIONS_CLOSED`; **409** `TOO_MANY_QUOTES` (5 open), `SLOT_TAKEN`. |
| POST | `/neighbour/bookings/:id/quote` | The provider | `sendQuote` | `{ price_rwf (100–5,000,000), duration_minutes (15–720, steps of 5), message? (≤ 300), valid_days? (1–14, default 3) }`. Again while not accepted replaces the price. `{ booking }` with `status: quoted`, `quote: { price_rwf, duration_minutes, message, valid_until, sent_at }`. |
| POST | `/neighbour/bookings/:id/accept-quote` | The customer | `acceptQuote` | `{ phone }`. The time is checked for the quoted length and held, then paid like a booking (`pending_payment` → `confirmed`); `price_status: quoted`, one `quote` line in `items[0].lines`. `{ booking, payment }`. **409** `QUOTE_EXPIRED` (the booking becomes `expired`), `SLOT_TAKEN`, `INVALID_TRANSITION`. |
| POST | `/neighbour/bookings/:id/adjustments` | The provider | `proposeAdjustment` | A different total for a paid, confirmed booking not yet finished: `{ price_rwf, reason }` (reason required, a different price). Nothing changes until the customer answers; `complete` answers **409** `ADJUSTMENT_PENDING` meanwhile. **201** `{ booking }` with `pending_adjustment: { id, from_rwf, to_rwf, reason, status }`. **409** `ADJUSTMENT_PENDING` (one at a time). |
| POST | `/neighbour/bookings/:id/adjustments/:adjustmentId/answer` | The customer | `answerAdjustment` | `{ decision: accept \| decline, phone? }`. Accepting a higher price pays the difference by mobile money (`{ booking, payment: { payment_status: paid \| pending } }`; while pending the change is `awaiting_payment`); a lower price refunds the difference (`{ booking, refund_rwf }`, `refunded_rwf` rises, the booking stays `paid`); declining keeps the booking as it was. |
| GET | `/neighbour/rentals/vehicles` | Any role | `rentalVehicles` | Car rental (backend `CAR_RENTAL.md`). Browse: `category` (sedan \| suv \| hatchback \| pickup \| van \| minibus \| luxury \| coupe \| convertible \| other), `transmission`, `fuel`, `seats_min`, `price_max` (per day), `driver` (self \| chauffeur), `delivery=true`, `q`, `provider` (handle), `pickup_at` + `return_at` (free then), `lat` + `lng` (nearest first), `sort=price`, `page`. `{ vehicles: [vehicle], meta, filters }`. `vehicle` = `{ id, title, brand, model, year, category, category_label, transmission, fuel, seats, description, images: [{ id, url }], image_url, location, tariff: { hourly_rwf, daily_rwf, weekly_rwf, monthly_rwf, custom: [{ id, label, hours, price_rwf }], min_hours, discounts: [{ min_days, percent }] }, from_label, daily_price_rwf, options: { self_drive, chauffeur, chauffeur_rwf_per_day, pickup, delivery, delivery_rwf, airport, airport_rwf, mileage_km_per_day, extra_km_rwf, insurance: [{ id, name, description, rwf_per_day, required }], extras: [{ id, name, price_rwf, per: rental \| day }] }, deposit_rwf, deposit_label, buffer_minutes, instant_booking, status (available \| reserved \| rented \| maintenance \| inactive), provider, distance_km }`; the owner also gets `registration`, `own_status`, `published`, `review: { status: active \| pending \| paused, note, at }`, `blocked`, `upcoming_rentals`, `requests`. **403** `CAR_RENTAL_OFF` while KitchenLink has it off. |
| GET | `/neighbour/rentals/vehicles/:id` | Any role | `rentalVehicle` | `{ vehicle, agreement: { terms, fuel_policy, late_return, requirements: { min_age, licence_years_min, licence_required, id_required, other }, updated_at }, busy: [{ from, to, reason: booked \| maintenance \| unavailable }], policy }`. |
| POST | `/neighbour/rentals/vehicles/:id/price` | Any role | `priceRental` | `{ pickup_at, return_at, driver?, handover? (pickup \| delivery \| airport), insurance_id?, extras?: [id] }`. Nothing is held. `{ price: { hours, days, lines: [{ kind: rental \| discount \| extra, label, amount_rwf }], rental_rwf, extras_rwf, discount_rwf, charges_rwf, deposit_rwf, total_rwf, insurance, included_km, extra_km_rwf, errors } \| null, available, unavailable_reason }`. The rental charge is the cheapest mix of the owner's periods. |
| POST | `/neighbour/rentals/vehicles/:id/bookings` | Any role (customer account) | `bookRental` | `{ pickup_at, return_at, driver, handover, handover_address? (delivery or airport), insurance_id?, extras?, accept_agreement: true, driver_details: { name, licence_number, licence_years?, age?, id_number? } (self-drive, as the agreement asks), phone, note? }`. **201** `{ booking, payment }`: instant booking is paid at once (`confirmed`); otherwise `requested` until the owner accepts. `price_rwf` = charges + refundable deposit. **409** `VEHICLE_TAKEN` \| `VEHICLE_UNAVAILABLE` \| `TOO_MANY_UNPAID`. |
| POST | `/neighbour/rentals/bookings/:id/charges` | The customer | `answerRentalCharges` | `{ decision: accept \| dispute, note (to dispute) }`: the extra charges at the return. Accept: finished and settled. Dispute: KitchenLink decides. |
| GET | `/neighbour/rentals/mine` | Any role | `myFleet` | `{ vehicles: [vehicle + owner fields], agreement, settings: { car_rental, review }, limits, choices }`. |
| POST | `/neighbour/rentals/vehicles` | Any role | `createVehicle` | `{ brand, model, year, registration, category, transmission, fuel, seats, description?, location?, tariff (one price at least), options, deposit_rwf?, buffer_minutes? (default 120), instant_booking?, status? (available \| maintenance \| inactive), published?, image_base64? }`. **201** `{ vehicle }`; `review.status` `pending` while KitchenLink checks new cars. |
| PUT | `/neighbour/rentals/vehicles/:id` | The owner | `updateVehicle` | Any create field; missing parts keep their value. `{ vehicle }`. |
| DELETE | `/neighbour/rentals/vehicles/:id` | The owner | `deleteVehicle` | **409** `VEHICLE_HAS_RENTALS` while it has open rentals. |
| POST | `/neighbour/rentals/vehicles/:id/images` | The owner | `addVehicleImage` | `image` file or `{ image_base64 }`, up to 8. **201** `{ vehicle }`. |
| DELETE | `/neighbour/rentals/vehicles/:id/images/:imageId` | The owner | `deleteVehicleImage` | `{ vehicle }`. |
| POST | `/neighbour/rentals/vehicles/:id/blocks` | The owner | `addVehicleBlock` | `{ from, to, reason: maintenance \| unavailable, note? }`. **409** `VEHICLE_TAKEN` over a rental. **201** `{ vehicle }`. |
| DELETE | `/neighbour/rentals/vehicles/:id/blocks/:blockId` | The owner | `deleteVehicleBlock` | `{ vehicle }`. |
| PUT | `/neighbour/rentals/agreement` | Any role | `updateRentalAgreement` | `{ terms, fuel_policy, late_return, requirements: { min_age, licence_years_min, licence_required, id_required, other } }`: one agreement for all the owner's cars, accepted with each booking. `{ agreement }`. |
| POST | `/neighbour/rentals/bookings/:id/accept` | The owner | `acceptRental` | A `requested` rental becomes `pending_payment`; the customer pays with `/neighbour/bookings/:id/pay`. Declining is `/neighbour/bookings/:id/cancel`. |
| POST | `/neighbour/rentals/bookings/:id/photos` | The owner | `addRentalPhoto` | `?stage=pickup \| return`, `image` file or `{ image_base64 }`, up to 10 a stage. **201** `{ booking }`. |
| POST | `/neighbour/rentals/bookings/:id/handover` | The owner | `handoverRental` | `{ code (the customer's 4 digits), mileage_km, fuel_level (empty \| quarter \| half \| three_quarters \| full), condition?, damage? }`: `confirmed` → `active`. |
| POST | `/neighbour/rentals/bookings/:id/return` | The owner | `returnRental` | `{ mileage_km (not below pickup), fuel_level, condition?, damage?, charges?: [{ label, amount_rwf, note? }] }`: `active` → `returned`. Extra kilometres are charged by themselves; all charges together at most the deposit. No charges: finished at once (`completed`; the deposit back, the owner paid). |
| GET | `/neighbour/services/earnings` | Any role | `serviceEarnings` | `{ balance_rwf, total_earned_rwf, min_payout_rwf, platform_fee_percent, bookings: [{ booking_id, reference, service_name, status, price_rwf, fee_rwf, provider_earning_rwf, platform_fee_rwf, settled_at }], payouts: [{ id, amount_rwf, status, phone, reference, failure_reason, created_at, processed_at }] }`. |
| POST | `/neighbour/services/payouts` | Any role | `requestServicePayout` | `{ amount_rwf (≥ min_payout_rwf), phone }`. **201** `{ id, amount_rwf, status: processing, phone }`; **409** `INSUFFICIENT_BALANCE`. |

### /geo

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/geo/places/autocomplete` | Public | `fetchPlaceSuggestions` | Query: `q&lat&lng`. place suggestions (areas, streets, landmarks) while a vendor types their kitchen's location. |
| GET | `/geo/places/details` | Public | `fetchPlaceDetails` | Query: `id`. a picked place: position, the box to frame ([west, south, east, north]) and, for areas, the zone outline (GeoJSON). |
| GET | `/geo/places/reverse` | Public | `fetchPlaceAt` | Query: `lat&lng`. the area and street at a point ({ area, street }). |
| GET | `/geo/route` | Public | `fetchRoute` | the road route, distance, time and steps between two points ({lat, lng}). |

### /home

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/home/services` | Public | `fetchHomeServices` | Food, Groceries, Taxi and Marketplace, in order: `{ services: [{ code, label, seller_label, description, available, status: 'open'\|'coming_soon', seller_count? }] }`. Taxi is `coming_soon` until the server sets `TAXI_ENABLED=true`. |
| GET | `/home/hero-adverts` | Public | `fetchHeroAdverts` | Query: `service=food\|grocery\|taxi\|marketplace` (another value is a 400). The adverts turning in that service's hero: `{ service, interval_seconds: 5, is_default, adverts: [{ id, service, title, text, image_url, link, is_default }] }`. Up to 6 running adverts (active, between `starts_at` and `ends_at`), by `sort_order`; with none, KitchenLink's default slides (`is_default: true`, pictures under `/images/home/` on the website's origin). `link` is a page of the site (`/groceries`) or an `https://` address, or empty. Up to 12 running adverts, customers' paid ones among them. `advertise: { price_per_week_rwf, max_weeks, interval_seconds, services }` is the price of advertising (the "Advertise here" link). |
| GET | `/hero-adverts/terms` | Public | `advertsApi.terms` | `{ price_per_week_rwf (3000 by default), max_weeks (12), interval_seconds, services }`. |
| GET | `/hero-adverts/mine` | Customer | `advertsApi.mine` | The terms plus `adverts: [{ id, service, title, text, image_url, link, weeks, price_rwf, status: pending_review\|awaiting_payment\|payment_pending\|running\|paused\|ended\|rejected, review_status, reject_reason, payment_status, paid_rwf, paid_at, starts_at, ends_at, can_pay, can_withdraw }]`. |
| POST | `/hero-adverts` | Customer | `advertsApi.submit` | JSON or multipart (`image`): `{ service, title (≤60), text? (≤160), link?, weeks (1–max_weeks), image_base64 (a \`data:\` image; links to other sites are refused) }` → 201 `{ advert }` waiting for review (`pending_review`). The server sets `price_rwf` = weeks × the weekly price. At most 5 open requests per customer (409 `TOO_MANY_ADVERT_REQUESTS`). |
| DELETE | `/hero-adverts/:id` | Customer | `advertsApi.withdraw` | Only while `can_withdraw` (waiting for review, or approved and not paid) → `{ ok: true }`; else 409 `ADVERT_NOT_WITHDRAWABLE`. |
| POST | `/hero-adverts/:id/pay` | Customer | `advertsApi.pay` | `{ phone }` → `{ payment_status: paid\|pending, advert }`. Only once approved (409 `ADVERT_NOT_PAYABLE`; 409 `PAYMENT_PENDING` while a prompt waits). Mobile money through Paypack (simulated without keys). Paid: the advert starts now and ends after the weeks paid; the money is KitchenLink's (ledger `advert_payment`, in the owner's balance). |
| POST | `/hero-adverts/:id/payment/check` | Customer | `advertsApi.checkPayment` | Asks Paypack about a payment still on the phone → `{ payment_status, advert }`. |
| GET | `/home/categories` | Public | `fetchCategories` | Active categories with an available menu item from a live kitchen. |
| GET | `/home/dishes` | Public | `fetchDishes` | Query: `page&limit&category&sort`. Returns available dishes from active kitchens (including closed kitchens), plus `{ page, limit, total, has_more, sort, category_id }`; sorts: `recommended`, `price_asc`, `price_desc`, `rating`, `delivery_time`. |
| GET | `/home/feed` | Public | `fetchHomeFeed` | Query: `lat={lat}&lng={lng}`. Combined home screen payload: categories + featured/nearby kitchens + popular dishes for the given coordinates. `popular_dishes` come highest `popularity_score` first (worked out by the server from delivered orders, repeat buyers and favourites; kitchens can't set it). Each has `estimated_prep_time` and the system's badges: `is_best_seller` (the one dish with the most delivered orders site-wide), `is_kitchen_best_seller` (its kitchen's), `is_popular` (top `POPULARITY_TOP_N` that also has at least 5 delivered orders from 3 customers in 30 days) and `is_new`. One place (the 4th) goes to a dish added in the last 14 days, available, with a photo, from a live kitchen; if it's already in the list it stays where it is, marked `is_new`. Show a badge only from these flags. |
| GET | `/home/search` | Public | `searchHome` | Query: `q={query}&lat={lat}&lng={lng}`. |
| GET | `/search` | Public (a customer token adds Nearby services) | `searchSite` | Query: `q&service&lat&lng`. The whole site's search (the header) or one service's: `service` is `food`, `grocery`, `marketplace`, `taxi` or `services` (omitted: all; another value is a 400). It asks each service's own search (`/home/search` for food sellers, `/grocery/products`, `/marketplace/products`, `/taxi/rides`, `/neighbour/services` and `/neighbour/rentals/vehicles`), so a service only finds its own things. Returns `{ query, service, groups: [{ key, label, total, items: [{ kind: kitchen\|dish\|shop\|product\|ride\|service\|car, id, title, subtitle, image_url, price_rwf, price_label, link }] }] }`, at most 5 items a group for all, 20 for one service; `link` is the website page that opens the item. Under 2 letters: no groups. A closed service (Taxi not open, car rental off) is left out; Nearby services and cars only for a signed-in customer (any other token searches as a guest). |
| GET | `/home/vendors` | Public | `fetchAllVendors` | Query: `service&lat&lng&category_id&sort&page&limit`. `service=grocery` lists grocery shops (not Marketplace shops); `service=shop` lists Marketplace shops; otherwise (default `food`) kitchens only. Every seller list (`/home/vendors*`, `/home/feed`, `/home/search`, `/vendors`) is scoped this way, and each seller carries `service` and `listing` (`food`, `groceries` or `marketplace`). A `vendor_type` of another service is a 400. Every kitchen in the system, near or far; with lat/lng the nearby ones (`is_nearby`) come first. `category=restaurant|coffee|bakery|juice_bar|bar|desserts` (a business-type code like `cafe` means its category; another value is a 400): kitchens whose main type maps to it OR with an ACTIVE department of that kind, filtered and counted in the database; main-type matches come first. Every kitchen carries `offerings` (its main type's category, then its active departments' kinds, no duplicates) and `matched_by_department` (true when in `category` only through a department; false without `category`); `meta.category`. The mapping is the backend's `config/browseCategories.js`. |
| GET | `/home/vendors/map` | Public | `fetchMapVendors` | Query: `lat&lng&category_id`. every kitchen whose store is open, at any distance, for exploring on the map. With lat/lng each has `distance_km` and they come nearest first. |
| GET | `/home/vendors/nearby` | Public | `fetchNearbyVendors` | Query: `lat&lng&radius&category_id&sort&page&limit`. lat:number\|string, lng:number\|string, radius?:number, category_id?:string, sort?:'distance'\|'rating', page?:number, limit?:number }} params |

### /notifications

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/notifications` | Customer | `fetchNotifications` |  |
| POST | `/notifications/:notificationId/read` | Customer | `markNotificationRead` |  |
| POST | `/notifications/read-all` | Customer | `markAllNotificationsRead` |  |

### /orders

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/orders` | Customer | `fetchOrders` | Each order's `vendor` includes `phone`, so the customer can call a kitchen they ordered from. Every order has `service` (`food` or `grocery`); optional query `service` lists one service's orders. |
| GET | `/orders/:orderId` | Customer | `fetchOrder` | Same order shape (with `vendor.phone`). |
| POST | `/orders/:orderId/cancel` | Customer | `cancelRemoteOrder` |  |
| POST | `/orders/:orderId/changes` | Customer | `changeOrderItem` | `{ item_id, quantity }`: fewer of a dish, or `0` to take it off (more is a new order: `409 ORDER_ADD_SEPARATELY`). Not started by its department: changes now (a paid app order is refunded the difference, `Refund.kind` `order_change`; a bill paid at the restaurant goes down). Being made: a request the department answers (`change_requests`). Made: `409 ITEM_ALREADY_MADE`. Also `409 LAST_ITEM` (paid app order: cancel instead), `CHANGE_PENDING`, `ORDER_ALREADY_PAID`, `PAYMENT_PENDING`. Returns the order detail plus `change_result: { result: changed\|asked\|cancelled, refund_rwf }`. Order items carry `id` (the order line) and `change: { mode: now\|ask\|null, reason }`; orders carry `changes: [{ id, item_id, item_name, summary, quantity_from, quantity_to, status: pending\|approved\|declined, status_label, answer_note, refund_rwf, created_at, answered_at }]`. |
| POST | `/orders/:orderId/issues/:issueId/respond` | Customer | `respondToOrderIssue` | `{ choice: remove|cancel }` (what the issue offers). `remove`: the dish comes off, the held total and the kitchen's payout go down, and its price is refunded (`Refund.kind` `item_unavailable`). `cancel`: the usual full refund. Orders (customer detail and list, and a table guest's order) carry `issues`: what the kitchen told the customer, `[{ id, kind: delayed|unavailable, message, note, items, minutes, status: info|open|answered, choice, choice_label, refund_rwf, choices: [{ id, label }] }]`. Delays drop off once that dish is ready. |
| GET | `/orders/:orderId/live` | Customer | `fetchOrderLive` | the delivery worker's live position, the road route to where they are heading (kitchen, then you) and the ETA. |
| POST | `/orders/:orderId/pay` | Customer | `payRemoteOrder` |  |
| POST | `/orders/:orderId/pay-balance` | Customer | `payEventBalance` | Big events: pay the second half (due a day before the event). |
| POST | `/orders/:orderId/payment/check` | Customer | `checkOrderPayment` | Mobile money via Paypack: `payment_status` stays `pending` until the customer approves the prompt. Poll this; it asks Paypack when its webhook is late. |
| POST | `/payments/paypack/webhook` | Paypack (signed) | — | Paypack's report on a payment. Only a valid `X-Paypack-Signature` is trusted; repeats change nothing. |
| PUT | `/orders/:orderId/refund-destination` | Customer | `changeRefundDestination` |  |
| POST | `/orders/:orderId/switch-to-delivery` | Customer | `switchOrderToDelivery` |  |
| POST | `/orders/:orderId/switch-to-delivery/quote` | Customer | `quoteSwitchToDelivery` | A pickup order the customer now wants delivered: price it, then pay the fee and switch. |
| GET | `/orders/:orderId/track` | Customer | `fetchOrderTracking` |  |
| POST | `/orders/checkout` | Customer | `createOrder` | Body `service` (`food`, the default, or `grocery`) picks the basket to check out; only that basket is emptied. Optional `referral_code` must be generated for the same active restaurant partnership and is attached before payment. The order's `service` is its seller's. |
| POST | `/orders/event-checkout` | Customer | `createEventOrder` |  |
| POST | `/orders/event-quote` | Public | `fetchEventQuote` | Big events: a kitchen's offer and price (guests, delivery or pick-up, venue), then the order. |
| GET | `/orders/payment-methods` | Public | `fetchPaymentMethods` |  |
| GET | `/orders/refunds` | Customer | `fetchRefunds` |  |

### /support

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/support` | Customer | `list` |  |
| POST | `/support` | Customer | `create` |  |
| GET | `/support/:ticketId` | Customer | `get` |  |
| POST | `/support/:ticketId/messages` | Customer | `reply` |  |
| GET | `/support/unread-count` | Customer | `unreadCount` |  |

### /vendors

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/vendors/:vendorId` | Public | `fetchVendorStorefront` | Available menu items include their selectable options. Also `offerings` (see `/home/vendors`). |
| GET | `/vendors/:vendorId/delivery-quote` | Public | `fetchDeliveryQuote` | Query: `lat&lng`. Delivery fee priced by road distance from the kitchen to the drop-off. |
| GET | `/vendors/offers` | Public | `fetchVendorOffers` | Query: `lat&lng`. upcoming "Offer Days" from every kitchen, soonest first. |
| GET | `/vendors/specials` | Public | `fetchVendorSpecials` | Query: `lat&lng`. Active "Tomorrow's Special" announcements across nearby kitchens. |
| GET | `/vendors/categories` | Public | `fetchVendorCategories` | The browse categories with kitchens: `{ categories: [{ code, label, vendor_count }] }` (by main type or an active department, each kitchen once; categories with no kitchen left out). Codes: restaurant, coffee (cafe), bakery, juice_bar (juice_drinks), bar and desserts (departments only). |
| GET | `/vendors/types` | Public | `fetchVendorTypes` | Query: `service=food\|grocery\|all` (default food). The business types a seller can register as, each with `service`, plus `services`. Food types: home_cook, restaurant, cafe, bakery, caterer, food_truck, chef, meal_prep, juice_drinks, other. Grocery types: supermarket, grocery_shop, fresh_produce, butchery, dairy_shop, other_grocery. |

### /taxi (ride sharing, kept simple)

Drivers post rides they are already making (from, to, when, free seats); every upcoming ride with a free seat is listed on the taxi home screen (`/taxi/rides`); a passenger picks one and books instantly, paying in the app like an order. There is no driver approval, no search form and no ride requests. One customer account, both modes. Every route except `/taxi/status` answers 403 `TAXI_NOT_OPEN` until the server sets `TAXI_ENABLED=true`. Passengers see the driver's first name, photo, rating and car, and during the trip (`confirmed`, `driver_arriving`, `picked_up`) the driver's phone (`driver_phone`) to call them; drivers see passengers' first names; phone numbers typed in messages are hidden. Every booking and journey has `service`: `ride` (seats on a driver's posted trip), `taxi` or `move` (a hire: see `/taxi/hire`). Places are `{ latitude, longitude, address|label }` in Rwanda.

**The fare is the server's**: the road distance the passenger rides on the driver's route (the whole way by default, or from a `pickup` to a `dropoff` within `TAXI_PICKUP_RADIUS_M` of the route, in its direction), priced per seat with the delivery fee settings (`deliveryPricingService`: the admin's per-meter prices, else the formula). A journey shows `price_per_seat_rwf` (the whole way); a booking keeps `price_per_seat_rwf`, `total_rwf` (× seats) and `distance_m`, fixed when booked. Drivers never set a price.

Booking statuses: `pending_payment` (seats held; the mobile money prompt went out) → `confirmed` (paid: booked) → `driver_arriving` → `picked_up` (the passenger's 4-digit `pickup_code`, shown only to them) → `completed`. Also `no_show` (driver, once the trip started), `cancelled` (seats come back; unpaid bookings end by themselves after 15 minutes, or when the trip starts) and `disputed` (either side, within `TAXI_DISPUTE_WINDOW_HOURS`; an admin resolves it). `requested`, `accepted`, `declined` and `expired` appear only on bookings made before booking was instant. Each booking has `allowed_actions` for the viewer (`role`), `can_message`, `cancellation_fee_rwf` (what cancelling now costs the passenger) and, during the trip, `driver_location` (passenger).

Journeys: `draft` → `published` → `in_progress` (start, from an hour before departure; unpaid seats are released) → `completed` (every booked passenger must be picked up or marked no-show first: 409 `PASSENGERS_WAITING`).

Money (one set of books with orders: Payment, Refund, Withdrawal, Transaction; the platform ledger counts taxi money): paid in the app only, by mobile money (Paypack, or simulated in development), like food orders, and held; at drop-off the driver's balance gets the fare minus `TAXI_PLATFORM_FEE_PERCENT`. Passenger cancels later than `TAXI_FREE_CANCEL_MINUTES` before departure: `TAXI_LATE_CANCEL_FEE_PERCENT` goes to the driver; no-show: `TAXI_NO_SHOW_FEE_PERCENT`; the rest (and everything when the driver cancels) is refunded through the normal refunds queue (`kind: 'taxi_booking'`, `taxi_booking_id`).

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/taxi/status` | Public | `taxiApi.status` | `{ open, seats_max, payment_methods: ['mobile_money'], unpaid_minutes, taxi: { rate_per_km_rwf }, move: (as `/taxi/move/vehicles`) }`. |
| GET | `/taxi/driver` | Customer | `taxiApi.driver` | `{ driver: {…status: pending\|approved\|rejected\|suspended, service: ride\|taxi\|move, vehicle, documents, on_duty, stage, now, now_label (taxi/move)} \| null, can_publish (Ride drivers only) }`. |
| POST (multipart) | `/taxi/driver` | Customer | `taxiApi.applyDriver` | Become a driver or resend while pending/rejected. Kept short: `vehicle` JSON `{ kind: car\|rifani\|pickup\|truck (default car), make (the vehicle, e.g. "Toyota Corolla"), colour, plate_number, seats 1-8 (cars; optional for the others, 1) }` `service`: ride\|taxi\|move (default ride for a car, move otherwise; ride and taxi need a car, move a rifani, pickup or truck), `stage` (taxi only, required: a place JSON, where the taxi waits), and file `licence` (a photo or PDF of the driving licence, required the first time, private). The name and phone come from the account (`full_name` optional); `profile_photo` optional. Older applications may also carry `national_id_number`, `licence_number`, `licence_expiry`, `vehicle.model` / `year` and the `national_id`, `vehicle_registration`, `insurance` files: these are no longer asked. Needs a phone on the account (400 `PHONE_REQUIRED`). Status becomes `pending`; admins are told. |
| GET | `/taxi/driver/journeys` | Customer | `taxiApi.myJourneys` | Query `scope=upcoming\|past`. Each with `passengers_booked`, `passengers_paying`. |
| POST | `/taxi/routes/preview` | Customer | `taxiApi.previewRoute` | `{ origin, destination }` → `{ route: [[lng,lat]…], distance_m, duration_s, source }`. |
| POST | `/taxi/journeys` | Customer (verified driver) | `taxiApi.createJourney` | `{ origin, destination, departure_at \| leave_now, seats (≤ car), notes, publish }`. No price: the server prices each passenger. 403 `DRIVER_NOT_VERIFIED`. |
| GET | `/taxi/journeys/:id` | Public / Customer | `taxiApi.journey` | The driver gets `bookings`, `allowed_actions`; others the public view plus `my_booking`. |
| PATCH | `/taxi/journeys/:id` | Customer (driver) | `taxiApi.updateJourney` | Before anyone booked (409 `JOURNEY_HAS_PASSENGERS`: cancel instead). |
| POST | `/taxi/journeys/:id/publish` | Customer (driver) | `taxiApi.publishJourney` | Draft → published (listed in `/taxi/rides`). |
| POST | `/taxi/journeys/:id/cancel` | Customer (driver) | `taxiApi.cancelJourney` | `{ reason }`. Every passenger is told and refunded; seats are released. |
| GET | `/taxi/rides` | Public / Customer | `taxiApi.rides` | Query `q` (a place name in the start or destination). Every published ride with a free seat leaving from 15 minutes ago on, soonest first, verified drivers only, never the viewer's own: `{ rides: [journey with driver, price_per_seat_rwf] }`. |
| POST | `/taxi/journeys/:id/quote` | Public / Customer | `taxiApi.quote` | `{ seats, pickup?, dropoff? }` → `{ pickup, dropoff, distance_m, driver_at_pickup, price_per_seat_rwf, total_rwf, seats_available }`. 400 when a point is off the route or the drop-off comes before the pickup; 503 `ROUTE_UNAVAILABLE` when the route has no road distance to price. |
| POST | `/taxi/journeys/:id/bookings` | Customer | `taxiApi.book` | `{ seats, pickup?, dropoff?, phone }`: seats held (never overbooked), priced by the server, the mobile money prompt sent. Paid (or simulated): `confirmed`; else `pending_payment` (may carry `payment_error`). 409 `OWN_JOURNEY`, `BOOKING_EXISTS`, `NOT_ENOUGH_SEATS`, `JOURNEY_NOT_AVAILABLE`. |
| GET | `/taxi/bookings` | Customer | `taxiApi.bookings` | My rides: every booking is kept. `scope=active\|past\|all` (active = not finished, on the way included), `service=ride\|taxi\|move` optional; each with `service`, its journey and driver. |
| PUT | `/taxi/driver/availability` | Customer (approved TAXI or MOVE IN/OUT driver) | `taxiApi.setAvailability` | `{ available, latitude?, longitude? }`: on duty or off duty. A position is needed the first time, unless a taxi has a stage. Sent again every minute while the Drive page is open; a taxi without a fresh position (`TAXI_HIRE_AVAILABLE_MINUTES`) is placed at its stage. 403 for Ride drivers (they post trips). Returns `{ driver (with on_duty, now, now_label, stage), can_publish }`. |
| PATCH | `/taxi/driver` | Customer (approved driver with a car) | `taxiApi.updateDriver` | `{ service?: ride\|taxi, stage? }`. A car switches between RIDE (posts trips) and TAXI (hired on demand), and a taxi sets its stage (required for a taxi). 409 `DRIVER_IN_USE` while on a job. Returns `{ driver, can_publish }`. |
| GET | `/taxi/taxis` | Optional customer | `taxiApi.taxis` | `?latitude&longitude` (default Kigali centre). TAXI: every approved taxi within 40 km, always listed: `{ rate_per_km_rwf, taxis: [{ driver, now: available\|in_use\|off_duty, now_label, can_hire, distance_to_pickup_m, minutes_away }] }`, available first, then in use, then off duty, nearest first. |
| GET | `/taxi/move/vehicles` | Public | `taxiApi.moveOptions` | MOVE IN/OUT size guide: `{ vehicles: [{ kind, label, fits, rate_per_km_rwf }], loader_rwf, max_loaders, accept_now_minutes }`. |
| POST | `/taxi/hire/vehicles` | Optional customer | `taxiApi.hireVehicles` | "Find" for TAXI and MOVE IN/OUT. `{ service: taxi\|move, kind (move: rifani\|pickup\|truck; taxi is car), pickup, dropoff, when? (move: `now` or an ISO time at least `TAXI_MOVE_ACCEPT_BEFORE_MINUTES`+30 min ahead, at most 30 days), loaders? (move: 0–4), items? (move: what is being moved, up to 500 characters) }` → `{ service, kind, kind_label, fits, rate_per_km_rwf, pickup, dropoff, route, distance_m, duration_s, when, loaders, distance_rwf, loaders_rwf, total_rwf, vehicles: [{ driver, now: available\|in_use\|off_duty\|booked, now_label, can_hire, distance_to_pickup_m, minutes_away, total_rwf }] }`. The price is road km × the vehicle's price per km (car 900, rifani 1500, pickup 1800, truck 2000 RWF; `TAXI_HIRE_*_RWF_PER_KM`, at least 1 km) plus loaders × `TAXI_MOVE_LOADER_RWF` (5000). Vehicles are listed whatever their state (`can_hire` only when available; a dated move shows `booked` for a driver with another move within 3 hours). |
| POST | `/taxi/hire` | Customer | `taxiApi.hire` | `{ service, kind, driver_id, pickup, dropoff, phone, when?, loaders?, items? }`. A taxi or a move for now claims that driver (409 `VEHICLE_NOT_AVAILABLE` if in use or off duty); a dated move does not. Creates a one-customer journey (`service: taxi\|move`, never in `/taxi/rides`; a move carries `move: { scheduled, at, loaders, loaders_rwf, items, items_photo_url, accepted, accepted_at }`) and a booking priced as above, and sends the mobile money prompt. 201 with the booking (as `GET /taxi/bookings/:id`). From then on it is a booking like a seat's: pickup code, tracking, messages, SOS, rating. Free to cancel until `driver_arriving`; cancelling or not paying frees the driver. The driver must wait for payment to start (409 `NOT_PAID_YET`); a move must be accepted first (409 `NOT_ACCEPTED`): one not accepted within `TAXI_MOVE_ACCEPT_NOW_MINUTES` (now) or by `TAXI_MOVE_ACCEPT_BEFORE_MINUTES` before its time is cancelled and refunded. The driver can refuse it before starting (`POST /taxi/journeys/:id/cancel`, full refund). While on a job the driver shows as In use. |
| POST | `/taxi/journeys/:id/accept` | Customer (driver) | `taxiApi.acceptJourney` | MOVE IN/OUT: the driver accepts the job (`allowed_actions` includes `accept`); the customer is told. Returns the journey. |
| POST | `/taxi/bookings/:id/items-photo` | Customer (passenger of a move) | `taxiApi.itemsPhoto` | multipart `photo`: a photo of the things to move, shown to the driver. Returns the booking. |
| GET | `/taxi/bookings/:id` | Customer (passenger or driver) | `taxiApi.booking` | With `role`, `journey`, `history`. 404 for anyone else. |
| POST | `/taxi/bookings/:id/cancel` | Customer (either) | `taxiApi.bookingAction` | `{ reason }`; seats come back; refund (less the late-cancellation fee for a passenger). |
| POST | `/taxi/bookings/:id/pay` | Customer (passenger) | `taxiApi.pay` | `{ phone? }`: the prompt again while `pending_payment`. 409 `PAYMENT_PENDING`; 502 `PAYMENT_PROVIDER_UNAVAILABLE`. |
| POST | `/taxi/bookings/:id/payment/check` | Customer | `taxiApi.checkPayment` | Asks Paypack when its webhook is late. |
| POST | `/taxi/bookings/:id/arriving` | Customer (driver) | `taxiApi.bookingAction` | Journey in progress. |
| POST | `/taxi/bookings/:id/pick-up` | Customer (driver) | `taxiApi.pickUp` | `{ code }`: 400 `WRONG_PICKUP_CODE`. |
| POST | `/taxi/bookings/:id/drop-off` | Customer (driver) | `taxiApi.bookingAction` | Completed and paid out. |
| POST | `/taxi/bookings/:id/no-show` | Customer (driver) | `taxiApi.bookingAction` | `{ note }`; not before the pickup time (409 `TOO_EARLY`) unless the driver said they were arriving. |
| POST | `/taxi/bookings/:id/rate` | Customer (either) | `taxiApi.rate` | `{ stars 1-5, comment }`, once each way after a completed ride (409 `ALREADY_RATED`). Drivers' `rating` is the passengers' average; drivers see passengers' average too. |
| POST | `/taxi/bookings/:id/dispute` | Customer (either) | `taxiApi.dispute` | `{ reason (≥10 chars) }`: completed, no-show or a cancellation with a fee. |
| GET / POST | `/taxi/bookings/:id/messages` | Customer (either) | `taxiApi.messages` / `sendMessage` | `{ body }`; phone numbers are replaced by `[number hidden]`. Open while the ride is live and 24 h after. |
| POST | `/taxi/bookings/:id/share` | Customer (passenger) | `taxiApi.share` | `{ token, url }` for someone they trust. |
| GET | `/taxi/shared/:token` | Public | `taxiApi.shared` | Driver's first name and photo, car and plate, route, status, the car's position during the trip. 404 once the ride is over. |
| POST | `/taxi/bookings/:id/sos` | Customer (either) | `taxiApi.sos` | An urgent report for admins and, for passengers, an SMS with the ride's link to their emergency contact. Returns `emergency_numbers` (112, 912). |
| GET / PUT | `/taxi/safety` | Customer | `taxiApi.safety` / `updateSafety` | `{ emergency_contact: { name, phone } \| null }`. |
| POST | `/taxi/reports` | Customer | `taxiApi.report` | `{ booking_id, category: unsafe_driving\|harassment\|wrong_vehicle\|no_show\|overcharging\|payment\|other, details }` about the other side. |
| POST | `/taxi/journeys/:id/start` | Customer (driver) | `taxiApi.startJourney` | 409 `TOO_EARLY` more than an hour before departure. |
| POST | `/taxi/journeys/:id/location` | Customer (driver) | `taxiApi.sendLocation` | `{ latitude, longitude }` during the trip (at most 30 a minute). |
| POST | `/taxi/journeys/:id/complete` | Customer (driver) | `taxiApi.completeJourney` | 409 `PASSENGERS_WAITING` with `details.bookings`. |
| GET | `/taxi/driver/earnings` | Customer (driver) | `taxiApi.earnings` | `{ balance_rwf, total_earned_rwf, min_payout_rwf, platform_fee_percent, rides[], payouts[] }`. |
| POST | `/taxi/driver/payouts` | Customer (driver) | `taxiApi.requestPayout` | `{ amount_rwf, phone }`; taken from the balance at once (409 `INSUFFICIENT_BALANCE`). Sent by an admin with a reference. |

### /tables (table QR codes)

Called from `src/api/tableApi.js`. A table's QR code opens `/menu/:token` on the website. The token is random (never a database id), and a deactivated, removed or replaced table answers 404/409. Guests need no account; a customer token, when sent, saves the order to that account too.

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/tables/:token` | Public | `fetchTableMenu` | `{ table, kitchen (the storefront, dishes carry department_id), departments, ordering }`. Seat QR tokens include `table.seat.number`; legacy table tokens remain supported. |
| POST | `/tables/:token/session` | Public (customer optional) | `openTableSession` | Seat QR only. Opens or recovers an independently owned customer session. Guest recovery uses `X-Dining-Session-Key`; sessions expire after six hours. A seat already owned by another active session returns `409 SEAT_SESSION_OCCUPIED`. |
| POST | `/tables/:token/orders` | Public (customer optional) | `placeTableOrder` | Body `{ items: [{ menu_item_id, quantity, option_ids, note, takeaway }], guest_name, note }`. The order joins the table's visit (`TableSession`: opened by the first order when nobody seated the guests) and its one bill; `takeaway: true` lines are billed and packed when ready. Seat QR orders require the session's `X-Dining-Session-Key` (or its authenticated customer); legacy table QR orders remain compatible. The server prices the order, splits it into one ticket per department and adds it to the table's open bill. Returns `{ order, guest_key }`; 10 a minute per network. |
| GET | `/tables/:token/payment-seats` | Public (customer optional) | `fetchTablePaymentSeats` | Requires the active seat session. Returns only the caller's seat and seats with active consent, with balance/status/version only; never other customers' order lines or account details. |
| POST | `/tables/:token/payment-authorizations` | Public (customer optional) | `authorizeTablePayment` | Requires the caller's active seat session. Creates a short-lived, single-use consent code for another customer to enter. |
| POST | `/tables/:token/payment-authorizations/join` | Public (customer optional) | `acceptTablePaymentAuthorization` | `{ code }`. Requires the payer's active seat session; consumes the consent code once. |
| DELETE | `/tables/:token/payment-authorizations/:authorization_id` | Public (customer optional) | `revokeTablePaymentAuthorization` | Revokes consent from the granting seat session before payment is committed. |
| POST | `/tables/:token/payments` | Public (customer optional) | `startTablePayment` | `{ idempotency_key, payment_details: { phone }, seats: [{ customer_session_id, amount_rwf, balance_version }] }`. The server validates current balances and consent, then initiates the existing Paypack flow. |
| POST | `/tables/:token/payments/:paymentId/check` | Public (customer optional) | `checkTablePayment` | `{}`. Verifies a pending attempt with Paypack; client redirects are not proof of payment. Successful payments are allocated to their selected seats only. |
| GET | `/tables/:token/orders/:orderId` | Public (`X-Guest-Key` header) | `fetchTableOrder` | The order with each department's progress (`departments[]`) and the bill. The key must be sent as a header, never in the URL. |

### /dine-in (finding your seat without its QR code)

Scanning the seat's QR code (`/tables/:token/session`) stays the recommended way in. These two alternatives end in the same seat session: the website stores the session key under the seat token and opens `/menu/<seat_token>`, which recovers it exactly as after a scan. Neither can take a seat another guest holds, and refusals never reveal anything about that guest.

| Method | Path | Auth | Client | Notes |
|---|---|---|---|---|
| POST | `/dine-in/kitchens/:vendorId/seat-sessions` | Public (customer optional) | `claimSeatManually` | `{ table_number, seat_number, guest_name? }`. `table_number` matches a table's exact label or its number (`7` finds "Table 7", "T7"). Validates the kitchen, table, seat and table ordering, then claims the seat through the QR path. Returns the seat session (as `/tables/:token/session`) plus `seat_token`, `table { label, area, seat_number }`, `kitchen { id, name }`. Repeating with `X-Dining-Session-Key` (or as the same signed-in customer) returns the same session. Errors: `404 RESTAURANT_UNAVAILABLE`, `404 TABLE_NOT_FOUND`, `409 TABLE_AMBIGUOUS`, `404 SEAT_NOT_FOUND`, `409 SEAT_UNAVAILABLE`, `409 TABLE_INACTIVE`, `409 TABLE_ORDERING_UNAVAILABLE`, `409 SEAT_SESSION_OCCUPIED`, `429 DINING_SESSION_RATE_LIMITED` (10 a minute per table and 60 per kitchen on each network). |
| POST | `/dine-in/kitchens/:vendorId/assistance` | Public (customer optional) | `requestSeatAssistance` | `{ guest_name?, note? }`. Alerts the floor ("A guest needs help finding their seat"). Returns `{ request, assistance_key, already_open }`; sending the key as `X-Assistance-Key` again returns the same open request. The key is only stored hashed; once a waiter assigns a seat it is that seat session's key. |
| GET | `/dine-in/assistance/:requestId` | `X-Assistance-Key` | `fetchSeatAssistance` | `{ request: { id, kitchen_id, status: open|acknowledged|assigned|cancelled|closed, guest_name, created_at, acknowledged_at, assignment: { seat_token, table_label, seat_number, table_session_id, customer_session_id } | null } }`. A wrong key is `404 ASSISTANCE_NOT_FOUND`. |
| DELETE | `/dine-in/assistance/:requestId` | `X-Assistance-Key` | `cancelSeatAssistance` | The guest no longer needs help (`status: cancelled`). |

### /bookings (table bookings)

Called from `src/api/bookingApi.js`. Guests book from a kitchen's page; the booking token is shown once and sent in the `X-Booking-Token` header (the website keeps it in the `/booking/:token` link).

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/bookings/kitchens/:vendorId/slots` | Public | `fetchBookingSlots` | `?date=YYYY-MM-DD&party_size=` → `{ open, slots[] { starts_at, available }, rules { duration_minutes, max_party, deposit_rwf, refund_deposit_hours, requires_confirmation, preorders } }`. `409 RESERVATIONS_OFF` when the kitchen doesn't take bookings online. |
| POST | `/bookings/kitchens/:vendorId` | Public (customer optional) | `createBooking` | `{ name, phone, email, party_size, starts_at, special_requests, dietary_notes, preorder_items: [{ menu_item_id, quantity, note }] }`. Checked against opening hours and real free tables (buffer included); `pending` when the kitchen confirms bookings, else `confirmed` with a table held. Returns the booking and `token`. 5 per 10 minutes per network, 3 upcoming per phone. |
| GET | `/bookings/manage` | `X-Booking-Token` | `fetchBooking` | The booking, the kitchen, `can_cancel`. |
| POST | `/bookings/manage/cancel` | `X-Booking-Token` | `cancelBooking` | The kitchen's deposit policy applies. |
| GET | `/bookings/mine` | Customer | `fetchMyBookings` |  |

### /wishlist

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/wishlist` | Customer | `fetchWishlist` |  |
| POST | `/wishlist` | Customer | `addWishlistItem` |  |
| DELETE | `/wishlist/:menuItemId` | Customer | `removeWishlistItem` |  |
| POST | `/wishlist/:menuItemId/move-to-cart` | Customer | `moveWishlistItemToCart` |  |

## Kitchen dashboard

Called from `src/api/vendorApi.js` (45 endpoints). The function names are in that file; each one shows the exact body it sends and how it reads the response.

### /home

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/home/categories` | Public | `menuCategories` | Public discovery categories (no auth) so it works during registration too. |

### /vendor/auth

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/vendor/auth/me` | Kitchen | `me` |  |
| POST (multipart form) | `/vendor/auth/register` | Public | `register` | Optional `service` (`food`, `grocery` or `shop`, what the seller sells) must match `vendor_type`. `shop` is a Marketplace shop (the kitchen store on its own, no kitchen): types `general_shop`, `electronics`, `fashion`, `beauty`, `home_living`, `other_shop`. It runs like a grocery shop (`service: 'grocery'` on the vendor, `listing: 'marketplace'`) and its products are in the Marketplace, not Groceries. A grocery shop or a shop starts with its store on (it can't switch it off); kitchens still turn their store on and off. A type change never moves a seller between services. |
| POST | `/vendor/auth/send-otp` | Public | `sendLoginOtp` |  |
| POST | `/vendor/auth/verify-otp` | Public | `verifyLoginOtp` |  |

### /vendor/availability

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| PATCH | `/vendor/availability` | Kitchen (approved) | `setAvailability` | Open (with live GPS position) / close the store, or refresh the position. |

### /vendor/chats

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/vendor/chats` | Kitchen | `markAllNotificationsRead` |  |
| GET | `/vendor/chats/:id` | Kitchen | `` |  |
| POST | `/vendor/chats/:id/messages` | Kitchen | `` |  |
| POST | `/vendor/chats/:id/read` | Kitchen | `` |  |
| GET | `/vendor/chats/unread-count` | Kitchen | `markAllNotificationsRead` |  |

### /vendor/consent-requests

A kitchen's vendor type and its nationwide events change only with its agreement: an administrator proposes, the kitchen accepts or rejects, and nothing changes before an acceptance. A request: `{ id, vendor_id, kind: 'vendor_type' | 'nationwide', origin: 'admin' | 'vendor', current_value, current_label, proposed_value, proposed_label, reason, requested_by: { type, name }, created_at, expires_at, status: 'pending' | 'accepted' | 'rejected' | 'withdrawn' | 'expired', closed_reason: null | 'cancelled' | 'time_limit' | 'outdated' | 'consent_withdrawn', responded_at, responded_by, response_note, result: { from, to } | null, events: [{ action, at, by, note }] }`. The kitchen comes from the session only.

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/vendor/consent-requests` | Kitchen (`settings.kitchen_settings` or `settings.view_profile`) | `consentRequests` | `?kind=vendor_type\|nationwide` → `{ pending, history }` (newest first, at most 50). |
| POST | `/vendor/consent-requests/:id/accept` | Kitchen (`settings.kitchen_settings`) | `acceptConsentRequest` | `{ note? }` → `{ request, vendor_type, nationwide }`. Answered once: `409 CONSENT_REQUEST_CLOSED`, `CONSENT_REQUEST_EXPIRED` or `CONSENT_REQUEST_OUTDATED` (the type changed since); another kitchen's request is `404 CONSENT_REQUEST_NOT_FOUND`. |
| POST | `/vendor/consent-requests/:id/reject` | Kitchen (`settings.kitchen_settings`) | `rejectConsentRequest` | `{ note? }` → same shape; nothing changes (rejecting a confirmation of a kitchen flagged for review turns nationwide off). |

### /vendor/dashboard

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/vendor/dashboard` | Kitchen | `dashboard` |  |

### /vendor/event-package

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/vendor/event-package` | Kitchen | `eventPackage` | Big events: the kitchen's offer (guest ranges, plate, service, delivery) and form options. |
| PUT | `/vendor/event-package` | Kitchen (approved) | `saveEventPackage` |  |

### /vendor/menu

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/vendor/menu` | Kitchen | `listMenu` |  |
| POST (multipart form) | `/vendor/menu` | Kitchen | `createMenuItem` |  |
| DELETE | `/vendor/menu/:id` | Kitchen | `deleteMenuItem` |  |
| PUT (multipart form) | `/vendor/menu/:id` | Kitchen | `updateMenuItem` | `popularity_score`, `is_popular`, `is_best_seller`, `is_kitchen_best_seller`, `popularity_updated_at` and `orders_count` are set by the system only: they are ignored in create and update bodies (and returned read-only). |
| PATCH | `/vendor/menu/:id/availability` | Kitchen | `setMenuAvailability` |  |
| POST | `/vendor/menu/categories` | Kitchen | `createCategory` | A kitchen adds a food category (an existing one with that name is reused). |

### /vendor/nationwide

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/vendor/nationwide` | Kitchen | `nationwide` | Nationwide events: status, platform delivery range and the kitchen's travel fee. `nationwide: { enabled, source: 'vendor' \| 'admin' \| 'type' \| 'none', by_type, consent: { status: 'opted_in' \| 'opted_out' \| 'not_given' \| 'legacy_unconfirmed', needs_review, at, by, request_id }, … }`. `enabled` is true only for `opted_in`, or `legacy_unconfirmed` (on before consent existed, flagged for review). The same object is in the admin vendor detail. |
| PUT | `/vendor/nationwide` | Kitchen (approved) | `saveNationwide` | Travel fees only; taking part changes through consent. |
| POST | `/vendor/nationwide/withdraw` | Kitchen (`settings.kitchen_settings`) | `withdrawNationwide` | `{ note? }` → `{ request, nationwide }`: the kitchen stops taking nationwide orders (existing orders stay). `409 NOT_PARTICIPATING` if it isn't taking part. |

### /vendor/notifications

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| POST | `/vendor/notifications/:id/read` | Kitchen | `markNotificationRead` |  |
| POST | `/vendor/notifications/read-all` | Kitchen | `markAllNotificationsRead` |  |

### /vendor/offers

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/vendor/offers` | Kitchen | `offers` | "Offer Days": deals announced for a chosen future day. |
| POST | `/vendor/offers` | Kitchen (approved) | `createOffer` |  |
| DELETE | `/vendor/offers/:offerId` | Kitchen (approved) | `cancelOffer` |  |

### /vendor/ordering

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/vendor/ordering` | Kitchen | `ordering` | The kitchen type's ordering rules with today's bookings; the kitchen may change its daily order limit / minimum order (null = type default). |
| PUT | `/vendor/ordering` | Kitchen (approved) | `saveOrdering` |  |

### /vendor/orders

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/vendor/orders` | Kitchen | `listOrders` |  |
| POST | `/vendor/orders/:orderId/collect` | Kitchen (approved) | `confirmPickup` | Pickup orders: the customer collected it (vendor enters their code). |
| PATCH | `/vendor/orders/:orderId/status` | Kitchen (approved) | `updateOrderStatus` |  |

### /vendor/profile

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| PATCH | `/vendor/profile` | Kitchen (approved) | `updateProfile` |  |
| DELETE | `/vendor/profile/type-request` | Kitchen | `cancelTypeChange` |  |
| POST | `/vendor/profile/type-request` | Kitchen | `requestTypeChange` | Ask an admin to change the kitchen's vendor type, or withdraw the request. |

### /vendor/special

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| DELETE | `/vendor/special` | Kitchen (approved) | `clearSpecial` |  |
| GET | `/vendor/special` | Kitchen | `special` |  |
| PUT | `/vendor/special` | Kitchen (approved) | `saveSpecial` |  |

### /vendor/support

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/vendor/support` | Kitchen | `markAllNotificationsRead` |  |
| POST | `/vendor/support` | Kitchen | `markAllNotificationsRead` |  |
| GET | `/vendor/support/:id` | Kitchen | `markAllNotificationsRead` |  |
| POST | `/vendor/support/:id/messages` | Kitchen | `markAllNotificationsRead` |  |
| GET | `/vendor/support/unread-count` | Kitchen | `markAllNotificationsRead` |  |

### /vendor/wallet

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/vendor/wallet` | Kitchen | `wallet` | `paid_to_hosts_rwf`: taken from the balance to pay this business's hosts (net of returns). |
| POST | `/vendor/wallet/withdrawals` | Kitchen (approved) | `requestWithdrawal` |  |

## Kitchen operations

Called from `src/api/kitchenApi.js` with the kitchen session. Responses are raw JSON (like the admin panel). Design notes: `../KitchenLink-backend/KITCHEN_OPERATIONS.md`.

**Who is signed in.** The kitchen account (owner) and employees both use the kitchen session. Employees are created under Staff by the kitchen administrator, who gives them a username and password: they sign in with `POST /vendor/auth/staff-login { username, password }` (`staffLogin` in `vendorApi.js`; the username may also be their phone or email; wrong passwords count towards a lockout). Employees with a phone or email can also sign in with the normal kitchen code (`/vendor/auth/send-otp` → `verify-otp`, or the unified `/auth/login/send-otp` → `verify-otp`); their token carries `staff_id`. `GET /vendor/auth/me` then also returns `access` and `staff`, and hides payout details and the balance from non-administrators.

**Permissions.** Every `/vendor/*` route (old and new) is checked on the server against the person's permissions: `403 KITCHEN_PERMISSION_DENIED` (or `KITCHEN_ADMIN_ONLY`) when not allowed. The kitchen account and staff marked `is_admin` hold every permission. Wallet (`account.wallet`) and kitchen settings (`account.settings`) are administrator only. Department permissions apply only to the departments of the role, else of the employee, else the whole kitchen. `GET /vendor/permissions` lists them all.

**Orders.** Every order now has `tickets[]` (one per department; dishes without a department go to the kitchen's own ticket) and each item has `department_id`, `department_name`, `ticket_id` and `service_status` (`pending → waiting_collection → collected → served / handed_over`), kept apart from preparation. The order's own status follows from its tickets (all ready → ready). Changing the whole order in Orders still works and brings its tickets along. New: `fulfillment: 'dine_in'`, `table`, `guest_name`, `source` (`marketplace`, `table_qr`, `event`), `invoice_id`, and `payment_method: 'in_person'` for dine-in bills.

| Method | Path | Permission | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/orders/:id` (and order lists) | Customer | `order` | Also `contents`: `food`, `products` or `mixed` (dishes, store products or both), so tracking says "Preparing your products" or "your order" rather than "your food"; `status_label` follows it (grocery orders: "Sent to the shop", "Packing your groceries"…). Items carry `unit`, `unit_amount`, `quantity_label`, `substitution` (`similar`, `ask` or `none`), `substituted_for` (the name of the item a replacement stands in for), `proposed_substitute` (`{ name, image_url, price_rwf, subtotal_rwf, quantity_label, proposed_at }` while the shop waits for the customer's answer, else null) and, once weighed, `weighed: true`, `actual_amount`, `actual_label`. `delivery` carries the delivery code's state (`code_issued`, `code_sent_via`: `email`, `sms`, `in_app` or `none`, `code_sent_to`, `code_needs_channel`, `can_resend_code`) and `code`: for a **grocery** order, the code itself (to its own customer only, null once used); grocery codes need no email: SMS to the account's phone when SMS is connected, and always shown here (`in_app`). Food orders never get `code` (always null). |
| POST | `/orders/:id/items/:itemId/substitution` | Customer | `answerSubstitution` | Groceries, `substitution: ask`: `{ accept: true\|false }` answers the shop's offer. Yes packs the replacement (never for more, the difference refunded); no takes the item off and refunds it. `409 NO_SUBSTITUTE_PENDING` when nothing is waiting. |
| GET | `/vendor/workspace` | Kitchen | `workspace` | `{ actor, is_owner, is_admin, permissions: { key: 'all' or [department ids] }, departments, counts: { new_work, queue, ready_orders, open_invoices, tables, staff }, settings }`. Polled for badges. `new_work`: this person's tickets (or, without a queue, orders) nobody has accepted; the dashboard chimes while it is above 0. |
| GET | `/vendor/permissions` | Kitchen | `permissions` | Permission groups, department categories, payment timings. |
| GET | `/vendor/operations` | Kitchen | `operations` | `{ payment_timing, table_ordering_enabled, allow_partial_service, inventory_auto_deduct, delivery: { own_couriers_first, courier_window_minutes } }`. With `own_couriers_first`, a paid nearby delivery order is kept for the kitchen's couriers and offered to them (alert, SMS, `counts.deliveries_to_take`) once the kitchen or the store accepts it, for `courier_window_minutes` (1–60), before KitchenLink workers; until then `GET /vendor/deliveries` shows it as `courier_status: waiting_acceptance`; `delivery` is saved with delivery.settings or settings.operational_rules. |
| PUT | `/vendor/operations` | Administrator (approved) | `saveOperations` | Dine-in orders keep the payment rule they were placed under. |
| GET | `/vendor/activity` | `reports.activity` | `activity` | Query `action` (prefix), `actor_id`, `page`, `limit`. |
| GET | `/vendor/departments` | `departments.view` | `departments` | With `staff_count`, `product_count`, `open_tickets`, `categories`, and `unassigned_products` (dishes in no department while the kitchen has some). |
| POST | `/vendor/departments` | `departments.create` | `createDepartment` | `{ name, category, custom_category, description, code_prefix, is_active, workflow: { use_accept, use_preparing, labels }, stations, operating_hours, manager_staff_ids }`. |
| POST | `/vendor/departments/setup` | `departments.create` (+ `menu.assign_departments` or `menu.edit` for dishes) | `setupDepartments` | `{ departments: [category…], dishes: [{ menu_item_id, category }] }`: creates the kinds the kitchen lacks (reuses one it has), puts each dish in its department, and limits the Chef / Baker / Barista / Bartender roles to their kind unless an administrator chose their departments. Returns the `GET /vendor/departments` body. |
| GET | `/vendor/departments/:id` | `departments.view` | `department` | With its `staff`. |
| PATCH | `/vendor/departments/:id` | `departments.edit` (that department) | `updateDepartment` | Workflow needs `departments.configure_workflow`; managers need `staff.assign_roles`. |
| DELETE | `/vendor/departments/:id` | `departments.delete` | `deleteDepartment` | Refused while tickets are open; dishes and stock fall back to the whole kitchen. |
| PUT | `/vendor/departments/:id/staff` | `departments.manage_staff` | `setDepartmentStaff` | `{ staff_ids }`. |
| GET | `/vendor/roles` | `staff.view` | `roles` | Default roles are created the first time: kitchen roles for a kitchen, shop roles (Store Manager, Cashier, Picker, Packer, Stock Controller…) for a grocery shop. Includes `catalogue`, which lists only the permission groups for the vendor's service (`catalogue.service`) and, for a shop, `role_templates: [{ key, name, description, starting }]`. |
| POST | `/vendor/roles` | `staff.manage_permissions` | `createRole` | `{ name, description, permissions, department_ids }`. Nobody grants what they don't hold. |
| PATCH | `/vendor/roles/:id` | `staff.manage_permissions` | `updateRole` | Applies to its employees on their next request. |
| DELETE | `/vendor/roles/:id` | `staff.manage_permissions` | `deleteRole` | Refused while employees hold it. |
| POST | `/vendor/roles/from-template` | administrators | `createRoleFromTemplate` | Grocery shops: `{ template_key }` from `catalogue.role_templates` adds it as an ordinary role. `400` for a kitchen or an unknown key, `409` if a role has that name. |
| GET | `/vendor/staff` | `staff.view` | `staff` | Query `department_id`, `status`. |
| POST | `/vendor/staff` | `staff.create` | `createStaff` | `{ name, username, password, phone, email, job_title, role_ids, department_ids, is_admin }`: a username, phone or email is required. A username without a password gets one made. The response then has `credentials: { username, password, generated }`, shown once (only a hash is kept). Usernames, phones and emails are unique across kitchens. |
| PATCH | `/vendor/staff/:id` | `staff.edit` / `staff.assign_roles` | `updateStaff` | Same fields; `password` sets a new one, `generate_password: true` makes one (both return `credentials` and sign the employee out). Nobody changes their own roles; only administrators change administrators. |
| PATCH | `/vendor/staff/:id/status` | `staff.deactivate` | `setStaffActive` | `{ is_active }`. Deactivating signs them out at once. |
| DELETE | `/vendor/staff/:id` | `staff.deactivate` | `deleteStaff` |  |
| GET | `/vendor/tables` | `tables.view` | `tables` | Each with `menu_url`, per-seat `seats[]` QR tokens, `active_table_session_id`, `active_customer_sessions`, `active_orders`, `ready_items`, `open_invoice`. |
| POST | `/vendor/tables` | `tables.create` | `createTable` | `{ label, area, capacity }`. Creates one unique seat QR token for each configured seat, in addition to the legacy table QR. |
| POST | `/vendor/tables/batch` | `tables.create` | `createTables` | `{ prefix, from, to, area, capacity }` → `{ created, skipped }`. |
| GET | `/vendor/tables/:id` | `tables.view` | `table` | With recent orders and the open bill. |
| PATCH | `/vendor/tables/:id` | `tables.edit` / `tables.assign` | `updateTable` | `is_active: false` stops its QR code. |
| DELETE | `/vendor/tables/:id` | `tables.delete` | `deleteTable` | Refused while it has open orders. |
| POST | `/vendor/tables/:id/session/close` | `tables.edit` / `tables.assign` | `closeDiningSession` | Ends active seat sessions only after all parent orders are completed and paid; unserved and unpaid orders are refused. |
| GET | `/vendor/tables/:id/seat-balances` | `invoices.view` | `seatBalances` | Cashier view of active seat identifiers, balances, payment status and balance versions; no other customer's order-line details. |
| POST | `/vendor/tables/:id/seat-payments` | `invoices.process_payment` | `recordSeatPayment` | `{ idempotency_key, method, reference, seats: [{ customer_session_id, amount_rwf, balance_version }] }`. Records one staff payment and allocates it to selected seats. |
| POST | `/vendor/tables/:id/seats/:seat_number/release` | `tables.assign` | `releaseSeat` | Releases a settled seat; unpaid exceptional release requires authorized staff and an audit reason. |
| GET | `/vendor/tables/:id/qr` | `tables.qr` | `tableQr` | Query `format=svg|png`, optional `seat={seat_number}`, `download=1`. The image, not JSON. |
| POST | `/vendor/tables/:id/qr/rotate` | `tables.qr` | `rotateTableQr` | Rotates the legacy table QR. |
| POST | `/vendor/tables/:id/seats/:seat_number/qr/rotate` | `tables.qr` | `rotateSeatQr` | Rotates one seat QR. The old code remains usable only to recover its active session for up to six hours. |
| GET | `/vendor/kitchen/queue` | `kitchen.view_queue` | `queue` | Query `department_id` (or `main`), `status=history`. Only the person's departments. Each ticket has `allowed_next_statuses` and `payment_hold`. |
| PATCH | `/vendor/kitchen/orders/:orderId/tickets/:ticketId` | `kitchen.accept_tasks` / `start_preparation` / `mark_ready` (that department) | `advanceTicket` | `{ status: accepted|preparing|ready }`. Returns `{ ticket, order_status, order_note }`. |
| GET | `/vendor/service/board` | `service.view_ready` | `serviceBoard` | Query `fulfillment`, `table_id`, `only=ready`. Orders on the floor with each department's progress, items and destination. |
| POST | `/vendor/service/orders/:orderId/collect` | `service.collect` | `collectItems` | `{ item_ids }` (or all waiting). Delivery orders only once every department is done. |
| POST | `/vendor/service/orders/:orderId/serve` | `service.serve` | `serveItems` | Dine-in only. Everything served → the order is completed. |
| GET | `/vendor/invoices` | `invoices.view` | `invoices` | Query `status` (`open`, `unpaid`, `partially_paid`, `paid`, …), `kind`, `table_id`, `q`, `from`, `to`. With `summary`. |
| POST | `/vendor/invoices` | `invoices.generate` | `generateInvoice` | `{ order_id }`. Invoices are made automatically; this opens the order's one. |
| GET | `/vendor/invoices/:id` | `invoices.view` | `invoice` | Lines with departments, department totals, payments, refunds, kitchen details for the receipt. |
| PATCH | `/vendor/invoices/:id` | `invoices.edit` | `editInvoice` | `{ discount_rwf, notes, customer_name }` (open table bills only). |
| POST | `/vendor/invoices/:id/payments` | `invoices.process_payment` | `recordPayment` | `{ amount_rwf, method: cash|mobile_money|card|other, reference, idempotency_key }`. Reuse the key for retries of the same attempt; duplicate requests do not record twice. Partial payments cannot exceed the balance. Paid in full → its dine-in orders are paid. |
| POST | `/vendor/invoices/:id/refunds` | `invoices.refund` | `refundInvoice` | `{ amount_rwf, method, reason }`. Only money taken in person. Seat-allocated payments are blocked from invoice-wide refunds until a seat-level refund workflow is available. |
| POST | `/vendor/invoices/:id/close` | `invoices.edit` / `tables.assign` | `closeInvoice` | Ends the table session: new orders at the table start a new bill. |
| GET | `/vendor/inventory` | `inventory.view` | `inventory` | Query `department_id` (or `none`), `q`, `low=true`. With `summary`. |
| POST | `/vendor/inventory` | `inventory.add` | `createStockItem` | `{ name, unit, quantity, low_stock_threshold, cost_per_unit_rwf, department_id, supplier_id, sku }`. |
| PATCH | `/vendor/inventory/:id` | `inventory.update` | `updateStockItem` |  |
| DELETE | `/vendor/inventory/:id` | `inventory.remove` | `deleteStockItem` |  |
| POST | `/vendor/inventory/:id/adjust` | `inventory.update` / `inventory.remove` | `adjustStock` | `{ reason: purchase|return|usage|waste|adjustment, delta, note, supplier_id }`. Every change is recorded. |
| GET | `/vendor/inventory/movements` | `inventory.view` | `stockMovements` | Query `item_id`, `reason`. |
| GET | `/vendor/suppliers` | `inventory.suppliers` / `inventory.view` | `suppliers` |  |
| POST | `/vendor/suppliers` | `inventory.suppliers` | `createSupplier` |  |
| PATCH | `/vendor/suppliers/:id` | `inventory.suppliers` | `updateSupplier` |  |
| DELETE | `/vendor/suppliers/:id` | `inventory.suppliers` | `deleteSupplier` |  |
| GET | `/vendor/menu/photos` | `menu.view` | `MenuPhotosCard` | Photos of the kitchen's printed menu: `{ photos: [{ id, url, caption }], max: 12 }`. |
| POST (multipart form) | `/vendor/menu/photos` | `menu.create` / `menu.edit` | `MenuPhotosCard` | Field `image` (JPG, PNG or WebP, 5 MB), optional `caption`. At most 12. |
| PATCH | `/vendor/menu/photos/:id` | `menu.edit` | `MenuPhotosCard` | `{ caption }`. |
| DELETE | `/vendor/menu/photos/:id` | `menu.delete` / `menu.edit` | `MenuPhotosCard` |  |
| PUT | `/vendor/menu/:id/recipe` | `menu.edit` | `setRecipe` | `{ recipe: [{ inventory_item_id, quantity }] }`: deducted when a ticket is ready, if automatic deduction is on. |
| GET | `/vendor/reports` | `reports.sales` / `reports.departments` | `report` | Query `period=daily|weekly|monthly|yearly|custom`, `date` (or `from&to`), `department_id`. Summary, highlights, sales, departments, products, payments, staff, stock, comparison with the previous period. Closed periods come from the saved report. |
| GET | `/vendor/reports/today` | `reports.sales` / `reports.departments` | `reportToday` |  |
| GET | `/vendor/reports/history` | `reports.sales` | `reportHistory` | Query `period`. Reports saved automatically when each day, week, month and year ends. |
| GET | `/vendor/reports/export` | `reports.sales` / `reports.departments` | `reportCsv` | Same query; a CSV file. |
| GET | `/vendor/reports/pdf` | reports.export / finance.export | `reportPdf` | Same query; the report as an A4 PDF (only the sections the person's role shows). Report `staff` rows also carry `shifts`, `minutes_worked`, `late`, `left_early`, `overtime_minutes`. |

The menu endpoints also take `department_id` (`''` = the whole kitchen) and `preparation_notes`, and return `department_id`, `preparation_notes` and `recipe`. `GET /vendors/:vendorId` returns the kitchen's active `departments` and its `menu_photos`. `POST /vendor/auth/change-password { current_password, new_password }` also lets an employee change their own password.

### More kitchen tools

| Method | Path | Permission | Website function | Notes |
| --- | --- | --- | --- | --- |
| PATCH | `/vendor/orders/:id/priority` | orders.priorities | `orderPriority` | `{ priority: normal|high|urgent }`; urgent orders go first in queues. |
| PATCH | `/vendor/orders/:id/assign` | orders.assign_employees / service.assign_servers (transfer: service.transfer_servers) | `assignOrder` | `{ staff_id }` (null = nobody). |
| POST | `/vendor/orders/:id/items` | orders.add_items / orders.edit | `addOrderItem` | `{ menu_item_id, quantity, option_ids, note }`. Bills paid in person, before payment; the bill follows. |
| PATCH | `/vendor/orders/:id/items/:itemId` | orders.quantities / orders.edit | `setOrderItemQuantity` | `{ quantity }`. Not once the dish is made (`409 ITEM_PREPARED`: give a discount instead). Being made: changes, and its department is told to stop. A paid app order is refunded the difference (also needs orders.refunds or invoices.refund) and can't grow. The customer is told. |
| DELETE | `/vendor/orders/:id/items/:itemId` | orders.remove_items / orders.edit | `removeOrderItem` | Same rules as changing the quantity. |
| POST | `/vendor/orders/:id/changes/:changeId/answer` | kitchen.start_preparation / kitchen.update_progress / kitchen.cancel_tasks / orders.remove_items / orders.edit (for that ticket's department) | `kitchenApi.answerOrderChange` | `{ accept: boolean, note }`: stop it (the change happens) or too late (the dish stays). Returns `{ change, order_status }` only. A ticket with a pending change can't be marked ready (`409 CHANGE_REQUEST_OPEN`). Tickets carry `change_requests` (pending ones), and so do kitchen orders (`GET /vendor/orders`, `/vendor/orders/:id`, used by the app), each with `department_id` and `can_answer`, limited to the person's departments. |
| PATCH | `/vendor/orders/:id/items/:itemId/department` | orders.assign_departments | `moveOrderItem` | `{ department_id }`: the item moves to that department's ticket. |
| POST | `/vendor/orders/:id/reopen` | orders.reopen / kitchen.completed | `reopenOrder` | Served dine-in orders (24 h), or cancelled unpaid in-person ones. |
| GET | `/vendor/orders/:id/history` | audit.order_history / orders.details | `orderHistory` | Status changes, ticket steps and staff actions in one timeline. |
| PUT | `/vendor/orders/:id/table` | tables.assign_orders / tables.transfer_orders | `setOrderTable` | `{ table_id }`; its bill lines move to that table's bill. |
| POST | `/vendor/orders/:id/claim` | service.accept_collection | `claimOrder` | Takes the collection task. |
| PUT / DELETE | `/vendor/orders/:id/courier` | delivery.assign_workers / create / change / cancel_assignments | `setCourier / cancelCourier` | The kitchen's own courier for orders it delivers itself. Also a nearby delivery order no KitchenLink worker has accepted: the kitchen takes it over (`fulfillment` becomes `vendor_delivery`, the customer gets a handover code, the kitchen keeps the delivery fee). `409 DRIVER_ASSIGNED` once a KitchenLink worker accepted. |
| POST | `/vendor/orders/:id/courier/take` | delivery.drive (an employee) | `takeDelivery` | A courier takes a delivery waiting for the kitchen's couriers (or a kitchen-delivered one with no courier). Only once the kitchen (or the store, for products) accepted the order (`409 ORDER_NOT_ACCEPTED`; assigning a courier too). First come, first served (`409 ALREADY_TAKEN`). |
| POST | `/vendor/orders/:id/courier/release` | delivery.assign_workers / change / cancel_assignments | `releaseDelivery` | `{ reason? }`. Sends a nearby delivery to KitchenLink workers now: one waiting for the kitchen's couriers, or one the kitchen took whose courier hasn't collected the food (the fee goes back to the worker). Far orders can't (`409 TOO_FAR_FOR_PLATFORM`). |
| PATCH | `/vendor/orders/:id/courier/status` | the courier (delivery.drive), or delivery.change_assignments / delivery.track | `courierStatus / courierOnTheWay` | `{ status, note }`: `assigned → acknowledged → collected → in_transit`; from `collected`/`in_transit` → `failed` / `customer_unavailable` / `returned` (a `note` is required), then `in_transit` again or `returned`. `collected` needs the order ready (and packed, when packing is on). `on_the_way` = `in_transit`. Only the customer's code (`POST /vendor/orders/:id/collect`) completes it; a courier may enter it for their own delivery. A driver gets back only `{ id, order_number, status, kitchen_courier }`. |
| PATCH | `/vendor/kitchen/orders/:o/tickets/:t/pause` | kitchen.pause | `pauseTicket` | `{ paused, reason }`; a paused ticket can't move. |
| POST | `/vendor/kitchen/orders/:o/tickets/:t/cancel` | kitchen.cancel_tasks | `cancelTicket` | `{ reason }`; in-person bills only (its items leave the bill). |
| PATCH | `/vendor/kitchen/orders/:o/tickets/:t/assign` | kitchen.assign_tasks | `assignTicket` | `{ staff_id }`. |
| POST | `/vendor/tables/:id/merge` | tables.merge | `mergeTables` | `{ from_table_id }`: orders and the open bill (payments included) join this table. |
| POST | `/vendor/invoices/:id/split` | invoices.split / tables.split_bills | `splitInvoice` | `{ line_ids }` → `{ original, created }`. |
| POST | `/vendor/invoices/:id/cancel` | invoices.cancel | `cancelInvoice` | `{ reason }`; table bills with nothing paid. Orders still in progress are cancelled. |
| POST | `/vendor/invoices/:id/apply-code` | invoices.discounts / promotions.manual_discounts | `applyCode` | `{ code }`. |
| PUT | `/vendor/invoices/:id/customer` | invoices.edit / customers.loyalty / customers.discounts | `setInvoiceCustomer` | `{ customer_id }`: their standing discount applies; points are earned when paid. |
| POST | `/vendor/invoices/:id/redeem-points` | customers.loyalty | `redeemPoints` | `{ points }`. |
| GET / PATCH | `/vendor/service/requests(/:id)` | service.customer_requests | `serviceRequests / updateServiceRequest` | Guests asking from the table; `{ status: acknowledged|done }`. `kind: seat_assistance` rows (a guest asking for help finding a seat) have `table.id: null` until assigned, plus `guest_name`, `cancelled` and `assignment`. |
| POST | `/vendor/service/requests/:id/assign-seat` | service.customer_requests, tables.seat | `assignSeatToGuest` | `{ table_id, seat_number }`. Gives a seat-assistance guest a free seat through the same seat-session claim as the QR code; the guest's phone (polling `/dine-in/assistance/:id`) then opens its menu. Servers only at their own tables (`403 NOT_YOUR_TABLE`; a table nobody looks after becomes theirs). `409 SEAT_SESSION_OCCUPIED` for a taken seat (never overwritten), `409 ASSISTANCE_ALREADY_ASSIGNED`, `409 ASSISTANCE_CLOSED`, `409 TABLE_INACTIVE`, `404 SEAT_NOT_FOUND`. Returns `{ request, assignment }`. |
| GET / POST | `/vendor/cashier/sessions` | invoices.cashier_sessions (or a cashier) | `cashierSessions / openTill` | `{ opening_float_rwf }`; one open till per person. |
| POST | `/vendor/cashier/sessions/:id/close` | the cashier, or invoices.cashier_sessions | `closeTill` | `{ counted_cash_rwf }` → expected, difference, totals by method. |
| GET | `/vendor/cashier/report` | invoices.cashier_reports | `cashierReport` | What each cashier took. |
| GET / POST / PATCH / DELETE | `/vendor/finance/expenses(/:id)` | finance.expenses_view / record / edit / delete | `expenses …` | `{ date, category, description, amount_rwf, department_id, supplier_id, payment_method, reference }`. |
| GET | `/vendor/finance/profit-loss` | finance.profit_loss | `profitLoss` | Query like reports (`period`, `date`). |
| GET | `/vendor/finance/transactions` | finance.transactions | `transactions` | Payments, refunds and expenses, newest first. |
| PATCH | `/vendor/inventory/categories` | inventory.categories | `renameStockCategory` | `{ from, to }` (empty `to` removes it). |
| POST | `/vendor/inventory/:id/transfer` | inventory.transfers (both departments) | `transferStock` | `{ to_department_id, quantity, note }`. |
| GET / POST / PATCH | `/vendor/purchase-orders(/:id)` | inventory.purchase_orders | `purchaseOrders …` | Lines `{ item_id, quantity, unit_cost_rwf }` (a kitchen stock item) or `{ product_id, variant_id?, quantity, unit_cost_rwf }` (a shop product; `variant_id` required when it has options; `quantity` in whole sale steps). Returned lines carry `kind: item|product`, `item_id`, `product_id`, `variant_id`, `unit` (a product's step, e.g. `0.5 kg`). Creating or sending changes no stock. `status: sent|cancelled`. |
| POST | `/vendor/purchase-orders/:id/receive` | inventory.receive_deliveries | `receivePurchaseOrder` | `{ lines?: [{ line_id, quantity, batch_number?, expiry_date? }] }` (none: everything still due; product lines record the batch). Adds what arrived to stock, each line at most up to what was ordered, and records the expense; product lines go into the product's stock with a `purchase` stock-history entry carrying the purchase order and supplier. `409 PO_CLOSED` once fully received or cancelled. |
| GET / POST | `/vendor/customers` | customers.view / customers.manage | `customers / createCustomer` | App customers appear by themselves; regulars can be added. |
| GET / PATCH | `/vendor/customers/:id` | customers.profiles / customers.manage / customers.discounts | `customer / updateCustomer` | Profile with orders (customers.order_history), loyalty history, feedback. |
| POST | `/vendor/customers/:id/points` | customers.loyalty | `adjustPoints` | `{ points, reason }`. |
| POST | `/vendor/customers/notify` | notifications.customer | `notifyCustomers` | `{ title, body, customer_ids? }`; 3 a day. |
| GET / POST | `/vendor/feedback(/:id/reply)` | customers.feedback / customers.reviews / customers.complaints | `feedback / replyFeedback` | `?public=true` for reviews. |
| GET | `/vendor/bookings?from=YYYY-MM-DD&to=YYYY-MM-DD` | reservations.view / tables.sessions_view / reservations.active_sessions / tables.seat / events.view / events.orders | `bookings` | One page for what is booked and when (Kigali days, today to 30 days ahead by default, at most 120 days): `reservations[]` (`starts_at`, `ends_at`, `party_size`, `table`, `status`), `tables_in_use[]` (`table`, `since`, `guests`, `server_name`, `booked`) and big `events[]` (`event_at`, `guests`, `package_name`, `fulfillment`, `venue`, `customer_name`, `customer_phone`, `total_rwf`, `paid_rwf`, `balance_rwf`, `balance_due_at`). `sections { tables, events }` says which parts this person may see (events also need the Big events module on). Reminders: table bookings alert whoever seats guests `reminder_minutes` before (60 by default), big events alert whoever holds `events.orders` a day before. |
| GET / POST / PATCH | `/vendor/reservations(/:id)` | reservations.view / create / edit / cancel / assign_tables / extend_close | `reservations / createReservation / updateReservation / reservation` | Statuses `pending → confirmed → arrived → seated → completed`, or `rejected` / `cancelled` / `no_show` (`booked` = `confirmed` on older records). Each booking carries `allowed_next_statuses`, `deposit { required_rwf, paid_rwf, applied_rwf, status: none|required|paid|applied|refunded|forfeited }`, `preorder_items`, `special_requests`, `dietary_notes`, `source: staff|online`. No double booking of a table, buffer included. PATCH edits details (`preorder_items` needs reservations.preorders, `deposit_required_rwf` reservations.deposits); a `status` in PATCH runs the matching step below. |
| POST | `/vendor/reservations/:id/confirm, /reject` | reservations.confirm | `reservationStep` | `reject` takes `{ reason }`; a paid deposit is marked to give back. |
| POST | `/vendor/reservations/:id/arrive` | reservations.check_in / tables.seat | `reservationStep` | The host is alerted. |
| POST | `/vendor/reservations/:id/seat` | reservations.manage_sessions / tables.seat | `reservationStep` | `{ table_id?, server_id?, guest_count?, allow_over_capacity? }`: opens the table visit, sends the pre-order to the kitchen (only now), and counts a paid deposit on the visit's bill (payment method `deposit`, never more than is due). |
| POST | `/vendor/reservations/:id/cancel` | reservations.cancel | `reservationStep` | `{ reason, refund_deposit? }` (the override needs reservations.deposits). A paid deposit is kept when cancelled within `refund_deposit_hours`, otherwise marked to give back. |
| POST | `/vendor/reservations/:id/no-show` | reservations.cancel / edit / check_in | `reservationStep` | Only once the time has come (`409 TOO_EARLY`); the deposit follows `keep_deposit_on_no_show`. |
| POST | `/vendor/reservations/:id/deposit` | reservations.deposits | `recordDeposit` | `{ amount_rwf, method: cash|mobile_money|card|other, reference }`. |
| GET | `/vendor/reservations/availability` | reservations.table_availability | `tableAvailability` | Query `at`, `party_size`, `duration_minutes`. |
| GET | `/vendor/sessions` | reservations.active_sessions | `diningSessions` | Tables with a live visit (`session_id`, `guest_count`, `server`), an open bill, seated guests or open orders. |
| GET | `/vendor/floor` | tables.seat / view / sessions_view / waitlist, reservations.check_in, service.view_assigned | `floor` | The host's board: `tables[] { id, label, area, capacity, state: available|occupied|reserved|unavailable, session, next_reservation }`, `counts`, `waitlist`, `arrivals` (today's bookings), `servers`. A server with only service.view_assigned sees their own tables. |
| GET / POST | `/vendor/table-sessions` | view: tables.sessions_view / view / seat, service.view_assigned; seat: tables.seat | `tableSessions / seatGuests` | List: live visits (`?status=closed&from=` for history, `?mine=true`). Seat: `{ table_id, guest_count, customer_name, customer_phone, server_id, waitlist_id, notes, allow_over_capacity, ignore_reservation }`; `409 TABLE_OCCUPIED`, `TABLE_TOO_SMALL`, `TABLE_RESERVED`, `TABLE_UNAVAILABLE`. One live visit per table. |
| GET / PATCH | `/vendor/table-sessions/:id` | as above | `tableSession / updateTableSession` | A visit: `status: open|active|awaiting_payment|closing|closed`, `guest_count`, `server`, orders, `balance_due_rwf`, `invoice`, `ready_items`, `open_flags`, `packing_open`, `open_requests`, `can_close`, `blockers[] { code, message }`. PATCH `{ guest_count, customer_name, customer_phone, notes }`. |
| PUT | `/vendor/table-sessions/:id/server` | service.assign_servers (changing it: service.transfer_servers) / tables.seat | `setSessionServer` | `{ server_id }` (null = nobody); the visit's open orders follow. |
| POST | `/vendor/table-sessions/:id/transfer` | tables.transfer_sessions | `moveGuests` | `{ table_id }` of a free table; the visit, its open orders and its bill move. |
| GET | `/vendor/table-sessions/:id/menu` | service.order_for_guests | `tableSessionMenu` | The same menu the guests see at the table. |
| POST | `/vendor/table-sessions/:id/orders` | service.order_for_guests | `orderForTable` | `{ items: [{ menu_item_id, quantity, option_ids, note, takeaway }], note }`, priced by the server like a QR order, on the visit's bill. Recorded as `source: waiter` with `placed_by` (orders for one guest's seat use `/vendor/waiter/...`). `takeaway: true` items are billed and go to the packing station when ready. |
| GET | `/vendor/waiter/tables` | service.order_for_guests | `waiterTables` | Take customer order, step 1: active tables `{ id, label, area, seats, seats_taken, server, mine, can_order }`. `can_order: false` for a server's colleague's table. |
| GET | `/vendor/waiter/tables/:id/seats` | service.order_for_guests | `waiterSeats` | Step 2: `{ table, table_session_id, server, can_order, seats: [{ seat_number, is_active, status: available|occupied|order_placed|preparing|ready|served|payment_pending|paid|unavailable, status_label, customer_session_id, guest_name, assignment_method: qr|manual|waiter|null, started_at, balance_rwf, paid_rwf, payment_status, orders: [{ id, order_number, status, status_label, source, placed_by, total_rwf, payment_status, items: [{ name, quantity, options, note, department_name, service_status, service_status_label }] }] }] }`. Each seat shows only its own guest's orders and balance. |
| GET | `/vendor/waiter/tables/:id/menu` | service.order_for_guests | `waiterMenu` | The same menu the table's guests see (dishes, options, prices, departments). |
| POST | `/vendor/waiter/tables/:id/seats/:seat/orders` | service.order_for_guests | `waiterOrder` | `{ idempotency_key (16-128 safe chars, one per order; reuse it to retry), customer_session_id (the seat's session the server saw, or null for a free seat), items: [{ menu_item_id, quantity, option_ids, note, takeaway }], note, guest_name, expected_subtotal_rwf }`. Uses the seat's existing session (QR, typed or assigned) or opens one through the same atomic seat claim (`assignment_method: waiter`). A normal dine-in order: priced on the server, one ticket per department, billed to that seat; `source: waiter`, `placed_by` the server. Returns `201 { already_submitted, order, seat }`; a repeated key returns the same order (`already_submitted: true`). Errors: `404 TABLE_NOT_FOUND`, `404 SEAT_NOT_FOUND`, `409 TABLE_INACTIVE`, `409 SEAT_UNAVAILABLE`, `409 SEAT_CHANGED` (the seat's guest changed since the server looked: never ordered for someone else), `409 PRICES_CHANGED` (`details.subtotal_rwf`), `409 CART_ITEM_UNAVAILABLE`, `409 OPTION_UNAVAILABLE`, `409 SEAT_PAYMENT_PENDING`, `409 IDEMPOTENCY_KEY_REUSED`, `403 NOT_YOUR_TABLE`. Nothing is created when it fails. |
| POST | `/vendor/table-sessions/:id/close` | tables.close_sessions / reservations.manage_sessions | `closeTableSession` | Checks the kitchen's `session_close` rules; `409 SESSION_NOT_READY` with `details.blockers` (`orders_open`, `unpaid`, `packing_open`, `requests_resolved`). `{ override: true, reason }` needs tables.session_override and is kept on the record. An unpaid bill stays outstanding (never marked paid). |
| GET / POST / PATCH | `/vendor/waitlist(/:id)` | tables.waitlist / tables.seat | `waitlist / addToWaitlist / updateWaitlist` | `{ name, phone, party_size, quoted_minutes, notes }`; PATCH `{ status: left }` (seating is done with `waitlist_id`). |
| GET | `/vendor/packing` | packing.view | `packing` | `?kind=leftover|takeaway|delivery|pickup`, `?status=done`. Tasks `{ kind, items, instructions, status: requested|packed|handed_over|cancelled, issue, order_number, table_label }`. |
| POST | `/vendor/packing/:id/pack, /handover, /issue` | packing.pack / packing.handover (or service.request_packing) / packing.report_issue | `packTask / handOverTask / packingIssue` | Packing a delivery order dispatches it. Handing over takeaway items marks them `handed_over`. `/issue` `{ issue, cancel? }` (leftovers and takeaway can be withdrawn; their items go back to the table). |
| POST | `/vendor/orders/:id/leftovers` | service.request_packing / packing.pack | `packLeftovers` | `{ item_ids?, instructions }`: the guest's own food, never charged again. |
| POST | `/vendor/orders/:id/takeaway` | orders.change_fulfillment / service.request_packing | `toTakeaway` | `{ item_ids? }`: these items of a dine-in order are taken away instead; same bill, nothing added. |
| GET | `/vendor/orders/:id/packing` | packing.view / service.request_packing / service.view_assigned | `orderPacking` |  |
| GET | `/vendor/deliveries` | delivery.view_orders / assign / create / change / track, or delivery.drive | `deliveries` | A coordinator: every delivery order with `courier_status`, `packing`, `couriers[] { active_deliveries }` and `counts`. A driver (delivery.drive only, or `?mine=true`): only their own deliveries, with the address and items but no money. |
| POST | `/vendor/kitchen/orders/:o/tickets/:t/flags` | kitchen.flag_issues (department) | `flagTicket` | `{ kind: delayed|unavailable|assistance, note, item_ids?, minutes? (delayed, 1-180) }`; alerts the server and the floor. `delayed` and `unavailable` also tell the customer (an `issue` on the order, and a notification for app customers); for `unavailable` the customer chooses, and the department and server hear the answer. |
| POST | `/vendor/kitchen/orders/:o/tickets/:t/flags/:index/resolve` | kitchen.flag_issues / service.view_assigned / orders.edit | `resolveTicketFlag` |  |
| GET / POST / PATCH / DELETE | `/vendor/promotions(/:id)` | promotions.* (+ codes / campaigns / products / departments) | `promotions …` | Codes and automatic campaigns on table bills. |
| GET / POST | `/vendor/inbox` | signed in / notifications.internal | `inbox / sendMessage` | `{ title, body, to: { all, role_ids, department_ids, staff_ids } }`. |
| POST | `/vendor/inbox/read-all, /vendor/inbox/:id/read` | signed in | `readAllMessages / readMessage` |  |
| GET / PUT | `/vendor/inbox/preferences` | notifications.preferences | `inboxPreferences / saveInboxPreferences` | `{ muted: [alert types] }`. |
| GET | `/vendor/team/queue` | signed in | `teamQueue` | Team inbox as an action queue: this person's department tickets. `{ groups: { new, preparing, ready, declined, done }, counts: { new, preparing, ready, declined, done, open, needs_action }, server_time }`. A ticket: `{ id, order_id, order_number, code, kind, department { id, name }, status: new\|preparing\|ready\|picked_up\|served\|declined, ticket_status, destination { kind: table\|pickup\|delivery, label, table_label, seat_number, at }, items [{ id, name, quantity, options, note, takeaway, service_status }], note, other_parts [{ department_name, status }], waiter { id, name }\|null, paused, created_at, accepted_at, accepted_by, ready_at, picked_up_at, picked_up_by, served_at, declined { reason, reason_label, note, at, by }\|null, actions [] }`. Who sees what: department staff their departments' tickets; waiters ready dine-in tickets at their tables (or tables nobody looks after); managers (administrators, or holders of kitchen.assign_tasks / orders.cancel / orders.assign_employees) everything. `actions` (main one first) are the only buttons to show: accept, decline, ready, pick_up, serve, reopen, reassign, override. `needs_action` is the sidebar badge. |
| PATCH | `/vendor/team/tickets/:order_id/:ticket_id/accept` | per ticket (`actions`) | `ticketAction` | Accept & start: one conditional update, so of two people at once one wins; the other gets `409 TICKET_ALREADY_ACCEPTED` "Already accepted by <name>" (`details.accepted_by`). Goes on to preparing when the department's workflow has it. Returns `{ ticket, order_status }`. |
| PATCH | `/vendor/team/tickets/:order_id/:ticket_id/decline` | per ticket | `ticketAction` | `{ reason: out_of_stock\|too_busy\|other, note }` (note required with other). The ticket waits as `declined` (the order stays open and can't become ready) and every manager gets a `ticket_declined` alert that can't be muted. |
| PATCH | `/vendor/team/tickets/:order_id/:ticket_id/ready` · `/pick-up` · `/serve` | per ticket | `ticketAction` | Mark ready (the department); the waiter takes it from the counter, then serves it (dine-in; completes the order when everything is served). Same payment rules and table ownership as the service board. |
| PATCH | `/vendor/team/tickets/:order_id/:ticket_id/reassign` · `/override` | managers | `ticketAction` | reassign `{ staff_id? }`: a declined ticket opens again as new (and, optionally, goes to one person). override `{ status: new\|preparing\|ready\|served\|cancelled, note }`: any stage (cancelled drops that part from the bill, as cancelling a ticket does). |
| GET | `/vendor/team/notifications` | signed in | `teamNotifications` | The bell: `?filter=all\|messages\|alerts&page&limit` → `{ items: [{ id, kind, alert_type, title, body, link, from, read, created_at }], unread_count, meta }`. Messages and alerts only (payments, low stock, bookings, ready food, declines); order tickets are the queue's, and new orders no longer create an inbox alert. |
| GET | `/vendor/team/notifications/unread-count` | signed in | `teamUnreadCount` | `{ unread_count }`. |
| POST | `/vendor/team/notifications/read-all, /vendor/team/notifications/:id/read` | signed in | `readAllTeamNotifications / readTeamNotification` |  |
| GET | `/vendor/events` | signed in | `useVendorRealtime` | Live channel (server-sent events; send the token in the `Authorization` header, never the URL): `event: ticket` `{ type, order_ids, at }` when orders change, `event: notification` when a team message or alert arrives, when a kitchen notification (`/vendor/notifications`) is created, and when either kind is marked read or read-all (the bell and the Inbox re-read both lists). Events only say what changed: re-read through the endpoints above. In memory, one server; a client that can't connect keeps polling. |
| POST | `/vendor/staff/:id/invite` | staff.invite | `inviteStaff` | Sends a new username/password by SMS/email; returns them once. |
| POST | `/vendor/staff/:id/sign-out` | audit.revoke_sessions | `signOutStaff` |  |
| GET / POST / PATCH / DELETE | `/vendor/shifts(/:id)` | staff.schedules (everyone sees their own) | `shifts …` |  |
| GET / PATCH / DELETE | `/vendor/attendance(/:id)` | staff.attendance | `attendance / editAttendance / deleteAttendance` | List query: `from`, `to`, `staff_id`, `status` (late, early, on_time, unscheduled, left_early, overtime). Entries carry `expected_start`, `expected_end`, `schedule_source` (shift\|work_hours), `in_status` (+`_label`), `out_status` (+`_label`), `late_minutes`, `early_minutes`, `left_early_minutes`, `overtime_minutes`, `clocked_in_by`, `clocked_out_by`. Editing works the statuses out again. |
| POST | `/vendor/attendance` | staff.attendance | `addAttendance` | `{ staff_id, clock_in_at, clock_out_at?, note }`: a forgotten clocking (`409 ATTENDANCE_OVERLAP`). |
| GET | `/vendor/attendance/board` | staff.attendance | `attendanceBoard` | `?date=YYYY-MM-DD` (Rwanda day, default today): `{ date, today, counts, staff: [{ staff_id, name, roles, expected, entries, status: working\|done\|due\|missing\|absent\|off, status_label, worked_minutes, can_clock_in, can_clock_out }] }`. |
| POST | `/vendor/attendance/staff/:staffId/clock-in`, `/clock-out` | staff.attendance | `clockInFor / clockOutFor` | A manager clocks someone in or out from the table. |
| GET / POST | `/vendor/attendance/me, clock-in, clock-out` | signed-in employee | `myAttendance / clockIn / clockOut` | Compared with their dated shift, else their regular hours: late after 10 min, early 30+ min before; left early 5+ min before the end, overtime 15+ min after. `me` also returns `expected`. |
| GET | `/vendor/work-hours` | staff.schedules | `workHours` | `{ days, staff: [{ staff_id, name, job_title, is_active, work_hours }] }`. |
| PUT | `/vendor/staff/:staffId/work-hours` | staff.schedules | `setWorkHours` | `{ work_hours: [{ day: 0-6 (Sunday first), start: 'HH:MM', end: 'HH:MM' }] }`, one per day; an end before the start runs past midnight; `[]` clears. |
| PATCH / DELETE | `/vendor/menu/categories/:id` | menu.categories_edit / menu.categories_delete | `renameMenuCategory / deleteMenuCategory` | Only categories this kitchen created, while no other kitchen uses them. |
| POST / GET | `/tables/:token/requests` | Public | `sendTableRequest / fetchTableRequests` | `{ kind: call_waiter|request_bill|other, note }`. Staff alerts: `call_waiter` and `request_bill` go to the table's server (the visit's server, else the table's `assigned_staff_id`; every server holding `service.customer_requests` when there is none), and `request_bill` also to everyone with `invoices.process_payment`; `other` goes to everyone with `service.customer_requests`. |
| POST | `/tables/:token/orders/:id/feedback` | Public (X-Guest-Key) | `sendTableFeedback` | `{ rating 1-5, comment, is_public }`, once. |
| POST | `/tables/:token/orders/:id/changes` | Public (X-Guest-Key) | `changeTableOrderItem` | Same as `POST /orders/:orderId/changes` for a table guest; taking off the order's only dish cancels it (`result: cancelled`). Returns `{ order, change_result }`. Limited per table on each network. |
| POST | `/tables/:token/orders/:id/issues/:issueId/respond` | Public (X-Guest-Key) | `respondTableIssue` | `{ choice: remove|swap|cancel }` (what the issue offers): the dish comes off the bill; `swap` means the guest orders something else; when nothing is left the order is cancelled. |

Servers (service.view_assigned without tables.seat, service.assign_servers, service.transfer_servers, orders.assign_employees, tables.session_override, orders.accept or orders.cancel) act only at their own tables: `POST /vendor/table-sessions/:id/orders`, its menu, `PATCH /vendor/table-sessions/:id`, staff item edits, `POST /vendor/service/orders/:id/collect|serve` and `PATCH /vendor/service/requests/:id` answer `403 NOT_YOUR_TABLE` for someone else's table; a table with no server becomes theirs. The cashier (invoices.process_payment) can close bill requests.

Operations settings (`PUT /vendor/operations`) also take `require_packing`, `session_close { orders_complete, paid, packing_resolved, requests_resolved }` and `reservations { enabled_online, require_confirmation, duration_minutes, buffer_minutes, max_party, deposit_per_guest_rwf (reservations.deposits), refund_deposit_hours, keep_deposit_on_no_show, preorders, reminder_minutes }`. Alert types add `floor`, `packing`, `deliveries`, `store` and `programme_applications`. `/vendor/workspace` `counts` add `live_tables`, `to_pack`, `bookings_to_confirm`, `waiting_list`, `my_tables`, `my_deliveries`, `deliveries_to_take` (deliveries waiting for one of the kitchen's couriers), `new_store_orders` (store parts nobody confirmed: the dashboard rings for them and for `deliveries_to_take` like `new_work`), `store_to_pack` and `applications_to_review`. `GET /vendor/deliveries` rows add `offer_until`, `can_take`, `can_assign`, `can_release` (and `delivery_fee_rwf` for coordinators); `courier_status` may be `offered_to_couriers`. Turning the store or programmes module on adds its starting roles (Store Manager, Store Staff; Programmes Manager, Instructor / Trainer) to the kitchen's roles once. Reports add `operations { floor (visits, guests, table use), reservations (by status, attendance, deposits), service (wait to serve, packing), deliveries (kitchen couriers) }`. Customer tracking (`GET /orders/:id/track`) adds `kitchen_courier { name, status }` and `packing { status }`. Invoices may be `partially_refunded`.

The permission list is in 21 groups (`GET /vendor/permissions`). The same response has `routes`: for every kitchen route, the permissions it accepts (`{ "POST /vendor/inventory/:item_id/adjust": ["inventory.adjust", …] }`, `[]` = any kitchen session, `["admin"]` = administrators), read from the routes themselves; the website shows a button only when the person holds one of them (`allowed()` in `VendorContext`). Anyone holding any permission of an area sees that area's list (menu, stock, staff, customers, reservations, promotions). Orders' and tickets' `allowed_next_statuses` are only the steps this person may take; vendor orders add `can_hand_over`; staff whose `orders.view` is limited to departments (and who hold no whole-order permission) get only orders with their dishes, marked `department_only: true`, with only their `items` and `tickets`, no `*_rwf` amounts, no `allowed_next_statuses` (they move their ticket in `/vendor/kitchen/queue`; `PATCH /vendor/orders/:id/status` is refused), and leave out `commission_*` / `vendor_payout_rwf` for staff without a money permission. `GET /vendor/invoices/:id/document?kind=invoice|receipt[&download=true]` returns a printable page (invoices.print / download / receipts, or a cashier's payment permissions; a receipt once something is paid). Orders carry `prep_minutes`: the slowest dish's own preparation time (`preparation_time_minutes`, the kitchen's default for dishes without one); storefront dishes carry their own `estimated_prep_time`.

 Permissions marked `admin_only` (creating and editing roles, giving permissions and roles, choosing managers and administrators, the wallet) are only ever held by kitchen administrators. `/vendor/workspace` also returns `clock` and `counts.requests` / `counts.inbox`; `/tables/:token` returns `promotions`; `/vendors/:vendorId` returns `reviews`.

## Delivery worker app

Called from `src/api/driverApi.js` (27 endpoints). The function names are in that file; each one shows the exact body it sends and how it reads the response.

### /driver/auth

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/driver/auth/me` | Delivery worker | `me` |  |
| POST | `/driver/auth/register` | Public | `register` |  |
| POST | `/driver/auth/send-otp` | Public | `sendLoginOtp` |  |
| POST | `/driver/auth/verify-otp` | Public | `verifyLoginOtp` |  |

### /driver/availability

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| PATCH | `/driver/availability` | Delivery worker | `setAvailability` |  |

### /driver/deliveries

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/driver/deliveries/:deliveryId/navigation` | Delivery worker | `navigation` | Route + turn-by-turn steps to the kitchen, then the customer. |
| POST | `/driver/deliveries/:id/accept` | Delivery worker | `acceptDelivery` |  |
| POST | `/driver/deliveries/:id/confirm-delivery` | Delivery worker | `confirmDelivery` |  |
| POST | `/driver/deliveries/:id/reject` | Delivery worker | `rejectDelivery` |  |
| PATCH | `/driver/deliveries/:id/status` | Delivery worker | `updateStatus` |  |
| GET | `/driver/deliveries/active` | Delivery worker | `active` |  |
| GET | `/driver/deliveries/available` | Delivery worker | `available` |  |
| GET | `/driver/deliveries/earnings` | Delivery worker | `earnings` |  |
| GET | `/driver/deliveries/history` | Delivery worker | `history` |  |

### /driver/location

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| PATCH | `/driver/location` | Delivery worker | `updateLocation` | heading (degrees), speed_mps and accuracy_m are optional GPS extras. |

### /driver/notifications

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/driver/notifications` | Delivery worker | `notifications` |  |
| POST | `/driver/notifications/:id/read` | Delivery worker | `markNotificationRead` |  |
| POST | `/driver/notifications/read-all` | Delivery worker | `markAllNotificationsRead` |  |

### /driver/profile

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| PATCH | `/driver/profile` | Delivery worker | `updateProfile` |  |

### /driver/stats

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/driver/stats` | Delivery worker | `stats` |  |

### /driver/support

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/driver/support` | Delivery worker | `markAllNotificationsRead` |  |
| POST | `/driver/support` | Delivery worker | `markAllNotificationsRead` |  |
| GET | `/driver/support/:id` | Delivery worker | `markAllNotificationsRead` |  |
| POST | `/driver/support/:id/messages` | Delivery worker | `markAllNotificationsRead` |  |
| GET | `/driver/support/unread-count` | Delivery worker | `markAllNotificationsRead` |  |

### /driver/wallet

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/driver/wallet` | Delivery worker | `wallet` | Wallet: balance from completed deliveries, withdrawals to mobile money. |
| POST | `/driver/wallet/withdrawals` | Delivery worker | `requestWithdrawal` |  |

## Admin panel

Called from `src/api/adminApi.js` (91 endpoints). The function names are in that file; each one shows the exact body it sends and how it reads the response.

### /admin/actions

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/admin/actions` | Admin | `listActions` |  |

### /admin/analytics

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/admin/analytics/overview` | Admin | `analyticsOverview` |  |
| GET | `/admin/analytics/payouts` | Admin | `analyticsPayouts` |  |
| GET | `/admin/analytics/sales` | Admin | `analyticsSales` |  |

### /admin/auth

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| POST | `/admin/auth/2fa/disable` | Admin | `disableTwoFactor` |  |
| POST | `/admin/auth/2fa/enable` | Admin | `enableTwoFactor` |  |
| POST | `/admin/auth/2fa/start` | Admin | `startTwoFactor` |  |
| POST | `/admin/auth/action-code` | Admin | `sendActionCode` |  |
| POST | `/admin/auth/change-password` | Admin | `changePassword` |  |
| GET | `/admin/auth/invitations/:token` | Public | `getInvitation` | Invitation link (no sign-in) |
| POST | `/admin/auth/invitations/:token/accept` | Public | `acceptInvitation` |  |
| POST | `/admin/auth/login` | Public | `login` |  |
| GET | `/admin/auth/me` | Admin | `me` |  |
| POST | `/admin/auth/verify-2fa` | Public | `verifyTwoFactor` | SMS codes: second sign-in step, setup, and codes confirming money actions. |

### /admin/categories

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/admin/categories` | Admin | `listCategories` |  |
| POST | `/admin/categories` | Admin | `createCategory` |  |
| PUT | `/admin/categories/:id` | Admin | `updateCategory` |  |
| PATCH | `/admin/categories/reorder` | Admin | `reorderCategories` |  |

### /admin/chats

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/admin/chats` | Admin | `listChats` | Customer–kitchen chats, read only. |
| GET | `/admin/chats/:id` | Admin | `getChat` |  |

Direct chats (My Neighbour) never appear here.

### /admin/neighbour

Only what someone reported (a copy of that one message), never the whole chat. Decisions are in the audit log.

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/admin/neighbour/reports` | Admin (`neighbour:read`) | `neighbourReports` | `status` (`open` \| `actioned` \| `dismissed`), `page`, `limit`. |
| POST | `/admin/neighbour/reports/:id/resolve` | Admin (`neighbour:write`) | `resolveNeighbourReport` | `{ action: dismiss \| warn \| restrict, days (1–90, restrict), note?, remove_post? }` (`remove_post: true` takes down a reported post; reports list `post_id` and a copy with `message.kind: 'post'`). Restrict: no new messages until then. **409** `REPORT_CLOSED`. |
| POST | `/admin/neighbour/reports/:id/lift-restriction` | Admin (`neighbour:write`) | `liftNeighbourRestriction` |  |
| GET | `/admin/neighbour/service-bookings` | Admin (`neighbour:read`) | `serviceBookings` | Nearby service bookings: `status?`, `q?` (reference or service), `kind?` (service \| rental), `disputed=true` (rentals whose charges are disputed), `page`. `{ items: [booking + provider_earning_rwf, platform_fee_rwf, payment_phone], meta }`. |
| GET | `/admin/neighbour/service-catalog` | Admin (`neighbour:read`) | `serviceCatalog` | `{ categories: [category + active], templates: [template + active, sort], settings: { custom_services, quotations, multi_service, teams, discounts, currencies: [{ code, rwf_per_unit, active, updated_at }] }, pricing_models }`. |
| POST | `/admin/neighbour/service-categories` | Super admin | `createServiceCategory` | `{ key (a-z 0-9 _), name, icon?, description?, sort?, pricing_models?, allow_custom?, active? }`. **201** `{ category }`; **409** `CATEGORY_EXISTS`. |
| PUT | `/admin/neighbour/service-categories/:key` | Super admin | `updateServiceCategory` | Any create field but `key`. `active: false` hides the category and its services. `{ category }`. |
| POST | `/admin/neighbour/service-templates` | Super admin | `createServiceTemplate` | `{ category, name, description?, duration_minutes, pricing, option_groups?, add_ons?, quantities?, requirements?, sort?, active? }`, validated like a provider's service. **201** `{ template }`. |
| PUT | `/admin/neighbour/service-templates/:id` | Super admin | `updateServiceTemplate` | Any create field. A change to the service bumps `version`; services already added keep their copy. `{ template }`. |
| PUT | `/admin/neighbour/service-settings` | Super admin | `updateServiceSettings` | Any of `custom_services`, `quotations`, `multi_service`, `teams`, `discounts` (true \| false; off: no discount applies and providers cannot add one, bookings keep their price), `car_rental` (off: no browsing, listing or new rentals), `car_rental_review` (on: new cars wait for KitchenLink), and `currencies: [{ code (USD, EUR, GBP, KES, UGX, TZS, BIF, CDF, ZAR, AED, CNY, INR), rwf_per_unit (RWF for one unit), active? }]` (at most 10; the whole list; **400** with `details['currencies.N.code' \| 'currencies.N.rwf_per_unit']`). `{ settings }`. |
| GET | `/admin/neighbour/custom-services` | Admin (`neighbour:read`) | `customServices` | Services providers made themselves: `review?` (pending \| kept \| paused), `page`. `{ services: [listing + review: { status, note, at }], meta }`. |
| POST | `/admin/neighbour/custom-services/:id/review` | Super admin | `reviewCustomService` | `{ decision: keep \| pause, note (required to pause; the provider sees it) }`. Pausing switches the service off until KitchenLink lets it back. `{ service }`. |
| GET | `/admin/neighbour/rentals/vehicles` | Admin (`neighbour:read`) | `rentalVehicles` | Rental cars: `review?` (pending \| active \| paused), `q?` (car, place or plate), `page`. `{ items: [vehicle + owner fields + rentals_count, created_at], meta, settings: { car_rental, car_rental_review } }`. |
| POST | `/admin/neighbour/rentals/vehicles/:id/review` | Super admin | `reviewRentalVehicle` | `{ decision: activate \| pause, note (required to pause; the owner sees it) }`. `{ vehicle }`. |
| POST | `/admin/neighbour/rentals/bookings/:id/resolve` | Admin (`neighbour:write`) | `resolveRentalCharges` | `{ charges_rwf (0 to the charges asked for), note }`: settles a returned rental's charges; the owner keeps that amount, the rest of the deposit goes back. `{ booking }`. |
| GET | `/admin/neighbour/service-payouts` | Admin (`payouts:read`) | `servicePayouts` | `status` (processing \| completed \| failed). `{ items: [{ id, provider: { handle, display_name, balance_rwf }, amount_rwf, phone, status, reference, failure_reason, created_at, processed_at }] }`. |
| POST | `/admin/neighbour/service-payouts/:id/complete` | Admin (`payouts:write`) | `completeServicePayout` | `{ reference }` (required). **409** `INVALID_TRANSITION`. |
| POST | `/admin/neighbour/service-payouts/:id/fail` | Admin (`payouts:write`) | `failServicePayout` | `{ reason }`: the amount goes back to the provider's balance. |

### /admin/commissions

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/admin/commissions` | Admin | `listCommissions` |  |
| POST | `/admin/commissions` | Admin | `createCommission` |  |
| DELETE | `/admin/commissions/:id` | Admin | `deleteCommission` |  |
| PUT | `/admin/commissions/:id` | Admin | `updateCommission` |  |

### /admin/complaints

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/admin/complaints` | Admin | `listComplaints` |  |
| POST | `/admin/complaints` | Admin | `createComplaint` |  |
| GET | `/admin/complaints/:id` | Admin | `getComplaint` |  |
| PATCH | `/admin/complaints/:id` | Admin | `updateComplaint` |  |

### /admin/consent-requests

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/admin/consent-requests` | Admin (`vendors:read`) | `consentRequests` | `?status&kind&vendor_id&page&limit` → `{ requests (with vendor_name), needs_review: [{ vendor_id, name, vendor_type, source }], meta }`. `needs_review` lists kitchens taking nationwide orders without recorded consent. |
| POST | `/admin/consent-requests/:id/withdraw` | Admin (`vendors:write`) | `withdrawConsentRequest` | `{ note? }` → `{ request }`. Only a pending request (`409 CONSENT_REQUEST_CLOSED`). |

### /admin/dashboard

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/admin/dashboard/overview` | Admin | `dashboard` |  |

### /admin/deliveries

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/admin/deliveries/:deliveryId/live` | Admin | `deliveryLive` | One delivery's rider position, route and ETA. |
| GET | `/admin/deliveries/live` | Admin | `liveDeliveries` |  |

### /admin/grocery

Grocery shops themselves are managed with the other sellers: `GET /admin/vendors?service=food|grocery`.

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/admin/grocery/products` | Admin (`vendors:read`) | `groceryProducts` | Query `search`, `status`, `shop_id`. `{ shops, items: [{ id, name, brand, shop, status, price_rwf, step_label, stock_label, image_url, updated_at }] }`. |
| PATCH | `/admin/grocery/products/:id` | Admin (`vendors:write`) | `setGroceryProductStatus` | `{ status: archived\|published, reason }` (reason needed to hide; the shop is told). Logged. |

### /admin/taxi

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/admin/taxi/drivers` | Admin (`drivers:read`) | `adminTaxiApi.drivers` | Query `status&search`. `{ items, counts }`. |
| GET | `/admin/taxi/drivers/:id` | Admin (`drivers:read`) | `adminTaxiApi.driver` | With `documents[]` and `journeys`. |
| GET | `/admin/taxi/drivers/:id/documents/:index` | Admin (`drivers:read`) | `adminTaxiApi.documentUrl` | The private file (licence, ID, registration). |
| GET | `/admin/taxi/overview` | Admin (`drivers:read`) | `adminTaxiApi.overview` | Counts, the money (held, owed to drivers, fees, payouts) and the rules. |
| GET | `/admin/taxi/journeys` | Admin (`drivers:read`) | `adminTaxiApi.journeys` | Query `status`; with the driver and their last position. |
| GET | `/admin/taxi/bookings` | Admin (`drivers:read`) | `adminTaxiApi.bookings` | Query `status` (e.g. `disputed`); with both people, money, history and messages. |
| POST | `/admin/taxi/bookings/:id/resolve` | Admin (`refunds:write`) | `adminTaxiApi.resolve` | `{ outcome: completed\|no_show\|cancelled, refund_rwf (≤ paid − refunded), note }`. The refund comes back from the driver's share and the platform fee in proportion. Logged. |
| GET | `/admin/taxi/reports` | Admin (`complaints:read`) | `adminTaxiApi.reports` | Urgent first. |
| POST | `/admin/taxi/reports/:id` | Admin (`complaints:write`) | `adminTaxiApi.updateReport` | `{ status: reviewing\|resolved, resolution }`. |
| GET | `/admin/taxi/payouts` | Admin (`payouts:read`) | `adminTaxiApi.payouts` | Query `status=processing\|completed\|failed`. |
| POST | `/admin/taxi/payouts/:id/complete` | Admin (`payouts:write`) | `adminTaxiApi.completePayout` | `{ reference }` required: never marked sent without it. |
| POST | `/admin/taxi/payouts/:id/fail` | Admin (`payouts:write`) | `adminTaxiApi.failPayout` | `{ reason }`; the amount returns to the driver's balance. |
| POST | `/admin/taxi/drivers/:id/review` | Admin (`drivers:write`) | `adminTaxiApi.review` | `{ decision: approve\|reject\|suspend\|reinstate, reason }` (reason needed to reject or suspend). Logged; the driver is told. |

### /admin/drivers

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/admin/drivers` | Admin | `listDrivers` |  |
| GET | `/admin/drivers/:id` | Admin | `getDriver` |  |
| PATCH | `/admin/drivers/:id/status` | Admin | `setDriverStatus` |  |
| GET | `/admin/drivers/counts` | Admin | `driverCounts` |  |

### /admin/notifications

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/admin/notifications` | Admin | `listNotifications` |  |
| POST | `/admin/notifications/:id/read` | Admin | `markNotificationRead` |  |
| POST | `/admin/notifications/read-all` | Admin | `markAllNotificationsRead` |  |

### /admin/operations

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/admin/operations/delivery-timing` | Admin | `deliveryTiming` |  |
| PUT | `/admin/operations/delivery-timing` | Admin | `saveDeliveryTiming` |  |
| GET | `/admin/operations/late-pickups` | Admin | `latePickups` |  |
| GET | `/admin/operations/live-map` | Admin | `liveMap` | Operations: live map, late pickups, rules in force. |
| GET | `/admin/operations/rules` | Admin | `operationsRules` |  |
| PUT | `/admin/operations/rules` | Admin | `saveOperationsRules` | Dispatch and customer-pickup rules (notification radius, re-offer interval...). |

### /admin/orders

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/admin/orders` | Admin | `listOrders` |  |
| GET | `/admin/orders/:id` | Admin | `getOrder` |  |
| POST | `/admin/orders/:id/cancel` | Admin | `cancelOrder` |  |
| GET | `/admin/orders/:id/nearby-drivers` | Admin | `nearbyDrivers` | Delivery workers near the kitchen, for support to call before reassigning. |
| POST | `/admin/orders/:id/reassign-driver` | Admin | `reassignDriver` |  |
| PATCH | `/admin/orders/:id/status` | Admin | `updateOrderStatus` |  |

### /admin/payments

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/admin/payments` | Admin | `listPayments` |  |
| GET | `/admin/payments/summary` | Admin | `paymentSummary` |  |

### /admin/payouts

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/admin/payouts` | Admin | `listPayouts` |  |
| PATCH | `/admin/payouts/:id` | Admin | `updatePayout` |  |
| GET | `/admin/payouts/balances` | Admin | `payoutBalances` |  |
| GET | `/admin/payouts/summary` | Admin | `payoutSummary` |  |

### /admin/platform

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/admin/platform/owner` | Owner | `ownerOverview` | The owner's platform money (super admin only). |
| POST | `/admin/platform/owner/adjustments` | Owner | `ownerAdjustment` |  |
| POST | `/admin/platform/owner/destinations` | Owner | `ownerAddDestination` |  |
| POST | `/admin/platform/owner/destinations/:id/remove` | Owner | `ownerRemoveDestination` |  |
| PUT | `/admin/platform/owner/payout-settings` | Owner | `ownerSavePayoutSettings` |  |
| POST | `/admin/platform/owner/reconciliations` | Owner | `ownerReconciliation` |  |
| POST | `/admin/platform/owner/withdrawals` | Owner | `ownerWithdraw` |  |
| POST | `/admin/platform/owner/withdrawals/:id/cancel` | Owner | `ownerCancelWithdrawal` |  |
| POST | `/admin/platform/owner/withdrawals/:id/complete` | Owner | `ownerCompleteWithdrawal` |  |
| GET | `/admin/platform/transactions` | Admin | `platformTransactions` |  |
| GET | `/admin/platform/wallet` | Admin | `platformWallet` | The platform's money books (finance role). `books.host_payable_rwf`: paid in by businesses for their hosts and not yet paid out (part of the cash; host payouts are cash out). |

### /admin/popularity

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| POST | `/admin/popularity/recalculate` | Owner | — | Recalculates every dish's popularity score and badges now (the server also does it every `POPULARITY_INTERVAL_MINUTES`). Answers `{ popularity: { dishes_scored, popular, best_seller_id, kitchen_best_sellers, cart_adds_counted, updated_at } }`; 409 `RECALCULATION_RUNNING` when a run is already going. Super admin only. |

### /admin/refunds

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/admin/refunds` | Admin | `listRefunds` |  |
| PATCH | `/admin/refunds/:id` | Admin | `updateRefund` |  |

### /admin/settings

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/admin/settings/approvals` | Admin | `approvalSettings` | Admin approval switch: `{ required, updated_at }`. Off (the default): new shops/restaurants, hosts, taxi drivers, business-type changes and host event checks are approved at once. |
| PUT | `/admin/settings/approvals` | Super admin | `saveApprovalSettings` | Body `{ required: boolean }`. Switching off also approves everything waiting; returns `released` counts (`businesses`, `hosts`, `taxi_drivers`, `type_changes`, `host_events`). Withdrawals are never auto-approved. Logged in the audit log. |
| GET | `/admin/settings/banks` | Admin | `bankFormats` | Banks for withdrawals and each bank's account-number length. |
| PUT | `/admin/settings/banks` | Admin | `saveBankFormats` |  |
| GET | `/admin/settings/delivery-fees` | Admin | `deliveryFees` | Delivery timing rules (warning / late charge / automatic reassign), in minutes. Delivery fee by distance ranges. |
| PUT | `/admin/settings/delivery-fees` | Admin | `saveDeliveryFees` |  |

### /admin/team

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/admin/team` | Admin | `listTeam` | Team (owner only) |
| DELETE | `/admin/team/:id` | Admin | `removeMember` |  |
| POST | `/admin/team/:id/deactivate` | Admin | `deactivateMember` |  |
| POST | `/admin/team/:id/reactivate` | Admin | `reactivateMember` |  |
| POST | `/admin/team/:id/resend-invitation` | Admin | `resendInvitation` |  |
| PATCH | `/admin/team/:id/role` | Admin | `changeMemberRole` |  |
| POST | `/admin/team/invitations` | Admin | `inviteMember` |  |

### /admin/users

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/admin/users` | Admin | `listUsers` |  |
| GET | `/admin/users/:id` | Admin | `getUser` |  |
| POST | `/admin/users/:id/erase` | Admin | `eraseCustomer` | Erases a customer's personal data on request (cannot be undone). |
| PATCH | `/admin/users/:id/status` | Admin | `setUserStatus` |  |

### /admin/vendors

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/admin/vendors` | Admin | `listVendors` |  |
| GET | `/admin/vendors/:id` | Admin | `getVendor` |  |
| POST | `/admin/vendors/:id/documents/review` | Admin | `reviewVendorDocuments` |  |
| GET | `/admin/vendors/:id/consent-requests` | Admin (`vendors:read`) | `vendorConsentRequests` | Same shape as `GET /admin/consent-requests`, for one kitchen. |
| POST | `/admin/vendors/:id/consent-requests` | Admin (`vendors:write`) | `proposeVendorChange` | `{ kind: 'vendor_type', proposed_value: '<type>', reason?, expires_in_days? (1–30, default 14) }` or `{ kind: 'nationwide', proposed_value: true, … }` → `201 { request }`. Nothing changes until the kitchen accepts. `409 CONSENT_REQUEST_PENDING` (one open request per kitchen and setting), `TYPE_REQUEST_PENDING` (the kitchen asked for a type itself), `ALREADY_OPTED_IN`. |
| PATCH | `/admin/vendors/:id/nationwide` | Admin | — | Always `403 CONSENT_REQUIRED`: send an invitation instead. |
| PATCH | `/admin/vendors/:id/status` | Admin | `setVendorStatus` |  |
| PATCH | `/admin/vendors/:id/type` | Admin | `setVendorType` | `{ decision: 'approve' \| 'reject' }` for the kitchen's own request only. Anything else is `403 CONSENT_REQUIRED` (propose the type to the kitchen instead). |
| GET | `/admin/vendors/counts` | Admin | `vendorCounts` |  |

## Optional kitchen modules

Called from `src/api/moduleApi.js` (`kitchenModulesApi`, `customerModulesApi`, `adminModulesApi`). The backend's `KITCHEN_MODULES.md` has the rules. Each kitchen turns these modules on itself: the product store, programmes & cohorts, and advanced reports. The platform can restrict a module for one kitchen or for everyone. Nothing that existed before changes: food ordering, the cart and the Reports page work as they did.

- A kitchen route of a module that is off answers `403 MODULE_DISABLED`. The same public or customer route answers `404 MODULE_DISABLED`.
- Payments and refunds on module records take the same in-person methods, permissions and `idempotency_key` rule as bills at the till.
- **One cart, one checkout, one order, one bill.** Store products go in the normal cart (`POST /cart` with `{ product_id, variant_id?, quantity }`; their lines have `item_type: 'product'`, `menu_item_id: null`, and are changed or removed with `PATCH` / `DELETE /cart/:id` using the line `id`). `POST /orders/checkout` takes dishes and products together: one order, one payment, one invoice. Order items carry `item_type`; products share a `kind: 'store'` ticket (confirmed, packed and made ready on the Store page) and go out with the order (pickup code or delivery). Stock is taken at checkout (409 `OUT_OF_STOCK`) and given back once if the order is cancelled.
- **Programme fees are invoices** (`kind: 'programme'`): paid, refunded and cancelled with the normal `/vendor/invoices/:id/...` endpoints, and listed with `GET /vendor/invoices?kind=programme`. Participants and applications carry `invoice_id`.

### Modules

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/vendor/modules` | Kitchen | `kitchenModulesApi.modules` | Every module with `available`, `active`, `settings`; `active` keys; `core` features. |
| PUT | `/vendor/modules/:key` | Kitchen administrator | `kitchenModulesApi.setModule` | `{ enabled?, settings? }`. 409 `MODULE_UNAVAILABLE` / `MODULE_REQUIRES` / `MODULE_IN_USE`. |
| GET | `/vendors/:vendorId/modules` | None | `customerModulesApi.kitchenModules` | `{ store, programmes }`: which tabs the kitchen page shows. |

### Product store (kitchen)

Permissions (server-checked, `src/config/kitchenAccess.js`): products and categories `products.view|create|update|delete|publish|manage_images|manage_variants|manage_selling_price|manage_availability`, `categories.view|create|update|delete`; stock `stock.view|add|remove|adjust|write_off|movements|thresholds`; orders `picking.view_tasks|confirm_items|report_unavailable|propose_substitution|complete`. The older `store.view`, `store.products` and `store.orders` still work: each grants the finer ones it covers. `PATCH /products/:id` checks each changed field (price → `manage_selling_price`, status → `publish` or `delete`, `low_stock_threshold` → `stock.thresholds`, variants, images, the rest → `update`); `/stock` checks the reason (`received`/`returned` → `stock.add`, `count` → `stock.adjust`, `damaged` → `stock.write_off`, `other` → `stock.add` or `stock.remove` by sign); a store ticket's `accepted`/`preparing` needs `picking.confirm_items`, `ready` needs `picking.complete`; replacing an unavailable item needs `picking.propose_substitution`.

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/vendor/store/categories` | Kitchen | `storeCategories` | `categories.view`, `products.view` |
| POST | `/vendor/store/categories` | Kitchen | `createStoreCategory` | `{ name, description? }`; `categories.create` |
| PATCH | `/vendor/store/categories/:id` | Kitchen | `updateStoreCategory` |  |
| DELETE | `/vendor/store/categories/:id` | Kitchen | `deleteStoreCategory` | Its products stay, uncategorised. |
| GET | `/vendor/store/products` | Kitchen | `products` | `search` (name, SKU, brand or exact barcode), `status`, `category_id`, `stock=low\|out`, `barcode`, `expiring=<days>` (a batch expires within), `promotion=on`. Staff products add `reserved` (steps held by orders not yet done), `on_hand` (`stock` + `reserved`), `tax_rate_percent`, `promo_price_rwf`, `promo_starts_at`, `promo_ends_at`, `batches: [{ id, variant_id, batch_number, expiry_date, days_to_expiry, quantity, written_off, received_at, purchase_order_id }]` (soonest expiry first), `next_expiry`, and `cost_price_rwf` only with `products.view_cost_price`. |
| GET | `/vendor/store/expiring` | Kitchen (`stock.view`) | `expiringBatches` | `?days=30`: batches expiring by then (or expired) not all written off, soonest first: `{ days, batches: [{ product_id, product_name, batch_id, batch_number, expiry_date, days_to_expiry, expired, received, not_written_off, not_written_off_label, in_stock_now }] }`. |
| GET | `/vendor/store/till/lookup` | Kitchen (`invoices.process_payment`, `invoices.cash` or `invoices.digital`) | `tillLookup` | `?code=` barcode or SKU of a published product or option: `{ product_id, variant_id, name, needs_variant, variants, price_rwf (now, promotions included), on_promotion, step_label, in_stock, left }`; 404 when nothing has it. |
| POST | `/vendor/store/till/sales` | Kitchen (same) | `tillSale` | `{ idempotency_key, lines: [{ product_id, variant_id?, quantity }], payments: [{ method: cash\|mobile_money\|card\|other, amount_rwf, reference? }], cash_tendered_rwf?, customer_name? }`. Needs the cashier's open till (`409 TILL_CLOSED`). Stock is taken like checkout; the payments must add up to the server's total (`400`, nothing taken); each method is checked like a bill payment (`invoices.cash` / `invoices.digital`). Creates an order (`source: counter`, no customer account, `status: delivered`, paid in person, no KitchenLink settlement) and a `counter` bill paid with in-person payments, so closing the till counts them. The same key again returns the same sale. Returns `{ order_id, order_number, total_rwf, payment_status, invoice_id, invoice_number, invoice_status, lines, payments, change_rwf }`. Till sales can come back through returns (`refund_via: till`); approving one records a cash refund on its bill, which the till counts. |
| GET / POST | `/vendor/store/stocktakes` | Kitchen (`stock.count`; list also `stock.approve_counts`) | `stocktakes` / `startStocktake` | Start: `{ category_id?, note? }` snapshots every product that counts stock (or one category): one line per product or option with `expected` = sellable stock + what open orders hold. One open stocktake per shop (`409 STOCKTAKE_OPEN`). Returns `{ id, number (ST-0001), status: counting\|submitted\|approved\|cancelled, lines: [{ id, name, expected, expected_label, counted, counted_label, difference, difference_label, counted_by, applied, difference_value_rwf? }], summary: { lines, counted, with_difference, difference_value_rwf? }, can_count, can_submit, can_approve, can_cancel, returned_note }` (values at cost only with `products.view_cost_price`). |
| GET | `/vendor/store/stocktakes/:id` | Kitchen | `stocktake` | As above. |
| PATCH | `/vendor/store/stocktakes/:id/counts` | Kitchen (`stock.count`) | `saveStocktakeCounts` | `{ counts: [{ line_id, counted }] }` whole steps; `null` clears. Only while `counting`. |
| POST | `/vendor/store/stocktakes/:id/submit` | Kitchen (`stock.count`) | `submitStocktake` | At least one line counted. Alerts whoever holds `stock.approve_counts`. |
| POST | `/vendor/store/stocktakes/:id/send-back` | Kitchen (`stock.approve_counts`) | `sendBackStocktake` | `{ note }`: back to counting. |
| POST | `/vendor/store/stocktakes/:id/approve` | Kitchen (`stock.approve_counts`) | `approveStocktake` | Not by the person who submitted it unless an administrator (`403 STOCKTAKE_SELF_APPROVAL`). Each counted line's difference is applied to the stock as it is now (never below zero; `applied` says what was), with a `stocktake` stock-history entry. |
| POST | `/vendor/store/stocktakes/:id/cancel` | Kitchen | `cancelStocktake` | Its creator or an approver; nothing changes. |
| GET | `/vendor/store/orders/:id/returnable` | Kitchen (`returns.create`) | `returnable` | A finished order's product lines: `{ eligible, why_not, refund_via: app\|till, lines: [{ item_id, name, quantity, quantity_label, returnable, price_per_step_rwf }] }`. |
| GET / POST | `/vendor/store/returns` | Kitchen (`returns.view` / `returns.create`) | `returns` / `createReturn` | `?status=pending\|approved\|rejected`. Create: `{ order_id, reason, lines: [{ item_id, quantity, condition: resellable\|damaged, refund_rwf? }] }` on a delivered order: at most what is left to return (`returnable`), a refund at most what that quantity cost. `refund_via: app` for orders paid in the app (`409 REFUND_TOO_LARGE`, `409 RETURN_REFUND_SENT` once an earlier return's refund was sent), `till` otherwise. Returns `{ id, number (RT-0001), status, refund_rwf, refund_via, lines, can_decide, … }`. |
| POST | `/vendor/store/returns/:id/approve` | Kitchen (`returns.approve`) | `approveReturn` | Not by the person who recorded it unless an administrator (`403 RETURN_SELF_APPROVAL`). Resellable lines go back into stock (`return` stock history); the order line's `returned_quantity` grows; app-paid: a `return` refund to the customer, the shop's balance gives back the refund less the commission on it, which the platform gives back. The customer is told. |
| POST | `/vendor/store/returns/:id/reject` | Kitchen (`returns.approve`) | `rejectReturn` | `{ reason }`. Nothing moves. |
| POST | `/vendor/store/products` | Kitchen | `createProduct` | JSON or multipart (`image`). `variants: [{ name, sku, price_rwf, stock }]`, opening `stock`. How it is sold: `unit` (`piece`, `kg`, `g`, `litre`, `ml`, `pack`, `tray`, `bunch`, `dozen`; default `piece`) and `unit_amount` (the step one quantity buys, e.g. `0.5`). `price_rwf` is the price of one step, or send `unit_price_rwf` (per kg, per litre) and the server works out the step's price. Products come back with `unit`, `unit_amount`, `step_label` (`0.5 kg`), `unit_price_rwf`, `sold_by_measure` and `stock_label` (`10 kg`). Same fields on `PATCH`. |
| GET | `/vendor/store/products/:id` | Kitchen | `product` |  |
| PATCH | `/vendor/store/products/:id` | Kitchen | `updateProduct` | Stock changes only through `/stock`. Also takes `barcode` (unique in the shop: `409 BARCODE_TAKEN`; `products.manage_barcodes`, as is `sku`), `cost_price_rwf` (per step; `products.manage_cost_price`), `tax_rate_percent` (VAT included in the price, 0–100; `products.manage_tax`), `promo_price_rwf` + `promo_starts_at` + `promo_ends_at` (lower than the price; either date may be null; `products.manage_promotions`); options take `barcode`, `cost_price_rwf`, `promo_price_rwf` (left out = kept). Same on `POST`. |
| DELETE | `/vendor/store/products/:id` | Kitchen | `deleteProduct` | Archived when it was ever ordered. |
| POST | `/vendor/store/products/:id/images` | Kitchen | `addProductImage` | multipart `image` |
| DELETE | `/vendor/store/products/:id/images` | Kitchen | `removeProductImage` | `{ image_url }` |
| POST | `/vendor/store/products/:id/stock` | Kitchen | `adjustProductStock` | `{ delta, reason: received\|count\|damaged\|returned\|other, variant_id?, note? }`; never below zero. `delta` counts steps. `received` may carry `batch_number` and `expiry_date` (recorded as a batch); a `damaged` write-off may name `batch_id` (at most what is left of that batch). |
| GET | `/vendor/store/products/:id/stock-history` | Kitchen | `productStockHistory` | Newest first, up to 200: `{ product, movements: [{ id, at, delta, delta_label, quantity_after, reason (initial, purchase, adjustment, waste, return, order, order_cancelled, substitution), reason_label, variant_name, order_number, note, by }] }`. Sales, cancellations, substitutions and adjustments are all logged. |
| GET | `/vendor/store/orders` | Kitchen | `storeOrders` | Orders with products: `store_ticket`, product `lines`, `other_items`; `status` (`open`, `ready`, `cancelled`), `search`; `counts` by store status. |
| PATCH | `/vendor/store/orders/:id/status` | Kitchen | `advanceStoreOrder` | `{ status: accepted\|preparing\|ready }`: the order's store ticket (see permissions above). `ready` is refused with `409 WAITING_FOR_CUSTOMER` while a replacement waits for the customer's answer. |
| POST | `/vendor/store/orders/:id/items/:itemId/unavailable` | Kitchen (`picking.report_unavailable`) | `itemUnavailable` | An item ran out. No body: taken off the order and refunded (an offer waiting for the customer is cancelled too). `{ substitute_product_id, substitute_variant_id? }` (also needs `picking.propose_substitution`): for `substitution: similar` it is replaced now, the customer paying the lower of the two prices (difference refunded); for `ask` it is offered (`proposed: true`), its stock set aside, and the customer answers; `409 SUBSTITUTION_NOT_ALLOWED` for `none`, `409 SUBSTITUTE_PENDING` while an offer waits. Returns `{ order_id, proposed?, cancelled, refund_rwf, total_rwf }`. |
| POST | `/vendor/store/orders/:id/items/:itemId/weight` | Kitchen (`picking.confirm_items`) | `weighItem` | Lines sold by `kg`, `g`, `litre` or `ml`: `{ actual_amount }` in the line's unit (`0.93`). The line costs the weighed amount at its per-unit price, never more than ordered; the difference is refunded. Whole steps not given go back into stock. Once per line (`409 ALREADY_WEIGHED`); `400` for lines not sold by weight or amounts over twice the order. Returns the same as above plus `actual_label`. |

### Product store (customers)

Products (and options) everywhere customers see them, in the cart and in `GET /grocery/products` carry `price_rwf` = what one step sells for now (the promotional price while a promotion is on), `regular_price_rwf`, `on_promotion` and, on products, `promo_ends_at`. Checkout charges that price; order lines keep `regular_price_rwf` (when sold on promotion), `cost_price_rwf` and `tax_rate_percent` for reports. Cost prices are never sent to customers.

Add to the cart with `POST /cart` `{ product_id, variant_id?, quantity }` (`addCartProduct` in `endpoints.js`), then check out as usual.

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/vendors/:vendorId/store` | None | `customerModulesApi.storefront` | `search`, `category_id`, `featured`. Buying is the normal cart and checkout. `vendor` has `id, name, vendor_type, service, banner_image_url, avatar_url, neighborhood, rating, is_open` (a shop's page shows its cover, or its profile picture, like a kitchen's). |
| GET | `/vendors/:vendorId/store/products/:productId` | None | `storeProduct` | A product in a marketplace category also has `catalog: { category, breadcrumb, specifications: [{ slug, name, value, display }], options: [{ slug, name, type, values: [{ value, hex }] }], customizations: [{ slug, name, type, required, max_length, options }] }` (see Marketplace catalogue). |

### Marketplace catalogue

One global category tree (any depth) for every shop product, groceries included (the "Food, Groceries & Beverages" branch). Shops' own shelves (`/vendor/store/categories`) stay as they are. Categories carry a **template**: which attributes (reusable fields) a product in them gets, each as a `spec` (a specification), a `variation` (a buying option: size, colour, storage …) or a `customization` (typed in by the customer: engraving). Subcategories inherit the template and may override an entry or switch it off (`disabled`). Products put in a category send `market_category_id`, `specs` ({ attribute slug: value }), variants whose `attributes` use the template's buying options (each option a real combination: the same choices on every option, no two the same), `customizations` (slugs) and an option's own `image_url`. Products without a category answer exactly as before (none of these keys). Required specs are asked when a product is created, published, or its catalogue fields change. Value shapes: text/select/colour a string; multi_select a list; number/decimal a number; boolean `true|false`; date `YYYY-MM-DD`; measurement `{ value, unit }`; dimensions `{ width, height, depth, unit }`; range `{ from, to }`.

Browse: `GET /marketplace/products` and `GET /grocery/products` take `market_category` (id or slug; everything under it too), `filter_<slug>=a,b` (lists; matches the product's specs or any available option), `filter_<slug>_min|_max` (numbers, measurements), `filter_<slug>=true|false`; the marketplace list also `sort=popular|rating|newest`. With `market_category` the reply adds `category: { id, name, slug }` and `filters: [{ slug, name, type, options: [{ value, hex, count }], units }]`. Searching with `q` also looks in SKUs and searchable specs (model, brand). `POST /cart` takes `customization: { slug: text }` for products that ask for it (checked again at checkout); the line, the order item (`customization`, and in its `name`) and the shop's order keep it.

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/marketplace/categories` | None | `fetchMarketCategories` | The active tree: `{ categories: [{ id, name, slug, description, image_url, icon, parent_id, depth, sort_order, status, seo, template_version, product_count, children }] }`. A switched-off category hides everything under it. |
| GET | `/marketplace/categories/:idOrSlug` | None | `fetchMarketCategory` | `{ category, breadcrumb, children, specifications: [{ attribute, role }], filters }`. |
| GET | `/vendor/store/market-categories` | Kitchen (`products.view`, `products.create` or `products.update`; store module) | `marketCategories` | The active tree, for the product form. |
| GET | `/vendor/store/market-categories/:id/template` | Kitchen (same) | `marketTemplate` | `{ category, attributes: [{ attribute: { id, slug, name, type, options: [{ value, hex }], units, min, max, max_length, … }, role, required, sort_order, default_value, options, filterable, visible, disabled, inherited }] }`. |
| GET / POST | `/vendor/store/category-requests` | Kitchen (`products.create` or `categories.create`) | `categoryRequests` / `requestCategory` | Ask for a missing category: `{ name, parent_id?, reason? }` (409 `REQUEST_EXISTS` while the same one waits; at most 10 waiting). `{ request: { id, name, reason, parent, status: pending\|approved\|mapped\|rejected\|clarify, admin_note, category, shop, created_at, reviewed_at } }`. The shop is notified of the answer. |
| GET | `/admin/hero-adverts` | Super admin | `heroAdverts` | Query: `service?`, `source?=admin\|customer`. Customers' adverts also carry `source: 'customer'`, `status`, `weeks`, `price_rwf`, `payment_status`, `paid_rwf`, `reject_reason` and `customer: { id, name, phone, email }`; the answer adds `advertise` (the terms) and `pending_requests`. A customer's advert cannot be switched on before it is paid (409 `ADVERT_NOT_PAID`). `{ services, interval_seconds, adverts: [{ id, service, title, text, image_url, link, sort_order, is_active, starts_at, ends_at, is_default: false, created_at }], defaults: { food: [...], grocery: [...], taxi: [...], marketplace: [...] } }`: every advert (running or not) and the default slides. |
| POST | `/admin/hero-adverts` | Super admin | `createHeroAdvert` | JSON or multipart (`image`): `{ service, title (≤60), text? (≤160), image_url (a \`data:\` image is saved), link?, sort_order?, is_active?, starts_at?, ends_at? }` → 201 `{ advert }`. A picture and a title are required; `link` must start with `/` (not `//`) or `https://`. |
| PATCH | `/admin/hero-adverts/:id` | Super admin | `updateHeroAdvert` | The same fields, each optional → `{ advert }`. |
| POST | `/admin/hero-adverts/:id/approve` | Super admin | `approveHeroAdvert` | A customer's advert waiting for review → `{ advert }` (`awaiting_payment`; the customer is told to pay). 409 `ADVERT_NOT_PENDING` otherwise. |
| POST | `/admin/hero-adverts/:id/reject` | Super admin | `rejectHeroAdvert` | `{ reason }` (required, ≤300, shown to the customer) → `{ advert }`. |
| DELETE | `/admin/hero-adverts/:id` | Super admin | `deleteHeroAdvert` | → `{ ok: true, advert }`. The service shows its default slides again when no advert is left running. |
| GET | `/admin/marketplace/categories` | Admin (`categories:read`) | `marketCategories` | The whole tree, switched-off ones included. |
| POST | `/admin/marketplace/categories` | Admin (`categories:write`) | `createMarketCategory` | JSON or multipart (`image`): `{ name, parent_id?, description?, icon?, slug?, sort_order?, seo: { title, description }?, image_url? }` (a `data:` image is saved). |
| PATCH | `/admin/marketplace/categories/:id` | Admin (`categories:write`) | `updateMarketCategory` | Same fields and `status: active\|inactive`; moving it (`parent_id`) moves everything under it; never inside itself (400). `image_url: ''` removes the picture. |
| PATCH | `/admin/marketplace/categories/reorder` | Admin (`categories:write`) | `reorderMarketCategories` | `{ parent_id, ids }`: siblings only. |
| GET / PUT | `/admin/marketplace/categories/:id/template` | Admin (`categories:read` / `categories:write`) | `marketTemplate` / `saveMarketTemplate` | GET: `{ category, attributes: [... + own] }` (switched-off entries included). PUT `{ attributes: [{ attribute_id, role, required, sort_order, options?, default_value?, filterable?, visible?, disabled? }] }`: this category's own entries; bumps `template_version`. A `variation` needs a variation-eligible list, colour, number or measurement attribute; a customization attribute is only ever `customization`. |
| GET / POST | `/admin/marketplace/attributes` | Admin (`categories:read` / `categories:write`) | `marketAttributes` / `createMarketAttribute` | `?q&status`. Create: `{ name, type: text\|long_text\|number\|decimal\|select\|multi_select\|boolean\|date\|color\|measurement\|dimensions\|range, options: [{ value, hex? }], units, min, max, max_length, filterable, searchable, visible, comparable, variation_eligible, customization }`. |
| PATCH | `/admin/marketplace/attributes/:id` | Admin (`categories:write`) | `updateMarketAttribute` | The type never changes (409 `ATTRIBUTE_TYPE_LOCKED`). Removing choices needs `allow_removing_options: true` (otherwise 409 `OPTION_IN_USE`, `details.removed`). Switch off with `status: inactive` (never deleted). |
| GET | `/admin/marketplace/category-requests` | Admin (`categories:read`) | `categoryRequests` | `?status`. |
| POST | `/admin/marketplace/category-requests/:id/review` | Admin (`categories:write`) | `reviewCategoryRequest` | `{ action: approve\|map\|clarify\|reject, note, name?, parent_id?, category_id? }`: approve makes the category (name and parent may change), map points the shop to `category_id`, clarify and reject need a `note`. Answered once (409 `REQUEST_CLOSED`). In the audit log. |

### Programmes & cohorts (kitchen)

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/vendor/programmes` | Kitchen | `programmes` | Also `types` (the kitchen's own). |
| POST | `/vendor/programmes` | Kitchen | `createProgramme` | JSON or multipart (`image`). `{ title, type, description, duration_text, price_rwf, application_fee_rwf, instructor, location, status, questions }` |
| GET | `/vendor/programmes/:id` | Kitchen | `programme` | With its `cohorts`. |
| PATCH | `/vendor/programmes/:id` | Kitchen | `updateProgramme` |  |
| DELETE | `/vendor/programmes/:id` | Kitchen | `deleteProgramme` | Archives (history stays). |
| GET | `/vendor/cohorts` | Kitchen | `cohorts` | `programme_id`, `status` |
| POST | `/vendor/cohorts` | Kitchen | `createCohort` | `{ programme_id, title, start_date, end_date, applications_open_at, applications_close_at, capacity, fee_rwf, instructor, location, status }`. Only `programme_id` is needed: no `title` names it after its start date, no `capacity` means no limit. |
| GET | `/vendor/cohorts/:id` | Kitchen | `` |  |
| PATCH | `/vendor/cohorts/:id` | Kitchen | `updateCohort` | `capacity: null` means no limit (then `seats_left` is null). Capacity never below `enrolled_count`; date, place or cancellation changes tell participants. |
| DELETE | `/vendor/cohorts/:id` | Kitchen | `deleteCohort` | Only while nobody applied. |
| GET | `/vendor/cohorts/:id/attendance` | Kitchen | `cohortAttendance` | `date` |
| POST | `/vendor/cohorts/:id/attendance` | Kitchen | `recordCohortAttendance` | `{ date, entries: [{ participant_id, status, note? }], reason? }`; a changed mark needs `reason`. |
| GET | `/vendor/programme-applications` | Kitchen | `applications` | `status`, `cohort_id`, `programme_id`, `search` |
| GET | `/vendor/programme-applications/:id` | Kitchen | `application` |  |
| POST | `/vendor/programme-applications/:id/decision` | Kitchen | `decideApplication` | `{ status, note? }`; 409 `COHORT_FULL`, `INVALID_APPLICATION_TRANSITION`. |
| GET | `/vendor/participants` | Kitchen | `participants` | `cohort_id`, `status`, `search` |
| GET | `/vendor/participants/:id` | Kitchen | `participant` | Attendance, summary, other enrolments. |
| PATCH | `/vendor/participants/:id` | Kitchen | `updateParticipant` | `{ status?, progress_percent?, progress_note?, fee_rwf?, issue_certificate?, certificate_title?, note? }` |

### Programmes (visitors and customers)

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/vendors/:vendorId/programmes` | None | `customerModulesApi.programmes` | Published programmes with their cohorts (`accepting_applications`, `seats_left`). |
| GET | `/vendors/:vendorId/programmes/:programmeId` | None | `programme` |  |
| POST | `/vendors/:vendorId/programme-applications` | None or customer | `apply` | `{ cohort_id, full_name, phone?, email?, location?, notes?, answers: { [question_id]: answer } }`, or `programme_id` instead of `cohort_id`: the cohort taking applications, or (a programme with no cohort yet, `open_intake: true` in the public list) a "Next intake" cohort opened once with no limit. A full cohort waitlists. |
| GET | `/programme-applications` | Customer | `myApplications` |  |
| POST | `/programme-applications/:id/withdraw` | Customer | `withdrawApplication` |  |

### Reports: preview first (kitchen)

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/vendor/reports/catalogue` | Kitchen | `reportCatalogue` | Periods, categories this person may open, export/save flags. |
| GET | `/vendor/reports/preview` | Kitchen | `reportPreview` | `category (sales\|orders\|transactions\|cashier\|inventory\|staff\|bookings\|programmes\|products\|shop\|customers), period (today\|yesterday\|this_week\|this_month\|this_year\|lifetime\|date\|range), date, from, to, search, page, limit` |
| GET | `/vendor/reports/export/pdf` | Kitchen | `reportExportPdf` | Same query; the same report as the preview. |
| GET | `/vendor/reports/export/excel` | Kitchen | `reportExportExcel` | Advanced reports. |
| GET | `/vendor/reports/saved` | Kitchen | `savedReports` |  |
| POST | `/vendor/reports/saved` | Kitchen | `saveReport` | Preview query + `title`; an immutable snapshot. |
| GET | `/vendor/reports/saved/:id` | Kitchen | `savedReport` | `report`: the snapshot. |
| DELETE | `/vendor/reports/saved/:id` | Kitchen | `deleteSavedReport` |  |
| GET | `/vendor/reports/saved/:id/pdf` | Kitchen | `savedReportPdf` |  |
| GET | `/vendor/reports/saved/:id/excel` | Kitchen | `savedReportExcel` |  |

### Modules (platform administrators)

| Method | Path | Sign-in | Website function | Notes |
| --- | --- | --- | --- | --- |
| GET | `/admin/modules` | Admin | `adminModulesApi.overview` | Counts only: kitchens using / restricted per module. |
| PUT | `/admin/modules/:key` | Admin | `setAvailable` | `{ available }` for every kitchen. |
| GET | `/admin/modules/vendors/:id` | Admin | `forVendor` | One kitchen's modules and history. |
| PUT | `/admin/modules/vendors/:id/:key` | Admin | `setForVendor` | `{ allowed }` |
