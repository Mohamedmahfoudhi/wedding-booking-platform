# WeddingBook — Improvement Roadmap

Follows the product/UX/business audit of December 2026. `DEVELOPMENT_ROADMAP.md` tracks the original build (phases 1–14); this file tracks the fixes and improvements that came out of the audit.

**Goal:** make the core marketplace loop (discover → book → pay → complete → review) work end to end. Then make the vendor workspace trustworthy and usable on a phone, and only then add growth features.

Item IDs (B2, P3, U1…) refer to the audit report. Status: `[ ]` to do · `[~]` in progress · `[x]` done.

---

## Phase 0 — Stop the bleeding (weeks 1–2) · mostly done

Outcome: what users see is what gets recorded, dashboards tell the truth, and the frontend builds.

### 0.1 Build health
- [x] Fix the 10 frontend type errors that make `npm run build` fail (includes two real bugs: "Email Verified" always shows "No", and the Featured badge never shows on the category page)
- [x] Add an ESLint config so `npm run lint` runs
- [ ] Clean up the 31 pre-existing lint findings (mostly `any` and hook dependencies) so `npm run lint` passes

### 0.2 Booking integrity
- [x] **B2** Compute the booking price on the server: accept `packageIds[]`, add package prices, snapshot add-ons on the booking, and ignore client-sent `discount`/`depositAmount` on marketplace bookings
- [x] **B2** Frontend sends every selected add-on; the confirm dialog lists them with prices
- [x] **P3** Manual booking saves the wrong date (UTC conversion); add a shared `toLocalDateString()` helper
- [x] **B3** Re-check availability when a provider confirms a booking
- [x] **B3** Client calendar greys out dates that are already booked (`/availability/dates`)

### 0.3 Truthful numbers
- [x] **P1** Provider dashboard: return pending bookings, active services and monthly bookings from the API
- [x] **P2** Provider bookings: server-side pagination and status tabs (incl. Cancelled), so counts cover every booking
- [x] **C2** Client dashboard counts come from the server (new `GET /bookings/stats`); My Bookings loads up to 100 (server-side tabs still to do)
- [x] **B4** Keep provider-level `avgRating` / `reviewCount` up to date on every review change

### 0.4 Close small loops
- [x] **B7** Text search (name, description, provider, category) and case-insensitive city match
- [x] **B4** "Leave a review" on completed bookings
- [x] **P8** Show the rejection reason to providers; notify on service approval/rejection
- [x] **B5** Notify the provider when a client cancels
- [x] **P4** Expose No-show in the provider UI; validate status before marking no-show

### 0.5 UX quick wins
- [x] **U1** Mobile navigation drawer for the provider and admin workspaces
- [x] **U2/U4** One `formatTND()` helper for every price (fixes `2500.000 TND`)
- [x] **D2** Category icons come from the database, not hard-coded slugs
- [~] **U3/U7** Footer cleanup and real 404 page done. `/terms` and `/privacy` exist but need the actual legal text
- [x] **P11** Provider messages inside the provider workspace; bell icons open notifications

### Also fixed during Phase 0 (found while implementing)
- [x] Booking details were readable by any logged-in user (`GET /bookings/:id`, `GET /provider/bookings/:id`); now owner-only
- [x] Admin hiding or deleting a review now recalculates service and provider ratings
- [x] `GET /services/:id/availability/dates` shifted days by one (UTC+1) and marked every day unavailable when no weekly schedule exists
- [x] Editing a rejected service resubmits it for review (it was stuck as rejected)
- [x] Notifications for: service approved/rejected, provider verified, new review, provider response to a review, booking cancelled by either side
- [x] Provider can cancel a confirmed booking (`POST /provider/bookings/:id/cancel`); no-show only from confirmed
- [x] Search "Clear filters" reused stale filter values

### 0.6 Security blockers (from CAHIER_DES_CHARGES §14.1)
- [x] Restrict self-registration to `client` / `provider` roles
- [ ] Rate-limit `/auth/*` (`@nestjs/throttler`)
- [ ] Authenticate WebSocket connections with the JWT
- [ ] Verify Stripe webhook signatures
- [ ] Remove default secrets from `docker-compose.yml`

---

## Payment and revenue strategy (decided 2026-12-20)

- The business is **not** built on online card payments for now.
- **Revenue model:** vendor subscription tiers and paid featured placement. The platform charges vendors, not couples.
- **First:** vendors record offline payments (cash, bank transfer, cheque, card terminal) against bookings.
- **Later:** optional online deposits through a local Tunisian gateway (Konnect, Flouci, Paymee or ClicToPay), not Stripe. The existing Stripe Connect code stays but goes behind a gateway-agnostic interface.

Why: Stripe likely doesn't onboard Tunisian merchants and TND is non-convertible; holding funds for vendors may need central-bank approval; couples pay deposits offline; a per-booking commission is easy to bypass on one-off, high-value purchases.

## Phase 1 — Close the core loop (weeks 3–6) · done 2026-12-20

Outcome: vendors run their bookings and cash from a phone, and the platform has a revenue model that doesn't depend on transactions.

- [x] **B8** Record offline payments (cash/transfer/cheque/card terminal) on any booking; amount paid and balance due on every booking; record a deposit while creating a walk-in booking; printable receipt; client sees what they've paid
    - Also: payments of a booking are visible only to its client and provider (`GET /payments/booking/:id` had no access check); manual bookings are now validated by a DTO; dashboard shows money collected this month and still to collect
- [x] **F4** Vendor subscription tiers (Free / Pro / Premium: listing and photo limits, analytics, search priority) and paid featured placement; admin manages plans and marks invoices paid (vendors pay by transfer or cash at first)
- [x] **B3** Provider-level "max events per day"; auto-decline competing pending requests on confirm; pending requests on the provider calendar
- [x] **B4** Review reminder 2 days after the event; "Verified booking" label; admin Reviews screen
- [x] **B5** Transactional email (account, booking, payment, review)
- [x] **U1/P1** Mobile-first provider workspace: bottom tab bar and an action-inbox dashboard (requests waiting, balances due, this week's events)

### Phase 1 notes
- **Plans** are placeholders (Free 0 TND: 1 service, 5 photos · Pro 49 TND: 5 services, 15 photos, boosted · Premium 99 TND: unlimited, 30 photos, top). Edit them in Admin → Billing → Plans. Limits block *adding* services or photos only; existing ones stay editable.
- **Search boost** applies to the default order only; a couple's explicit sort (price, rating) is never overridden. Paid placements come first, then higher plans.
- **Featured placement**: 30 TND/week, 6 slots at once (Admin → Billing → Settings). A paid placement shows on the homepage and first in search.
- **Vendors pay offline**: they request a plan or placement (invoice INV-YYYY-NNNN), pay by transfer or cash, an admin marks it paid. Set the payment instructions in Admin → Billing → Settings.
- **Nightly jobs** (`@nestjs/schedule`): 00:05 billing (plan expiry, 7-day reminder, placements); 10:00 review requests and "mark as completed" reminders. Admins can run both on demand.
- **Email** is off until `MAIL_ENABLED=true` is set in `backend/.env`; until then each email is logged. Every in-app notification is also emailed (except chat messages), plus email verification, password reset, and walk-in client confirmations/receipts.
- Also fixed: marketplace bookings can no longer be made for past dates; public reviews show "Sarah B." instead of the full surname; provider Services, Calendar and Reviews pages loaded only 10 services.

## Phase 2 — Productivity and trust (weeks 7–12) · mostly done 2026-12-20

Outcome: a polished, localized product that operations can scale.

- [x] **P9** Service form: price type, capacity, duration; packages updated in place (a removed package that bookings use is hidden, not deleted); hidden packages can't be booked; public service page serves approved, visible services only
- [x] **P6/P7** Weekly working days and hours editor (all services or one), validated; one calendar endpoint (bookings + blocked dates); pending requests on the calendar
    - Also: provider availability routes had no ownership check (any vendor could change another's schedule or blocked dates); fixed
- [x] **B6** Daily booking automation (09:00): reminder after 24 h without an answer, requests expire after 7 days or on the event date, couple reminders 30/7/1 days before (with balance due), auto-complete 7 days after the event; cancellation policy per provider (flexible / moderate / strict) shown before booking and when cancelling
- [x] **S1–S5** Booking form: occasion, guests (checked against capacity), time for hourly services; "request sent" page with next steps; sticky booking bar on phones; trust signals (verified badge, rating, years on WeddingBook, review pagination); "contact provider" carries the service and date
- [x] **U5** Booking kept through login and sign-up (sessionStorage); login/sign-up return to where the couple was
- [x] **C1/C3** Client booking actions by status (message, add to calendar, cancel with policy) and balance shown; client settings page (profile, email confirmation resend, password)
    - Also: password change called a non-existent route (`POST /users/change-password`), so it failed for providers too; fixed
- [x] **P5/P10** Client directory (registered + walk-in, grouped by account/email/phone/name) with search, totals and next event; name autocomplete in the new-booking form; cover photo, governorate, Instagram and Facebook; profile completeness checklist on the dashboard
- [x] **A1/A2** Admin "To do" queue (services to approve, providers to verify, invoices to confirm, low ratings); verification checklist (identity, registration, portfolio, phone) required for the badge; audit log of every admin change
- [x] **U2/U3** Shared `ServiceCard`, `EmptyState`, `StatusTag`; one service card across home, search, category, provider and favourites; wedding brand theme (rose, champagne gold, ivory, serif headings) on the public and couple pages, back-office stays indigo
- [x] **U6** Accessibility pass: all icon buttons named, all form labels linked, skip links, keyboard-usable conversation list, focus outlines, image alt text, reduced motion
- [~] **U4** i18n: French (default), Arabic (RTL), English
    - Done: i18next setup, language switcher, `?lang=` links, RTL layout, localized calendars and dates, Tunisian amount format in Arabic ("1 500 د.ت"); public site, sign-in/up and the whole couple area translated (435 strings, fr + ar)
    - Done: provider workspace and admin screens (about 680 more strings, whole sentences with placeholders); times always 24-hour
    - To do: texts that come from the server (notifications, emails, error messages); review of the Arabic wording by a native speaker
- [ ] **B1** Online deposits through a local Tunisian gateway, behind a gateway-agnostic payment interface (gateway chosen first; confirm licensing for collecting on behalf of vendors)

## Phase 3 — Growth (next quarter)

Outcome: differentiation, and revenue that doesn't depend on transactions.

- [ ] **F1** Request-a-quote flow
- [ ] **F2** "Who's free on my date?" search
- [ ] **F5** WhatsApp / SMS notifications
- [ ] **F7** Vendor analytics funnel
- [ ] **F8** Review invites for walk-in clients
- [ ] **F3** Wedding planner space (budget, checklist, shortlists)
- [ ] **F6** PDF invoices and receipts
- [ ] **F9** Provider onboarding checklist

---

## Open decisions

- Local payment gateway for online deposits (blocks B1 in Phase 2): compare fees, direct-to-vendor payouts, onboarding requirements
- Final subscription plan contents and prices (placeholders are live and editable)
- Bank details and cash-payment instructions for vendors (Admin → Billing → Settings)
- Should material edits to approved services (price, photos) go back for approval?
- Default deposit percentage and cancellation policy options
