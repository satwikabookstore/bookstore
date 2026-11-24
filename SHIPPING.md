# Manual shipping workflow

Automatic courier integrations are currently disabled. Checkout does not call a courier API, create a shipment, reserve a waybill, generate a label, or synchronize tracking events.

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

## Disabled endpoints

- `POST /api/admin/orders/:id/ship` returns HTTP 410.
- `POST /api/shipping/webhook` returns HTTP 410.
- `/api/shipping/rates` returns the store's fixed/free manual estimate without contacting a courier.

Historical carrier fields and old order data are preserved so previous orders remain readable.
