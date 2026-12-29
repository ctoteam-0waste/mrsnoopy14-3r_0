# Karma Haat backend

API for Karma Haat (PRD and DRD, launch scope). Node + TypeScript, Express 5, MongoDB (Mongoose).

## Run it

```bash
npm install
npm run dev:memory      # API on :4000 with an in-memory MongoDB and the 6 launch products. No install needed.
npm test                # 36 tests covering PRD launch tests 1-10 and 16, uploads, plus edge cases
npm run typecheck
```

To use a real database, copy `.env.example` to `.env`, set `MONGO_URI`, run `npm run seed` once and then `npm run dev`.
MongoDB must be a **replica set**, because order placement uses transactions. Atlas works as-is.
On Windows, tests and `dev:memory` use MongoDB 7.0, because MongoDB 8 needs a newer Visual C++ runtime.

In mock mode, sign in with `Authorization: Bearer dev:<userId>`; an admin is `dev:<userId>:admin`.
Each mock user starts with 2,450 KC.

Once it runs:

| Link | What |
|---|---|
| http://localhost:4000/docs | API contract (OpenAPI), browsable. The file is [`openapi.yaml`](openapi.yaml). |
| http://localhost:4000/admin-ui/ | Admin screens: orders, products and images, PIN codes, settings, audit log, funnel. Sign in with `dev:ops1:admin`. |

## Layout

| Path | What |
|---|---|
| `src/integrations/karmaverse.ts` | Login, KC wallet (hold/capture/release/credit), subscription, push/email. Mock + live. |
| `src/integrations/razorpay.ts` | Razorpay orders, signatures, refunds. Mock + live. |
| `src/integrations/storage.ts` | Product images: local disk (dev) or S3-compatible storage (live). |
| `src/services/quote.ts` | Prices, stock, delivery charge, KC/money split. The app never decides prices. |
| `src/services/orders.ts` | Place order, payment result, cancel, refunds, status changes. |
| `src/services/catalog.ts` | Products, search (typo-tolerant), suggestions. |
| `src/services/invoice.ts` | GST invoice PDF. |
| `src/services/notify.ts` | Order messages (DRD 6), each sent once. |
| `src/jobs.ts` | Every minute: expire unpaid orders, retry KC capture/release and failed refunds. |
| `src/routes/store.ts`, `src/routes/admin.ts` | HTTP endpoints. |
| `openapi.yaml` | API contract for the app. Update it when an endpoint changes; CI lints it. |
| `public/admin/` | Admin screens (one static page over `/admin`). |
| `../.github/workflows/karmahaat-backend.yml`, `Dockerfile` | CI (typecheck, tests, build, contract lint) and the production image. |

## API (for the app)

Errors are always `{ "error": { "code", "message", "details" } }`. The `message` is safe to show the user.

| Method and path | Auth | Notes |
|---|---|---|
| `GET /products?category&inStock&fitsBalance&sort&page` | optional | Store home and listing |
| `GET /products/:slug` | optional | Product page, also logged out |
| `GET /search?q&type=text\|voice&...` | optional | Results plus `closeMatches` and `popular` when nothing matches |
| `GET /search/suggest?q` | none | Suggestions as you type |
| `GET /categories`, `GET /store-info`, `GET /sitemap.xml` | none | Footer: seller, GSTIN, grievance officer |
| `GET /delivery/check?pin` | optional | Serviceable and charge (0 for subscribers) |
| `GET /me/wallet` | yes | `balanceKc`, `isSubscriber` |
| `POST /checkout/quote` | yes | `{items:[{productId,qty}], fulfilment, pin?, kcToUse?}` returns totals, `payMode`, `maxKcUsable` and `issues` |
| `POST /orders` | yes | Header `Idempotency-Key` (one per Pay tap). Body: the quote input plus `policyAccepted:true`, `expected:{totalKc,totalPaise,kcUsed}` and `address` for delivery. Returns `{order, payment}`; `payment` is null when KC covers everything. |
| `POST /orders/:id/payment/verify` | yes | Pass Razorpay Checkout's `razorpayOrderId`, `razorpayPaymentId` and `razorpaySignature` |
| `POST /orders/:id/payment/failed` | yes | Checkout closed or failed: KC and stock come back straight away |
| `GET /orders`, `GET /orders/:id` | yes | My orders; status trail with `state: done\|current\|next` |
| `POST /orders/:id/cancel` | yes | Until packed |
| `GET /orders/:id/invoice` | yes | PDF |
| `POST /events` | optional | `{events:[{name, props}]}` (PRD 10.8 names) |
| `POST /payments/razorpay/webhook` | signature | Set this URL in the Razorpay dashboard |

Admin (`/admin/...`, admin role): products (create, edit, publish, hide, stock), image upload (`POST /admin/uploads`
with the file as the body), settings, PIN codes, orders (status, cancel, refund, laptop approvals via `?approval=pending`),
audit log, and a quick `GET /admin/funnel`. Full details are in [`openapi.yaml`](openapi.yaml).

**Checkout flow for the app:** quote → user taps Pay → `POST /orders`. If `payment` is not null, open Razorpay Checkout
with `payment.keyId` and `payment.razorpayOrderId`. On success, call `verify`; on dismiss or failure, call `payment/failed`.
On a 409, show `error.message` and refresh from `error.details.quote`; this covers sold out, price changed and not enough KC.

## Deploy

`docker build -t karmahaat-backend .` builds the production image (Node 24, runs `dist/src/server.js` on port 4000).
Production refuses to start unless it has: `KARMAVERSE_MODE=live`, `RAZORPAY_MODE=live`, `STORAGE_MODE=s3` with
`S3_BUCKET` and `S3_PUBLIC_URL`, and `CORS_ORIGINS` listing the web app's address. Run `npm run seed` once against a new database.
Run a single instance per environment for launch: the background jobs start with the server.

## Before go-live (needs other people)

1. **Karmaverse API.** Confirm the endpoint paths in `LiveKarmaverse` and the token claims (`sub`, `roles`). The wallet needs
   hold/capture/release with idempotency keys. If it only has debit/credit, map hold to debit, release to credit and capture to a no-op.
2. **Prices and catalogue.** Rupee prices, images, stock, HSN codes and warranty text in `src/seed.ts` are placeholders.
3. **KC to money split.** Money paid = the unpaid share of the rupee total, rounded up (`src/lib/pricing.ts`). Confirm with Prerana.
4. **GST.** Confirm with the CA how the KC-paid share is invoiced, and set `SELLER_*` and the GSTIN.
5. **Razorpay.** Add live keys and the webhook secret; subscribe the webhook to `payment.captured`, `payment.authorized` and `payment.failed`.
6. **Hosting.** Pick where it runs (staging and production), an Atlas cluster per environment, and an image bucket.
   Put the secrets in the host's secret store, never in git.
