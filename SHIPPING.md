# Shipmozo shipping automation

Configure `SHIPMOZO_PUBLIC_KEY`, `SHIPMOZO_PRIVATE_KEY`, and `SHIPMOZO_WAREHOUSE_ID` as
server-only environment variables. The base URL defaults to the URL in the supplied guide.
Apply the shipping migration before enabling this integration.
/
After successful Razorpay verification, the order appears in Pending. When an admin accepts
it, the worker pushes it to Shipmozo, rates available couriers, and assigns the lowest-cost
serviceable option. If the courier API is unavailable, payment still succeeds and the order
can be retried from the admin workflow.

The guide documents tracking by polling rather than a webhook. Run `GET /api/shipping/sync`
with the configured `x-shipping-sync-secret` on a schedule to import picked and delivered
statuses.

## Fallback workflow

If Shipmozo is not configured or shipment creation fails, staff can still arrange a shipment
manually from `/admin/orders` by entering the courier name, tracking number, tracking URL, and
status. The checkout does not depend on the courier API being available.

## Checkout pricing

- Shipping is free when the configured free-shipping threshold is reached.
- Smaller orders use the store's fixed manual-shipping charge.
- The server recalculates product prices, discounts, and shipping before creating the Razorpay order.
- Every order must be paid online before fulfilment.

## Admin workflow

1. Open `/admin/orders` and select a paid order.
2. Pack the books and book the preferred courier outside the website.
3. Enter the courier name, tracking number, and public tracking URL.
4. Save the tracking details.
5. Change the order status manually as it moves through `packed`, `shipped`, `in_transit`, `out_for_delivery`, and `delivered`.

Customers see the saved status and tracking link on the Track Order page. The website does not contact the courier when that page opens.

## Disabled endpoints..

- `POST /api/admin/orders/:id/ship` returns HTTP 410.
- `POST /api/shipping/webhook` returns HTTP 410.
- `/api/shipping/rates` returns the store's fixed/free manual estimate without contacting a courier.

Historical carrier fields and old order data are preserved so previous orders remain readable..
