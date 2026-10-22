import { createFileRoute } from "@tanstack/react-router";
import { runtimeEnv } from "@/worker-env";
import { publicPaymentResponse } from "@/worker-payments";

function keyNames(value: unknown): string[] {
  if (!value || typeof value !== "object") return [];
  try {
    return Object.keys(value as object);
  } catch {
    return [];
  }
}

export const Route = createFileRoute("/api/razorpay/order")({
  server: {
    handlers: {
      POST: async ({ request, context }) => {
        const contextRecord = context && typeof context === "object" ? (context as Record<string, unknown>) : {};
        const contextEnv = contextRecord["env"];
        const cloudflare = contextRecord["cloudflare"];
        const cloudflareEnv =
          cloudflare && typeof cloudflare === "object" ? (cloudflare as Record<string, unknown>)["env"] : undefined;
        console.log("CONTEXT:", keyNames(contextRecord));
        console.log("ENV:", keyNames(contextEnv));
        console.log("CLOUDFLARE ENV:", keyNames(cloudflareEnv));
        const env = runtimeEnv(context);
        try {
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
