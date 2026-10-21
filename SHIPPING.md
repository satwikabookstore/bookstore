# Delhivery shipping

India delivery uses [Delhivery One B2C](https://one.delhivery.com/developer-portal/document/b2c). The browser never calls Delhivery. Routes stay `/api/shipping/rates`, `/api/admin/orders/:id/ship`, `/api/shipping/webhook`, and `/track`.

## Get a token

1. Sign in at [https://one.delhivery.com/login](https://one.delhivery.com/login).
2. Settings → API Setup. Delhivery’s FAQ says the staging token is issued by your business SPOC, and the production token is a different static token from the same panel after testing.
3. Put it in `server/.env` as `DELHIVERY_API_TOKEN`. The header on every call is `Authorization: Token <token>`. Tokens do not expire and are not logged.

## Register the warehouse

`DELHIVERY_PICKUP_NAME` must match the warehouse name in Delhivery exactly (case-sensitive). Pickup PIN in this project is `560102`.

Fill `DELHIVERY_PICKUP_PHONE`, `EMAIL`, `ADDRESS`, `CITY`, and `STATE`, keep `DELHIVERY_ENV=staging`, then:

```sh
npm run delhivery:warehouse
```

That runs `POST /api/backend/clientwarehouse/create/` once. It does not create a shipment. The script refuses to run against production unless `DELHIVERY_ALLOW_PRODUCTION_WAREHOUSE=true`.

You can also create the warehouse in the Delhivery One panel. The FAQ says the API is optional.

## Test on staging

`DELHIVERY_ENV` defaults to `staging`.

| | Base URL |
|---|---|
| staging | `https://staging-express.delhivery.com` |
| production | `https://track.delhivery.com` |

Staging invoice charges are documented to return 0. Checkout then says the charge was not returned. Serviceability (prepaid / COD) still comes from the pincode API.

No live Delhivery call was made while this module was added. There is no token in `server/.env` yet.

## Go-live checklist

1. Run `supabase/migrations/003_shiprocket.sql` if those order and product columns are not already there. Carrier ids are stored in the existing `shiprocket_order_id` (Delhivery order ref) and `shiprocket_shipment_id` (`upload_wbn`) columns.
2. Staging: token, warehouse name, client name, GST TIN, HSN, a paid test order, Create shipment, Download label, `/track`.
3. Ask Delhivery for the production token. Set `DELHIVERY_ENV=production` and replace the token. Do not reuse the staging token.
4. Recharge the Delhivery wallet before the first live manifest (their FAQ cites a minimum of ₹500 when the wallet is empty).
5. Point Delhivery’s scan webhook at `https://YOUR_HOST/api/shipping/webhook?token=DELHIVERY_WEBHOOK_TOKEN`.
6. Confirm a real pincode returns a non-zero invoice charge in production before relying on the checkout amount.

## Calls

| Step | Method and path |
|---|---|
| Serviceability | `GET /c/api/pin-codes/json/?filter_codes={pin}` |
| Charge | `GET /api/kinko/v1/invoice/charges/.json?md=S&ss=Delivered&d_pin&o_pin&cgm&pt=Pre-paid` |
| Create | `POST /api/cmu/create.json` with body `format=json&data={...}` |
| Label | `GET /api/p/packing_slip?wbns={awb}&pdf=true` |
| Track | `GET /api/v1/packages/json/?waybill={awb}` |
| Warehouse | `POST /api/backend/clientwarehouse/create/` |

Create shipment runs only for `payment_status=paid` (prepaid) or `payment_status=advance_paid` (Cash on Delivery). It returns 409 if `awb` is already set. Weight, dimensions, and a 10-digit phone are checked first. A failed call is logged once and not retried. `/api/shipping/rates` allows 20 requests per minute per IP. Checkout creation allows 8 requests per minute per IP. Serviceability is cached for 5 minutes. Open shipments are synced every 30 minutes.

## Cash on Delivery with advance

Customers in India choose **Pay full now (Razorpay)** or **Cash on Delivery (pay the advance now, rest on delivery)**. The advance defaults to ₹100 (`10000` paise) and is stored in `public.store_settings`. Admins change it at `/admin/settings`, along with the COD on/off switch, an optional maximum order value, the free-shipping threshold, the checkbox wording, and whether the advance is refundable before shipping or on refusal.

`balance_due = order_total − advance`. A ₹1,499 order with a ₹100 advance is collected by the courier as ₹1,399. If the order total is less than or equal to the advance, the order is charged in full as prepaid.

Amounts are priced on the server from database product prices, the Delhivery quote, and settings. The browser does not send the amount Razorpay charges. COD is offered only when the pincode serviceability response says COD is available (`postal_code.cash = Y`). Otherwise checkout shows “COD not available for this pincode”.

Flow:

1. `POST /api/shipping/rates` with the cart returns `cod_checkout` (offer, advance, balance, terms).
2. `POST /api/razorpay/order` with `payment_mode=cod_advance` and `cod_terms_accepted=true` creates the store order as `advance_pending` and a Razorpay order for the advance only. The same `Idempotency-Key` returns the existing Razorpay order.
3. `POST /api/razorpay/verify` checks the signature, fetches the payment, and checks the captured amount. The webhook does the same check and is idempotent. Status becomes `advance_paid`, order status stays `new`, and stock drops once — the same moment prepaid stock drops.
4. Unpaid advances stay `advance_pending` and are marked `expired` / `cancelled` after 30 minutes. Stock is not reserved before payment, matching prepaid, so expiry does not put stock back.
5. Admin **Create shipment** is allowed only for `paid` or `advance_paid`, and never twice.
6. When tracking says delivered, payment status becomes `cod_collected_pending_remittance`. **Mark COD remitted** sets `cod_remitted_at`.
7. RTO sets `order_status=rto`, keeps the advance, and sets `advance_refund_status` from the policy. **Refund advance** calls Razorpay for the advance amount only when that status is `refundable` (cancel before shipping, by default).

Delhivery create uses the documented fields `payment_mode` (`COD` or `Pre-paid`), `cod_amount`, and `total_amount`. COD sends `cod_amount` as the balance in rupees and `total_amount` as the full order in rupees. Prepaid sends `cod_amount` `0`. The packing-slip response does not document a separate COD field; the collectible is stored on the order as `cod_amount_paise` and shown in admin. Delhivery prints it on the label from `cod_amount`.

Run `supabase/migrations/004_cod_advance.sql` before using COD. Until that migration is applied, prepaid checkout still inserts orders; COD returns an error asking for the migration. Public RLS can read only `cod_enabled` and `cod_advance_paise`. The checkbox wording is returned by the API because checkout has to show it.

### Test flow

Use Razorpay test keys (`rzp_test_...`) and `DELHIVERY_ENV=staging`. Do not create a live shipment while checking this.

1. Apply the SQL migration. Open `/admin/settings` and confirm the advance is ₹100.
2. At checkout, enter a PIN Delhivery marks as COD. Confirm the breakdown and the terms checkbox. Pay the advance with a Razorpay test card. The confirmation must state the advance and the cash balance.
3. In admin, the order badge is COD, advance paid, balance due. Create shipment only after `advance_paid`.
4. Prepaid “Pay full now” still charges the full server total and still requires `payment_status=paid` before shipping.

### Assumptions

14. `cod_amount` is rupees, matching Delhivery’s FAQ examples (`payment_mode: COD` plus `cod_amount`). We send the balance due, not the full order total. If an account expects `cod_amount` to equal `total_amount`, the courier would collect too much; both fields are sent separately because the FAQ lists them as separate keys.
15. The shipping charge added to the order total is the prepaid surface invoice when the PIN supports prepaid. A COD-only PIN uses `pt=COD`. An extra COD surcharge beyond that invoice is not added.
16. `DELHIVERY_COD_ENABLED` is no longer the switch. The settings row `cod_enabled` is.
17. No email provider is connected. The confirmation page, `/track`, and the admin WhatsApp button use the same sentence: advance paid, and the exact cash amount for the delivery person.
18. Razorpay verify accepts `captured` and `authorized`. The amount must match `advance_paise` for COD and `total_paise` for prepaid.
19. A verified payment that arrives after the 30-minute expiry is still recorded, so a captured advance is not left as expired.

## Assumptions

1. `filter_codes` is the pincode query. The readme page only prints `?parameter` as a placeholder and does not include a sample JSON body. Prepaid/COD are read from `delivery_codes[0].postal_code.pre_paid` and `cash` (`Y` / `N`). If a response uses different keys, checkout treats the address as worldwide shipping instead of blocking the order.
2. Invoice charge amount is read from `total_amount` or `charge`. The FAQ curl does not document the JSON shape. A missing or zero amount is shown as “charge not returned”, which matches their staging note.
3. Package create leaves `waybill` blank. Delhivery’s FAQ says the API then returns a waybill. A pre-fetch is not required for a single-piece shipment.
4. `client` is sent because the FAQ says a wrong client name returns “shipment list contains no data”. `DELHIVERY_CLIENT_NAME` must match the registered name.
5. `pickup_location.name` is `DELHIVERY_PICKUP_NAME`.
6. `payment_mode` is `Pre-paid` or `COD`, as in the FAQ (`pt` examples use `Pre-paid`).
7. Seller GST TIN and HSN are sent from env. Delhivery’s order-creation page calls both mandatory. Empty values may be rejected until your account manager has stored them.
8. Packing-slip PDF URL is `packages[0].pdf_download_link`. The FAQ shows `pdf=true` but does not name the URL field. If it is absent, the AWB is kept and the label warning is returned.
9. Public tracking link is `https://www.delhivery.com/track/package/{awb}`. The track API sample does not return a URL.
10. Webhook body follows the FAQ keys `Shipment.Status`, `StatusType` (`UD` forward, `RT` return), `AWB`, and `ReferenceNo`. A signature scheme is not in that FAQ, so the route requires `DELHIVERY_WEBHOOK_TOKEN`.
11. Status words are mapped only when they clearly say manifested, in transit, out for delivery, delivered, RTO, or cancelled. Anything else is left unchanged.
12. Return address on warehouse create is the same as the pickup address.
13. Free shipping still uses `FREE_SHIPPING_INR_PAISE` (default 626250). International checkout is unchanged.
20. Checkout accepts every address. A PIN Delhivery does not cover, or an address outside India, still checks out as worldwide shipping (flat ₹668, or free above the threshold). Delhivery labels are created only for Indian PINs Delhivery marks serviceable. `WORLDWIDE_SHIPPING_INR_PAISE` overrides the flat rate.
