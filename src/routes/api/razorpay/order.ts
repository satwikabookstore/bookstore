import { createFileRoute } from "@tanstack/react-router";
import { runtimeEnv } from "@/worker-env";
import { publicPaymentResponse } from "@/worker-payments";

export const Route = createFileRoute("/api/razorpay/order")({
  server: {
    handlers: {
      POST: async ({ request, context }) => {
        try {
          const contextRecord = context && typeof context === "object" ? (context as Record<string, unknown>) : {};
          const env = await runtimeEnv(contextRecord["env"] ?? contextRecord["cloudflare"] ?? context);
          console.log("Env keys:", Object.keys(env || {}));
          const response = await publicPaymentResponse(request, env);
          if (response) return response;
          return Response.json({ ok: false, error: "Could not create Razorpay order" }, { status: 500 });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Could not create Razorpay order";
          console.error("[razorpay/order]", message);
          return Response.json({ ok: false, error: message }, { status: 500 });
        }
      },
    },
  },
});
