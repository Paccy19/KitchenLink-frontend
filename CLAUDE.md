# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

The KitchenLink website: the customer marketplace, kitchen (vendor) dashboard, delivery worker (driver) app and admin panel, all in one React 18 + Vite app. It runs against any backend that follows [API_CONTRACT.md](API_CONTRACT.md). The reference one is `../KitchenLink-backend`.

## Commands

```bash
npm install
cp .env.example .env    # set VITE_API_PROXY to the backend (default http://localhost:4000)
npm run dev             # http://localhost:3000, proxies /api to VITE_API_PROXY
npm run demo            # no backend: the browser answers every API call with demo data
npm run build           # → dist/  (npm run preview to serve it)
npm run build:demo      # a demo build that needs no backend
```

There is no linter. `npm test` runs the few `node:test` tests in `test/` (plain `.js` modules from `src/api` and `src/utils`, loaded through `test/support/register.mjs`). To check a screen, run `npm run build` and test it in `npm run demo` or against the backend.

Demo sign-ins: any phone number with code `123456` works for customers, `/vendor-login` and `/driver-login`. Any email and password works for `/admin-login`.

## Architecture

**`src/api/` is the contract.** `API_CONTRACT.md` was generated from it, and if they disagree, the code wins.
- `client.js` is a fetch wrapper: base URL from `VITE_API_BASE_URL`, a timeout from `VITE_API_TIMEOUT`, and errors turned into `ApiError` with `status`, `code` and `details`.
- The endpoint functions are split by role: `endpoints.js` (customer and public), `vendorApi.js`, `driverApi.js` and `adminApi.js`.
- `authSession.js` keeps one access token per role **in memory only** and renews it from the role's HttpOnly session cookie (trusted devices: `main.jsx` restores every signed-in role before the first render; `authFetch` renews once on `TOKEN_EXPIRED`). Tokens are never written to localStorage; the old keys (`ofk_access_token`, `ofk_vendor_token`, `ofk_driver_token`, `ofk_admin_token`) are only read once to move them to the cookie. `session.js` signs roles out (`clearAllSessions({ keep })` at a sign-in).

**Mapping layer.** Raw `snake_case` JSON becomes `camelCase` view-models in `normalize.js` (`normalizeVendor`, `normalizeDish`, `normalizeOrder`, …) and in the `map*` functions in `vendorApi.js` and `driverApi.js`. `types.js` documents the raw shapes. Admin pages are the exception: `adminApi.js` returns raw JSON and each admin page reads its own fields. Every field a screen uses must go through these mappers, which have fallbacks.

**Data flow.** `src/api` → React Query hooks in `src/hooks/` → presentational components. Cross-screen state lives in the contexts in `src/context/`: Auth, Vendor, Driver and Admin sessions, plus Cart, Order, Wishlist, Location, Notification and Theme. All providers are nested in `src/main.jsx`.

**Live updates without sockets.** Every successful non-GET request calls `notifyDataChanged` (`api/liveUpdates.js`), and open dashboards reload on it. Changes made by other people show up through periodic polling (`useAutoRefresh`). Background calls that shouldn't trigger a reload go in `QUIET_PATHS`.

**Routing.** `src/App.jsx` uses react-router v7 with lazy-loaded pages. The pages for the four roles are in `src/pages/` (customer), `pages/vendor/`, `pages/driver/` and `pages/admin/`. Each dashboard role has a layout in `components/<role>-dashboard/`.

**Demo mode** (`VITE_DEMO_MODE=true`):
- `src/demo/index.js` patches `fetch` and answers every call under the API base in the browser with `src/demo/server.js` and `seed.js`.
- State persists in the browser until "Reset demo data".
- It's imported dynamically only in demo mode (the bottom of `src/main.jsx`), so normal builds don't include it.
- Every endpoint in the contract has demo data. **When you add or change an endpoint, update `src/demo/server.js` as well**, or demo mode breaks for that screen.

**Content Security Policy.** Production builds inject a CSP `<meta>` tag (`vite.config.js`). Connections are allowed only to `VITE_API_BASE_URL` and CARTO tiles, and images only to the API and uploads origin (`VITE_UPLOADS_ORIGIN`, defaulting to `VITE_API_PROXY`). A new outside service has to be added there, or the browser blocks it in production even though it works in dev.

**Maps.** The kitchens map (`/vendors?view=map`, the List / Map switch on Kitchens) uses MapLibre GL with CARTO Voyager tiles (`src/lib/mapStyle.js`, optional `VITE_CARTO_API_KEY`). Location comes from GPS. If permission is denied it falls back to Kigali centre (`-1.9441, 30.0619`), or the user picks a neighbourhood manually. The choice persists in `localStorage` (`ofk_location_v1`). Every map has a Satellite / Map button (`SatelliteToggle` in `src/lib/mapStyle.js`): Esri World Imagery under CARTO's names, allowed in the CSP (`server.arcgisonline.com`). Location forms (`KitchenLocationFields`) suggest areas and streets as you type; with `autoPin` (the big-event venue) the best match places the pin by itself until the person moves it.

## Search

- **The header's search** (`components/search/SiteSearchDialog.jsx`, opened from the header box on wide screens, the bar under the header on phones, Ctrl/⌘+K or "/") searches the whole site through `GET /search` (`searchSite`), grouped by service, plus the site's own pages (`components/search/sitePages.js`, matched in the browser). Each result opens its `link`; "See all in …" opens that service's page with `?q=`.
- **Each service searches only itself**: Food (the home hero, `/home/search`), Groceries and the Marketplace (their own boxes) and Taxi (`ServiceSearch service="taxi"`, in the hero on the Find tab). Groceries, the Marketplace and the Taxi ride list start from `?q=`.
- **The service tiles** (`ServiceSwitcher`): tapping one on the home page fades the others away before its page opens; a chosen service shows only its tile beside "All services".
- **Hero adverts.** Each service's hero (`ServiceHero` with `service`: Food on the home page, Groceries, Taxi, Marketplace) leads with that service's search (full width; the question stays only for screen readers) and its buttons on one line (`HeroActions`, scrolling sideways on phones; Taxi's choices too), then `HeroAdverts`, fully visible without scrolling: a picture with its title and description under it, turning every 5 seconds (`GET /home/hero-adverts`; it waits while hovered or focused, dots and arrows move by hand). KitchenLink's default slides show until the owner adds adverts (Owner → Hero adverts, `AdminHeroAdvertsPage`). Taxi's search sits in its hero on the Find tab; My rides and Drive keep it under the tiles. The Food, Groceries and Marketplace hero searches (`SearchBar liveService`) show that service's matches under the box as you type (`SearchResults`, `GET /search?service=`), each clickable, while the page below still filters. A chosen service's tile (alone and wide) also shows what the service offers (`HIGHLIGHTS` in `ServiceSwitcher`).
- **Advertise here.** Under every hero's adverts, "Advertise here · RWF 3,000 a week" (the server's `advertise.price_per_week_rwf`) opens `/advertise` (`AdvertisePage`, also "My adverts" in the account menu): a signed-in customer sends a picture (shrunk in the browser), a title, a few words, the weeks and, under More details, the page it opens (`advertsApi.submit`). A super admin approves or rejects it with a reason (Owner → Hero adverts, "Adverts people asked for"); then the customer pays the server's `price_rwf` by mobile money (`advertsApi.pay`, polled with `checkPayment`) and it takes its turn in that hero for the weeks paid. The money is KitchenLink's (the owner's balance). The page shows only what the server allows (`can_pay`, `can_withdraw`).

## Kinyarwanda

The header switch (EN / RW, remembered in `localStorage.kl_language`) shows the site in Kinyarwanda. Components stay in English: `src/i18n/domTranslator.js` swaps any on-screen text (and `placeholder`, `aria-label`, `title`) found in `src/i18n/rw.js` (`phrases`: exact English → Kinyarwanda; `patterns`: phrases with a name or number). Anything not in the dictionary (dish and kitchen names) stays as is; mark text that must never change with `data-no-translate`. For strings built in code (toasts, `confirm`), use `useLanguage().t('English')`.

- New or changed customer wording: add it to `rw.js`. In dev, switch to RW, open the page and run `window.__klMissing()` in the console to list English still without Kinyarwanda.
- The kitchen dashboard's Kinyarwanda is in `src/i18n/rw-kitchen.js`, the delivery worker screens' in `src/i18n/rw-driver.js` and the admin panel's in `src/i18n/rw-admin.js` (all merged into `rw.js`; customer wording wins where they define the same phrase). A pattern's function also gets `translate`, to translate the rest of a sentence.
- `KINYARWANDA_CHECK.md` lists every phrase side by side for a native speaker to check.
- Write English simply: short sentences, everyday words ("Bring it to me", "Order and pay").

## Kitchen dashboard menu

`VendorLayout.jsx` keeps one `NAV` entry per page (its permission or server route decides who sees it). `GROUPS` puts related pages under one menu entry with a row of tabs over the page (`GroupTabs`, names in `TAB_LABEL`); each page keeps its own address and permission, and someone who may open only one page of a group sees that page under its own name. In the sidebar, Overview is a plain link and each section (`SECTIONS`: Today, Money, Menu & stock, Guests, Team, Settings) is a dropdown; inside it a group opens as a dropdown of its pages (whatever holds the open page starts open). A new page: add it to `NAV`, and to a group if it belongs with others.

The admin panel works the same way: `ADMIN_TABS` in `components/admin-dashboard/adminNav.js` lists each tabbed section's pages once; `App.jsx` builds the tab rows from it (`adminTabs`) and the sidebar shows them as dropdowns, like Settings. At the top level the admin sidebar shows only Overview and the section dropdowns of `ADMIN_SECTIONS` (Operations, Support, Money, Partnerships, Owner, Account); a section with one item that has its own pages (Support, Account) lists those pages directly.

## Rules from the contract

- The backend is trusted for prices, fees, deposits, commission, which actions are allowed next (`allowed_next_statuses`), handover codes and payment status. The UI shows the server's numbers and sends the user's choices, never amounts.
- Show `error.message` to the user as is.
- Paged lists fetch the next page while `page × limit < total`.
- Prices render as `RWF 2,500`.
- A 401 signs that role out. A 403 means signed in but not allowed.
- When an endpoint changes, update `src/api/`, `API_CONTRACT.md`, `src/demo/server.js`, and the matching backend route in `../KitchenLink-backend`.
