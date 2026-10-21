import { createFileRoute } from "@tanstack/react-router";
import { publicPaymentResponse } from "@/worker-payments";

export const Route = createFileRoute("/api/razorpay/key")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const response = await publicPaymentResponse(request, undefined);
        return response ?? Response.json({ keyId: "" });
      },
    },
  },
});
