# OnlineLand — Development Log

## Phase 1 — System Architecture ✅ (12 Nov 2026)

- Architecture, data model, data flows, stack, security model, language/SEO plan and roadmap defined.
- Decisions D1–D6 approved. See `docs/ARCHITECTURE.md`.

## Phase 2 — Project Folder Structure ✅ (12 Nov 2026)

**Completed**

- Repo `nageshpn999-coder/onlineland` connected; new `develop` branch created. `main` (live site) untouched.
- Monorepo with npm workspaces: `apps/web`, `apps/admin`, `apps/android`, `packages/shared`.
- `@onlineland/shared`: brand, locales (te/en), roles, 9 property categories with Telugu labels, statuses, area units, lead stages, collection names.
- `firebase/`: config with dev/prod aliases, deny-all Firestore and Storage rules, empty indexes, emulator ports.
- `.env.example` for website and admin; `.gitignore` blocks env files, service accounts, keystores.
- Docs: `README.md`, `docs/ARCHITECTURE.md`, `docs/LEGACY_SITE.md`.
- (Phase 3 note: TypeScript later pinned to 6.0.x for ESLint compatibility.)

- GitHub Actions CI (`.github/workflows/ci.yml`) runs install, type-check and the emulator check on every push to `develop`.

**Tests**

- `npm install` — passes. `npm audit` reports moderate issues inside `firebase-tools` (developer CLI only, never shipped to users); revisit when firebase-tools updates.
- `npm run typecheck` — passes; a deliberate type error was confirmed to fail it.
- `npm run emulators:check` — run on GitHub Actions (run 43118119374): Auth emulator up; Firestore read/write and Storage read all return 403 under deny-all rules. 4/4 passed.
- Legacy site files on `develop` are identical to `main`; `main` has no new commits.

**Pending (needs Nagesh)**

- Create Firebase projects `onlineland-dev` and `onlineland-prod`, enable Blaze, set budget alert.
- If the console assigns different IDs, update `firebase/.firebaserc`.

## Phase 3 — Website Homepage ✅ (12 Nov 2026)

**Completed**

- `apps/web`: Next.js 16 (App Router, Turbopack) + TypeScript + Tailwind CSS 4 + next-intl 4.
- Telugu-first routing: `/` → `/te`; `/te` and `/en` pre-rendered; choice remembered by cookie.
- Self-hosted fonts: Anek Telugu (headings), Noto Sans Telugu (text) — no Google Fonts request.
- Homepage sections: header (nav, language switch, WhatsApp, mobile menu without JS), hero with survey-map illustration, search panel, 9 category tiles, 6 featured properties, services, sell-your-property band, footer.
- Search is a plain GET form (works before JavaScript loads) → `/[locale]/properties`, which shows the visitor's search and sends it to WhatsApp until real listings arrive in Phase 5.
- All WhatsApp buttons open wa.me/919959731120 with a pre-filled Telugu/English message.
- SEO basics: per-language title/description, canonical + hreflang (te/en), Open Graph, theme colour, favicon. `/properties` is `noindex` until it has listings.
- Shared package: imports made extension-less for the Next.js bundler.
- TypeScript pinned to 6.0.x (ESLint's TypeScript plugin does not support 7.0 yet).
- CI now also runs lint and the website production build.

**Sample content (clearly marked)**

- Featured properties are design samples (`src/data/sample-properties.ts`) with a "నమూనా / Sample" badge and a note above the grid. Replaced by approved Firestore listings in Phase 5.
- Property pictures are drawn illustrations until real photos come from Firebase Storage.
- The hero map is an illustration captioned "నమూనా మ్యాప్ / Sample map".

**Tests**

- `npm run typecheck`, `npm run lint`, `next build` — all pass.
- Screenshots checked at 1440 px (te, en) and 390 px mobile (te): no horizontal overflow, no console errors.
- Search flow (mobile): switching to Rent changes budget options; submit → `/te/properties?purpose=rent&type=rental&q=…&budget=0-10000`; summary chips and WhatsApp message carry the search.
- Language switch `/te` → `/en` keeps the page; keyboard focus ring visible.
- Reduced-motion users see the map without animation.

**Pending**

- Blog link points to the live `https://onlineland.in/blog.html` until the old site is copied into `public/` (Phase 8).
- Firebase projects `onlineland-dev` / `onlineland-prod` (needed for Phase 4).

## Phase 4 — Firebase Backend ✅ (14 Nov 2026, on emulators)

**Completed**

- `packages/shared/src/models.ts`: typed shapes for users, favorites, properties (+ media, private contact), locations, leads, site visits, plans, subscriptions, audit logs.
- `firebase/firestore.rules`: roles from Auth custom claims (buyer, owner, dealer, agent, admin).
  - Public sees only `approved` listings; owners see their own; staff see all.
  - Owners/dealers create listings only as `draft`/`pending`, cannot set status, featured, code or verified flags; editing an approved listing sends it back to review; approved → sold/rented allowed.
  - Owner's real phone lives in `properties/{id}/private/contact`: owner + admin only (D3).
  - Visitors send enquiries and book site visits without login (validated 10-digit mobile, no self-assigned agent/stage); only the assigned agent and admin read them.
  - `subscriptions`, `notifications`, `auditLogs`, `counters` are written only by Cloud Functions.
- `firebase/storage.rules`: listing photos public to view; upload only by the listing owner (checked against Firestore) or admin; images only, < 5 MB; profile photos < 2 MB.
- `firebase/firestore.indexes.json`: 14 composite indexes for listing search (purpose, category, district, price, featured), owner listings, leads, site visits, locations.
- `firebase/functions` (Node 22, asia-south1):
  - `onUserCreated` — profile + `buyer` role for every new account (keeps an existing role).
  - `becomeOwner` — buyer becomes owner to post a property.
  - `setUserRole` — admin only; refuses self-demotion; audit log.
  - `reviewProperty` — admin approves/rejects pending listings; approval assigns `OL-1001`, `OL-1002`…; rejection needs a reason; audit log.
- `scripts/set-role.mjs`: make the first admin from Cloud Shell.
- `apps/web/src/lib/firebase/client.ts` (browser, emulator switch) and `admin.ts` (server-only).
- `docs/FIREBASE_SETUP.md`: console steps for when the projects exist.

**Rule from Nagesh (14 Nov 2026):** never touch the existing Firebase projects (onlineland-28234, Vahan, Ridekart, ScrapLake). Only `onlineland-dev` / `onlineland-prod` are used; `set-role.mjs` refuses other projects (tested).

**Decision taken:** a buyer becomes an owner with one tap before posting; dealer role is given only by admin (linked to subscription).

**Tests** — GitHub Actions run 43611898006, Firebase emulators — 72 tests passed:

- Firestore rules: 50 tests passed.
- Storage rules: 9 tests passed.
- Cloud Functions + set-role script: 13 tests passed (includes check that functions' role list matches `@onlineland/shared`).
- Type-check, lint, website build: pass.

**Pending**

- Not deployed: waiting for the project-quota increase to create `onlineland-dev` / `onlineland-prod` (see `docs/FIREBASE_SETUP.md`).
- Location list (districts → mandals → villages) is seeded in Phase 5.
- Limit of 20 photos per listing is enforced in the upload screen (Phase 5/6); Storage rules cannot count files.
- Lead auto-assignment and notifications: Phase 7.

## Phase 5 — Property Listings ✅ (15 Nov 2026, on emulators)

**Completed**

- `/[locale]/properties` — listings with filters (buy/rent, type, district → mandal, budget), sort (newest with featured first, price low/high), 12 per page. Plain GET form (works without JavaScript); changes apply at once. Mobile: filters fold under one button. Filtered/paged URLs are `noindex`; the main list is indexed.
- `/[locale]/properties/OL-xxxx` — photo gallery (keyboard + thumbnails), total price and per-acre price, details grid, description, Google Maps embed when the listing has coordinates, JSON-LD (RealEstateListing), share-ready metadata. Pending, sold and unknown codes return 404.
- Enquiries: WhatsApp and call clicks are recorded as leads (never block the click); enquiry form (name, mobile, message) with Indian mobile validation; site-visit booking (date tomorrow…+60 days, morning/afternoon/evening) saved as a lead + site visit. All written from the browser and checked by the Phase 4 security rules.
- Mobile bottom bar with WhatsApp + Call on property pages.
- Favorites saved on the device, header count, `/[locale]/favorites` page. Sync to the account comes with login.
- Homepage "featured" now shows approved listings (featured first, then newest); hidden while there are none.
- `@onlineland/shared`: 33 Telangana districts and 13 Narayanpet mandals (te/en), price helpers (per-acre totals, budget ranges).
- Server reads use the Admin SDK over a 60-second cache of approved listings (private fields never leave the server); `/api/revalidate` refreshes it at once after approvals (secret header).
- `scripts/seed-emulator.mjs` — locations + 12 test listings (incl. hidden pending/sold) + generated photos; refuses to run outside the emulators.
- Removed the Phase 3 design samples.

**Tests** — GitHub Actions, Firebase emulators:

- Unit: 12 (filters, budgets, per-acre totals, pagination, mobile numbers, place names).
- Firebase rules + functions: 73.
- Browser (Playwright, Chromium): 14 — listings count, all filter combinations, live filter change + sort, empty state → WhatsApp, property page (gallery, prices, WhatsApp code, JSON-LD), English page, 404 for pending/sold/unknown, enquiry saved to Firestore, site visit + lead saved, favorites save/list/remove, homepage featured order, homepage search → filtered list, mobile layouts.
- Found and fixed by the tests: header overflow on phones (23 px) after adding the favorites button; WhatsApp label wrapping; village repeating the mandal name. Checked at 360/390/414 px.

**Pending**

- Village lists and mandals for other districts (free text until added).
- Favorites sync to the account and phone/Google login on the website (with the admin dashboard, Phase 7).
- App Check enforcement and spam limits on enquiries — before launch (Phase 8).
- Migration of the old site's `listings` from onlineland-28234 is **read-only and needs Nagesh's approval** (the old project is never modified).

## Phase 6 — Android App ✅ (17 Nov 2026, awaiting review)

**Built** — Flutter app in `apps/android` (package `in.onlineland.onlineland`), Telugu default + English, brand colours.

- Onboarding (language choice), home with search + categories + featured, listings with the same filters/sort as the website, property page (gallery, price per unit and total, location), enquiry and site-visit forms (go to OnlineLand's CRM — owner numbers stay hidden), WhatsApp/call OnlineLand, favourites.
- Phone OTP login (Firebase Auth), "Sell" tab: post a listing with up to 20 photos → saved as pending for admin review; "My listings" with status and reject reason.
- Push notifications: the app registers its FCM token in `users/{uid}/devices/{token}`; when an admin approves/rejects a listing, `reviewProperty` records a `notifications` doc and pushes to the owner's phones (invalid tokens removed; skipped in emulators; a failure never undoes the review).
- Two data modes via `--dart-define`: `DATA_MODE=demo` (built-in sample data, OTP 123456, nothing saved) and `DATA_MODE=firebase` (only onlineland-dev, onlineland-prod or demo-* projects are accepted — `AppConfig.assertSafeProject`).
- Splash and launcher icon from the logo.
- CI (`.github/workflows/android.yml`): analyze, tests, release APK, published to the `android-demo` pre-release on every push to `develop`.

**Tests**

- App: 19 (logic, Dart catalog matches the shared TypeScript lists, 8 widget flows: onboarding, filters, property page, enquiry, login, favourites, sell form, language switch).
- Firebase rules + functions: 74 (added device-token rules and the approval notification).
- Fixed along the way: listings header overflow (44 px), Material localizations import clash, Android release lint crash (needs Java 21 in CI).

**Pending**

- Real Firebase build of the APK once `onlineland-dev` exists (needs `google-services` values as GitHub secrets).
- Play Store: signing key, privacy policy, Play Console organisation account (D-U-N-S for OnlineLand Infra Private Limited).
- Image compression before upload (the plugin was dropped for build compatibility; photos are capped at 5 MB by Storage rules).

## Phase 7 — Admin Dashboard + revenue (D7) ✅ (17 Nov 2026, awaiting review)

**Built**

- `apps/admin` — admin.onlineland.in, Next.js static export, Telugu/English, phone OTP, admin/agent roles only:
  overview counts; listing review (approve → OL-code, reject with reason, featured 7 days, documents checked, sold, owner's private number);
  Leads CRM (stage, notes, assign agent, WhatsApp/call, OnlineLand vs dealer-link filter); site visits; UPI payments (UTR check → approve/reject);
  users (roles, ✓ Verified badge, plan, live listings); prices & plan limits & UPI ID; audit log. Agents see only their own leads/visits.
- Revenue (D7) backend: `packages/shared/src/plans.ts` (Free/Basic/Pro, ₹199 featured week, owner 1 free + ₹199 per extra listing);
  rules for `paymentRequests`, `dealers`, `propertyStats`, `leads.refId`; Cloud Functions `reviewPayment`, `setVerified`, `useFeaturedSlot`,
  `trackEvent`, `onLeadCreated` (push to dealer), `dailyMaintenance` 09:00 IST (renewal reminder 3 days before, end featured weeks,
  expire paid listings) + `runMaintenance`; plan limits checked in `reviewProperty`. Common helpers split into `common.ts` / `config.ts`.
- Website: WhatsApp share button; dealer share links `?ref=` (paid dealer's own name + number, enquiries tagged to the dealer);
  ✓ Verified dealer on the property page; view/share counting; Pro dealer page `/te/dealer/{id}`.
- Android: My plan (Basic/Pro, UPI app button with amount, UTR entry, payment history), My leads, share with own ref link,
  listing stats, featured slot / pay ₹199 featured, pay ₹199 for an extra owner listing, view tracking.

**Tests** — all in GitHub Actions:

- Firebase rules + functions: 100 (payments, plans, renewals, limits, badge, slots, stats, dealer leads, daily job).
- Website: 12 unit + 18 browser (share, dealer link + lead credit, wrong ref ignored, dealer page, contact button height).
- Admin: 11 browser tests on all emulators (OTP login, buyer refused, approve/reject, payment → plan → badge, CRM, visits, agent view, settings, audit, phone layout).
- App: 23 (plan purchase with UTR, leads lock/unlock, plan defaults match the shared file, share/UPI links).
- Fixed along the way: squashed WhatsApp/Call buttons in the property side panel (Phase 5 bug), duplicate string name, test races.

**Pending**

- Deploy needs `onlineland-dev` / `onlineland-prod` (Nagesh): rules, indexes, functions (Blaze), Vercel projects for website + admin.
- UPI ID to be entered in admin → Prices & settings.
- Area-leads forwarding for Pro dealers is manual for now (admin assigns); automatic rules later if needed.

## Phase 8A — Launch preparation ✅ (17 Nov 2026) · 8B go-live waits for Firebase projects

Approved for "everything that does not need the laptop".

**Built**

- Legal (te/en): `/legal/privacy`, `/legal/terms`, `/legal/refund`, `/legal/delete-account` (`apps/web/src/lib/legal.ts`), footer links. Written from what the platform really does — **have a lawyer/CA review before launch**.
- Account deletion: Cloud Function `deleteMyAccount` (profile, favourites, devices, dealer card, owner contacts, login; listings taken down; payments/audit kept) + app Profile → "ఖాతా తొలగించండి" (Play Store requirement).
- Old onlineland.in URLs kept: `c/*` visiting cards, `demo/dental`, `poster`, `blog.html` + `posts.js`, icons copied unchanged from `main` into `apps/web/public`; trailing-slash handling in `src/proxy.ts`; `/index.html` → `/te`; self-unregistering `sw.js` replaces the old cache worker. (`c/an-landscape /readme.txt` with the space was not copied.)
- SEO: `sitemap.xml` (every live listing, te + en alternates), `robots.txt`; GA4 `G-FS8G5F66CB` when `NEXT_PUBLIC_GA_ID` is set; security headers (HSTS, nosniff, referrer, permissions).
- Abuse protection: App Check in website/admin (reCAPTCHA Enterprise, on when key set), app (Play Integrity, `firebase_app_check ^0.5.2`), callables enforce when `ENFORCE_APP_CHECK=true`; honeypot field on enquiry and visit forms.
- Workflows: `deploy.yml` (rules/indexes/functions, tests first, refuses any project but onlineland-dev/prod and checks the key's project), `set-role.yml` (first admin from a phone), `android-release.yml` (signed App Bundle from secrets). Release signing in `build.gradle.kts` reads env only.
- Store: `docs/store/play-icon-512.png`, `feature-graphic-1024x500.png`, `docs/PLAY_STORE.md` (listing te/en, data safety, rating). Launch guide `docs/LAUNCH.md` (Telugu, step by step).

**Tests** — Firebase 102, website 12 unit + 23 browser (legal pages, old URLs, sitemap, honeypot, axe accessibility), admin 12 browser (+ axe), app 24 (+ account deletion). All passing in CI.

**Pending (8B, needs Nagesh)** — docs/LAUNCH.md steps 1–9; decision on old listings (step 10).

### 21 Nov 2026 — "Near me" (Nagesh's request, small change during 8A)

- Website + app: 📍 నా దగ్గర / Near me lists properties nearest first with distances ("0.3 కి.మీ", "~12 కి.మీ" when approximate), radius 5/10/25/50 km, turn off. A listing's own GPS is used when saved, else its mandal HQ (13 Narayanpet mandals), else its district HQ (33 districts) — `packages/shared/src/geo.ts`, mirrored in `apps/android/lib/data/geo.dart`. Five mandal points are estimates (±5 km), marked in the file.
- Privacy: app computes on the phone; website rounds to ~1 km in the URL; nothing stored. Privacy policy and Play data-safety text updated.
- Decisions: D8 no legacy listing migration; D9 info@onlineland.in.
- Fixed: card grids could widen the page on phones with long place names.
- Tests: website 17 unit + 25 browser, app 27, all green.

## Listing videos ✅ (2026-11-23)
- One video per listing: record or pick on the phone (max 2 min), compressed to 720p on the phone before upload (usually 5–15 MB), or a YouTube link instead.
- Website: video section on the property page (YouTube loads only when tapped). Admin sees the video in the listing review drawer.
- Storage rules: only .mp4 under 60 MB in `properties/{id}/videos/`. Firestore rules check video/YouTube media docs.
- Tests: Firebase rules, website unit + browser, admin, app 32 — all green. Demo APK updated.

## Phase 9 — More revenue ✅ (2026-11-24)
- **How an owner sells** (owners only, one question at the end of the form): "I'll sell it myself" or "OnlineLand should sell it" (fee only on a sale, default 1%). The choice and its time are saved; owners can change it in My properties. Dealers never see the question.
- **Deal commission (admin CRM):** when a lead is "won", admin enters the sale price; the fee is worked out automatically and tracked as due/received. Overview shows commission this month and commission due.
- **Paid services:** drone/video shoot (₹1,999), document check (₹2,999), survey and registration (priced after a look), loan help (free). Request from the app, the website home page, or "Get documents checked" on a listing. Fixed prices are quoted at once; admin quotes the rest from the new Services page; customers pay in the app with UPI + UTR like plans.
- After a listing is sent (without a video), one optional suggestion: book a drone video.
- **Yearly plans:** Basic ₹4,999/year, Pro ₹14,999/year (365 days).
- **Launch offer:** admin turns it on, picks the plan, days (90) and districts (Narayanpet); a new dealer takes it once.
- Everything is editable in admin Settings (yearly prices, sale fee %, launch offer, service prices).
- Legal terms updated (selling through OnlineLand, services, yearly plans, launch offer).
- Note: check with a CA/lawyer about RERA agent registration before taking commission on plots in RERA projects.

## Phase 8B — Go-live (dev) 🟢 (2026-11-25)
- onlineland-dev: Blaze, phone login, Firestore (asia-south1), Storage (asia-south1), web + Android apps registered.
- Backend deployed by the Deploy workflow (push `develop` to the `deploy-dev` branch): rules, indexes, 15 functions, admin dashboard.
- Website on **Firebase App Hosting** (not Vercel: Vercel Hobby is non-commercial only, Pro is $20/month). Backend `onlineland-web`, region asia-southeast1, live branch `develop`, root `apps/web`, built through Turborepo from the repo root. No keys stored: the web config comes from the linked web app, the server uses its own Google identity.
  - https://onlineland-web--onlineland-dev.asia-southeast1.hosted.app
- Admin dashboard on Firebase Hosting: https://onlineland-dev.web.app
- First admin: +919959731120 (via the `set-role-dev` branch; real SMS OTP login tested).
- SMS region policy: India only (recommended).

## Phase 8B — Go-live (prod) ⏳


## App — 3D category icons ✅ (25 Nov 2026)
- Home "What are you looking for?" grid now shows 9 3D icons (`apps/android/assets/categories/*.webp`, 256 px, ~25–31 KB each). Originals in `design/category-icons/`; farmhouse masked to a circle.
- New `TileLabel` shrinks the font so a word is never split ("Commercia/l" fixed). Tests: `test/category_tiles_test.dart`.

## Prod setup — part 1 ✅ (25 Nov 2026)
- onlineland-prod created (Blaze, billing on the Google Cloud trial credit until 21 Feb 2027 → upgrade/e-mandate before then), ₹2,000 budget.
- Phone auth (SMS India only), Firestore (default) asia-south1 with daily backups, Storage asia-south1, web + Android apps registered.
- Secret FIREBASE_SERVICE_ACCOUNT_PROD added; service account has Owner. Push develop → `deploy-prod` deploys prod; `set-role-prod` sets roles on prod.
- First prod deploy done (rules, indexes, functions, admin at onlineland-prod.web.app).
- Next: first prod admin, App Hosting backend for the website, spend caps. onlineland.in domain only on launch day.

## Prod setup — part 2 ✅ (26 Nov 2026)
- First prod admin: +919959731120 (via `set-role-prod`). UPI ID set in prod Settings; launch offer left OFF.
- Website on prod: App Hosting backend `onlineland-web` (asia-southeast1), live branch `release`, auto rollouts → https://onlineland-web--onlineland-prod.asia-southeast1.hosted.app (added to Auth authorized domains).
- To ship website changes to prod: push develop → `release`. Firebase side: push develop → `deploy-prod`.
- Spend caps on prod: Gemini ₹100, Agent Platform ₹100, Cloud Run ₹1,000, Functions ₹1,000.
- Website home categories now use the 3D artwork too.
- Left for launch day: connect onlineland.in, Play Store release build.

## Prod Android build ✅ (26 Nov 2026)
- New workflow `android-prod.yml`: push develop → `android-prod` builds the real app on onlineland-prod — `onlineland.aab` (Play Console) and `onlineland.apk` (phone check) in pre-release `android-prod`.
- Play upload key: created once by the workflow, stored only in Google Secret Manager in onlineland-prod (`android-upload-keystore`, `android-upload-keystore-password`). Never in the repo (it is public), chat, caches or artifacts. No extra GitHub secrets needed. Its SHA-1/256 are registered on the prod Android app.
- Launch-day step: after the first Play upload, copy the **App signing key** SHA-1 and SHA-256 from Play Console (Setup → App signing) into Firebase (prod → Project settings → Android app → Add fingerprint), or OTP fails in the Play-installed app.
- The prod APK and the dev APK share the package name: uninstall one to install the other.
- Old `android-release.yml` (manual, needs many secrets) is superseded.
- 26 Nov: prod end-to-end checked by Nagesh on the prod APK — real OTP, listing → admin approve → visible on the prod website, drone service request auto-quoted ₹1,999. ✅

## onlineland.in → new website (26 Nov 2026, in progress)
- Old site was GitHub Pages (A @ 185.199.108–111.153, CNAME www → nageshpn999-coder.github.io). Nagesh: old data not needed.
- GoDaddy DNS: removed the 4 GitHub A records; added A @ 35.219.201.37, TXT @ fah-claim=…, CNAME _acme-challenge_6wgdltk4kjypq6sh → …authorize.certificatemanager.goog (values from App Hosting → onlineland-web → Settings → Domains).
- Email is GoDaddy (secureserver.net CNAMEs/MX) — untouched. NS untouched.
- Auth authorized domains: onlineland.in and www.onlineland.in added on prod.
- Next: wait for "Connected" + certificate; then add www.onlineland.in as a custom domain and replace the www CNAME.
- Fixed: the first TXT @ held the CNAME value by mistake; corrected to fah-claim=… (22:48).
- admin.onlineland.in: Firebase Hosting custom domain on prod, GoDaddy CNAME admin → onlineland-prod.web.app. Added to Auth authorized domains.

## Developer handover guide ✅ (26 Nov 2026)
- New `docs/HANDOVER.md`: product, repo map, dev/prod environments, local commands, branch-push deploy flow, where secrets live, data model, known pitfalls, open items. Linked from README; ARCHITECTURE.md marked as the original Phase 1 design.

## Admin: delete a listing ✅ (28 Nov 2026)
- New callable `deleteProperty` (admin only): removes the listing, media, private contact, stats and its Storage files; keeps leads/payments; writes an audit log. Tests in functions.test.ts.
- Admin listing drawer: "🗑 ప్రాపర్టీ తొలగించండి" with a confirm step. Needed to remove test listings from prod.

## ▶ Video badge on listing cards ✅ (30 Nov 2026)
- Nagesh: buyers think a card is only a photo; the video shows only after opening the listing.
- New `properties.hasVideo`, kept in step by the `onPropertyMediaWritten` function (video or YouTube media added/removed). `scripts/backfill-has-video.mjs` runs after each functions deploy for older listings.
- App and website cards show a dark "▶ వీడియో / Video" pill at the bottom-left of the photo. Tests: functions, web e2e, app widget test.

- 1 Dec 2026: onlineland.in is live on the new website (HTTPS, confirmed by Nagesh on his phone). Left: www.onlineland.in custom domain + www CNAME; confirm admin.onlineland.in.

## Phase 10 — WhatsApp follow-ups ✅ code (1 Dec 2026, approved "Approved - phase 10")
- Goal (Nagesh): after download, buyers/sellers get a WhatsApp message (కొనాలి / అమ్మాలి) and follow-ups.
- WhatsApp Business Platform Cloud API, direct with Meta (no BSP). `firebase/functions/src/whatsapp.ts`:
  consent callable `setWhatsappOptIn` (welcome `ol_welcome` with BUY/SELL buttons, once), every app notice copied as `ol_update` (utility) via `setNoticeHook`, weekly `ol_weekly` (Mon 10:00 IST), webhook `whatsappWebhook` (button → interest + reply, typed text → lead, STOP → opt-out, delivery statuses), admin `runWhatsapp` (test / weekly).
- New notices: buyer "enquiry received" (onLeadCreated), "site visit tomorrow" (daily maintenance).
- Monthly ₹ cap (`waUsage/{month}`), log `waMessages`; off by default; dry-run without a token.
- Secrets WHATSAPP_TOKEN / WHATSAPP_APP_SECRET / WHATSAPP_VERIFY_TOKEN in Secret Manager, read at run time; deploy workflow creates placeholders and grants the functions access to these three only.
- App: asks once after login (explicit yes/no), Profile switch. Admin: new WhatsApp page (settings, spend, test, log).
- Setup steps and exact template texts: `docs/WHATSAPP.md`. Waiting for Nagesh: Meta business verification, a phone number, templates approval, token.
- 1 Dec (Phase 10 part 2): no-app paths. Website enquiry / visit forms have an unticked "WhatsApp updates" box (lead.whatsappOptIn → waContacts consent → enquiry confirmation + visit reminder + weekly by number). Inbound chats ("Hi") get an interactive menu కొనాలి / అమ్మాలి / సేవలు, the next-step reply, an offer to subscribe to the weekly message, and one WhatsApp lead per number per day. Tests: rules + functions + web e2e.

## Singular category on a listing ✅ (2 Dec 2026)
- Nagesh: a card must say "వ్యవసాయ భూమి, అమ్మకానికి", not "వ్యవసాయ భూములు". New `one` (singular) name per category in shared + app catalog; used on cards, favourites, property page and its meta description. Menus/filters keep the plural. catalog_test checks the app list against shared.

## 2026-12-08 — Colour per category tile + Telugu label clipping fix
- Home category tiles (app + website) now each have their own soft colour (green, yellow, blue, purple, orange, gold, teal, light green, pink) so similar 3D icons are easy to tell apart. App: `categoryTints` in `ui/widgets.dart`; web: `TINTS` in `Categories.tsx`.
- Fixed "వాణిజ్య ఆస్తులు" showing as "ఆసులు": `TileLabel` used `TextOverflow.ellipsis`, which clips the box and cut off below-base Telugu letters. Now `overflow: visible`, line height 1.3, label box 42 px.
- Tests: tint for every category and all distinct; TileLabel overflow is visible.

## 2026-12-08 — onlineland.in/app download page
- New page `/[locale]/app` (te/en): download button, 5 install steps, "is it safe?" note with company name, WhatsApp help. Footer link "యాప్ డౌన్‌లోడ్"; added to sitemap.
- `/download/onlineland.apk` (route handler) redirects to the signed APK from the `android-prod` release, so the link we share is on our own domain.
- Play Store later: set `NEXT_PUBLIC_PLAY_URL` (App Hosting env) and both the page button and `/download/onlineland.apk` go to Play Store; steps switch to 2 Play steps. Old links keep working.
- e2e: page renders, button href, 5 steps, 302 to the release asset.

## 2026-12-23 — Per-acre price first; decimal areas in the app
- Nagesh: buyers ask the per-acre rate first. For `per-unit` prices the rate now leads ("₹23 లక్షలు ఎకరానికి") with "మొత్తం ధర: ₹2.19 కోట్లు" below, on cards and the property page, app + website. Total-price and rent listings are unchanged. Sorting and budget filters still use the total.
- Fixed app `formatArea`: it rounded 9.5 acres to "10 ఎకరాలు". Decimals are now kept (up to 2). The website was already right.
- Tests: decimal areas; price order texts in app and web tests.

## 2026-12-23 — Per-acre price first in WhatsApp shares
- Share text (app: property page and My properties; website: share button) and the link preview/page title now say "₹23 లక్షలు ఎకరానికి, మొత్తం ₹2.19 కోట్లు" for `per-unit` prices. Others unchanged. Helper `priceLine` in app `format.dart` and in the web property page.

## 2026-12-23 — Clear share button; price and link in enquiry messages
- Nagesh tapped the green WhatsApp (enquiry) button when he meant to share. Property page (app + website) now has a wide "ఈ ఆస్తిని షేర్ చేయండి" button under the price; the existing share icon/button and share message are unchanged. The green button is now "వివరాలు అడగండి".
- The buyer's enquiry WhatsApp message also carries the price and the property link (a dealer's own link keeps its `?ref`).
- App: the enquiry form button/sheet was already called "వివరాలు అడగండి", so it is now "నంబర్ ఇవ్వండి, మేమే కాల్ చేస్తాం" to keep the two apart.

## 2026-12-31 — Edit a listing in admin; catch mistyped prices
- OL-1008 went live at ₹17 per acre (₹17 lakh was meant). Admin → listing now has "మార్చండి": title, price, price basis, area, unit, description. Status, code, photos and the link stay the same; the website follows in about a minute.
- Prices are shown in words, as buyers read them, while typing (admin and app form). Prices that look too low get a warning: admin must tick "price is right"; the app asks before sending and offers "₹17 లక్షలు గా మార్చు". Limits: `priceLooksWrong` in `packages/shared` and the app's `format.dart` (keep in step).
- The admin list marks suspicious prices with ⚠️, so they are seen before approval.

## 2026-12-31 — Undo "sold" in admin
- Nagesh tapped Sold by mistake and there was no way back. Sold/rented listings now have "మళ్ళీ అమ్మకానికి పెట్టండి" (status back to approved; code, link and photos unchanged), and marking sold asks for confirmation first.
- The "sold" tab also lists rented properties, which no tab showed before.

## 2027-01-02 — Property links open in the app
- `https://onlineland.in/{te,en}/properties/OL-…` opens the same property in the Android app when it is installed (verified App Links); without the app, the website opens as before. Only property pages; the rest of the site stays in the browser.
- Website serves `/.well-known/assetlinks.json` (`apps/web/public/.well-known`) with the upload key's SHA-256. **After the first Play upload, add Play's App signing key SHA-256 to that list**, or links stop opening the Play version.
- Dealer links keep working in the app as on the website: `?ref` is credited on every enquiry (only when it is the listing's owner), and a paid dealer's own name and number are shown.
- Opened from a link there is a home button instead of "back"; on a first launch the intro comes first, then the property.
