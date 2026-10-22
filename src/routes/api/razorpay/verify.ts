import { createFileRoute } from "@tanstack/react-router";
import { runtimeEnv } from "@/worker-env";
import { publicPaymentResponse } from "@/worker-payments";

export const Route = createFileRoute("/api/razorpay/verify")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const response = await publicPaymentResponse(request, runtimeEnv());
        return response ?? Response.json({ ok: false, error: "Verification failed" }, { status: 502 });
      },
    },
  },
});
