import { createFileRoute } from "@tanstack/react-router";
import { evaluateCoupon } from "@/lib/coupons";
import { runtimeEnv } from "@/worker-env";

export const Route = createFileRoute("/api/coupons/validate")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = await request.json().catch(() => ({}));
        const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
        const result = await evaluateCoupon(runtimeEnv(), record["code"], record["cartSubtotal"]);
        if (!result.ok) {
          if (result.status >= 500) console.error("[coupons/validate]", result.error);
          return Response.json({ ok: false, error: result.error }, { status: result.status });
        }
        return Response.json(result);
      },
    },
  },
});
