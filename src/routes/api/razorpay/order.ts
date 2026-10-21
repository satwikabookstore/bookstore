import { createFileRoute } from "@tanstack/react-router";
import { publicPaymentResponse } from "@/worker-payments";

export const Route = createFileRoute("/api/razorpay/order")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const response = await publicPaymentResponse(request, undefined);
        return response ?? Response.json({ ok: false, error: "Could not create Razorpay order" }, { status: 502 });
      },
    },
  },
});
